import { eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { fileVersions, imageClients, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { Forbidden } from "@/modules/shared/errors";
import { createTestClient } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  createUploadRows,
  displayTitle,
  getLibraryImage,
  LIBRARY_PAGE_SIZE,
  listLibrary,
  NO_LIBRARY_FILTERS,
  parseLibraryQuery,
  saveAccess,
  type LibraryFilters,
} from ".";

const db = getDb();
let ida: Actor;
let jonas: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
});

describe("displayTitle", () => {
  it.each([
    ["Harbour", "Harbour"],
    ["  Harbour  ", "Harbour"],
    [null, "Untitled image"],
    ["", "Untitled image"],
    ["   ", "Untitled image"],
  ])("gives %j as %j", (title, expected) => {
    expect(displayTitle(title)).toBe(expected);
  });
});

describe("listLibrary", () => {
  it("pages every image, drafts included, newest first, 48 a page; a page past the end gives the last page", async () => {
    // 49 rows in one insert; uuidv7 ids order them (Postgres 18 keeps them monotonic within a session).
    const { images: created } = await createUploadRows(db, ida, {
      filenames: Array.from({ length: 49 }, (_, i) => `paging-${i}.jpg`),
    });
    const mine = created.map((row) => row.id);

    const first = await listLibrary(ida, { page: 1 });
    expect(first.items).toHaveLength(LIBRARY_PAGE_SIZE);
    expect(first.total).toBeGreaterThanOrEqual(49);
    expect(first.pageCount).toBe(Math.ceil(first.total / LIBRARY_PAGE_SIZE));
    expect(first.pageCount).toBeGreaterThanOrEqual(2);
    expect(first.items.every((item) => item.status === "draft" || item.status === "published" || item.status === "archived")).toBe(true);

    // Newest first: by createdAt, then id, both descending. Compared in microseconds, the precision
    // Postgres sorts by (a JS Date keeps only milliseconds, so two rows can tie there).
    const rows = await db
      .select({ id: images.id, createdAtMicros: sql<string>`(extract(epoch from ${images.createdAt}) * 1000000)::bigint` })
      .from(images)
      .where(inArray(images.id, first.items.map((item) => item.id)));
    const createdAt = new Map(rows.map((row) => [row.id, BigInt(row.createdAtMicros)]));
    const order = first.items.map((item) => [createdAt.get(item.id)!, item.id] as const);
    const sorted = [...order].sort((a, b) => (a[0] !== b[0] ? (b[0] > a[0] ? 1 : -1) : a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
    expect(order).toEqual(sorted);
    const minePageOne = first.items.map((item) => item.id).filter((id) => mine.includes(id));
    expect(minePageOne[0]).toBe(mine[48]);
    expect(minePageOne).toEqual([...mine].reverse().slice(0, minePageOne.length));

    const last = await listLibrary(ida, { page: 99_999 });
    expect(last.page).toBe(last.pageCount);
    expect(last.items.length).toBeGreaterThan(0);
    expect((await listLibrary(ida, { page: 0 })).page).toBe(1);
  });

  it("shows the title or Untitled image, the file's size, and a restricted image's client names", async () => {
    const clientId = await createTestClient(`Wall Client ${crypto.randomUUID()}`);
    const untitled = await createLibraryImage(ida, { title: null });
    const restricted = await createLibraryImage(ida, { title: "Quay" });
    const [{ version }] = await db.select({ version: images.version }).from(images).where(inArray(images.id, [restricted]));
    await saveAccess(ida, restricted, { version, visibility: "restricted", priceTier: "paid", clients: { added: [clientId], removed: [] } });

    await db.insert(fileVersions).values({ imageId: restricted, hash: crypto.randomUUID(), mediaType: "image/jpeg", byteSize: 1, width: 300, height: 200 });

    const { items } = await listLibrary(ida, { page: 1 });
    expect(items.find((item) => item.id === untitled)).toMatchObject({ title: "Untitled image", clientNames: [], width: null, height: null });
    const item = items.find((i) => i.id === restricted);
    expect(item).toMatchObject({ title: "Quay", visibility: "restricted", priceTier: "paid", status: "draft", processingState: "ready", width: 300, height: 200 });
    expect(item?.clientNames).toHaveLength(1);
    expect(item?.clientNames[0]).toMatch(/^Wall Client /);
  });
});

describe("listLibrary with a search and filters", () => {
  // A fresh client whose restricted list holds only this test's images, so the client filter scopes the
  // shared database to them and totals can be exact.
  async function scopedClient(): Promise<string> {
    return createTestClient(`Search Client ${crypto.randomUUID()}`);
  }
  async function listFor(clientId: string, ids: string[]) {
    await db.insert(imageClients).values(ids.map((imageId) => ({ imageId, clientId })));
  }
  const list = (clientId: string, q: string, filters: Partial<LibraryFilters> = {}, page = 1) =>
    listLibrary(ida, { page, q, filters: { ...NO_LIBRARY_FILTERS, ...filters, client: clientId } });

  it("counts the full filtered total and pages it newest first, with every row once across the pages", async () => {
    const clientId = await scopedClient();
    const { images: created } = await createUploadRows(db, ida, { filenames: Array.from({ length: 50 }, (_, i) => `scoped-${i}.jpg`) });
    const ids = created.map((row) => row.id);
    await listFor(clientId, ids);

    const first = await list(clientId, "");
    const second = await list(clientId, "", {}, 2);
    expect(first).toMatchObject({ total: 50, page: 1, pageCount: 2 });
    expect(second).toMatchObject({ total: 50, page: 2, pageCount: 2 });
    expect(first.items).toHaveLength(LIBRARY_PAGE_SIZE);
    expect(second.items).toHaveLength(2);
    const seen = [...first.items, ...second.items].map((item) => item.id);
    expect(seen).toEqual([...ids].reverse());
    // A page past the end of the filtered result gives its last page.
    expect((await list(clientId, "", {}, 9)).page).toBe(2);
  });

  it("returns only the images where every term matches, newest first, each once (keyword joins add no rows)", async () => {
    const clientId = await scopedClient();
    const older = await createLibraryImage(ida, { title: "Drone over the city", description: "Winter light.", keywords: ["city", "city centre", "winter city"] });
    const missing = await createLibraryImage(ida, { title: "Drone over the city", description: "Summer light.", keywords: ["city"] });
    const newer = await createLibraryImage(ida, { title: "Rooftops", description: "From a drone.", keywords: ["winter", "city"] });
    await listFor(clientId, [older, missing, newer]);

    const result = await list(clientId, "drone city winter");
    expect(result.total).toBe(2);
    expect(result.items.map((item) => item.id)).toEqual([newer, older]);
    expect((await list(clientId, "city")).total).toBe(3);
  });

  it("treats a blank search as none, and gives an empty page for no match", async () => {
    const clientId = await scopedClient();
    const id = await createLibraryImage(ida);
    await listFor(clientId, [id]);
    expect((await list(clientId, "   ")).total).toBe(1);
    expect(await list(clientId, "nomatch-xyz")).toMatchObject({ items: [], total: 0, page: 1, pageCount: 1 });
  });

  it("ANDs the search with the filters", async () => {
    const clientId = await scopedClient();
    const draft = await createLibraryImage(ida, { status: "draft", title: "Harbour at dawn" });
    const published = await createLibraryImage(ida, { status: "published", title: "Harbour at dusk", priceTier: "paid" });
    const archived = await createLibraryImage(ida, { status: "archived", title: "Harbour at noon" });
    const field = await createLibraryImage(ida, { status: "published", title: "Field", description: "Grass.", keywords: [] });
    await db.update(images).set({ dateTaken: "2025-03-01 12:00:00" }).where(eq(images.id, published));
    await listFor(clientId, [draft, published, archived, field]);

    // No status ticked means every status, archived included.
    expect((await list(clientId, "harbour")).total).toBe(3);
    expect((await list(clientId, "harbour", { status: ["published", "archived"] })).items.map((i) => i.id)).toEqual([archived, published]);
    expect((await list(clientId, "harbour", { price: ["paid"], from: "2025-03-01", to: "2025-03-01" })).items.map((i) => i.id)).toEqual([published]);
    expect((await list(clientId, "harbour", { from: "2025-03-02" })).total).toBe(0);
    expect((await list(clientId, "", { status: ["published"] })).total).toBe(2);
  });

  it("ignores bad params from the URL and lists as if they were not there", async () => {
    const query = parseLibraryQuery({ status: "foo", client: "abc", from: "2025-13-40" });
    expect(query).toEqual({ q: "", filters: NO_LIBRARY_FILTERS });
    const title = `Unique ${crypto.randomUUID()}`;
    const id = await createLibraryImage(ida, { title });
    expect((await listLibrary(ida, { page: 1, q: title, filters: query.filters })).items.map((item) => item.id)).toEqual([id]);
  });
});

describe("getLibraryImage", () => {
  it("returns the agency fields, keywords, clients and no missing fields for a complete draft", async () => {
    const id = await createLibraryImage(ida, { keywords: ["sea", "boat"] });
    expect(await getLibraryImage(ida, id)).toMatchObject({
      id,
      title: "Harbour",
      description: "Boats in a harbour.",
      altText: "Boats moored in a harbour.",
      keywords: ["boat", "sea"],
      clients: [],
      missingFields: [],
      version: 1,
    });
  });

  it("lists the missing agency fields in a fixed order", async () => {
    const lacking = await createLibraryImage(ida, { altText: null, keywords: [] });
    expect((await getLibraryImage(ida, lacking))?.missingFields).toEqual(["altText", "keywords"]);
    const empty = await createLibraryImage(ida, { title: "  ", description: null, altText: "", keywords: [] });
    expect((await getLibraryImage(ida, empty))?.missingFields).toEqual(["title", "description", "altText", "keywords"]);
  });

  it("returns null for an unknown image", async () => {
    expect(await getLibraryImage(ida, "019ab0c0-0000-7000-8000-00000000dead")).toBeNull();
  });
});

// The alt attribute of every Library tile and panel image (NFR-5a): the alt text, else the title, else
// "Untitled image", never empty.
describe("Library alt", () => {
  it("is the alt text, else the title, else Untitled image, on the wall and in the panel", async () => {
    const unique = crypto.randomUUID();
    const cases = [
      { title: `Fjord ${unique}`, altText: "A fjord at dawn.", alt: "A fjord at dawn." },
      { title: `Fjord ${unique} 2`, altText: null, alt: `Fjord ${unique} 2` },
      { title: `Fjord ${unique} 3`, altText: "  ", alt: `Fjord ${unique} 3` },
    ];
    for (const { title, altText, alt } of cases) {
      const id = await createLibraryImage(ida, { title, altText });
      const [item] = (await listLibrary(ida, { page: 1, q: title })).items.filter((listed) => listed.id === id);
      expect(item.alt).toBe(alt);
      expect((await getLibraryImage(ida, id))?.alt).toBe(alt);
    }
    // No title, or a whitespace-only one, and no alt text: "Untitled image". Found by a unique keyword.
    for (const title of [null, "   "]) {
      const keyword = `untitled${crypto.randomUUID().replaceAll("-", "")}`;
      const id = await createLibraryImage(ida, { title, altText: null, keywords: [keyword] });
      const { items } = await listLibrary(ida, { page: 1, q: keyword });
      expect(items.map((item) => [item.id, item.alt])).toEqual([[id, "Untitled image"]]);
      expect((await getLibraryImage(ida, id))?.alt).toBe("Untitled image");
    }
  });
});

describe("the Library reads need a staff Actor", () => {
  it("throw Forbidden for a contact", async () => {
    const id = await createLibraryImage(ida);
    await expect(listLibrary(jonas, { page: 1 })).rejects.toBeInstanceOf(Forbidden);
    await expect(getLibraryImage(jonas, id)).rejects.toBeInstanceOf(Forbidden);
  });
});
