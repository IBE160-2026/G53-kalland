import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { clients, fileVersions, imageClients, images } from "@/db/schema";
import { assertStaff, type Actor } from "@/modules/auth";
import { deleteStoredFiles } from "@/modules/media";
import { Conflict, NotFound, Validation } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import { imageLabel, recordImageAction } from "./record-action";

type Image = typeof images.$inferSelect;

export type AccessInput = {
  // The version the form loaded (AD-8).
  version: number;
  visibility: Image["visibility"];
  priceTier: Image["priceTier"];
  // The restricted list as a diff, so a save never re-adds a client someone else removed (AD-8).
  clients: { added: string[]; removed: string[] };
};

// Publishes a draft (FR-19a, AD-8): one conditional update from `draft` with processing `ready` or
// `failed` to `published`, setting `publishedAt`. A published image never returns to draft. Returns true
// when this call published it. Publishing an image that is already published changes nothing; an image
// still `uploading`, `queued` or `generating` is refused with a reason. A publish is recorded in the action log
// in the same transaction; a no-op is not.
export async function publishImage(actor: Actor, imageId: string): Promise<boolean> {
  assertStaff(actor);
  const db = getDb();
  const published = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(images)
      .set({
        status: "published",
        publishedAt: sql`coalesce(${images.publishedAt}, now())`,
        version: sql`${images.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(images.id, imageId), eq(images.status, "draft"), inArray(images.processingState, ["ready", "failed"])))
      .returning(imageLabel);
    if (row) await recordImageAction(tx, actor, "image.publish", imageId, row);
    return !!row;
  });
  if (published) return true;

  // Nothing was written; the row only tells why.
  const [row] = await db
    .select({ status: images.status, processingState: images.processingState })
    .from(images)
    .where(eq(images.id, imageId));
  if (!row) throw new NotFound();
  if (row.status === "published") return false;
  if (row.status === "draft") throw new Validation("errors.publishNotReady");
  throw new Conflict();
}

// Archives a published image or a draft (FR-26, AD-8): one conditional update from `published`, or from
// `draft` with processing `ready` or `failed`, to `archived`, bumping `version`. `publishedAt` is kept, so
// restoring knows whether the image was ever published. A draft still `uploading`, `queued` or
// `generating` is refused with a reason (its generation save needs `status = 'draft'`); an archived image
// with Conflict; a missing one is NotFound. The Library's more-actions menu (Story 4.2) and the seed use it.
// The archive is recorded in the action log in the same transaction.
export async function archiveImage(actor: Actor, imageId: string): Promise<void> {
  assertStaff(actor);
  const db = getDb();
  const archived = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(images)
      .set({ status: "archived", version: sql`${images.version} + 1`, updatedAt: new Date() })
      .where(
        and(
          eq(images.id, imageId),
          inArray(images.status, ["published", "draft"]),
          or(eq(images.status, "published"), inArray(images.processingState, ["ready", "failed"])),
        ),
      )
      .returning(imageLabel);
    if (row) await recordImageAction(tx, actor, "image.archive", imageId, row);
    return !!row;
  });
  if (archived) return;

  // Nothing was written; the row only tells why.
  const [row] = await db
    .select({ status: images.status, processingState: images.processingState })
    .from(images)
    .where(eq(images.id, imageId));
  if (!row) throw new NotFound();
  if (row.status === "draft" && row.processingState !== "ready" && row.processingState !== "failed") {
    throw new Validation("errors.archiveNotReady");
  }
  throw new Conflict();
}

// Discards a draft that was never published (FR-20, AD-8, Story 3.12): one conditional delete of a `draft`
// with `publishedAt` null and processing `ready` or `failed`. The foreign keys cascade to its file versions,
// keywords, client list and generation records, so its hash no longer blocks a re-upload (SC-12). The file
// version ids are read in the same transaction, before the cascade removes them. Once the delete has
// committed, media deletes the files; a file error is logged, never thrown, since the image is gone. A
// draft still `uploading`, `queued` or `generating` is refused with a reason; a published, archived or ever
// published image with Conflict; a missing one (or a second discard) is NotFound. The discard is recorded in
// the action log in the same transaction, with the label as it was before the delete.
export async function discardDraft(actor: Actor, imageId: string): Promise<void> {
  assertStaff(actor);
  const db = getDb();
  const fileVersionIds = await db.transaction(async (tx) => {
    const files = await tx.select({ id: fileVersions.id }).from(fileVersions).where(eq(fileVersions.imageId, imageId));
    const [deleted] = await tx
      .delete(images)
      .where(
        and(
          eq(images.id, imageId),
          eq(images.status, "draft"),
          isNull(images.publishedAt),
          inArray(images.processingState, ["ready", "failed"]),
        ),
      )
      .returning(imageLabel);
    if (!deleted) return null;
    await recordImageAction(tx, actor, "image.discard", imageId, deleted);
    return files.map((file) => file.id);
  });

  if (fileVersionIds) {
    for (const fileVersionId of fileVersionIds) {
      try {
        await deleteStoredFiles(fileVersionId);
      } catch (error) {
        log.error({ err: error, imageId, fileVersionId }, "Could not delete the files of a discarded draft.");
      }
    }
    return;
  }

  // Nothing was deleted; the row only tells why.
  const [row] = await db
    .select({ status: images.status, processingState: images.processingState, publishedAt: images.publishedAt })
    .from(images)
    .where(eq(images.id, imageId));
  if (!row) throw new NotFound();
  if (row.status === "draft" && row.publishedAt === null && row.processingState !== "ready" && row.processingState !== "failed") {
    throw new Validation("errors.discardNotReady");
  }
  throw new Conflict();
}

// Restores an archived image (FR-26, AD-8): one conditional update from `archived` to `published` when it
// was ever published (`publishedAt` set), else to `draft`, bumping `version`. `publishedAt` never changes.
// An image that is not archived is refused with Conflict; a missing one is NotFound. The restore is recorded
// in the action log in the same transaction.
export async function restoreImage(actor: Actor, imageId: string): Promise<void> {
  assertStaff(actor);
  const db = getDb();
  const restored = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(images)
      .set({
        status: sql`case when ${images.publishedAt} is not null then 'published' else 'draft' end`,
        version: sql`${images.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(images.id, imageId), eq(images.status, "archived")))
      .returning(imageLabel);
    if (row) await recordImageAction(tx, actor, "image.restore", imageId, row);
    return !!row;
  });
  if (restored) return;

  const [row] = await db.select({ id: images.id }).from(images).where(eq(images.id, imageId));
  if (!row) throw new NotFound();
  throw new Conflict();
}

// Saves an image's visibility, price tier and restricted list in one transaction (FR-21, AD-8). The update
// is conditional on the loaded `version` and bumps it; a mismatch writes nothing and throws Conflict with
// the NFR-7 failed-save message. The Library saves through saveImageEdits (Story 3.4); this stays for the
// seed and the tests. The change is recorded in the action log in the same transaction.
export async function saveAccess(actor: Actor, imageId: string, input: AccessInput): Promise<{ version: number }> {
  assertStaff(actor);
  const { version, ...access } = input;
  return getDb().transaction(async (tx) => {
    const [saved] = await tx
      .update(images)
      .set({ version: sql`${images.version} + 1`, updatedAt: new Date() })
      .where(and(eq(images.id, imageId), eq(images.version, version)))
      .returning({ version: images.version, ...imageLabel });
    if (!saved) throw new Conflict("errors.saveFailed");
    await applyAccess(tx, imageId, access);
    await recordImageAction(tx, actor, "image.access_change", imageId, saved);
    return { version: saved.version };
  });
}

// The access part of a save, inside the caller's transaction, after the caller's conditional UPDATE has
// checked and bumped `version` (saveAccess, saveImageEdits). Only active clients may be added (else
// Validation); any other visibility than Restricted deletes the list. `visibleToAllSince` is set when the
// image becomes public and cleared when it stops being public (AD-6).
export async function applyAccess(tx: Tx, imageId: string, input: Omit<AccessInput, "version">): Promise<void> {
  // Only a restricted image keeps a list; leaving Restricted clears it, and `added` is ignored.
  const restricted = input.visibility === "restricted";
  const added = restricted ? [...new Set(input.clients.added)] : [];
  const removed = [...new Set(input.clients.removed)].filter((id) => !added.includes(id));
  if (added.length > 0) {
    const active = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(inArray(clients.id, added), eq(clients.status, "active")));
    if (active.length !== added.length) throw new Validation();
  }
  await tx
    .update(images)
    .set({
      visibility: input.visibility,
      priceTier: input.priceTier,
      visibleToAllSince:
        input.visibility === "public"
          ? sql`case when ${images.visibility} = 'public' then ${images.visibleToAllSince} else now() end`
          : null,
    })
    .where(eq(images.id, imageId));
  if (added.length > 0) {
    await tx
      .insert(imageClients)
      .values(added.map((clientId) => ({ imageId, clientId })))
      .onConflictDoNothing();
  }
  if (!restricted) {
    await tx.delete(imageClients).where(eq(imageClients.imageId, imageId));
  } else if (removed.length > 0) {
    await tx.delete(imageClients).where(and(eq(imageClients.imageId, imageId), inArray(imageClients.clientId, removed)));
  }
}

// The images part of a revoke (FR-25, AD-8, AD-20), inside licences.revokeLicences's transaction after it
// asserted the staff role: takes the clients off the image's restricted list and bumps `version`, so an open
// edit form saves against the current list. A client not on the list is simply not there; the version is
// bumped either way, since the image's licences changed.
export async function removeRevokedClients(tx: Tx, imageId: string, clientIds: string[]): Promise<void> {
  const ids = [...new Set(clientIds)];
  if (ids.length > 0) {
    await tx.delete(imageClients).where(and(eq(imageClients.imageId, imageId), inArray(imageClients.clientId, ids)));
  }
  await tx
    .update(images)
    .set({ version: sql`${images.version} + 1`, updatedAt: new Date() })
    .where(eq(images.id, imageId));
}
