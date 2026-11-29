import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import messages from "../../../messages/en.json";
import { getDb } from "@/db/client";
import { imageKeywords, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { AiResult } from "@/modules/ai";
import type { Actor } from "@/modules/auth";
import { Conflict } from "@/modules/shared/errors";
import { ALT_TEXT_MAX } from "@/modules/shared/text";
import { createLibraryImage, imageRow } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { DraftFieldInvalid, FIELD_ERRORS, getDraftFields, updateDraftField, validateDraftField, type DraftFieldInput } from "./edit";
import { saveAiResult } from "./generation";

const db = getDb();
let ida: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
});

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

async function keywordsOf(imageId: string) {
  return db
    .select({ keyword: imageKeywords.keyword, source: imageKeywords.source })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(sql`lower(${imageKeywords.keyword})`);
}

// Noon on 29 Nov 2026 in Oslo.
const NOW = new Date("2026-11-29T11:00:00Z");

describe("validateDraftField", () => {
  it("refuses with the fixed messages, word for word (NFR-7)", () => {
    const text = (key: string) => key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
    expect(Object.fromEntries(Object.entries(FIELD_ERRORS).map(([name, key]) => [name, text(key)]))).toEqual({
      altTextTooLong: "Alt text can be at most 250 characters.",
      dateInvalid: "Enter a real date that is not in the future.",
      latitudeRange: "Latitude must be between -90 and 90.",
      longitudeRange: "Longitude must be between -180 and 180.",
      positionPair: "Enter both latitude and longitude, or neither.",
    });
    expect(messages.errors.saveFailed).toBe("Your change was not saved. Try again.");
  });

  it("accepts alt text of exactly 250 characters and refuses 251", () => {
    expect(ALT_TEXT_MAX).toBe(250);
    expect(validateDraftField({ name: "altText", value: "a".repeat(250) })).toEqual({
      ok: true,
      patch: { name: "altText", value: "a".repeat(250) },
    });
    expect(validateDraftField({ name: "altText", value: "a".repeat(251) })).toEqual({
      ok: false,
      errors: { altText: "errors.altTextTooLong" },
    });
  });

  it("counts characters, not UTF-16 units, and strips control characters before counting", () => {
    expect(validateDraftField({ name: "altText", value: "🌊".repeat(250) }).ok).toBe(true);
    expect(validateDraftField({ name: "altText", value: `${"a".repeat(250)}\u0007\u0000` }).ok).toBe(true);
  });

  it("clears a blank text field and keeps line breaks only in the description", () => {
    expect(validateDraftField({ name: "title", value: "   " })).toEqual({ ok: true, patch: { name: "title", value: null } });
    expect(validateDraftField({ name: "placeName", value: " Bergen\n harbour " })).toEqual({
      ok: true,
      patch: { name: "placeName", value: "Bergen  harbour" },
    });
    expect(validateDraftField({ name: "description", value: "Line one\nLine two\u0007" })).toEqual({
      ok: true,
      patch: { name: "description", value: "Line one\nLine two" },
    });
  });

  it.each(["2026-02-30", "2025-13-01", "2025-00-10", "29.11.2026", "2026-11-30", "2027-01-01", "yesterday"])(
    "refuses the date %s as not real or in the future",
    (value) => {
      expect(validateDraftField({ name: "dateTaken", value }, NOW)).toEqual({ ok: false, errors: { dateTaken: "errors.dateInvalid" } });
    },
  );

  it.each(["2026-11-29", "2024-02-29", "1999-12-31"])("accepts the date %s", (value) => {
    expect(validateDraftField({ name: "dateTaken", value }, NOW)).toEqual({ ok: true, patch: { name: "dateTaken", value } });
  });

  it("clears a blank date", () => {
    expect(validateDraftField({ name: "dateTaken", value: " " }, NOW)).toEqual({ ok: true, patch: { name: "dateTaken", value: null } });
  });

  it.each([
    [{ latitude: "91", longitude: "10" }, { latitude: "errors.latRange" }],
    [{ latitude: "-90.5", longitude: "10" }, { latitude: "errors.latRange" }],
    [{ latitude: "60", longitude: "180.1" }, { longitude: "errors.lngRange" }],
    [{ latitude: "north", longitude: "east" }, { latitude: "errors.latRange", longitude: "errors.lngRange" }],
    [{ latitude: "60", longitude: "" }, { position: "errors.positionPair" }],
    [{ latitude: "", longitude: "5" }, { position: "errors.positionPair" }],
  ])("refuses the position %o", (position, errors) => {
    expect(validateDraftField({ name: "position", ...position })).toEqual({ ok: false, errors });
  });

  it("accepts a position at the limits, with a decimal comma, and clears both when both are blank", () => {
    expect(validateDraftField({ name: "position", latitude: "-90", longitude: "180" })).toEqual({
      ok: true,
      patch: { name: "position", latitude: -90, longitude: 180 },
    });
    expect(validateDraftField({ name: "position", latitude: "60,39", longitude: " 5.32 " })).toEqual({
      ok: true,
      patch: { name: "position", latitude: 60.39, longitude: 5.32 },
    });
    expect(validateDraftField({ name: "position", latitude: ".5", longitude: "5." })).toEqual({
      ok: true,
      patch: { name: "position", latitude: 0.5, longitude: 5 },
    });
    expect(validateDraftField({ name: "position", latitude: "", longitude: " " })).toEqual({
      ok: true,
      patch: { name: "position", latitude: null, longitude: null },
    });
  });

  it("refuses a blank keyword", () => {
    expect(validateDraftField({ name: "addKeyword", keyword: " \u0007 " })).toEqual({ ok: false, errors: { keyword: "errors.validation" } });
  });
});

async function save(imageId: string, field: DraftFieldInput) {
  const { version } = await imageRow(imageId);
  return updateDraftField(ida, { imageId, version, field });
}

describe("updateDraftField", () => {
  it("saves a title with source staff and bumps the version", async () => {
    const imageId = await createLibraryImage(ida);
    const before = await imageRow(imageId);
    expect(await save(imageId, { name: "title", value: "Boats at dawn" })).toEqual({ version: before.version + 1 });
    expect(await imageRow(imageId)).toMatchObject({ title: "Boats at dawn", titleSource: "staff", version: before.version + 1 });
  });

  it("saves description, alt text and place name, and clears a field with blank text", async () => {
    const imageId = await createLibraryImage(ida);
    await save(imageId, { name: "description", value: "Two boats.\nMorning light." });
    await save(imageId, { name: "altText", value: "Two small boats in a calm harbour" });
    await save(imageId, { name: "placeName", value: "Bergen" });
    expect(await imageRow(imageId)).toMatchObject({
      description: "Two boats.\nMorning light.",
      descriptionSource: "staff",
      altText: "Two small boats in a calm harbour",
      altTextSource: "staff",
      placeName: "Bergen",
    });
    await save(imageId, { name: "title", value: "" });
    await save(imageId, { name: "placeName", value: "  " });
    expect(await imageRow(imageId)).toMatchObject({ title: null, titleSource: "staff", placeName: null });
  });

  it("saves a date without the camera's offset, and a position, and clears both", async () => {
    const imageId = await createLibraryImage(ida);
    await db.update(images).set({ dateTaken: "2025-06-14 10:31:00", dateTakenOffset: "+02:00" }).where(eq(images.id, imageId));
    await save(imageId, { name: "dateTaken", value: "2025-06-15" });
    await save(imageId, { name: "position", latitude: "60.39", longitude: "5.32" });
    expect(await imageRow(imageId)).toMatchObject({ dateTaken: "2025-06-15 00:00:00", dateTakenOffset: null, latitude: 60.39, longitude: 5.32 });
    expect((await getDraftFields(ida, imageId))?.dateTaken).toBe("2025-06-15");
    await save(imageId, { name: "dateTaken", value: "" });
    await save(imageId, { name: "position", latitude: "", longitude: "" });
    expect(await imageRow(imageId)).toMatchObject({ dateTaken: null, latitude: null, longitude: null });
  });

  it("refuses an invalid value with the field's message and writes nothing", async () => {
    const imageId = await createLibraryImage(ida);
    const before = await imageRow(imageId);
    const error = await errorOf(save(imageId, { name: "altText", value: "a".repeat(251) }));
    expect(error).toBeInstanceOf(DraftFieldInvalid);
    expect((error as DraftFieldInvalid).errors).toEqual({ altText: "errors.altTextTooLong" });
    expect((error as DraftFieldInvalid).messageKey).toBe("errors.altTextTooLong");
    const position = await errorOf(save(imageId, { name: "position", latitude: "91", longitude: "" }));
    expect((position as DraftFieldInvalid).errors).toEqual({ latitude: "errors.latRange" });
    expect(await imageRow(imageId)).toEqual(before);
  });

  it("refuses a stale version with the failed-save message", async () => {
    const imageId = await createLibraryImage(ida);
    const { version } = await imageRow(imageId);
    await updateDraftField(ida, { imageId, version, field: { name: "title", value: "First" } });
    const error = await errorOf(updateDraftField(ida, { imageId, version, field: { name: "title", value: "Second" } }));
    expect(error).toBeInstanceOf(Conflict);
    expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    expect((await imageRow(imageId)).title).toBe("First");
  });

  it.each([
    ["published", { status: "published" as const, publishedAt: new Date() }],
    ["generating", { processingState: "generating" as const }],
    ["queued", { processingState: "queued" as const }],
  ])("refuses a %s image with the failed-save message", async (_name, state) => {
    const imageId = await createLibraryImage(ida, state);
    const before = await imageRow(imageId);
    const error = await errorOf(save(imageId, { name: "title", value: "Changed" }));
    expect(error).toBeInstanceOf(Conflict);
    expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    expect(await imageRow(imageId)).toEqual(before);
  });

  it("saves a failed draft like a ready one, and it stays failed", async () => {
    const imageId = await createLibraryImage(ida, { processingState: "failed", title: null, altText: null });
    await save(imageId, { name: "altText", value: "A harbour" });
    expect(await imageRow(imageId)).toMatchObject({ processingState: "failed", altText: "A harbour", altTextSource: "staff" });
  });

  it("adds a staff keyword, ignores a duplicate in any letter case, and removes a keyword", async () => {
    const imageId = await createLibraryImage(ida, { keywords: ["harbour"] });
    await save(imageId, { name: "addKeyword", keyword: "Boats" });
    await save(imageId, { name: "addKeyword", keyword: "Harbour" });
    await save(imageId, { name: "addKeyword", keyword: "BOATS" });
    expect(await keywordsOf(imageId)).toEqual([
      { keyword: "Boats", source: "staff" },
      { keyword: "harbour", source: "staff" },
    ]);
    const harbour = (await getDraftFields(ida, imageId))!.keywords.find((k) => k.keyword === "harbour")!;
    await save(imageId, { name: "removeKeyword", keywordId: harbour.id });
    expect(await keywordsOf(imageId)).toEqual([{ keyword: "Boats", source: "staff" }]);
  });

  it("removes only a keyword of the given image", async () => {
    const one = await createLibraryImage(ida, { keywords: ["fjord"] });
    const other = await createLibraryImage(ida);
    const fjord = (await getDraftFields(ida, one))!.keywords[0];
    await save(other, { name: "removeKeyword", keywordId: fjord.id });
    expect(await keywordsOf(one)).toEqual([{ keyword: "fjord", source: "staff" }]);
  });

  it("keeps the staff edit when an AI result is saved afterwards", async () => {
    const imageId = await createLibraryImage(ida, { keywords: [] });
    await save(imageId, { name: "title", value: "Staff title" });
    await save(imageId, { name: "addKeyword", keyword: "Fjord" });
    const token = crypto.randomUUID();
    await db
      .update(images)
      .set({ processingState: "generating", generationToken: token, leaseUntil: sql`now() + interval '1 minute'` })
      .where(eq(images.id, imageId));
    const output: AiResult = {
      title: "AI title",
      description: "AI description",
      altText: "AI alt text",
      keywords: [
        { term: "fjord", category: "place" },
        { term: "calm", category: "emotion" },
      ],
      usage: { inputTokens: 0, outputTokens: 0 },
    };
    expect(await saveAiResult(imageId, token, output)).toBe(true);
    expect(await imageRow(imageId)).toMatchObject({ title: "Staff title", titleSource: "staff", description: "AI description" });
    expect(await keywordsOf(imageId)).toEqual([
      { keyword: "calm", source: "ai" },
      { keyword: "Fjord", source: "staff" },
    ]);
  });
});

describe("getDraftFields", () => {
  it("returns the editable fields, the camera data and the keyword rows with source and category, grouped", async () => {
    const imageId = await createLibraryImage(ida, { keywords: ["harbour"] });
    await db.update(images).set({ cameraMake: "Fujifilm", iso: 200 }).where(eq(images.id, imageId));
    await db.insert(imageKeywords).values([
      { imageId, keyword: "calm", source: "ai", category: "emotion" },
      { imageId, keyword: "zebra crossing", source: "ai", category: "place" },
    ]);
    const fields = await getDraftFields(ida, imageId);
    expect(fields).toMatchObject({ id: imageId, title: "Harbour", placeName: null, cameraMake: "Fujifilm", iso: 200, dateTaken: null });
    // ai rows in category order (place before emotion), then the others.
    expect(fields?.keywords.map(({ keyword, source, category }) => ({ keyword, source, category }))).toEqual([
      { keyword: "zebra crossing", source: "ai", category: "place" },
      { keyword: "calm", source: "ai", category: "emotion" },
      { keyword: "harbour", source: "staff", category: null },
    ]);
  });

  it("returns null for an image that does not exist", async () => {
    expect(await getDraftFields(ida, crypto.randomUUID())).toBeNull();
  });
});
