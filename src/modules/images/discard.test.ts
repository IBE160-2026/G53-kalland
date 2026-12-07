import { rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { fileVersions, imageClients, imageKeywords, images, metadataGenerations } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { Conflict, Forbidden, NotFound, Validation } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import { createTestClient } from "@/test/factories";
import { chunksOf, listFiles, makeJpeg, useTempFileStore } from "@/test/images";
import { createLibraryImage, imageRow } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { archiveImage, completeUpload, createUploadRows, discardDraft, publishImage } from ".";

// Story 3.12 (FR-20, SC-12): discarding a draft that was never published, at the module seam.

// Makes deleting the stored files fail on demand, without touching the real delete otherwise.
const failDelete = vi.hoisted(() => ({ on: false }));
vi.mock("@/modules/media", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/modules/media")>();
  return {
    ...original,
    deleteStoredFiles: (...args: Parameters<typeof original.deleteStoredFiles>) =>
      failDelete.on ? Promise.reject(new Error("Planted delete failure")) : original.deleteStoredFiles(...args),
  };
});

const db = getDb();
let storeDir: string;
let ida: Actor;
let jonas: Actor;

beforeAll(async () => {
  storeDir = await useTempFileStore();
  ida = (await loginAs(fixtureUsers.ida)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
});
afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
});

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

// A real upload through the pipeline (mock AI): stored files, a file version, AI keywords and a generation record.
async function upload(bytes: Buffer, filename = `discard-${crypto.randomUUID()}.jpg`) {
  const { images: rows } = await createUploadRows(db, ida, { filenames: [filename] });
  await completeUpload(ida, rows[0].id, chunksOf(bytes), bytes.length);
  return rows[0].id;
}

async function rowsOf(imageId: string) {
  const [files, keywords, clients, runs] = await Promise.all([
    db.select().from(fileVersions).where(eq(fileVersions.imageId, imageId)),
    db.select().from(imageKeywords).where(eq(imageKeywords.imageId, imageId)),
    db.select().from(imageClients).where(eq(imageClients.imageId, imageId)),
    db.select().from(metadataGenerations).where(eq(metadataGenerations.imageId, imageId)),
  ]);
  return { files, keywords, clients, runs };
}

describe("discardDraft", () => {
  it("deletes a ready draft with its file versions, keywords, client list, generation records and stored files", async () => {
    const imageId = await upload(await makeJpeg());
    const clientId = await createTestClient("Discard Client AS");
    await db.insert(imageClients).values({ imageId, clientId });
    const before = await rowsOf(imageId);
    expect(before.files).toHaveLength(1);
    expect(before.keywords.length).toBeGreaterThan(0);
    expect(before.clients).toHaveLength(1);
    expect(before.runs.length).toBeGreaterThan(0);
    const fileVersionId = before.files[0].id;
    expect((await listFiles(storeDir)).filter((file) => file.includes(fileVersionId))).toHaveLength(3);

    await discardDraft(ida, imageId);

    expect(await imageRow(imageId)).toBeUndefined();
    expect(await rowsOf(imageId)).toEqual({ files: [], keywords: [], clients: [], runs: [] });
    expect((await listFiles(storeDir)).filter((file) => file.includes(fileVersionId))).toEqual([]);
  });

  it("still resolves when deleting the stored files fails: the rows are gone, the files stay, and the error is logged", async () => {
    const imageId = await upload(await makeJpeg());
    const [file] = (await rowsOf(imageId)).files;
    const stored = (await listFiles(storeDir)).filter((name) => name.includes(file.id));
    expect(stored.length).toBeGreaterThan(0);
    const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);
    failDelete.on = true;
    try {
      await expect(discardDraft(ida, imageId)).resolves.toBeUndefined();
      expect(await imageRow(imageId)).toBeUndefined();
      expect(await rowsOf(imageId)).toEqual({ files: [], keywords: [], clients: [], runs: [] });
      expect((await listFiles(storeDir)).filter((name) => name.includes(file.id))).toEqual(stored);
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({ imageId, fileVersionId: file.id, err: expect.objectContaining({ message: "Planted delete failure" }) }),
        expect.any(String),
      );
    } finally {
      failDelete.on = false;
      logged.mockRestore();
    }
  });

  it("deletes a draft whose generation failed", async () => {
    const id = await createLibraryImage(ida, { processingState: "failed", description: null });
    await discardDraft(ida, id);
    expect(await imageRow(id)).toBeUndefined();
  });

  it("frees the hash: the same bytes uploaded after the discard are accepted as a new image (SC-12)", async () => {
    const bytes = await makeJpeg();
    const first = await upload(bytes);
    await discardDraft(ida, first);
    const second = await upload(bytes);
    expect(second).not.toBe(first);
    expect(await imageRow(second)).toMatchObject({ status: "draft", processingState: "ready" });
    expect((await rowsOf(second)).files).toHaveLength(1);
  });

  it("refuses a published image with Conflict and changes nothing", async () => {
    const id = await createLibraryImage(ida);
    await publishImage(ida, id);
    const before = await imageRow(id);
    expect(await errorOf(discardDraft(ida, id))).toBeInstanceOf(Conflict);
    expect(await imageRow(id)).toEqual(before);
  });

  it("refuses an archived image that was once published with Conflict and changes nothing", async () => {
    const id = await createLibraryImage(ida);
    await publishImage(ida, id);
    await archiveImage(ida, id);
    const before = await imageRow(id);
    expect(before.publishedAt).toBeInstanceOf(Date);
    expect(await errorOf(discardDraft(ida, id))).toBeInstanceOf(Conflict);
    expect(await imageRow(id)).toEqual(before);
  });

  it("refuses an archived draft that was never published with Conflict (restore it first)", async () => {
    const id = await createLibraryImage(ida);
    await archiveImage(ida, id);
    expect(await errorOf(discardDraft(ida, id))).toBeInstanceOf(Conflict);
    expect(await imageRow(id)).toMatchObject({ status: "archived" });
  });

  // `queued` takes the same path; it is left out because failInterruptedGenerations, run by other test
  // files in parallel, turns every queued image into failed.
  it.each([
    ["uploading", {}],
    ["generating", { generationToken: crypto.randomUUID(), leaseUntil: new Date(Date.now() + 3_600_000) }],
  ] as const)("refuses a draft that is still %s with a reason, and changes nothing", async (state, lease) => {
    const id = await createLibraryImage(ida, { processingState: state });
    if (Object.keys(lease).length > 0) await db.update(images).set(lease).where(eq(images.id, id));
    const before = await imageRow(id);
    const error = await errorOf(discardDraft(ida, id));
    expect(error).toBeInstanceOf(Validation);
    expect((error as Validation).messageKey).toBe("errors.discardNotReady");
    expect(await imageRow(id)).toEqual(before);
  });

  it("deletes once when two discards run at the same time; the second gets NotFound", async () => {
    const id = await createLibraryImage(ida);
    const results = await Promise.allSettled([discardDraft(ida, id), discardDraft(ida, id)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.reason).toBeInstanceOf(NotFound);
    expect(await imageRow(id)).toBeUndefined();
  });

  it("gives NotFound for an image that does not exist", async () => {
    expect(await errorOf(discardDraft(ida, crypto.randomUUID()))).toBeInstanceOf(NotFound);
  });

  it("refuses a contact with Forbidden and changes nothing", async () => {
    const id = await createLibraryImage(ida);
    expect(await errorOf(discardDraft(jonas, id))).toBeInstanceOf(Forbidden);
    expect(await imageRow(id)).toMatchObject({ status: "draft" });
  });
});
