import { asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import messages from "../../../messages/en.json";
import { getDb } from "@/db/client";
import { batchClients, batches, imageClients, imageKeywords, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { setClientStatus } from "@/modules/accounts";
import type { Actor } from "@/modules/auth";
import { Conflict, Forbidden, Validation } from "@/modules/shared/errors";
import { createTestClient } from "@/test/factories";
import { loginAs } from "@/test/login-as";
import {
  applyBatchSettings,
  DEFAULT_BATCH_SETTINGS,
  getBatchSettings,
  INACTIVE_CLIENT,
  saveBatchSettings,
  validateBatchSettings,
  type BatchSettings,
} from "./batch-settings";
import { createUploadRows } from "./uploads";

const db = getDb();
let ida: Actor;
let per: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  per = (await loginAs(fixtureUsers.per)).actor;
});

function settings(changes: Partial<BatchSettings> = {}): BatchSettings {
  return { ...DEFAULT_BATCH_SETTINGS, ...changes };
}

async function batchWith(filenames: string[], batchSettings = settings()) {
  const created = await createUploadRows(db, ida, { filenames, settings: batchSettings });
  return { batchId: created.batchId, ids: created.images.map((image) => image.id) };
}

async function imageRow(imageId: string) {
  const [row] = await db.select().from(images).where(eq(images.id, imageId));
  return row;
}

async function batchRow(batchId: string) {
  const [row] = await db.select().from(batches).where(eq(batches.id, batchId));
  return row;
}

async function keywordsOf(imageId: string) {
  return db
    .select({ keyword: imageKeywords.keyword, source: imageKeywords.source })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(asc(imageKeywords.keyword));
}

async function clientsOf(imageId: string) {
  return (await db.select({ clientId: imageClients.clientId }).from(imageClients).where(eq(imageClients.imageId, imageId))).map(
    (row) => row.clientId,
  );
}

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

describe("validateBatchSettings", () => {
  it("trims keywords and drops duplicates in any letter case, keeping the first spelling", () => {
    const checked = validateBatchSettings(settings({ keywords: [" Fjordkaffe ", "fjordkaffe", "Autumn\u0007"] }));
    expect(checked).toEqual({ ok: true, settings: settings({ keywords: ["Fjordkaffe", "Autumn"] }) });
  });

  it("refuses a blank keyword", () => {
    expect(validateBatchSettings(settings({ keywords: ["  "] }))).toEqual({ ok: false, error: "errors.validation" });
  });

  it("turns place names off with Manual metadata", () => {
    expect(validateBatchSettings(settings({ aiEnabled: false, placeNamesToAi: true }))).toMatchObject({
      settings: { aiEnabled: false, placeNamesToAi: false },
    });
    expect(validateBatchSettings(settings())).toMatchObject({ settings: { aiEnabled: true, placeNamesToAi: true } });
  });

  it("keeps the client list only for Restricted, without duplicates", () => {
    const id = crypto.randomUUID();
    expect(validateBatchSettings(settings({ visibility: "public", clientIds: [id] }))).toMatchObject({ settings: { clientIds: [] } });
    expect(validateBatchSettings(settings({ visibility: "restricted", clientIds: [id, id] }))).toMatchObject({ settings: { clientIds: [id] } });
  });

  it("has an NFR-7 message for an inactive client", () => {
    expect(messages.errors.batchClientInactive).toBeTruthy();
    expect(INACTIVE_CLIENT).toBe("errors.batchClientInactive");
  });
});

describe("getBatchSettings", () => {
  it("returns the stored settings, the clients by name, the draft count and the version", async () => {
    const clientId = await createTestClient("Batch Settings Client AS");
    const { batchId } = await batchWith(["a.jpg", "b.jpg"], settings({ visibility: "restricted", clientIds: [clientId], keywords: ["x"] }));
    expect(await getBatchSettings(per, batchId)).toEqual({
      batchId,
      ownerId: ida.userId,
      version: 1,
      settings: settings({ visibility: "restricted", clientIds: [clientId], keywords: ["x"] }),
      clients: [{ id: clientId, name: "Batch Settings Client AS" }],
      draftCount: 2,
    });
    expect(await getBatchSettings(ida, crypto.randomUUID())).toBeNull();
  });
});

describe("saveBatchSettings", () => {
  it("saves the settings for files added later and bumps the version; existing images keep theirs", async () => {
    const clientId = await createTestClient();
    const { batchId, ids } = await batchWith(["a.jpg"]);
    const next = settings({ visibility: "restricted", clientIds: [clientId], priceTier: "paid", aiEnabled: false, keywords: ["y"] });
    expect(await saveBatchSettings(ida, batchId, { version: 1, settings: next })).toEqual({ version: 2 });
    expect(await batchRow(batchId)).toMatchObject({ visibility: "restricted", priceTier: "paid", aiEnabled: false, sharedKeywords: ["y"] });
    expect(await db.select().from(batchClients).where(eq(batchClients.batchId, batchId))).toEqual([{ batchId, clientId }]);
    expect(await imageRow(ids[0])).toMatchObject({ visibility: "internal", priceTier: "free", aiEnabled: true, version: 1 });

    const { images: later } = await createUploadRows(db, ida, { batchId, filenames: ["c.jpg"] });
    expect(await imageRow(later[0].id)).toMatchObject({ visibility: "restricted", priceTier: "paid", aiEnabled: false });
    expect(await clientsOf(later[0].id)).toEqual([clientId]);
    expect(await keywordsOf(later[0].id)).toEqual([{ keyword: "y", source: "shared" }]);
  });

  it("edit with no drafts: a batch of only published images saves for later files", async () => {
    const { batchId, ids } = await batchWith(["a.jpg"]);
    await db.update(images).set({ status: "published", processingState: "ready" }).where(eq(images.id, ids[0]));
    expect((await getBatchSettings(ida, batchId))?.draftCount).toBe(0);
    await saveBatchSettings(ida, batchId, { version: 1, settings: settings({ priceTier: "paid" }) });
    expect(await batchRow(batchId)).toMatchObject({ priceTier: "paid", version: 2 });
    expect(await imageRow(ids[0])).toMatchObject({ priceTier: "free", version: 1 });
  });

  it("stale edit: a changed version writes nothing and says the change was not saved", async () => {
    const { batchId } = await batchWith(["a.jpg"]);
    await saveBatchSettings(ida, batchId, { version: 1, settings: settings({ priceTier: "paid" }) });
    const error = await errorOf(saveBatchSettings(ida, batchId, { version: 1, settings: settings({ visibility: "public" }) }));
    expect(error).toBeInstanceOf(Conflict);
    expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    expect(messages.errors.saveFailed).toBe("Your change was not saved. Try again.");
    expect(await batchRow(batchId)).toMatchObject({ visibility: "internal", priceTier: "paid", version: 2 });
  });

  it("not the owner: another staff user's save is Forbidden and writes nothing", async () => {
    const { batchId } = await batchWith(["a.jpg"]);
    await expect(saveBatchSettings(per, batchId, { version: 1, settings: settings({ priceTier: "paid" }) })).rejects.toThrow(Forbidden);
    await expect(applyBatchSettings(per, batchId, { version: 1, settings: settings({ priceTier: "paid" }) })).rejects.toThrow(Forbidden);
    expect(await batchRow(batchId)).toMatchObject({ priceTier: "free", version: 1 });
  });

  it("inactive client: a client deactivated before the save writes nothing", async () => {
    const clientId = await createTestClient();
    const { batchId, ids } = await batchWith(["a.jpg"]);
    await setClientStatus(db, ida, clientId, "inactive");
    const next = settings({ visibility: "restricted", clientIds: [clientId], priceTier: "paid" });
    for (const save of [saveBatchSettings, applyBatchSettings]) {
      const error = await errorOf(save(ida, batchId, { version: 1, settings: next }));
      expect(error).toBeInstanceOf(Validation);
      expect((error as Validation).messageKey).toBe(INACTIVE_CLIENT);
    }
    expect(await batchRow(batchId)).toMatchObject({ visibility: "internal", priceTier: "free", version: 1 });
    expect(await imageRow(ids[0])).toMatchObject({ priceTier: "free", version: 1 });
  });
});

describe("a client deactivated after the batch was saved", () => {
  it("leaves the summary's list, and a price-only save then succeeds", async () => {
    const [kept, gone] = [await createTestClient("Kept AS"), await createTestClient("Gone AS")];
    const { batchId } = await batchWith(["a.jpg"], settings({ visibility: "restricted", clientIds: [kept, gone] }));
    await setClientStatus(db, ida, gone, "inactive");
    const stored = await getBatchSettings(ida, batchId);
    expect(stored?.clients).toEqual([{ id: kept, name: "Kept AS" }]);
    expect(stored?.settings.clientIds).toEqual([kept]);
    await saveBatchSettings(ida, batchId, { version: 1, settings: { ...stored!.settings, priceTier: "paid" } });
    expect(await batchRow(batchId)).toMatchObject({ priceTier: "paid", version: 2 });
    expect(await db.select().from(batchClients).where(eq(batchClients.batchId, batchId))).toEqual([{ batchId, clientId: kept }]);
  });
});

describe("applyBatchSettings", () => {
  it("overwrites visibility, clients, price and shared keywords on drafts only; staff keywords stay; published images are unchanged", async () => {
    const [clientA, clientB] = [await createTestClient("Apply A AS"), await createTestClient("Apply B AS")];
    const { batchId, ids } = await batchWith(
      ["a.jpg", "b.jpg"],
      settings({ visibility: "restricted", clientIds: [clientA], keywords: ["x"] }),
    );
    const [draft, published] = ids;
    await db.insert(imageKeywords).values({ imageId: draft, keyword: "harbour", source: "staff" });
    await db.update(images).set({ status: "published", processingState: "ready" }).where(eq(images.id, published));

    const next = settings({ visibility: "restricted", clientIds: [clientB], priceTier: "paid", aiEnabled: false, placeNamesToAi: false, keywords: ["y"] });
    expect(await applyBatchSettings(ida, batchId, { version: 1, settings: next })).toEqual({ version: 2, applied: 1 });

    expect(await imageRow(draft)).toMatchObject({ visibility: "restricted", priceTier: "paid", version: 2, aiEnabled: true, placeNamesToAi: true });
    expect(await clientsOf(draft)).toEqual([clientB]);
    expect(await keywordsOf(draft)).toEqual([
      { keyword: "harbour", source: "staff" },
      { keyword: "y", source: "shared" },
    ]);

    expect(await imageRow(published)).toMatchObject({ visibility: "restricted", priceTier: "free", version: 1 });
    expect(await clientsOf(published)).toEqual([clientA]);
    expect(await keywordsOf(published)).toEqual([{ keyword: "x", source: "shared" }]);
    expect(await batchRow(batchId)).toMatchObject({ priceTier: "paid", aiEnabled: false, placeNamesToAi: false, sharedKeywords: ["y"] });
  });

  it("overwrites drafts in any processing state, clears the list when leaving Restricted and marks a public image visible", async () => {
    const clientId = await createTestClient();
    const { batchId, ids } = await batchWith(["a.jpg", "b.jpg"], settings({ visibility: "restricted", clientIds: [clientId] }));
    await db.update(images).set({ processingState: "failed" }).where(eq(images.id, ids[1]));
    await applyBatchSettings(ida, batchId, { version: 1, settings: settings({ visibility: "public" }) });
    for (const id of ids) {
      const row = await imageRow(id);
      expect(row).toMatchObject({ visibility: "public", version: 2 });
      expect(row.visibleToAllSince).toBeInstanceOf(Date);
      expect(await clientsOf(id)).toEqual([]);
    }
  });

  it("skips a new shared keyword that a draft already has from another source", async () => {
    const { batchId, ids } = await batchWith(["a.jpg"]);
    await db.insert(imageKeywords).values({ imageId: ids[0], keyword: "oslo", source: "embedded" });
    await applyBatchSettings(ida, batchId, { version: 1, settings: settings({ keywords: ["Oslo"] }) });
    expect(await keywordsOf(ids[0])).toEqual([{ keyword: "oslo", source: "embedded" }]);
  });

  it("stale edit: writes nothing to the batch or its drafts", async () => {
    const { batchId, ids } = await batchWith(["a.jpg"]);
    const error = await errorOf(applyBatchSettings(ida, batchId, { version: 7, settings: settings({ priceTier: "paid" }) }));
    expect(error).toBeInstanceOf(Conflict);
    expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    expect(await imageRow(ids[0])).toMatchObject({ priceTier: "free", version: 1 });
  });
});
