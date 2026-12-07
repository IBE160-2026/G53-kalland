import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { asc, eq, sql } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { fileVersions, imageKeywords, images, metadataGenerations } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { KEYWORD_CATEGORIES, mockReceivedInputs, type AiResult } from "@/modules/ai";
import { mockProvider } from "@/modules/ai/providers";
import { PLACEHOLDER_OUTPUT } from "@/modules/ai/providers/mock";
import type { Actor } from "@/modules/auth";
import { chunksOf, makeJpeg, makePng, useTempFileStore, withTags } from "@/test/images";
import { loginAs } from "@/test/login-as";
import { Conflict, Forbidden } from "@/modules/shared/errors";
import { COORDINATES_RULE, failInterruptedGenerations, generateMetadata, LEASE_MS, retryFailedImages, saveAiResult } from "./generation";
import { completeUpload, createUploadRows } from "./uploads";

vi.mock("@/modules/ai/providers/mock-fixtures", () => ({
  MOCK_FIXTURES: {
    "fixture.jpg": {
      title: "Fishing boats in the harbour",
      description: "Small fishing boats in a calm harbour.",
      altText: "Fishing boats moored in a calm harbour.",
      keywords: [
        { term: "harbour", category: "place" },
        { term: "grey morning", category: "weather_season" },
        { term: "calm", category: "emotion" },
        { term: "grey", category: "colour_adjective" },
        { term: "mooring", category: "activity" },
        { term: "fishing boat", category: "object" },
        { term: "wide shot", category: "perspective_composition" },
      ],
    },
    "bad-output.jpg": {
      title: "A title",
      description: "A description.",
      altText: "Alt text.",
      keywords: [{ term: "harbour", category: "mood" }],
    },
  },
}));

const db = getDb();
let storeDir: string;
let workDir: string;
let ida: Actor;
const saved = { fail: process.env.MOCK_FAIL, delay: process.env.MOCK_DELAY_MS };

beforeAll(async () => {
  storeDir = await useTempFileStore();
  workDir = await mkdtemp(path.join(tmpdir(), "generation-"));
  ida = (await loginAs(fixtureUsers.ida)).actor;
});
afterEach(() => {
  for (const [name, value] of [["MOCK_FAIL", saved.fail], ["MOCK_DELAY_MS", saved.delay]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});
afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
  await rm(workDir, { recursive: true, force: true });
});

const TAGS = {
  "XMP-dc:Title": "Harbour",
  "XMP-dc:Subject": ["Boat", "Sea"],
  DateTimeOriginal: "2024:06:01 05:12:30",
  Make: "Canon",
  GPSLatitude: 63.4305,
  GPSLongitude: 10.3951,
};

async function upload(filename: string, bytes?: Buffer) {
  const body = bytes ?? (await withTags(await makeJpeg(), "jpg", TAGS));
  const { images: rows } = await createUploadRows(db, ida, { filenames: [filename] });
  const result = await completeUpload(ida, rows[0].id, chunksOf(body), body.length);
  return { imageId: rows[0].id, result };
}

async function imageRow(imageId: string) {
  const [row] = await db.select().from(images).where(eq(images.id, imageId));
  return row;
}

async function keywordsOf(imageId: string) {
  const rows = await db
    .select({ keyword: imageKeywords.keyword, source: imageKeywords.source, category: imageKeywords.category })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(asc(imageKeywords.keyword));
  return rows;
}

async function runsOf(imageId: string) {
  return db.select().from(metadataGenerations).where(eq(metadataGenerations.imageId, imageId));
}

describe("generateMetadata after an upload", () => {
  it("replaces the embedded text with the placeholder and records the run", async () => {
    const { imageId, result } = await upload("harbour.jpg");
    expect(result.processingState).toBe("ready");
    expect(await imageRow(imageId)).toMatchObject({
      processingState: "ready",
      failureReason: null,
      generationToken: null,
      leaseUntil: null,
      title: PLACEHOLDER_OUTPUT.title,
      titleSource: "ai",
      description: PLACEHOLDER_OUTPUT.description,
      descriptionSource: "ai",
      altText: PLACEHOLDER_OUTPUT.altText,
      altTextSource: "ai",
      // Facts are not AI fields; they stay.
      cameraMake: "Canon",
      latitude: 63.4305,
    });
    const keywords = await keywordsOf(imageId);
    expect(keywords).toHaveLength(7);
    expect(keywords.every((k) => k.source === "ai")).toBe(true);
    expect(keywords.map((k) => k.category).sort()).toEqual([...KEYWORD_CATEGORIES].sort());
    expect(await runsOf(imageId)).toEqual([
      expect.objectContaining({ outcome: "success", provider: "mock", model: "mock", promptVersion: "v3" }),
    ]);
  });

  it("sends the mock a metadata-free image and the embedded metadata as text, with the coordinates rule (SC-13)", async () => {
    await upload("recorded.jpg", await withTags(await makeJpeg({ width: 2000, height: 1000, icc: true }), "jpg", TAGS));
    const received = mockReceivedInputs().at(-1)!;
    expect(received).toMatchObject({ filename: "recorded.jpg", mediaType: "image/jpeg", outputLanguage: "en" });
    expect(received.metadataText.startsWith(COORDINATES_RULE)).toBe(true);
    for (const line of ["Title: Harbour", "Keywords: Boat, Sea", "Date taken: 2024-06-01 05:12:30", "Camera: Canon", "GPS: 63.4305, 10.3951"]) {
      expect(received.metadataText).toContain(line);
    }
    expect(received.metadataText).not.toContain("recorded.jpg");

    const file = path.join(workDir, "received.jpg");
    await writeFile(file, received.image);
    const tags = await exiftool.readRaw(file, { readArgs: ["-a", "-G0"] });
    const groups = new Set(Object.keys(tags).filter((key) => key.includes(":")).map((key) => key.split(":")[0]));
    for (const group of ["EXIF", "XMP", "IPTC", "ICC_Profile"]) expect(groups.has(group)).toBe(false);
    expect(tags).toMatchObject({ "File:ImageWidth": 1568, "File:ImageHeight": 784 });
  });

  // Story 3.7, SC-13: place names off leaves out the place name, the coordinates and every location field.
  it.each([
    ["on", true],
    ["off", false],
  ])("with place names %s, the text sent to the mock has the place name and GPS lines: %s", async (label, placeNamesToAi) => {
    const shown = placeNamesToAi;
    const filename = `places-${label}.jpg`;
    const { images: rows } = await createUploadRows(db, ida, {
      filenames: [filename],
      settings: { visibility: "internal", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi, keywords: [] },
    });
    const imageId = rows[0].id;
    const body = await withTags(await makeJpeg(), "jpg", TAGS);
    await completeUpload(ida, imageId, chunksOf(body), body.length);
    await db.update(images).set({ processingState: "queued", placeName: "Trondheim harbour" }).where(eq(images.id, imageId));
    await generateMetadata(imageId);

    // The first run is the upload's (embedded title, GPS); the second has the place name staff typed.
    const [first, second] = mockReceivedInputs()
      .filter((input) => input.filename === filename)
      .map((input) => input.metadataText);
    expect(first).toContain("Title: Harbour");
    expect(second).toContain("Camera: Canon");
    expect(first.includes("GPS: 63.4305, 10.3951")).toBe(shown);
    expect(second.includes("Place name: Trondheim harbour")).toBe(shown);
    if (!shown) {
      for (const text of [first, second]) {
        expect(text).not.toContain("GPS:");
        expect(text).not.toContain("63.4305");
        expect(text).not.toContain("Trondheim");
      }
    }
  });

  it("saves a seed image's fixture", async () => {
    const { imageId } = await upload("fixture.jpg");
    expect(await imageRow(imageId)).toMatchObject({ processingState: "ready", title: "Fishing boats in the harbour", titleSource: "ai" });
    expect((await keywordsOf(imageId)).map((k) => [k.keyword, k.category])).toContainEqual(["fishing boat", "object"]);
  });

  it("fails a file whose name contains fail, keeping its embedded text; the upload itself succeeds", async () => {
    const { imageId, result } = await upload("fail-boat.png", await withTags(await makePng(), "png", { "XMP-dc:Title": "Boat", "XMP-dc:Subject": ["Boat"] }));
    expect(result).toMatchObject({ processingState: "failed", title: "Boat" });
    expect(await imageRow(imageId)).toMatchObject({
      status: "draft",
      processingState: "failed",
      failureReason: "unavailable",
      generationToken: null,
      title: "Boat",
      titleSource: "embedded",
    });
    expect(await keywordsOf(imageId)).toEqual([{ keyword: "Boat", source: "embedded", category: null }]);
    expect(await runsOf(imageId)).toEqual([expect.objectContaining({ outcome: "error", errorCategory: "unavailable" })]);
  });

  it("fails every image while MOCK_FAIL=true", async () => {
    process.env.MOCK_FAIL = "true";
    const { imageId } = await upload("any.jpg");
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", failureReason: "unavailable", title: "Harbour" });
  });

  it("fails output outside the schema as invalid_output, recording the raw output", async () => {
    const { imageId } = await upload("bad-output.jpg");
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", failureReason: "invalid_output", title: "Harbour" });
    const [run] = await runsOf(imageId);
    expect(run).toMatchObject({ outcome: "error", errorCategory: "invalid_output" });
    expect(run.rawOutput).toContain('"category":"mood"');
  });

  it("continues with the next image of the batch after one fails", async () => {
    const { images: rows } = await createUploadRows(db, ida, { filenames: ["fail-a.png", "b.png"] });
    for (const row of rows) {
      const bytes = await makePng();
      await completeUpload(ida, row.id, chunksOf(bytes), bytes.length);
    }
    expect(await imageRow(rows[0].id)).toMatchObject({ processingState: "failed" });
    expect(await imageRow(rows[1].id)).toMatchObject({ processingState: "ready", title: PLACEHOLDER_OUTPUT.title });
  });

  it("fails the image as unavailable when an unexpected error stops it, such as a missing original", async () => {
    const { imageId } = await upload("lost-original.jpg");
    const [version] = await db.select({ id: fileVersions.id }).from(fileVersions).where(eq(fileVersions.imageId, imageId));
    await unlink(path.join(storeDir, "originals", version.id));
    await db.update(images).set({ processingState: "queued" }).where(eq(images.id, imageId));
    await expect(generateMetadata(imageId)).resolves.toBeUndefined();
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", failureReason: "unavailable", generationToken: null });
  });

  it("does nothing for an image that is not queued", async () => {
    const { imageId } = await upload("done.jpg");
    const before = await imageRow(imageId);
    await generateMetadata(imageId);
    expect(await imageRow(imageId)).toEqual(before);
    expect(await runsOf(imageId)).toHaveLength(1);
  });
});

describe("generateMetadata with the output checks (Story 3.8)", () => {
  function mockAnswers(output: object) {
    const rawOutput = JSON.stringify(output);
    vi.spyOn(mockProvider, "generate").mockResolvedValueOnce({ rawOutput, usage: { inputTokens: 0, outputTokens: 0 } });
    return rawOutput;
  }

  it("stores at most 15 AI keywords; shared and staff keywords stay outside the cap, and a clash is skipped", async () => {
    const { imageId } = await upload("cap.jpg");
    await db.insert(imageKeywords).values([
      { imageId, keyword: "Client brand", source: "shared" },
      { imageId, keyword: "Spring campaign", source: "shared" },
      { imageId, keyword: "Fjord", source: "staff" },
    ]);
    await db.update(images).set({ processingState: "queued" }).where(eq(images.id, imageId));
    mockAnswers({
      ...PLACEHOLDER_OUTPUT,
      keywords: [
        { term: "keyword 1", category: "object" },
        { term: "Client Brand", category: "object" },
        ...Array.from({ length: 18 }, (_, i) => ({ term: `keyword ${i + 2}`, category: "object" })),
      ],
    });
    await generateMetadata(imageId);

    expect(await imageRow(imageId)).toMatchObject({ processingState: "ready", failureReason: null });
    const keywords = await keywordsOf(imageId);
    expect(keywords.filter((k) => k.source !== "ai")).toEqual([
      { keyword: "Client brand", source: "shared", category: null },
      { keyword: "Fjord", source: "staff", category: null },
      { keyword: "Spring campaign", source: "shared", category: null },
    ]);
    const ai = keywords.filter((k) => k.source === "ai").map((k) => k.keyword);
    expect(ai).toHaveLength(14);
    expect(ai).toEqual(expect.arrayContaining(Array.from({ length: 14 }, (_, i) => `keyword ${i + 1}`)));
  });

  it("fails unbreakable alt text over 250 characters as invalid_output, keeping the embedded fields", async () => {
    const rawOutput = mockAnswers({ ...PLACEHOLDER_OUTPUT, altText: "a".repeat(260) });
    const { imageId } = await upload("unbreakable-alt.jpg");
    expect(await imageRow(imageId)).toMatchObject({
      status: "draft",
      processingState: "failed",
      failureReason: "invalid_output",
      title: "Harbour",
      titleSource: "embedded",
      altText: null,
    });
    expect(await keywordsOf(imageId)).toEqual([
      { keyword: "Boat", source: "embedded", category: null },
      { keyword: "Sea", source: "embedded", category: null },
    ]);
    expect(await runsOf(imageId)).toEqual([expect.objectContaining({ outcome: "error", errorCategory: "invalid_output", rawOutput })]);
  });
});

const OUTPUT: AiResult = {
  title: "AI title",
  description: "AI description.",
  altText: "AI alt text.",
  keywords: [
    { term: "boat", category: "object" },
    { term: "Boat", category: "object" },
    { term: "fjord", category: "place" },
    { term: "calm", category: "emotion" },
  ],
  usage: { inputTokens: 0, outputTokens: 0 },
};

// A claimed image with staff, embedded and shared values, as a save would find it.
async function claimedRow(fields: Partial<typeof images.$inferInsert> = {}) {
  const { images: rows } = await createUploadRows(db, ida, { filenames: ["claimed.jpg"] });
  const imageId = rows[0].id;
  const token = crypto.randomUUID();
  await db
    .update(images)
    .set({
      processingState: "generating",
      generationToken: token,
      leaseUntil: sql`now() + interval '1 minute'`,
      title: "Staff title",
      titleSource: "staff",
      description: "Embedded description",
      descriptionSource: "embedded",
      ...fields,
    })
    .where(eq(images.id, imageId));
  await db.insert(imageKeywords).values([
    { imageId, keyword: "Fjord", source: "staff" },
    { imageId, keyword: "Client brand", source: "shared" },
    { imageId, keyword: "Sea", source: "embedded" },
    { imageId, keyword: "old ai", source: "ai", category: "object" },
  ]);
  return { imageId, token };
}

describe("saveAiResult", () => {
  it("keeps staff fields and shared/staff keywords, replaces the rest, and dedupes AI keywords", async () => {
    const { imageId, token } = await claimedRow();
    expect(await saveAiResult(imageId, token, OUTPUT)).toBe(true);
    expect(await imageRow(imageId)).toMatchObject({
      processingState: "ready",
      generationToken: null,
      leaseUntil: null,
      title: "Staff title",
      titleSource: "staff",
      description: "AI description.",
      descriptionSource: "ai",
      altText: "AI alt text.",
      altTextSource: "ai",
    });
    expect(await keywordsOf(imageId)).toEqual([
      { keyword: "boat", source: "ai", category: "object" },
      { keyword: "calm", source: "ai", category: "emotion" },
      { keyword: "Client brand", source: "shared", category: null },
      { keyword: "Fjord", source: "staff", category: null },
    ]);
  });

  it("removes control characters from the AI text, keeping the description's line break", async () => {
    const { imageId, token } = await claimedRow({ titleSource: null });
    const output: AiResult = {
      ...OUTPUT,
      title: "AI\u0007 title",
      description: "First line.\nSecond\u001b line.",
      keywords: [{ term: "Rope\u0007", category: "object" }],
    };
    expect(await saveAiResult(imageId, token, output)).toBe(true);
    expect(await imageRow(imageId)).toMatchObject({ title: "AI title", description: "First line.\nSecond line." });
    expect((await keywordsOf(imageId)).filter((k) => k.source === "ai")).toEqual([{ keyword: "Rope", source: "ai", category: "object" }]);
  });

  it.each([
    ["the token changed", {}, crypto.randomUUID()],
    ["the image is no longer a draft", { status: "published" as const }, null],
  ])("discards the result when %s, writing nothing", async (_name, fields, otherToken) => {
    const { imageId, token } = await claimedRow(fields);
    const before = await imageRow(imageId);
    const keywordsBefore = await keywordsOf(imageId);
    expect(await saveAiResult(imageId, otherToken ?? token, OUTPUT)).toBe(false);
    expect(await imageRow(imageId)).toEqual(before);
    expect(await keywordsOf(imageId)).toEqual(keywordsBefore);
  });

  it("through generateMetadata, a lost claim still records the run", async () => {
    const { imageId } = await upload("lost-claim.jpg");
    await db.update(images).set({ processingState: "queued" }).where(eq(images.id, imageId));
    // The claim is taken over while the mock is still answering.
    process.env.MOCK_DELAY_MS = "300";
    const running = generateMetadata(imageId);
    await vi.waitFor(async () => expect((await imageRow(imageId)).processingState).toBe("generating"));
    const otherToken = crypto.randomUUID();
    await db.update(images).set({ generationToken: otherToken }).where(eq(images.id, imageId));
    await running;
    expect(await imageRow(imageId)).toMatchObject({ processingState: "generating", generationToken: otherToken });
    expect(await runsOf(imageId)).toHaveLength(2);
  });
});

describe("retryFailedImages (Story 3.9)", () => {
  // Uploads the files as one batch while the mock fails, so every image ends as a failed draft.
  async function failedBatch(...filenames: string[]) {
    process.env.MOCK_FAIL = "true";
    const { batchId, images: rows } = await createUploadRows(db, ida, { filenames });
    for (const row of rows) {
      const body = await withTags(await makeJpeg(), "jpg", TAGS);
      await completeUpload(ida, row.id, chunksOf(body), body.length);
    }
    delete process.env.MOCK_FAIL;
    return { batchId, ids: rows.map((row) => row.id) };
  }

  it("generates a failed draft again: it ends ready with no reason and a new version", async () => {
    const { ids: [imageId] } = await failedBatch("retry-one.jpg");
    const before = await imageRow(imageId);
    expect(before).toMatchObject({ processingState: "failed", failureReason: "unavailable" });

    expect(await retryFailedImages(ida, { imageId })).toBe(1);
    expect(await imageRow(imageId)).toMatchObject({
      processingState: "ready",
      failureReason: null,
      generationToken: null,
      title: PLACEHOLDER_OUTPUT.title,
      version: before.version + 1,
    });
    expect((await runsOf(imageId)).map((run) => run.outcome).sort()).toEqual(["error", "success"]);
  });

  it("fails again with the new reason, keeping the embedded fields", async () => {
    const { ids: [imageId] } = await failedBatch("retry-fail-again.jpg");
    await db.update(images).set({ failureReason: "timeout" }).where(eq(images.id, imageId));
    const keywordsBefore = await keywordsOf(imageId);

    expect(await retryFailedImages(ida, { imageId })).toBe(1);
    expect(await imageRow(imageId)).toMatchObject({
      processingState: "failed",
      failureReason: "unavailable",
      title: "Harbour",
      titleSource: "embedded",
    });
    expect(await keywordsOf(imageId)).toEqual(keywordsBefore);
    expect(await runsOf(imageId)).toHaveLength(2);
  });

  it.each([
    ["published", { status: "published" as const }],
    ["ready", { processingState: "ready" as const }],
    ["generating", { processingState: "generating" as const }],
    ["manual (AI off)", { aiEnabled: false }],
  ])("refuses a single %s image with Conflict and changes nothing", async (_name, fields) => {
    const { ids: [imageId] } = await failedBatch("retry-refused.jpg");
    await db.update(images).set(fields).where(eq(images.id, imageId));
    const before = await imageRow(imageId);

    await expect(retryFailedImages(ida, { imageId })).rejects.toThrow(Conflict);
    await expect(retryFailedImages(ida, { imageId })).rejects.toMatchObject({ messageKey: "errors.conflict" });
    expect(await imageRow(imageId)).toEqual(before);
    expect(await runsOf(imageId)).toHaveLength(1);
  });

  it("retries a batch's failed drafts only; its ready and published images and other batches stay as they were", async () => {
    const { batchId, ids } = await failedBatch("batch-a.jpg", "batch-b.jpg", "batch-c.jpg", "batch-ready.jpg", "batch-published.jpg");
    const [a, b, c, ready, published] = ids;
    await db.update(images).set({ processingState: "ready" }).where(eq(images.id, ready));
    await db.update(images).set({ status: "published", publishedAt: new Date() }).where(eq(images.id, published));
    const { ids: [otherBatch] } = await failedBatch("other-batch.jpg");
    const untouched = [await imageRow(ready), await imageRow(published), await imageRow(otherBatch)];
    const untouchedKeywords = [await keywordsOf(ready), await keywordsOf(published), await keywordsOf(otherBatch)];

    expect(await retryFailedImages(ida, { batchId })).toBe(3);
    for (const id of [a, b, c]) {
      expect(await imageRow(id)).toMatchObject({ processingState: "ready", failureReason: null, title: PLACEHOLDER_OUTPUT.title });
    }
    expect([await imageRow(ready), await imageRow(published), await imageRow(otherBatch)]).toEqual(untouched);
    expect([await keywordsOf(ready), await keywordsOf(published), await keywordsOf(otherBatch)]).toEqual(untouchedKeywords);
    // A failed draft in another batch is not generated again.
    expect(await runsOf(otherBatch)).toHaveLength(1);
  });

  it("returns 0 for a batch with no failed drafts left", async () => {
    const { batchId } = await failedBatch("batch-done.jpg");
    expect(await retryFailedImages(ida, { batchId })).toBe(1);
    expect(await retryFailedImages(ida, { batchId })).toBe(0);
  });

  it("keeps staff-edited fields and staff keywords, replaces the rest, and sends only embedded text as embedded (SC-7)", async () => {
    const { ids: [imageId] } = await failedBatch("retry-staff.jpg");
    await db
      .update(images)
      .set({
        title: "Staff title",
        titleSource: "staff",
        description: "Staff description",
        descriptionSource: "staff",
        altText: "Embedded alt text",
        altTextSource: "embedded",
      })
      .where(eq(images.id, imageId));
    await db.insert(imageKeywords).values({ imageId, keyword: "Fjord", source: "staff" });

    expect(await retryFailedImages(ida, { imageId })).toBe(1);
    expect(await imageRow(imageId)).toMatchObject({
      processingState: "ready",
      title: "Staff title",
      titleSource: "staff",
      description: "Staff description",
      descriptionSource: "staff",
      altText: PLACEHOLDER_OUTPUT.altText,
      altTextSource: "ai",
    });
    const keywords = await keywordsOf(imageId);
    expect(keywords.filter((k) => k.source !== "ai")).toEqual([{ keyword: "Fjord", source: "staff", category: null }]);
    expect(keywords.filter((k) => k.source === "ai")).toHaveLength(7);
    const received = mockReceivedInputs().at(-1)!;
    expect(received.filename).toBe("retry-staff.jpg");
    expect(received.metadataText).not.toContain("Staff title");
    expect(received.metadataText).not.toContain("Title:");
    expect(received.metadataText).not.toContain("Staff description");
    expect(received.metadataText).not.toContain("Description:");
    expect(received.metadataText).toContain("Alt text: Embedded alt text");
  });

  it("generates the image once when two retries arrive together; the second is refused", async () => {
    const { ids: [imageId] } = await failedBatch("retry-double.jpg");
    const results = await Promise.allSettled([retryFailedImages(ida, { imageId }), retryFailedImages(ida, { imageId })]);
    expect(results.filter((r): r is PromiseFulfilledResult<number> => r.status === "fulfilled").map((r) => r.value)).toEqual([1]);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(Conflict);
    expect((await runsOf(imageId)).filter((run) => run.outcome === "success")).toHaveLength(1);
    expect(await runsOf(imageId)).toHaveLength(2);
  });

  it("refuses a contact", async () => {
    const { ids: [imageId] } = await failedBatch("retry-contact.jpg");
    const contact = (await loginAs(fixtureUsers.jonas)).actor;
    await expect(retryFailedImages(contact, { imageId })).rejects.toThrow(Forbidden);
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed" });
  });
});

describe("failInterruptedGenerations", () => {
  // In a transaction that is rolled back: test files share the database and run in parallel, and the
  // function fails every queued and generating image, including other files' rows. The rollback undoes
  // that; until then, other files' writes to those rows wait for a moment.
  it("fails every queued and generating image as interrupted, even one whose lease is still live (DW-19)", async () => {
    const now = new Date();
    const lease = (ms: number) => new Date(now.getTime() + ms);
    const rollback = new Error("rollback");
    await expect(
      db.transaction(async (tx) => {
        const { images: rows } = await createUploadRows(tx, ida, {
          filenames: ["queued.jpg", "expired.jpg", "live.jpg", "ready.jpg", "uploading.jpg", "timeout.jpg"],
        });
        const [queued, expired, live, ready, uploading, timeout] = rows.map((row) => row.id);
        await tx.update(images).set({ processingState: "queued" }).where(eq(images.id, queued));
        await tx.update(images).set({ processingState: "ready" }).where(eq(images.id, ready));
        await tx.update(images).set({ processingState: "failed", failureReason: "timeout" }).where(eq(images.id, timeout));
        for (const [id, until] of [[expired, lease(-1000)], [live, lease(LEASE_MS)]] as const) {
          await tx
            .update(images)
            .set({ processingState: "generating", generationToken: crypto.randomUUID(), leaseUntil: until })
            .where(eq(images.id, id));
        }

        expect(await failInterruptedGenerations(tx, now)).toBeGreaterThanOrEqual(3);

        const stateOf = async (id: string) => (await tx.select().from(images).where(eq(images.id, id)))[0];
        for (const id of [queued, expired, live]) {
          expect(await stateOf(id)).toMatchObject({
            processingState: "failed",
            failureReason: "interrupted",
            generationToken: null,
            leaseUntil: null,
            updatedAt: now,
          });
        }
        expect(await stateOf(ready)).toMatchObject({ processingState: "ready", failureReason: null });
        expect(await stateOf(uploading)).toMatchObject({ processingState: "uploading", failureReason: null });
        expect(await stateOf(timeout)).toMatchObject({ processingState: "failed", failureReason: "timeout" });
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
