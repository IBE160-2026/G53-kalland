import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { batchClients, batches, clients, imageClients, imageKeywords, images } from "@/db/schema";
import { assertStaff, type Actor } from "@/modules/auth";
import { Conflict, Forbidden, NotFound, Validation } from "@/modules/shared/errors";
import { validateDraftField } from "./edit";
import { applyAccess } from "./publish";
import { imageLabel, recordImageAction } from "./record-action";

type Image = typeof images.$inferSelect;

// The defaults a batch copies onto each image as its row is created (FR-9, AD-9, Story 3.7).
export type BatchSettings = {
  visibility: Image["visibility"];
  priceTier: Image["priceTier"];
  // The restricted list; empty unless visibility is restricted.
  clientIds: string[];
  // AI or manual metadata.
  aiEnabled: boolean;
  // Whether the AI gets place names, coordinates and location fields.
  placeNamesToAi: boolean;
  // Added to every image as `shared` keyword rows.
  keywords: string[];
};

export const DEFAULT_BATCH_SETTINGS: BatchSettings = {
  visibility: "internal",
  priceTier: "free",
  clientIds: [],
  aiEnabled: true,
  placeNamesToAi: true,
  keywords: [],
};

export const INACTIVE_CLIENT = "errors.batchClientInactive";

// The one check of batch settings, without zod. Keywords follow the keyword rule (validateDraftField's
// addKeyword) and are deduplicated in any letter case, keeping the first spelling; a blank keyword is
// refused. The client list is deduplicated, and dropped unless visibility is restricted.
export function validateBatchSettings(settings: BatchSettings): { ok: true; settings: BatchSettings } | { ok: false; error: string } {
  const keywords = new Map<string, string>();
  for (const keyword of settings.keywords) {
    const checked = validateDraftField({ name: "addKeyword", keyword });
    if (!checked.ok || checked.patch.name !== "addKeyword") return { ok: false, error: "errors.validation" };
    const lower = checked.patch.keyword.toLowerCase();
    if (!keywords.has(lower)) keywords.set(lower, checked.patch.keyword);
  }
  return {
    ok: true,
    settings: {
      ...settings,
      clientIds: settings.visibility === "restricted" ? [...new Set(settings.clientIds)] : [],
      // Manual metadata sends nothing to the AI, so place names are off with it.
      placeNamesToAi: settings.aiEnabled && settings.placeNamesToAi,
      keywords: [...keywords.values()],
    },
  };
}

export function checkedSettings(settings: BatchSettings): BatchSettings {
  const checked = validateBatchSettings(settings);
  if (!checked.ok) throw new Validation(checked.error);
  return checked.settings;
}

// Only active clients may be chosen (FR-21); else nothing is written.
export async function assertActiveClients(tx: Tx, clientIds: string[]): Promise<void> {
  if (clientIds.length === 0) return;
  const active = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(inArray(clients.id, clientIds), eq(clients.status, "active")));
  if (active.length !== clientIds.length) throw new Validation(INACTIVE_CLIENT);
}

// A batch's settings as stored, with the names of its clients for the summary (in name order), the
// number of its draft images (which an apply would overwrite) and its `version` (AD-8).
export type StoredBatchSettings = {
  batchId: string;
  ownerId: string;
  version: number;
  settings: BatchSettings;
  clients: { id: string; name: string }[];
  draftCount: number;
};

export async function getBatchSettings(actor: Actor, batchId: string): Promise<StoredBatchSettings | null> {
  assertStaff(actor);
  const db = getDb();
  const [batch] = await db.select().from(batches).where(eq(batches.id, batchId));
  if (!batch) return null;
  const chosen = await db
    .select({ id: clients.id, name: clients.name })
    .from(batchClients)
    .innerJoin(clients, eq(clients.id, batchClients.clientId))
    // An inactive client is no longer copied onto new files, so it is not listed either (FR-21).
    .where(and(eq(batchClients.batchId, batchId), eq(clients.status, "active")))
    .orderBy(asc(clients.name), asc(clients.id));
  const [drafts] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(images)
    .where(and(eq(images.batchId, batchId), eq(images.status, "draft")));
  return {
    batchId,
    ownerId: batch.ownerId,
    version: batch.version,
    settings: {
      visibility: batch.visibility,
      priceTier: batch.priceTier,
      clientIds: chosen.map((client) => client.id),
      aiEnabled: batch.aiEnabled,
      placeNamesToAi: batch.placeNamesToAi,
      keywords: batch.sharedKeywords,
    },
    clients: chosen,
    draftCount: drafts?.n ?? 0,
  };
}

// Writes a new batch's client list (createUploadRows) or replaces it (a save).
export async function writeBatchClients(tx: Tx, batchId: string, clientIds: string[]): Promise<void> {
  await tx.delete(batchClients).where(eq(batchClients.batchId, batchId));
  if (clientIds.length > 0) await tx.insert(batchClients).values(clientIds.map((clientId) => ({ batchId, clientId })));
}

// The columns of the batch row for a set of settings.
export function batchColumns(settings: BatchSettings) {
  return {
    visibility: settings.visibility,
    priceTier: settings.priceTier,
    aiEnabled: settings.aiEnabled,
    placeNamesToAi: settings.placeNamesToAi,
    sharedKeywords: settings.keywords,
  };
}

// The save of the batch row inside the caller's transaction: only the owner (else Forbidden), one
// conditional UPDATE on the loaded `version` that bumps it (else Conflict with the failed-save message),
// then the client list.
async function saveBatchRow(tx: Tx, actor: Actor, batchId: string, version: number, settings: BatchSettings): Promise<{ version: number }> {
  const [batch] = await tx.select({ ownerId: batches.ownerId }).from(batches).where(eq(batches.id, batchId));
  if (!batch) throw new NotFound();
  if (batch.ownerId !== actor.userId) throw new Forbidden();
  await assertActiveClients(tx, settings.clientIds);
  const [saved] = await tx
    .update(batches)
    .set({ ...batchColumns(settings), version: sql`${batches.version} + 1`, updatedAt: new Date() })
    .where(and(eq(batches.id, batchId), eq(batches.version, version)))
    .returning({ version: batches.version });
  if (!saved) throw new Conflict("errors.saveFailed");
  await writeBatchClients(tx, batchId, settings.clientIds);
  return saved;
}

export type BatchSettingsInput = { version: number; settings: BatchSettings };

// "Edit batch settings" without the apply (Story 3.7): the batch's defaults for files added later. Only
// the batch owner; a stale `version`, an inactive client or an invalid keyword writes nothing.
export async function saveBatchSettings(actor: Actor, batchId: string, input: BatchSettingsInput): Promise<{ version: number }> {
  assertStaff(actor);
  const settings = checkedSettings(input.settings);
  return getDb().transaction((tx) => saveBatchRow(tx, actor, batchId, input.version, settings));
}

// Whether a draft already has what an apply would give it (D-129): the visibility, the price tier, the
// client list as a set, and as `shared` keyword rows exactly the settings' keywords it has from no other
// source (the apply skips those).
function draftMatches(
  draft: { visibility: Image["visibility"]; priceTier: Image["priceTier"] },
  clientIds: string[],
  keywords: { keyword: string; source: string }[],
  settings: BatchSettings,
): boolean {
  if (draft.visibility !== settings.visibility || draft.priceTier !== settings.priceTier) return false;
  const clientSet = new Set(clientIds);
  if (clientSet.size !== settings.clientIds.length || !settings.clientIds.every((id) => clientSet.has(id))) return false;
  const shared = new Set(keywords.filter((row) => row.source === "shared").map((row) => row.keyword));
  const other = new Set(keywords.filter((row) => row.source !== "shared").map((row) => row.keyword.toLowerCase()));
  const expected = settings.keywords.filter((keyword) => !other.has(keyword.toLowerCase()));
  return shared.size === expected.length && expected.every((keyword) => shared.has(keyword));
}

// The only path from a batch to its existing images (AD-9): in one transaction it saves the batch, then
// overwrites the visibility, client list and price tier (applyAccess) and the `shared` keyword rows of each
// of the batch's draft images, in any processing state, bumping each image's `version`. Published and
// archived images are never touched, nor AI on/off or place names on any image. A new shared keyword that
// an image already has from another source is skipped there. A draft that already has all of it changes
// nothing: no bump and no entry (D-129). Each overwritten draft gets one access-change entry in the action
// log, in the same transaction; `applied` counts those drafts.
export async function applyBatchSettings(
  actor: Actor,
  batchId: string,
  input: BatchSettingsInput,
): Promise<{ version: number; applied: number }> {
  assertStaff(actor);
  const settings = checkedSettings(input.settings);
  return getDb().transaction(async (tx) => {
    const saved = await saveBatchRow(tx, actor, batchId, input.version, settings);
    const drafts = await tx
      .select({ id: images.id, visibility: images.visibility, priceTier: images.priceTier })
      .from(images)
      .where(and(eq(images.batchId, batchId), eq(images.status, "draft")))
      .orderBy(asc(images.id))
      .for("update");
    let applied = 0;
    for (const draft of drafts) {
      const imageId = draft.id;
      const current = await tx.select({ clientId: imageClients.clientId }).from(imageClients).where(eq(imageClients.imageId, imageId));
      const keywords = await tx.select({ keyword: imageKeywords.keyword, source: imageKeywords.source }).from(imageKeywords).where(eq(imageKeywords.imageId, imageId));
      const currentIds = current.map((row) => row.clientId);
      if (draftMatches(draft, currentIds, keywords, settings)) continue;
      const [label] = await tx
        .update(images)
        .set({ version: sql`${images.version} + 1`, updatedAt: new Date() })
        .where(eq(images.id, imageId))
        .returning(imageLabel);
      await applyAccess(tx, imageId, {
        visibility: settings.visibility,
        priceTier: settings.priceTier,
        clients: {
          added: settings.clientIds,
          removed: currentIds.filter((id) => !settings.clientIds.includes(id)),
        },
      });
      await tx.delete(imageKeywords).where(and(eq(imageKeywords.imageId, imageId), eq(imageKeywords.source, "shared")));
      if (settings.keywords.length > 0) {
        await tx
          .insert(imageKeywords)
          .values(settings.keywords.map((keyword) => ({ imageId, keyword, source: "shared" as const })))
          .onConflictDoNothing();
      }
      await recordImageAction(tx, actor, "image.access_change", imageId, label);
      applied += 1;
    }
    return { version: saved.version, applied };
  });
}
