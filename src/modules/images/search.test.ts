import { and, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { buildSearchCondition, CLIENT_SEARCH_FIELDS, parseTerms, STAFF_SEARCH_FIELDS, type SearchField } from ".";

const db = getDb();
let ida: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
});

describe("parseTerms", () => {
  it.each([
    ["drone city winter", ["drone", "city", "winter"]],
    ["  drone \t city\n", ["drone", "city"]],
    ["", []],
    ["   ", []],
    [null, []],
    [undefined, []],
    ["Winter winter WINTER city", ["Winter", "city"]],
    ["50%_off", ["50%_off"]],
  ])("splits %j into %j", (q, expected) => {
    expect(parseTerms(q)).toEqual(expected);
  });

  it("keeps at most 10 terms of at most 100 characters", () => {
    const words = Array.from({ length: 12 }, (_, i) => `w${i}`);
    expect(parseTerms(words.join(" "))).toEqual(words.slice(0, 10));
    expect(parseTerms("x".repeat(150))).toEqual(["x".repeat(100)]);
  });

  it("removes NUL bytes, which Postgres refuses", () => {
    expect(parseTerms("\u0000abc de\u0000f \u0000")).toEqual(["abc", "def"]);
  });

  it("cuts by code points, so a surrogate pair is never split", () => {
    const term = parseTerms(`${"x".repeat(99)}😀😀`)[0];
    expect(term).toBe(`${"x".repeat(99)}😀`);
    expect(Array.from(term)).toHaveLength(100);
  });
});

describe("buildSearchCondition", () => {
  // Searches only the given images, so other tests' rows in the shared database do not count.
  async function search(ids: string[], q: string, fields: readonly SearchField[] = STAFF_SEARCH_FIELDS): Promise<string[]> {
    const rows = await db
      .select({ id: images.id })
      .from(images)
      .where(and(inArray(images.id, ids), buildSearchCondition(parseTerms(q), fields)));
    return rows.map((row) => row.id).sort();
  }

  it("gives no condition for no terms or no fields", () => {
    expect(buildSearchCondition([], STAFF_SEARCH_FIELDS)).toBeUndefined();
    expect(buildSearchCondition(["sea"], [])).toBeUndefined();
  });

  it("needs every term to match some field (AND over terms, OR over fields), ignoring case", async () => {
    const all = await createLibraryImage(ida, { title: "Drone over the city", description: "A WINTER morning.", keywords: [] });
    const twoOfThree = await createLibraryImage(ida, { title: "Drone over the city", description: "A summer morning.", keywords: [] });
    const spread = await createLibraryImage(ida, { title: "Drone shot", description: "Snow.", keywords: ["city", "winter"] });
    const ids = [all, twoOfThree, spread];
    expect(await search(ids, "drone city winter")).toEqual([all, spread].sort());
    expect(await search(ids, "DRONE")).toEqual([...ids].sort());
  });

  it("matches part of a word", async () => {
    const id = await createLibraryImage(ida, { title: "Wintertime", keywords: [] });
    expect(await search([id], "win")).toEqual([id]);
  });

  it("finds an image once when the term is only in its keywords, even in several", async () => {
    const id = await createLibraryImage(ida, { title: "Harbour", description: "Boats.", keywords: ["lighthouse", "lighthouse keeper", "old lighthouse"] });
    const other = await createLibraryImage(ida, { title: "Harbour", description: "Boats.", keywords: ["pier"] });
    expect(await search([id, other], "lighthouse")).toEqual([id]);
  });

  it("matches the place name for staff, but never staff-only or alt text for staff", async () => {
    const placed = await createLibraryImage(ida, { keywords: [] });
    await db.update(images).set({ placeName: "Tromsø" }).where(eq(images.id, placed));
    const alt = await createLibraryImage(ida, { altText: "Ornate gilded frame", keywords: [] });
    expect(await search([placed, alt], "tromsø")).toEqual([placed]);
    expect(await search([placed, alt], "ornate")).toEqual([]);
    // The client field set has alt text and no place name (Story 4.4).
    expect(await search([placed, alt], "ornate", CLIENT_SEARCH_FIELDS)).toEqual([alt]);
    expect(await search([placed, alt], "tromsø", CLIENT_SEARCH_FIELDS)).toEqual([]);
  });

  it("matches %, _ and \\ literally", async () => {
    const literal = await createLibraryImage(ida, { title: "Sale 50%_off today", keywords: [] });
    const lookalike = await createLibraryImage(ida, { title: "Sale 50 xy off today", keywords: [] });
    const backslash = await createLibraryImage(ida, { title: "Path C:\\photos", keywords: [] });
    const ids = [literal, lookalike, backslash];
    expect(await search(ids, "50%_off")).toEqual([literal]);
    expect(await search(ids, "%")).toEqual([literal]);
    expect(await search(ids, "_")).toEqual([literal]);
    expect(await search(ids, "c:\\photos")).toEqual([backslash]);
  });
});
