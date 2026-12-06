import { eq, inArray, like } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { batches, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { createLibraryImage, imageRow } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import type { BatchSettings } from "@/modules/images";
import { publishUploadAction, retryFailedAction, saveBatchSettingsAction, startUpload, updateDraftFieldAction } from "./actions";

// The request the guard sees, as in images-routes.test.ts.
const request = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
vi.mock("next/cache", () => cache);

const db = getDb();
let ida: Actor;
let idaToken: string;

beforeAll(async () => {
  const session = await loginAs(fixtureUsers.ida);
  ida = session.actor;
  idaToken = session.token;
  request.cookies.set(SESSION_COOKIE, session.token);
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function rowsNamed(...names: string[]) {
  return db.select({ filename: images.filename }).from(images).where(inArray(images.filename, names));
}

describe("startUpload", () => {
  it("stores a file name with its control characters stripped", async () => {
    const name = unique("harbour");
    const result = await startUpload({ filenames: [`${name}\u0007\u0000.jpg`] });
    expect(result).toMatchObject({ ok: true, images: [{ filename: `${name}.jpg` }] });
    expect(await rowsNamed(`${name}.jpg`)).toHaveLength(1);
  });

  it.each([
    ["a name that is empty once stripped", () => ({ names: [""], input: { filenames: ["\u0007\u0000"] } })],
    ["a 256-character name", () => {
      const name = unique("long").padEnd(256, "x");
      return { names: [name], input: { filenames: [name] } };
    }],
    ["no names", () => ({ names: [], input: { filenames: [] } })],
    ["a non-UUID batch id", () => {
      const name = unique("batch");
      return { names: [name], input: { batchId: "not-a-uuid", filenames: [name] } };
    }],
  ])("refuses %s with errors.validation and creates no rows", async (_name, make) => {
    const { names, input } = make();
    expect(await startUpload(input)).toEqual({ ok: false, error: "errors.validation" });
    if (names.length > 0) expect(await rowsNamed(...names)).toEqual([]);
  });

  it("refuses 501 names with errors.validation and creates no rows", async () => {
    const prefix = unique("many");
    const filenames = Array.from({ length: 501 }, (_, i) => `${prefix}-${i}.jpg`);
    expect(await startUpload({ filenames })).toEqual({ ok: false, error: "errors.validation" });
    expect(await db.select().from(images).where(like(images.filename, `${prefix}-%`))).toEqual([]);
  });
});

const DEFAULTS: BatchSettings = { visibility: "internal", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi: true, keywords: [] };

describe("startUpload with batch settings (Story 3.7)", () => {
  it("creates the new batch with the settings and copies them onto its images", async () => {
    const name = `${unique("settings")}.jpg`;
    const result = await startUpload({ filenames: [name], settings: { ...DEFAULTS, priceTier: "paid", aiEnabled: false, keywords: ["autumn"] } });
    if (!result.ok) throw new Error(result.error);
    const [batch] = await db.select().from(batches).where(eq(batches.id, result.batchId));
    expect(batch).toMatchObject({ priceTier: "paid", aiEnabled: false, sharedKeywords: ["autumn"] });
    expect(await imageRow(result.images[0].id)).toMatchObject({ priceTier: "paid", aiEnabled: false });
  });

  it("refuses malformed settings with errors.validation", async () => {
    const input = { filenames: [`${unique("bad")}.jpg`], settings: { ...DEFAULTS, visibility: "everyone" } };
    expect(await startUpload(input as never)).toEqual({ ok: false, error: "errors.validation" });
  });
});

describe("saveBatchSettingsAction", () => {
  async function newBatch() {
    const result = await startUpload({ filenames: [`${unique("edit")}.jpg`] });
    if (!result.ok) throw new Error(result.error);
    return { batchId: result.batchId, imageId: result.images[0].id };
  }

  it("saves for later files without apply, and overwrites the drafts with apply; both refresh Upload", async () => {
    const { batchId, imageId } = await newBatch();
    cache.revalidatePath.mockClear();
    expect(await saveBatchSettingsAction({ batchId, version: 1, settings: { ...DEFAULTS, priceTier: "paid" }, apply: false })).toEqual({
      ok: true,
      version: 2,
    });
    expect(await imageRow(imageId)).toMatchObject({ priceTier: "free" });
    expect(await saveBatchSettingsAction({ batchId, version: 2, settings: { ...DEFAULTS, priceTier: "paid" }, apply: true })).toEqual({
      ok: true,
      version: 3,
    });
    expect(await imageRow(imageId)).toMatchObject({ priceTier: "paid" });
    expect(cache.revalidatePath).toHaveBeenCalledTimes(2);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/upload");
  });

  it("returns the failed-save message for a stale version, and errors.validation for a malformed input", async () => {
    const { batchId } = await newBatch();
    cache.revalidatePath.mockClear();
    expect(await saveBatchSettingsAction({ batchId, version: 5, settings: DEFAULTS, apply: true })).toEqual({ ok: false, error: "errors.saveFailed" });
    // Refreshed, so the editor gets the current version for the next Save.
    expect(cache.revalidatePath).toHaveBeenCalledWith("/upload");
    cache.revalidatePath.mockClear();
    expect(await saveBatchSettingsAction({ batchId: "nope", version: 1, settings: DEFAULTS, apply: false })).toEqual({
      ok: false,
      error: "errors.validation",
    });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("publishUploadAction", () => {
  it("publishes a ready draft, and publishing it again changes nothing", async () => {
    const imageId = await createLibraryImage(ida);
    expect(await publishUploadAction({ imageId })).toEqual({});
    const published = await imageRow(imageId);
    expect(published.status).toBe("published");
    expect(await publishUploadAction({ imageId })).toEqual({});
    expect(await imageRow(imageId)).toMatchObject({ status: "published", publishedAt: published.publishedAt, version: published.version });
  });

  it("publishes a failed draft, whose metadata may be missing (FR-19a)", async () => {
    const imageId = await createLibraryImage(ida, { processingState: "failed", altText: null, keywords: [] });
    expect(await publishUploadAction({ imageId })).toEqual({});
    expect((await imageRow(imageId)).status).toBe("published");
  });

  // `queued` takes the same path; it is left out because failInterruptedGenerations, run by other test
  // files in parallel, turns every queued image into failed.
  it.each(["generating"] as const)("refuses a draft that is still %s with the reason", async (processingState) => {
    const imageId = await createLibraryImage(ida, { processingState });
    expect(await publishUploadAction({ imageId })).toEqual({ error: "errors.publishNotReady" });
    expect((await imageRow(imageId)).status).toBe("draft");
  });

  it("refuses a non-UUID id with errors.validation", async () => {
    expect(await publishUploadAction({ imageId: "nope" })).toEqual({ error: "errors.validation" });
  });
});

describe("retryFailedAction (Story 3.9)", () => {
  // A failed draft that has no stored file: the retry runs, and generation fails it again as unavailable.
  async function failedDraft() {
    return createLibraryImage(ida, { processingState: "failed" });
  }

  it("retries a failed image and refreshes Upload", async () => {
    const imageId = await failedDraft();
    const { version } = await imageRow(imageId);
    cache.revalidatePath.mockClear();
    expect(await retryFailedAction({ imageId })).toEqual({});
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", failureReason: "unavailable", version: version + 1 });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/upload");
  });

  it("retries a batch by its id, and refreshes Upload when none is left", async () => {
    const imageId = await failedDraft();
    const { batchId } = await imageRow(imageId);
    expect(await retryFailedAction({ batchId })).toEqual({});
    await db.update(images).set({ processingState: "ready" }).where(eq(images.id, imageId));
    cache.revalidatePath.mockClear();
    expect(await retryFailedAction({ batchId })).toEqual({});
    expect(cache.revalidatePath).toHaveBeenCalledWith("/upload");
  });

  it("refuses an image that is not a failed draft with the conflict message, changing nothing, and refreshes Upload", async () => {
    const imageId = await createLibraryImage(ida);
    const before = await imageRow(imageId);
    cache.revalidatePath.mockClear();
    expect(await retryFailedAction({ imageId })).toEqual({ error: "errors.conflict" });
    expect(await imageRow(imageId)).toEqual(before);
    // Refreshed, so the rows show the image's current state.
    expect(cache.revalidatePath).toHaveBeenCalledWith("/upload");
  });

  it.each([{ imageId: "nope" }, { batchId: "nope" }, {}, { imageId: "nope", batchId: crypto.randomUUID() }])(
    "refuses %j with errors.validation",
    async (input) => {
      cache.revalidatePath.mockClear();
      expect(await retryFailedAction(input as never)).toEqual({ error: "errors.validation" });
      expect(cache.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("is refused to a contact, and writes nothing", async () => {
    const imageId = await failedDraft();
    const before = await imageRow(imageId);
    const contact = await loginAs(fixtureUsers.jonas);
    request.cookies.set(SESSION_COOKIE, contact.token);
    try {
      await expect(retryFailedAction({ imageId })).rejects.toThrow("forbidden");
    } finally {
      request.cookies.set(SESSION_COOKIE, idaToken);
    }
    expect(await imageRow(imageId)).toEqual(before);
  });
});

describe("updateDraftFieldAction", () => {
  it("saves a field with source staff and returns the new version", async () => {
    const imageId = await createLibraryImage(ida);
    const { version } = await imageRow(imageId);
    expect(await updateDraftFieldAction({ imageId, version, field: { name: "title", value: "Boats at dawn" } })).toEqual({
      ok: true,
      version: version + 1,
    });
    expect(await imageRow(imageId)).toMatchObject({ title: "Boats at dawn", titleSource: "staff" });
  });

  it("returns a refused value as message keys per field, and saves nothing", async () => {
    const imageId = await createLibraryImage(ida);
    const before = await imageRow(imageId);
    expect(await updateDraftFieldAction({ imageId, version: before.version, field: { name: "altText", value: "a".repeat(251) } })).toEqual({
      ok: false,
      fieldErrors: { altText: "errors.altTextTooLong" },
    });
    expect(
      await updateDraftFieldAction({ imageId, version: before.version, field: { name: "position", latitude: "45", longitude: "" } }),
    ).toEqual({ ok: false, fieldErrors: { position: "errors.positionPair" } });
    expect(await imageRow(imageId)).toEqual(before);
  });

  it("returns the failed-save message for a stale version or a published image", async () => {
    const imageId = await createLibraryImage(ida);
    const { version } = await imageRow(imageId);
    await updateDraftFieldAction({ imageId, version, field: { name: "title", value: "First" } });
    expect(await updateDraftFieldAction({ imageId, version, field: { name: "title", value: "Second" } })).toEqual({
      ok: false,
      error: "errors.saveFailed",
    });
    const published = await createLibraryImage(ida, { status: "published", publishedAt: new Date() });
    const current = (await imageRow(published)).version;
    expect(await updateDraftFieldAction({ imageId: published, version: current, field: { name: "title", value: "Late" } })).toEqual({
      ok: false,
      error: "errors.saveFailed",
    });
  });

  it("refuses a malformed input with errors.validation", async () => {
    const imageId = await createLibraryImage(ida);
    expect(await updateDraftFieldAction({ imageId: "nope", version: 1, field: { name: "title", value: "x" } })).toEqual({
      ok: false,
      error: "errors.validation",
    });
    expect(await updateDraftFieldAction({ imageId, version: 1, field: { name: "removeKeyword", keywordId: "nope" } })).toEqual({
      ok: false,
      error: "errors.validation",
    });
  });
});
