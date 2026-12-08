import { createHash } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { eq, inArray, sql } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import { getDb } from "@/db/client";
import { batches, fileVersions, imageClients, imageKeywords, images, metadataGenerations } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { setClientStatus } from "@/modules/accounts";
import { mockReceivedInputs } from "@/modules/ai";
import { PLACEHOLDER_OUTPUT } from "@/modules/ai/providers/mock";
import type { Actor } from "@/modules/auth";
import { Conflict, Forbidden, Validation } from "@/modules/shared/errors";
import { createTestClient } from "@/test/factories";
import { chunksOf, listFiles, makeJpeg, makePng, useTempFileStore, withPngSize, withTags } from "@/test/images";
import { loginAs } from "@/test/login-as";
import {
  completeUpload,
  createUploadRows,
  getDerivedFile,
  listBatches,
  listBatchUploads,
  STALE_UPLOAD_MS,
  sweepStaleUploads,
  UploadRejected,
  type UploadRejectionReason,
} from "./uploads";
import type { BatchSettings } from "./batch-settings";

// Plants a location hit in a derived file on demand (AD-17), without touching the real check otherwise.
const plant = vi.hoisted(() => ({ locationHit: false }));
vi.mock("@/modules/media/location-check", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/modules/media/location-check")>();
  return {
    ...original,
    findLocationTags: async (file: string) => (plant.locationHit ? ["GPS:GPSLatitude"] : original.findLocationTags(file)),
  };
});

const db = getDb();
let storeDir: string;
let ida: Actor;
let per: Actor;
let jonas: Actor;

beforeAll(async () => {
  storeDir = await useTempFileStore();
  ida = (await loginAs(fixtureUsers.ida)).actor;
  per = (await loginAs(fixtureUsers.per)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
});
beforeEach(() => {
  plant.locationHit = false;
});
afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
});

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function oneRow(actor = ida, filename = "harbour.jpg") {
  const { batchId, images: rows } = await createUploadRows(db, actor, { filenames: [filename] });
  return { batchId, imageId: rows[0].id };
}

async function imageRow(imageId: string) {
  const [row] = await db.select().from(images).where(eq(images.id, imageId));
  return row;
}

async function tmpFiles(): Promise<string[]> {
  return (await listFiles(storeDir)).filter((file) => file.startsWith("tmp"));
}

async function rejectedWith(promise: Promise<unknown>): Promise<UploadRejected> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UploadRejected);
  return error as UploadRejected;
}

async function rejectionOf(promise: Promise<unknown>): Promise<UploadRejectionReason> {
  return (await rejectedWith(promise)).reason;
}

describe("createUploadRows", () => {
  it("creates a batch owned by the actor and one uploading draft per file, with the batch defaults copied", async () => {
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames: ["a.jpg", "b.png"] });
    expect(rows.map((row) => row.filename)).toEqual(["a.jpg", "b.png"]);
    const [batch] = await db.select().from(batches).where(eq(batches.id, batchId));
    expect(batch).toMatchObject({ ownerId: ida.userId, visibility: "internal", priceTier: "free" });
    for (const { id } of rows) {
      expect(await imageRow(id)).toMatchObject({
        batchId,
        uploadedBy: ida.userId,
        status: "draft",
        processingState: "uploading",
        visibility: "internal",
        priceTier: "free",
      });
    }
  });

  it("adds rows to the actor's own batch, copying that batch's current defaults", async () => {
    const { batchId } = await oneRow();
    await db.update(batches).set({ visibility: "public", priceTier: "paid" }).where(eq(batches.id, batchId));
    const { images: rows } = await createUploadRows(db, ida, { batchId, filenames: ["c.jpg"] });
    expect(await imageRow(rows[0].id)).toMatchObject({ batchId, visibility: "public", priceTier: "paid" });
  });

  it("refuses a contact, and another staff user's batch", async () => {
    await expect(createUploadRows(db, jonas, { filenames: ["a.jpg"] })).rejects.toThrow(Forbidden);
    const { batchId } = await oneRow(ida);
    await expect(createUploadRows(db, per, { batchId, filenames: ["a.jpg"] })).rejects.toThrow(Forbidden);
  });
});

// Story 3.7: the batch settings are copied onto each image as its row is created (AD-9).
describe("createUploadRows with batch settings", () => {
  const defaults: BatchSettings = { visibility: "internal", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi: true, keywords: [] };

  async function clientsOf(imageId: string) {
    return (await db.select({ clientId: imageClients.clientId }).from(imageClients).where(eq(imageClients.imageId, imageId))).map((r) => r.clientId);
  }

  async function keywordsOf(imageId: string) {
    return db
      .select({ keyword: imageKeywords.keyword, source: imageKeywords.source })
      .from(imageKeywords)
      .where(eq(imageKeywords.imageId, imageId))
      .orderBy(imageKeywords.keyword);
  }

  it("defaults: an untouched form gives internal, free, AI and place names on, and no shared rows", async () => {
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames: ["a.jpg", "b.jpg"], settings: { ...defaults } });
    expect(await db.select().from(batches).where(eq(batches.id, batchId))).toEqual([
      expect.objectContaining({ aiEnabled: true, placeNamesToAi: true, sharedKeywords: [] }),
    ]);
    for (const { id } of rows) {
      expect(await imageRow(id)).toMatchObject({ visibility: "internal", priceTier: "free", aiEnabled: true, placeNamesToAi: true });
      expect(await keywordsOf(id)).toEqual([]);
      expect(await clientsOf(id)).toEqual([]);
    }
  });

  it("settings copied: Restricted to A, Paid and two keywords reach every image", async () => {
    const clientA = await createTestClient("Copied A AS");
    const { images: rows } = await createUploadRows(db, ida, {
      filenames: ["a.jpg", "b.jpg"],
      settings: { ...defaults, visibility: "restricted", clientIds: [clientA], priceTier: "paid", keywords: ["fjordkaffe", "Autumn"] },
    });
    for (const { id } of rows) {
      expect(await imageRow(id)).toMatchObject({ visibility: "restricted", priceTier: "paid" });
      expect(await clientsOf(id)).toEqual([clientA]);
      expect(await keywordsOf(id)).toEqual([
        { keyword: "Autumn", source: "shared" },
        { keyword: "fjordkaffe", source: "shared" },
      ]);
    }
  });

  it("ignores settings when adding to an existing batch, and skips a client made inactive since", async () => {
    const clientA = await createTestClient();
    const { batchId } = await createUploadRows(db, ida, {
      filenames: ["a.jpg"],
      settings: { ...defaults, visibility: "restricted", clientIds: [clientA] },
    });
    await setClientStatus(db, ida, clientA, "inactive");
    const { images: rows } = await createUploadRows(db, ida, { batchId, filenames: ["b.jpg"], settings: { ...defaults, priceTier: "paid" } });
    expect(await imageRow(rows[0].id)).toMatchObject({ visibility: "restricted", priceTier: "free" });
    expect(await clientsOf(rows[0].id)).toEqual([]);
  });

  it("refuses an inactive client and a blank keyword, creating nothing", async () => {
    const clientId = await createTestClient();
    await setClientStatus(db, ida, clientId, "inactive");
    const name = `inactive-${crypto.randomUUID()}.jpg`;
    await expect(
      createUploadRows(db, ida, { filenames: [name], settings: { ...defaults, visibility: "restricted", clientIds: [clientId] } }),
    ).rejects.toThrow(Validation);
    await expect(createUploadRows(db, ida, { filenames: [name], settings: { ...defaults, keywords: [" "] } })).rejects.toThrow(Validation);
    expect(await db.select().from(images).where(eq(images.filename, name))).toEqual([]);
  });

  it("manual metadata: the upload ends ready with its embedded title and no AI call", async () => {
    const before = mockReceivedInputs().length;
    const { images: rows } = await createUploadRows(db, ida, { filenames: ["manual.png"], settings: { ...defaults, aiEnabled: false } });
    const bytes = await withTags(await makePng(), "png", { "XMP-dc:Title": "Embedded harbour" });
    expect(await completeUpload(ida, rows[0].id, chunksOf(bytes), bytes.length)).toMatchObject({ processingState: "ready", title: "Embedded harbour" });
    expect(await imageRow(rows[0].id)).toMatchObject({ processingState: "ready", title: "Embedded harbour", titleSource: "embedded", aiEnabled: false });
    expect(await db.select().from(metadataGenerations).where(eq(metadataGenerations.imageId, rows[0].id))).toEqual([]);
    expect(mockReceivedInputs()).toHaveLength(before);
  });

  it("a shared keyword equal to an embedded one stays a single shared row", async () => {
    const { images: rows } = await createUploadRows(db, ida, { filenames: ["oslo.png"], settings: { ...defaults, aiEnabled: false, keywords: ["Oslo"] } });
    const bytes = await withTags(await makePng(), "png", { "XMP-dc:Subject": ["oslo", "Fjord"] });
    await completeUpload(ida, rows[0].id, chunksOf(bytes), bytes.length);
    expect(await keywordsOf(rows[0].id)).toEqual([
      { keyword: "Fjord", source: "embedded" },
      { keyword: "Oslo", source: "shared" },
    ]);
  });
});

describe("completeUpload", () => {
  it("stores a draft with its embedded metadata, file version and files, then generates its AI metadata (NFR-10)", async () => {
    const bytes = await withTags(await makeJpeg({ width: 1200, height: 900 }), "jpg", {
      "XMP-dc:Title": "Harbour",
      "XMP-dc:Subject": ["Boat", "Sea"],
      DateTimeOriginal: "2024:06:01 05:12:30",
      Make: "Canon",
      GPSLatitude: 63.4305,
      GPSLongitude: 10.3951,
    });
    const { imageId } = await oneRow();
    const result = await completeUpload(ida, imageId, chunksOf(bytes), bytes.length);
    expect(result).toEqual({
      processingState: "ready",
      title: PLACEHOLDER_OUTPUT.title,
      thumbnailUrl: `/api/images/${imageId}/thumbnail`,
      failureReason: null,
    });

    // The AI text replaces the embedded title and keywords (generation.test.ts covers the details);
    // the embedded facts stay.
    expect(await imageRow(imageId)).toMatchObject({
      status: "draft",
      processingState: "ready",
      visibility: "internal",
      priceTier: "free",
      title: PLACEHOLDER_OUTPUT.title,
      titleSource: "ai",
      dateTaken: "2024-06-01 05:12:30",
      cameraMake: "Canon",
      latitude: 63.4305,
      longitude: 10.3951,
    });
    const keywords = await db.select().from(imageKeywords).where(eq(imageKeywords.imageId, imageId));
    expect(keywords.every((k) => k.source === "ai")).toBe(true);

    const [version] = await db.select().from(fileVersions).where(eq(fileVersions.imageId, imageId));
    expect(version).toMatchObject({ hash: sha256(bytes), mediaType: "image/jpeg", byteSize: bytes.length, width: 1200, height: 900 });
    // The stored original is the uploaded file, byte for byte, under a key that never uses its name.
    expect(sha256(await readFile(path.join(storeDir, "originals", version.id)))).toBe(sha256(bytes));
    expect(await listFiles(storeDir)).toEqual(
      expect.arrayContaining([`originals/${version.id}`, `derived/${version.id}/thumbnail`, `derived/${version.id}/preview`]),
    );
    expect((await listFiles(storeDir)).some((file) => file.includes("harbour"))).toBe(false);
    expect(await tmpFiles()).toEqual([]);
  });

  it("stores a PNG without metadata, and a failed generation leaves its fields empty", async () => {
    const bytes = await makePng();
    const { imageId } = await oneRow(ida, "fail-plain.png");
    expect(await completeUpload(ida, imageId, chunksOf(bytes), bytes.length)).toMatchObject({
      processingState: "failed",
      title: null,
      failureReason: "unavailable",
    });
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", title: null, titleSource: null, cameraMake: null });
  });

  it.each([
    ["notImage", () => Buffer.from("notes.txt saved as x.jpg")],
    ["damaged", () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("garbage ".repeat(200))])],
    ["tooManyPixels", async () => withPngSize(await makePng(), 20_000, 20_000)],
  ] as const)("rejects a %s file and deletes its row and files", async (reason, bytes) => {
    const { imageId } = await oneRow(ida, "x.jpg");
    expect(await rejectionOf(completeUpload(ida, imageId, chunksOf(await bytes()), null))).toBe(reason);
    expect(await imageRow(imageId)).toBeUndefined();
    expect(await tmpFiles()).toEqual([]);
  });

  it("rejects a Content-Length over 50 MB before reading the body", async () => {
    const { imageId } = await oneRow();
    const body = {
      [Symbol.asyncIterator]() {
        throw new Error("the body must not be read");
      },
    };
    expect(await rejectionOf(completeUpload(ida, imageId, body, 51 * 1024 * 1024))).toBe("tooLarge");
    expect(await imageRow(imageId)).toBeUndefined();
  });

  it("rejects a byte-identical file through the unique hash index, deleting the row and its files", async () => {
    const bytes = await makeJpeg();
    const first = await oneRow();
    await completeUpload(ida, first.imageId, chunksOf(bytes), bytes.length);
    const filesBefore = await listFiles(storeDir);

    const second = await oneRow();
    const rejected = await rejectedWith(completeUpload(ida, second.imageId, chunksOf(bytes), bytes.length));
    expect(rejected.reason).toBe("duplicate");
    // The stored twin comes with the rejection, for the Upload page's link and card (Story 3.2).
    expect(rejected.existing).toEqual({
      id: first.imageId,
      title: PLACEHOLDER_OUTPUT.title,
      alt: PLACEHOLDER_OUTPUT.altText,
      status: "draft",
      visibility: "internal",
      priceTier: "free",
    });
    expect(await imageRow(second.imageId)).toBeUndefined();
    expect(await imageRow(first.imageId)).toMatchObject({ processingState: "ready" });
    expect(await listFiles(storeDir)).toEqual(filesBefore);
  });

  it("rejects a duplicate of an archived image, returning the archived image", async () => {
    const bytes = await makePng();
    const first = await oneRow(ida, "archived.png");
    await completeUpload(ida, first.imageId, chunksOf(bytes), bytes.length);
    await db
      .update(images)
      .set({ status: "archived", visibility: "public", priceTier: "paid" })
      .where(eq(images.id, first.imageId));

    const second = await oneRow(per, "again.png");
    const rejected = await rejectedWith(completeUpload(per, second.imageId, chunksOf(bytes), bytes.length));
    expect(rejected.reason).toBe("duplicate");
    expect(rejected.existing).toMatchObject({ id: first.imageId, status: "archived", visibility: "public", priceTier: "paid" });
  });

  it("gives the duplicate's twin its title as alt when it has no alt text, else Untitled image (NFR-5a)", async () => {
    const bytes = await makePng();
    const first = await oneRow(ida, "twin.png");
    await completeUpload(ida, first.imageId, chunksOf(bytes), bytes.length);
    const duplicateOf = async () => (await rejectedWith(completeUpload(ida, (await oneRow(ida, "copy.png")).imageId, chunksOf(bytes), bytes.length))).existing;

    await db.update(images).set({ title: "Harbour at dusk", altText: null }).where(eq(images.id, first.imageId));
    expect(await duplicateOf()).toMatchObject({ id: first.imageId, alt: "Harbour at dusk" });
    await db.update(images).set({ title: "  ", altText: " " }).where(eq(images.id, first.imageId));
    expect(await duplicateOf()).toMatchObject({ id: first.imageId, alt: "Untitled image" });
  });

  it("stores and generates exactly one of two identical files uploaded at the same time in one batch", async () => {
    const bytes = await makeJpeg();
    const { images: rows } = await createUploadRows(db, ida, { filenames: ["a.jpg", "b.jpg"] });
    const results = await Promise.allSettled(rows.map(({ id }) => completeUpload(ida, id, chunksOf(bytes), bytes.length)));
    const stored = rows.filter((_, i) => results[i].status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(stored).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = (rejected[0] as PromiseRejectedResult).reason as unknown;
    expect(error).toBeInstanceOf(UploadRejected);
    expect(error).toMatchObject({ reason: "duplicate", existing: { id: stored[0].id } });
    const ids = rows.map(({ id }) => id);
    expect(await db.select({ id: images.id }).from(images).where(inArray(images.id, ids))).toEqual([{ id: stored[0].id }]);
    expect(await db.select().from(fileVersions).where(inArray(fileVersions.imageId, ids))).toHaveLength(1);
    expect(await db.select().from(metadataGenerations).where(inArray(metadataGenerations.imageId, ids))).toHaveLength(1);
  });

  it("fails on a location hit in a derived file, deleting the row and files", async () => {
    plant.locationHit = true;
    const bytes = await makeJpeg();
    const { imageId } = await oneRow();
    expect(await rejectionOf(completeUpload(ida, imageId, chunksOf(bytes), bytes.length))).toBe("unsafePreview");
    expect(await imageRow(imageId)).toBeUndefined();
    expect(await tmpFiles()).toEqual([]);
  });

  it("cleans up when the upload breaks off mid-stream", async () => {
    const bytes = await makeJpeg({ width: 800, height: 600 });
    async function* aborted() {
      yield bytes.subarray(0, 1000);
      throw new Error("aborted");
    }
    const { imageId } = await oneRow();
    await expect(completeUpload(ida, imageId, aborted(), bytes.length)).rejects.toThrow("aborted");
    expect(await imageRow(imageId)).toBeUndefined();
    expect(await tmpFiles()).toEqual([]);
  });

  it("refuses a contact, and another staff user's row, without touching it", async () => {
    const bytes = await makeJpeg();
    const { imageId } = await oneRow(ida);
    await expect(completeUpload(jonas, imageId, chunksOf(bytes), bytes.length)).rejects.toThrow(Forbidden);
    await expect(completeUpload(per, imageId, chunksOf(bytes), bytes.length)).rejects.toThrow(Forbidden);
    expect(await imageRow(imageId)).toMatchObject({ processingState: "uploading" });
  });
});

describe("a second upload to a ready image", () => {
  it.each([
    ["a valid image", () => makeJpeg()],
    ["a non-image", async () => Buffer.from("not an image")],
  ])("with %s is a Conflict and changes nothing", async (_name, body) => {
    const bytes = await makePng();
    const { imageId } = await oneRow();
    await completeUpload(ida, imageId, chunksOf(bytes), bytes.length);
    const rowBefore = await imageRow(imageId);
    const filesBefore = await listFiles(storeDir);

    const second = await body();
    await expect(completeUpload(ida, imageId, chunksOf(second), second.length)).rejects.toThrow(Conflict);
    expect(await imageRow(imageId)).toEqual(rowBefore);
    const versions = await db.select().from(fileVersions).where(eq(fileVersions.imageId, imageId));
    expect(versions.map((v) => v.hash)).toEqual([sha256(bytes)]);
    expect(await listFiles(storeDir)).toEqual(filesBefore);
  });
});

describe("sweepStaleUploads", () => {
  it("deletes uploading rows untouched for more than an hour, and nothing else", async () => {
    const now = new Date();
    const stale = await oneRow();
    const recent = await oneRow();
    const done = await oneRow();
    const png = await makePng();
    await completeUpload(ida, done.imageId, chunksOf(png), png.length);
    const age = (ms: number) => sql`${now.toISOString()}::timestamptz - make_interval(secs => ${ms / 1000})`;
    await db.update(images).set({ updatedAt: age(STALE_UPLOAD_MS + 60_000) }).where(eq(images.id, stale.imageId));
    await db.update(images).set({ updatedAt: age(STALE_UPLOAD_MS - 60_000) }).where(eq(images.id, recent.imageId));
    await db.update(images).set({ updatedAt: age(STALE_UPLOAD_MS + 60_000) }).where(eq(images.id, done.imageId));

    // Not the count: instrumentation.test.ts may sweep the same stale row in parallel.
    await sweepStaleUploads(now);
    expect(await imageRow(stale.imageId)).toBeUndefined();
    expect(await imageRow(recent.imageId)).toMatchObject({ processingState: "uploading" });
    expect(await imageRow(done.imageId)).toMatchObject({ processingState: "ready" });
  });
});

describe("reads", () => {
  it("getDerivedFile streams the WebP thumbnail and preview to staff only", async () => {
    const bytes = await makeJpeg();
    const { imageId } = await oneRow();
    await completeUpload(ida, imageId, chunksOf(bytes), bytes.length);
    for (const kind of ["thumbnail", "preview"] as const) {
      const chunks: Buffer[] = [];
      for await (const chunk of await getDerivedFile(per, imageId, kind)) chunks.push(chunk as Buffer);
      expect(Buffer.concat(chunks).subarray(8, 12).toString()).toBe("WEBP");
      await expect(getDerivedFile(jonas, imageId, kind)).rejects.toThrow(Forbidden);
    }
  });

  it("listBatchUploads lists any staff user's batch in upload order, with its owner, and nothing for a missing batch", async () => {
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames: ["one.png", "two.png"] });
    const png = await makePng();
    await completeUpload(ida, rows[1].id, chunksOf(png), png.length);
    const [batch] = await db.select({ createdAt: batches.createdAt }).from(batches).where(eq(batches.id, batchId));
    const expected = {
      batchId,
      ownerId: ida.userId,
      ownerName: fixtureUsers.ida.name,
      createdAt: batch.createdAt,
      settings: {
        batchId,
        ownerId: ida.userId,
        version: 1,
        settings: { visibility: "internal", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi: true, keywords: [] },
        clients: [],
        draftCount: 2,
      },
      rows: [
        {
          id: rows[0].id,
          filename: "one.png",
          title: null,
          status: "draft",
          processingState: "uploading",
          failureReason: null,
          hasAltText: false,
          thumbnailUrl: null,
        },
        {
          id: rows[1].id,
          filename: "two.png",
          title: PLACEHOLDER_OUTPUT.title,
          status: "draft",
          processingState: "ready",
          failureReason: null,
          hasAltText: true,
          thumbnailUrl: `/api/images/${rows[1].id}/thumbnail`,
        },
      ],
    };
    expect(await listBatchUploads(ida, batchId)).toEqual(expected);
    // Drafts are visible to all staff, so another staff user opens the same batch (FR-8).
    expect(await listBatchUploads(per, batchId)).toEqual(expected);
    expect(await listBatchUploads(ida, "019ab0c0-0000-7000-8000-00000000dead")).toBeNull();
    await expect(listBatchUploads(jonas, batchId)).rejects.toThrow(Forbidden);
  });

  it("listBatchUploads gives a failed image its failure reason, so the reason survives a reload", async () => {
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames: ["fail-reload.png"] });
    const png = await makePng();
    await completeUpload(ida, rows[0].id, chunksOf(png), png.length);
    const listed = await listBatchUploads(ida, batchId);
    expect(listed?.rows).toMatchObject([{ id: rows[0].id, processingState: "failed", failureReason: "unavailable" }]);
  });

  it("listBatchUploads counts white-space-only alt text as missing, and shows a published image as published", async () => {
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames: ["blank.png", "done.png"] });
    await db.update(images).set({ processingState: "ready", altText: "   " }).where(eq(images.id, rows[0].id));
    await db
      .update(images)
      .set({ processingState: "ready", altText: "A boat.", status: "published" })
      .where(eq(images.id, rows[1].id));
    const listed = await listBatchUploads(per, batchId);
    expect(listed?.rows.map(({ status, processingState, hasAltText }) => ({ status, processingState, hasAltText }))).toEqual([
      { status: "draft", processingState: "ready", hasAltText: false },
      { status: "published", processingState: "ready", hasAltText: true },
    ]);
  });
});

describe("listBatches", () => {
  it("lists batches with images newest first, split into own and other staff's, with counts per state", async () => {
    const older = await createUploadRows(db, per, { filenames: ["p1.png", "p2.png", "p3.png"] });
    await db.update(images).set({ processingState: "ready", altText: "Alt." }).where(eq(images.id, older.images[0].id));
    await db.update(images).set({ processingState: "ready", altText: null }).where(eq(images.id, older.images[1].id));
    await db.update(images).set({ processingState: "ready", altText: "Alt." }).where(eq(images.id, older.images[2].id));
    const newer = await createUploadRows(db, ida, { filenames: ["i1.png"] });
    // A batch without images (its only file was rejected) is not listed.
    const empty = await createUploadRows(db, ida, { filenames: ["gone.png"] });
    await db.delete(images).where(eq(images.id, empty.images[0].id));

    const forIda = await listBatches(ida);
    const ownIds = forIda.own.map((b) => b.id);
    const otherIds = forIda.other.map((b) => b.id);
    expect(ownIds).toContain(newer.batchId);
    expect(ownIds).not.toContain(empty.batchId);
    expect(otherIds).toContain(older.batchId);
    expect(forIda.own.every((b) => b.ownerId === ida.userId)).toBe(true);
    expect(forIda.other.every((b) => b.ownerId !== ida.userId)).toBe(true);
    for (const list of [forIda.own, forIda.other]) {
      const times = list.map((b) => b.createdAt.getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));
    }

    const pers = forIda.other.find((b) => b.id === older.batchId)!;
    expect(pers).toMatchObject({ ownerId: per.userId, ownerName: fixtureUsers.per.name, fileCount: 3 });
    expect(pers.states).toHaveLength(2);
    expect(pers.states).toEqual(
      expect.arrayContaining([
        { status: "draft", processingState: "ready", hasAltText: true, count: 2 },
        { status: "draft", processingState: "ready", hasAltText: false, count: 1 },
      ]),
    );
    expect(forIda.own.find((b) => b.id === newer.batchId)).toMatchObject({
      fileCount: 1,
      states: [{ status: "draft", processingState: "uploading", hasAltText: false, count: 1 }],
    });

    // Per sees the same batches the other way round.
    const forPer = await listBatches(per);
    expect(forPer.own.map((b) => b.id)).toContain(older.batchId);
    expect(forPer.other.map((b) => b.id)).toContain(newer.batchId);
    await expect(listBatches(jonas)).rejects.toThrow(Forbidden);
  });
});

describe("NFR-7 rejection messages", () => {
  it("are word for word as specified, with the file name", () => {
    const rejected = messages.upload.rejected;
    expect(rejected).toEqual({
      notImage: "{name} was not uploaded: it is not a JPEG or PNG image.",
      tooLarge: "{name} was not uploaded: it is larger than 50 MB.",
      tooManyPixels: "{name} was not uploaded: it is larger than 100 megapixels.",
      damaged: "{name} was not uploaded: the file is damaged.",
      duplicate: "{name} is already in the library.",
      unsafePreview: "{name} was not uploaded: its preview could not be made safely. Try again.",
      connectionLost: "{name} was not uploaded: the connection was lost. Add the file again.",
    });
    const reasons: UploadRejectionReason[] = ["notImage", "tooLarge", "tooManyPixels", "damaged", "duplicate", "unsafePreview"];
    for (const reason of reasons) expect(new UploadRejected(reason).messageKey).toBe(`upload.rejected.${reason}`);
  });
});

describe("AI failure messages (FR-16a)", () => {
  it("say why, word for word, with one plain reason per failure category", () => {
    const { message, reason } = messages.upload.failure;
    const full = Object.fromEntries(Object.entries(reason).map(([category, text]) => [category, message.replace("{reason}", text)]));
    expect(full).toEqual({
      auth: "Metadata could not be generated: the AI service did not accept the API key. Fill in the fields yourself or try again.",
      rate_limit: "Metadata could not be generated: the AI service is busy right now. Fill in the fields yourself or try again.",
      timeout: "Metadata could not be generated: the AI service took too long to answer. Fill in the fields yourself or try again.",
      unavailable: "Metadata could not be generated: the AI service could not be reached. Fill in the fields yourself or try again.",
      refused: "Metadata could not be generated: the AI service declined to describe this image. Fill in the fields yourself or try again.",
      invalid_output:
        "Metadata could not be generated: the AI service gave an answer that could not be used. Fill in the fields yourself or try again.",
      interrupted: "Metadata could not be generated: the app restarted before it finished. Fill in the fields yourself or try again.",
    });
  });

  it("cover every stored failure reason", () => {
    const stored = images.failureReason.enumValues;
    expect(Object.keys(messages.upload.failure.reason).sort()).toEqual([...stored].sort());
  });
});
