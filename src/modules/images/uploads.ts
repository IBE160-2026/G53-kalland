import type { Readable } from "node:stream";
import { and, asc, count, desc, eq, lt, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { batchClients, batches, clients, fileVersions, imageClients, imageKeywords, images, users } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { assertStaff, type Actor } from "@/modules/auth";
import {
  discardUploadFiles,
  MAX_UPLOAD_BYTES,
  MediaRejected,
  openDerivedFile,
  readStagedMetadata,
  receiveUpload,
  stageDerivedFiles,
  storeStagedFiles,
  type DerivedKind,
  type MediaRejectionReason,
} from "@/modules/media";
import { isUniqueViolation } from "@/modules/shared/db-errors";
import { Conflict, Forbidden, ModuleError, NotFound } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import {
  assertActiveClients,
  batchColumns,
  checkedSettings,
  DEFAULT_BATCH_SETTINGS,
  getBatchSettings,
  writeBatchClients,
  type BatchSettings,
  type StoredBatchSettings,
} from "./batch-settings";
import { altFor } from "./display";
import { generateMetadata } from "./generation";
import { recordImageAction } from "./record-action";

// Why an upload was not added. Each reason has one NFR-7 message, `upload.rejected.<reason>`.
export type UploadRejectionReason = MediaRejectionReason | "duplicate";

const REJECTION_STATUS: Record<UploadRejectionReason, number> = {
  notImage: 415,
  tooLarge: 413,
  tooManyPixels: 422,
  damaged: 422,
  unsafePreview: 422,
  duplicate: 409,
};

type Image = typeof images.$inferSelect;

// The stored image a duplicate is identical to, for the Upload page's link and card (Story 3.2), with the
// card thumbnail's alt attribute (altFor, NFR-5a).
export type ExistingImage = Pick<Image, "id" | "title" | "status" | "visibility" | "priceTier"> & { alt: string };

export class UploadRejected extends ModuleError {
  readonly status: number;
  // Only for `duplicate`: the stored image with the same bytes; null if it could not be found.
  constructor(
    readonly reason: UploadRejectionReason,
    readonly existing: ExistingImage | null = null,
  ) {
    super(`upload.rejected.${reason}`);
    this.status = REJECTION_STATUS[reason];
  }
}

export const STALE_UPLOAD_MS = 60 * 60 * 1000;

export type UploadRow = {
  id: string;
  filename: string;
  title: string | null;
  status: Image["status"];
  processingState: Image["processingState"];
  // Why generation failed; null unless `processingState` is failed (Story 3.2).
  failureReason: Image["failureReason"];
  // Whether the alt text has more than white space (the same test as the publish dialog's missing fields).
  hasAltText: boolean;
  thumbnailUrl: string | null;
};

// How many images of a batch are in one state, for the batch list (Story 3.1).
export type BatchStateCount = Pick<UploadRow, "status" | "processingState" | "hasAltText"> & { count: number };

// A batch in the Upload sidebar. It has no stored name; the page names it from its owner and `createdAt`
// (decided 2026-11-29, kept by Story 3.7).
export type BatchListItem = {
  id: string;
  ownerId: string;
  ownerName: string;
  createdAt: Date;
  fileCount: number;
  states: BatchStateCount[];
};

const hasAltText = sql<boolean>`(coalesce(trim(${images.altText}), '') <> '')`;

function thumbnailUrl(imageId: string): string {
  return `/api/images/${imageId}/thumbnail`;
}

// Creates the image rows of an upload, all `uploading`, before any file is sent (AD-11). Without a
// batch id it creates the batch, owned by the actor, with the settings given (else the defaults); a
// single file is a batch of one. With a batch id the settings are ignored: the stored batch row counts.
// Each image gets its own copy of the batch settings (AD-9): visibility, price tier, AI on/off, place
// names, the batch's active clients and one `shared` keyword row per batch keyword.
export async function createUploadRows(
  tx: Tx,
  actor: Actor,
  input: { batchId?: string; filenames: string[]; settings?: BatchSettings },
): Promise<{ batchId: string; images: { id: string; filename: string }[] }> {
  assertStaff(actor);
  const settings = input.batchId ? null : checkedSettings(input.settings ?? DEFAULT_BATCH_SETTINGS);
  return tx.transaction(async (inner) => {
    const defaults = {
      id: batches.id,
      ownerId: batches.ownerId,
      visibility: batches.visibility,
      priceTier: batches.priceTier,
      aiEnabled: batches.aiEnabled,
      placeNamesToAi: batches.placeNamesToAi,
      sharedKeywords: batches.sharedKeywords,
    };
    let batch;
    if (settings) {
      await assertActiveClients(inner, settings.clientIds);
      [batch] = await inner
        .insert(batches)
        .values({ tenantId: DEFAULT_TENANT_ID, ownerId: actor.userId, ...batchColumns(settings) })
        .returning(defaults);
      await writeBatchClients(inner, batch.id, settings.clientIds);
    } else {
      // Locked, so a concurrent applyBatchSettings cannot leave the new drafts with old or mixed settings.
      [batch] = await inner.select(defaults).from(batches).where(eq(batches.id, input.batchId!)).for("update");
    }
    if (!batch) throw new NotFound();
    if (batch.ownerId !== actor.userId) throw new Forbidden();
    const rows = await inner
      .insert(images)
      .values(
        input.filenames.map((filename) => ({
          tenantId: DEFAULT_TENANT_ID,
          batchId: batch.id,
          uploadedBy: actor.userId,
          filename,
          visibility: batch.visibility,
          priceTier: batch.priceTier,
          visibleToAllSince: batch.visibility === "public" ? new Date() : null,
          aiEnabled: batch.aiEnabled,
          placeNamesToAi: batch.placeNamesToAi,
        })),
      )
      .returning({ id: images.id, filename: images.filename });
    // A client made inactive since the batch was saved is not copied (FR-21).
    const chosen =
      batch.visibility === "restricted"
        ? await inner
            .select({ clientId: batchClients.clientId })
            .from(batchClients)
            .innerJoin(clients, eq(clients.id, batchClients.clientId))
            .where(and(eq(batchClients.batchId, batch.id), eq(clients.status, "active")))
        : [];
    if (chosen.length > 0) {
      await inner.insert(imageClients).values(rows.flatMap(({ id }) => chosen.map(({ clientId }) => ({ imageId: id, clientId }))));
    }
    if (batch.sharedKeywords.length > 0) {
      await inner
        .insert(imageKeywords)
        .values(rows.flatMap(({ id }) => batch.sharedKeywords.map((keyword) => ({ imageId: id, keyword, source: "shared" as const }))));
    }
    return { batchId: batch.id, images: rows };
  });
}

// Deletes an upload that did not complete: its row (only while still `uploading`) and its files.
// Cleanup problems are logged, never thrown over the reason the upload failed.
async function deleteUpload(imageId: string, tmpKey?: string, fileVersionId?: string): Promise<void> {
  try {
    await getDb()
      .delete(images)
      .where(and(eq(images.id, imageId), eq(images.processingState, "uploading")));
    if (tmpKey) await discardUploadFiles(tmpKey, fileVersionId);
  } catch (error) {
    log.error({ err: error, imageId }, "Could not clean up a failed upload.");
  }
}

// The stored image whose file has this hash, or null (deleted meanwhile, or the lookup failed: the
// rejection message stands without a link).
async function findImageByHash(hash: string): Promise<ExistingImage | null> {
  try {
    const [existing] = await getDb()
      .select({
        id: images.id,
        title: images.title,
        altText: images.altText,
        status: images.status,
        visibility: images.visibility,
        priceTier: images.priceTier,
      })
      .from(fileVersions)
      .innerJoin(images, eq(images.id, fileVersions.imageId))
      .where(eq(fileVersions.hash, hash))
      .limit(1);
    if (!existing) return null;
    const { altText, ...card } = existing;
    return { ...card, alt: altFor({ altText, title: card.title }) };
  } catch (error) {
    log.error({ err: error }, "Could not look up the image a duplicate upload matches.");
    return null;
  }
}

// Receives the file of an `uploading` image row and stores it as a draft (AD-11): the body streams to
// tmp/ with its hash; the thumbnail and preview are made and checked; embedded metadata is read; then
// one short transaction stores the file version, the fields and keywords, moves the files to their final
// keys and sets `queued`, or `ready` when the image has manual metadata (AI off, Story 3.7). Any failure up
// to there deletes the row and the files. A rejected file throws UploadRejected; a byte-identical file
// already stored is `duplicate`, with the stored image it matches. After the commit, generation runs
// inline for an AI image (AD-12) and the image ends `ready` or `failed`; a failed generation never fails
// the upload. A manual image is never sent to the AI and keeps its embedded text. The upload is recorded in the
// action log in the stored transaction, labelled with the filename.
export async function completeUpload(
  actor: Actor,
  imageId: string,
  body: AsyncIterable<Uint8Array>,
  contentLength: number | null,
): Promise<Pick<UploadRow, "processingState" | "title" | "failureReason"> & { thumbnailUrl: string }> {
  assertStaff(actor);
  const db = getDb();
  const [row] = await db
    .select({ uploadedBy: images.uploadedBy, processingState: images.processingState, aiEnabled: images.aiEnabled, filename: images.filename })
    .from(images)
    .where(eq(images.id, imageId));
  if (!row) throw new NotFound();
  if (row.uploadedBy !== actor.userId) throw new Forbidden();
  if (row.processingState !== "uploading") throw new Conflict();

  let tmpKey: string | undefined;
  let fileVersionId: string | undefined;
  let hash: string | undefined;
  try {
    if (contentLength !== null && contentLength > MAX_UPLOAD_BYTES) throw new MediaRejected("tooLarge");
    const received = await receiveUpload(body);
    tmpKey = received.tmpKey;
    const staged = await stageDerivedFiles(received);
    hash = staged.hash;
    const embedded = await readStagedMetadata(received);

    await db.transaction(async (tx) => {
      const [version] = await tx
        .insert(fileVersions)
        .values({
          imageId,
          hash: staged.hash,
          mediaType: staged.mediaType,
          byteSize: staged.byteSize,
          width: staged.width,
          height: staged.height,
        })
        .returning({ id: fileVersions.id });
      fileVersionId = version.id;
      const { keywords, title, description, altText, ...facts } = embedded;
      const updated = await tx
        .update(images)
        .set({
          ...facts,
          title,
          titleSource: title ? "embedded" : null,
          description,
          descriptionSource: description ? "embedded" : null,
          altText,
          altTextSource: altText ? "embedded" : null,
          processingState: row.aiEnabled ? "queued" : "ready",
          updatedAt: new Date(),
        })
        .where(and(eq(images.id, imageId), eq(images.processingState, "uploading")))
        .returning({ id: images.id });
      if (updated.length === 0) throw new Conflict();
      if (keywords.length > 0) {
        await tx
          .insert(imageKeywords)
          .values(keywords.map((keyword) => ({ imageId, keyword, source: "embedded" as const })))
          .onConflictDoNothing();
      }
      await recordImageAction(tx, actor, "image.upload", imageId, { title: null, filename: row.filename });
      await storeStagedFiles(staged, version.id);
    });
  } catch (error) {
    await deleteUpload(imageId, tmpKey, fileVersionId);
    if (error instanceof MediaRejected) throw new UploadRejected(error.reason);
    if (isUniqueViolation(error)) throw new UploadRejected("duplicate", hash ? await findImageByHash(hash) : null);
    throw error;
  }

  if (row.aiEnabled) await generateMetadata(imageId);
  const [stored] = await db
    .select({ processingState: images.processingState, title: images.title, failureReason: images.failureReason })
    .from(images)
    .where(eq(images.id, imageId));
  if (!stored) throw new NotFound();
  return { ...stored, thumbnailUrl: thumbnailUrl(imageId) };
}

// The startup sweep (AD-11): deletes `uploading` rows not touched for an hour. Returns how many.
export async function sweepStaleUploads(now: Date): Promise<number> {
  const deleted = await getDb()
    .delete(images)
    .where(and(eq(images.processingState, "uploading"), lt(images.updatedAt, new Date(now.getTime() - STALE_UPLOAD_MS))))
    .returning({ id: images.id });
  return deleted.length;
}

// The thumbnail or preview of an image's latest file version. Staff only; contacts get files through
// access (AD-6, AD-15).
export async function getDerivedFile(actor: Actor, imageId: string, kind: DerivedKind): Promise<Readable> {
  assertStaff(actor);
  const [version] = await getDb()
    .select({ id: fileVersions.id })
    .from(fileVersions)
    .where(eq(fileVersions.imageId, imageId))
    .orderBy(desc(fileVersions.createdAt), desc(fileVersions.id))
    .limit(1);
  if (!version) throw new NotFound();
  return openDerivedFile(version.id, kind);
}

// The stored rows of a batch, in upload order, with its owner and its settings (Story 3.7); null for a
// batch that does not exist.
// Any staff user may open any batch: drafts are visible to all staff (FR-8). Only the owner adds files
// (createUploadRows, completeUpload).
export async function listBatchUploads(
  actor: Actor,
  batchId: string,
): Promise<{
  batchId: string;
  ownerId: string;
  ownerName: string;
  createdAt: Date;
  settings: StoredBatchSettings;
  rows: UploadRow[];
} | null> {
  assertStaff(actor);
  const db = getDb();
  const [batch] = await db
    .select({ ownerId: batches.ownerId, ownerName: users.name, createdAt: batches.createdAt })
    .from(batches)
    .innerJoin(users, eq(users.id, batches.ownerId))
    .where(eq(batches.id, batchId));
  const settings = batch ? await getBatchSettings(actor, batchId) : null;
  if (!batch || !settings) return null;
  const rows = await db
    .select({
      id: images.id,
      filename: images.filename,
      title: images.title,
      status: images.status,
      processingState: images.processingState,
      failureReason: images.failureReason,
      hasAltText,
    })
    .from(images)
    .where(eq(images.batchId, batchId))
    .orderBy(asc(images.createdAt), asc(images.id));
  return {
    batchId,
    ...batch,
    settings,
    rows: rows.map((row) => ({ ...row, thumbnailUrl: row.processingState === "uploading" ? null : thumbnailUrl(row.id) })),
  };
}

// Every batch with at least one image, newest first, split into the actor's own and other staff's, each
// with its image count per state (Story 3.1).
export async function listBatches(actor: Actor): Promise<{ own: BatchListItem[]; other: BatchListItem[] }> {
  assertStaff(actor);
  const groups = await getDb()
    .select({
      id: batches.id,
      ownerId: batches.ownerId,
      ownerName: users.name,
      createdAt: batches.createdAt,
      status: images.status,
      processingState: images.processingState,
      hasAltText,
      count: count(),
    })
    .from(batches)
    .innerJoin(images, eq(images.batchId, batches.id))
    .innerJoin(users, eq(users.id, batches.ownerId))
    .groupBy(batches.id, users.name, images.status, images.processingState, hasAltText)
    .orderBy(desc(batches.createdAt), desc(batches.id));
  const byId = new Map<string, BatchListItem>();
  for (const { status, processingState, hasAltText: alt, count: n, ...batch } of groups) {
    let item = byId.get(batch.id);
    if (!item) {
      item = { ...batch, fileCount: 0, states: [] };
      byId.set(batch.id, item);
    }
    item.fileCount += n;
    item.states.push({ status, processingState, hasAltText: alt, count: n });
  }
  const all = [...byId.values()];
  return { own: all.filter((b) => b.ownerId === actor.userId), other: all.filter((b) => b.ownerId !== actor.userId) };
}
