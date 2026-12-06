import { rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { fileVersions, imageClients, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { completeUpload, createUploadRows } from "@/modules/images";
import { currentLicenceType, grantLicence, revokeLicences } from "@/modules/licences";
import { Forbidden } from "@/modules/shared/errors";
import { createTestClient, createTestContact } from "@/test/factories";
import { chunksOf, makeJpeg, useTempFileStore } from "@/test/images";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  clientMaySeeLocation,
  countOwnImages,
  getClientImage,
  listClientImages,
  listVisibleImagesForStaff,
  parseClientQuery,
  visibleImageIds,
  type ClientFilters,
  type ClientImage,
} from ".";

const db = getDb();
let ida: Actor;
let storeDir: string;
// Two fresh clients (AD-7): "listed" is on every restricted list below except A7's, which lists "other".
const contacts = {} as Record<"listed" | "other", Actor>;
let clientIds: Record<"listed" | "other", string>;

type Row = {
  row: string;
  status: "draft" | "published" | "archived";
  visibility: "internal" | "restricted" | "public";
  clients: ("listed" | "other")[];
  priceTier: "free" | "paid";
  // The listed client holds an active licence for it.
  licensed?: true;
};

// The access table (AD-6, AD-7). The licensed rows are licensed to the "listed" client only.
const ROWS: Row[] = [
  { row: "A1", status: "published", visibility: "public", clients: [], priceTier: "free" },
  { row: "A2", status: "published", visibility: "public", clients: [], priceTier: "paid" },
  { row: "A3", status: "published", visibility: "public", clients: [], priceTier: "paid", licensed: true },
  { row: "A4", status: "published", visibility: "restricted", clients: ["listed"], priceTier: "free" },
  { row: "A5", status: "published", visibility: "restricted", clients: ["listed"], priceTier: "paid" },
  { row: "A6", status: "published", visibility: "restricted", clients: ["listed"], priceTier: "paid", licensed: true },
  { row: "A7", status: "published", visibility: "restricted", clients: ["other"], priceTier: "free" },
  { row: "A8", status: "published", visibility: "restricted", clients: ["other"], priceTier: "paid", licensed: true },
  { row: "A9", status: "published", visibility: "internal", clients: [], priceTier: "free" },
  { row: "A10", status: "published", visibility: "internal", clients: [], priceTier: "paid", licensed: true },
  { row: "A11", status: "archived", visibility: "public", clients: [], priceTier: "free" },
  { row: "A12", status: "archived", visibility: "public", clients: [], priceTier: "paid", licensed: true },
  { row: "A13", status: "draft", visibility: "public", clients: [], priceTier: "free" },
  { row: "S4", status: "published", visibility: "restricted", clients: [], priceTier: "free" },
];

type Expected = null | { own: boolean; canDownload: boolean; canBuy: boolean };
const HIDDEN: Expected = null;
const OWN: Expected = { own: true, canDownload: true, canBuy: false };
const BUYABLE: Expected = { own: false, canDownload: false, canBuy: true };

// What each client gets, by row: null = not visible (404, absent from lists and counts).
const EXPECTED: Record<string, Record<"listed" | "other", Expected>> = {
  A1: { listed: { own: false, canDownload: true, canBuy: false }, other: { own: false, canDownload: true, canBuy: false } },
  A2: { listed: BUYABLE, other: BUYABLE },
  A3: { listed: OWN, other: BUYABLE },
  A4: { listed: OWN, other: HIDDEN },
  A5: { listed: BUYABLE, other: HIDDEN },
  A6: { listed: OWN, other: HIDDEN },
  A7: { listed: HIDDEN, other: OWN },
  A8: { listed: OWN, other: BUYABLE },
  A9: { listed: HIDDEN, other: HIDDEN },
  A10: { listed: OWN, other: HIDDEN },
  A11: { listed: HIDDEN, other: HIDDEN },
  A12: { listed: OWN, other: HIDDEN },
  A13: { listed: HIDDEN, other: HIDDEN },
  S4: { listed: HIDDEN, other: HIDDEN },
};

const ids = new Map<string, string>();

// A word only this file's images hold (in the access rows' alt text), so a search for it lists them and
// none of the images other test files publish at the same time.
const TOKEN = `tok${crypto.randomUUID().replaceAll("-", "")}`;

const CLIENT_IMAGE_KEYS = [
  "id",
  "title",
  "description",
  "altText",
  "keywords",
  "dateTaken",
  "cameraMake",
  "cameraModel",
  "lens",
  "exposureTime",
  "fNumber",
  "focalLength",
  "iso",
  "width",
  "height",
  "price",
  "fileVersionId",
  "own",
  "canDownload",
  "canBuy",
];

async function createRow(row: Row): Promise<string> {
  const id = await createLibraryImage(ida, {
    status: row.status,
    visibility: row.visibility,
    priceTier: row.priceTier,
    title: `Access ${row.row}`,
    altText: `Boats moored in a harbour ${TOKEN}.`,
    publishedAt: row.status === "draft" ? null : new Date(),
  });
  // GPS on every row, so the location check below has something to leak.
  await db.update(images).set({ latitude: 69.6489, longitude: 18.9553 }).where(eq(images.id, id));
  if (row.clients.length > 0) {
    await db.insert(imageClients).values(row.clients.map((key) => ({ imageId: id, clientId: clientIds[key] })));
  }
  if (row.licensed) await grant(contacts.listed, id);
  return id;
}

// A licence through the one grant path (AD-18), at the current price.
async function grant(actor: Actor, imageId: string) {
  const type = (await currentLicenceType(db))!;
  return db.transaction((tx) =>
    grantLicence(tx, actor, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: type.priceMinor, currency: type.currency }),
  );
}

// Every page of the contact's Find images list.
async function listAll(actor: Actor, query: { q?: string; filters?: ClientFilters } = {}): Promise<{ items: ClientImage[]; total: number }> {
  const first = await listClientImages(actor, { page: 1, ...query });
  const items = [...first.items];
  for (let page = 2; page <= first.pageCount; page += 1) items.push(...(await listClientImages(actor, { page, ...query })).items);
  return { items, total: first.total };
}

// The access rows (A1…S4) a list holds, by row name, in list order.
function rowsIn(items: ClientImage[]): string[] {
  const byId = new Map(ROWS.map((row) => [ids.get(row.row), row.row]));
  return items.flatMap((item) => (byId.has(item.id) ? [byId.get(item.id)!] : []));
}

const filters = (change: Partial<ClientFilters>): ClientFilters => ({ price: [], own: false, ...change });

beforeAll(async () => {
  storeDir = await useTempFileStore();
  ida = (await loginAs(fixtureUsers.ida)).actor;
  clientIds = { listed: await createTestClient("Listed Client AS"), other: await createTestClient("Other Client AS") };
  for (const key of ["listed", "other"] as const) {
    const { userId, clientId } = await createTestContact(clientIds[key]);
    contacts[key] = { userId, role: "contact", clientId };
  }
  for (const row of ROWS) ids.set(row.row, await createRow(row));
});

afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
});

describe("the access table", () => {
  const cases = ROWS.flatMap((row) => (["listed", "other"] as const).map((client) => [row.row, client] as const));

  it.each(cases)("%s for the %s client: getClientImage and the list agree with the table", async (row, client) => {
    const expected = EXPECTED[row][client];
    const image = await getClientImage(contacts[client], ids.get(row)!);
    const listed = (await listAll(contacts[client])).items.find((item) => item.id === ids.get(row));
    if (expected === null) {
      expect(image).toBeNull();
      expect(listed).toBeUndefined();
    } else {
      expect(image).toMatchObject(expected);
      expect(listed).toEqual(image);
    }
  });

  it("counts exactly the visible rows: the listed client sees A4, A5, A6, A10 and A12 that the other does not, the other A7", async () => {
    // Other test files publish public images concurrently, which both totals include. An attempt counts
    // only when each client's total is the same before and after the other's read, so no publish fell
    // between the two reads compared.
    let difference: number | null = null;
    for (let attempt = 0; attempt < 5 && difference === null; attempt += 1) {
      const other = (await listClientImages(contacts.other, { page: 1 })).total;
      const listed = (await listClientImages(contacts.listed, { page: 1 })).total;
      const otherAgain = (await listClientImages(contacts.other, { page: 1 })).total;
      const listedAgain = (await listClientImages(contacts.listed, { page: 1 })).total;
      if (other === otherAgain && listed === listedAgain) difference = listed - other;
    }
    expect(difference).toBe(4);
  });

  it("a revoked licence no longer makes an image own: a public paid one is buyable again, an internal one hidden", async () => {
    const publicPaid = await createRow({ row: "revoked public", status: "published", visibility: "public", clients: [], priceTier: "paid" });
    const internalPaid = await createRow({ row: "revoked internal", status: "published", visibility: "internal", clients: [], priceTier: "paid" });
    for (const imageId of [publicPaid, internalPaid]) {
      const { licence } = await grant(contacts.listed, imageId);
      expect(await getClientImage(contacts.listed, imageId)).toMatchObject(OWN!);
      await revokeLicences(ida, { imageId, licenceIds: [licence.id], reason: "Access test" });
    }
    expect(await getClientImage(contacts.listed, publicPaid)).toMatchObject(BUYABLE!);
    expect(await getClientImage(contacts.listed, internalPaid)).toBeNull();
  });
});

describe("listClientImages", () => {
  it("lists newest first, and a page past the end gives the last page", async () => {
    const { items } = await listAll(contacts.listed);
    const order = items.map((item) => item.id).filter((id) => ["A1", "A2", "A4", "A5"].some((row) => ids.get(row) === id));
    expect(order).toEqual(["A5", "A4", "A2", "A1"].map((row) => ids.get(row)));

    const last = await listClientImages(contacts.listed, { page: 9999 });
    expect(last.page).toBe(last.pageCount);
    expect(last.items.length).toBeGreaterThan(0);
  });

  it("is refused to staff", async () => {
    await expect(listClientImages(ida, { page: 1 })).rejects.toThrow(Forbidden);
    await expect(getClientImage(ida, ids.get("A1")!)).rejects.toThrow(Forbidden);
  });
});

describe("client search and filters (Story 4.4)", () => {
  // The rows the listed client may see, newest first (created in table order), and its own ones.
  const visible = ROWS.filter((row) => EXPECTED[row.row].listed !== null).map((row) => row.row).toReversed();
  const own = ROWS.filter((row) => EXPECTED[row.row].listed?.own).map((row) => row.row).toReversed();

  // A published public image with the given fields, for the search cases.
  async function searchImage(fields: { title?: string; description?: string; altText?: string; keywords?: string[]; placeName?: string }) {
    const { placeName, ...state } = fields;
    const id = await createLibraryImage(ida, {
      status: "published",
      visibility: "public",
      title: "Search case",
      description: null,
      altText: null,
      keywords: [],
      publishedAt: new Date(),
      ...state,
    });
    if (placeName) await db.update(images).set({ placeName }).where(eq(images.id, id));
    return id;
  }

  it("matches alt text; hidden rows never match; the total is the number of items, newest first", async () => {
    const { items, total } = await listAll(contacts.listed, { q: TOKEN.toUpperCase() });
    expect(rowsIn(items)).toEqual(visible);
    for (const hidden of ["A7", "A9", "A11", "A13", "S4"]) expect(rowsIn(items)).not.toContain(hidden);
    expect(total).toBe(items.length);
  });

  it("never matches place name", async () => {
    const word = `place${crypto.randomUUID().replaceAll("-", "")}`;
    const id = await searchImage({ placeName: `Harbour ${word}` });
    expect(await getClientImage(contacts.listed, id)).not.toBeNull();
    expect(await listClientImages(contacts.listed, { page: 1, q: word })).toMatchObject({ items: [], total: 0 });
  });

  it("matches title, description and keywords, and needs every term, in any letter case", async () => {
    const tok = crypto.randomUUID().replaceAll("-", "");
    const both = await searchImage({ title: `Fjord${tok} view`, description: `Early morning${tok} light.` });
    const keyword = await searchImage({ keywords: [`fjord${tok}`, `morning${tok}`] });
    await searchImage({ title: `fjord${tok} only` });
    const { items, total } = await listAll(contacts.listed, { q: `fjord${tok} MORNING${tok.toUpperCase()}` });
    expect(items.map((item) => item.id)).toEqual([keyword, both]);
    expect(total).toBe(2);
  });

  it("Only my images gives the client's own images, the same number countOwnImages gives", async () => {
    const mine = await listAll(contacts.listed, { filters: filters({ own: true }) });
    expect(rowsIn(mine.items)).toEqual(own);
    expect(mine.items.every((item) => item.own)).toBe(true);
    expect(mine.total).toBe(6);
    expect(await countOwnImages(contacts.listed)).toBe(6);
    // The other client owns A7 only (free, restricted to it); A8 is listed to it but licensed to "listed".
    expect(rowsIn((await listAll(contacts.other, { filters: filters({ own: true }) })).items)).toEqual(["A7"]);
  });

  it("filters by price tier: an own paid image is Paid", async () => {
    const paid = await listAll(contacts.listed, { q: TOKEN, filters: filters({ price: ["paid"] }) });
    expect(rowsIn(paid.items)).toEqual(visible.filter((row) => ROWS.find((r) => r.row === row)!.priceTier === "paid"));
    expect(rowsIn(paid.items)).toEqual(expect.arrayContaining(["A3", "A6", "A8", "A10", "A12"]));
    const free = await listAll(contacts.listed, { q: TOKEN, filters: filters({ price: ["free"] }) });
    expect(rowsIn(free.items)).toEqual(["A4", "A1"]);
    const either = await listAll(contacts.listed, { q: TOKEN, filters: filters({ price: ["free", "paid"] }) });
    expect(rowsIn(either.items)).toEqual(visible);
  });

  it("filters by date taken, both days inclusive, and leaves out undated images", async () => {
    const tok = `dated${crypto.randomUUID().replaceAll("-", "")}`;
    const january = await searchImage({ title: tok });
    const june = await searchImage({ title: tok });
    await searchImage({ title: tok });
    await db.update(images).set({ dateTaken: "2025-01-01 08:00:00" }).where(eq(images.id, january));
    await db.update(images).set({ dateTaken: "2025-06-15 23:30:00" }).where(eq(images.id, june));
    const listed = async (change: Partial<ClientFilters>) =>
      (await listAll(contacts.listed, { q: tok, filters: filters(change) })).items.map((item) => item.id);
    expect(await listed({})).toHaveLength(3);
    expect(await listed({ from: "2025-01-01", to: "2025-06-15" })).toEqual([june, january]);
    expect(await listed({ from: "2025-01-02" })).toEqual([june]);
    expect(await listed({ to: "2025-01-01" })).toEqual([january]);
    expect(await listed({ from: "2025-06-16" })).toEqual([]);
  });

  it("a client with no own images has none to list and counts 0", async () => {
    const { userId, clientId } = await createTestContact(await createTestClient("No Own Images AS"));
    const contact: Actor = { userId, role: "contact", clientId };
    expect(await countOwnImages(contact)).toBe(0);
    expect(await listClientImages(contact, { page: 1, filters: filters({ own: true }) })).toMatchObject({ items: [], total: 0, page: 1 });
  });

  it("countOwnImages is refused to staff", async () => {
    await expect(countOwnImages(ida)).rejects.toThrow(Forbidden);
  });
});

describe("parseClientQuery", () => {
  it("reads the search, the price tiers, the dates and Only my images", () => {
    expect(parseClientQuery({ q: "  fjord   morning ", price: ["paid", "free"], from: "2025-01-01", to: "2025-12-31", own: "1" })).toEqual({
      q: "fjord morning",
      filters: { price: ["free", "paid"], from: "2025-01-01", to: "2025-12-31", own: true },
    });
    expect(parseClientQuery({})).toEqual({ q: "", filters: { price: [], own: false } });
  });

  it("drops bad values without an error", () => {
    expect(
      parseClientQuery({ q: ["first", "second"], price: ["bogus", "paid", "paid"], from: "2025-13-01", to: "0000-01-01", own: "yes", page: "x" }),
    ).toEqual({ q: "first", filters: { price: ["paid"], own: false } });
    expect(parseClientQuery({ price: "free", from: ["2025-02-03", "2025-04-05"], own: ["1", "0"] })).toEqual({
      q: "",
      filters: { price: ["free"], from: "2025-02-03", own: true },
    });
  });
});

describe("getClientImage", () => {
  it("returns null for an id that does not exist or is not a UUID", async () => {
    expect(await getClientImage(contacts.listed, crypto.randomUUID())).toBeNull();
    expect(await getClientImage(contacts.listed, "not-a-uuid")).toBeNull();
  });

  it("builds the ClientImage from the fixed field list, with no location, client list or staff fields", async () => {
    const image = (await getClientImage(contacts.listed, ids.get("A4")!))!;
    expect(Object.keys(image).sort()).toEqual([...CLIENT_IMAGE_KEYS].sort());
    const json = JSON.stringify(image);
    for (const leak of ["69.6489", "18.9553", "Listed Client AS", "Other Client AS", "library-", "staff", "restricted"]) {
      expect(json).not.toContain(leak);
    }
    expect(image).toMatchObject({ title: "Access A4", description: "Boats in a harbour.", keywords: ["harbour"], price: "free" });
  });

  it("gives a paid image the current licence type's price, and an untitled image the fallback title", async () => {
    const type = (await currentLicenceType(db))!;
    const image = await getClientImage(contacts.listed, ids.get("A2")!);
    expect(image?.price).toEqual({ licenceTypeId: type.id, priceMinor: 9000, currency: "USD" });

    const untitled = await createLibraryImage(ida, { status: "published", visibility: "public", title: null, publishedAt: new Date() });
    expect((await getClientImage(contacts.listed, untitled))?.title).toBe("Untitled image");
  });

  it("gives the latest file version's id and oriented size", async () => {
    const bytes = await makeJpeg({ width: 64, height: 48 });
    const {
      images: [row],
    } = await createUploadRows(db, ida, { filenames: ["access-upload.jpg"] });
    await completeUpload(ida, row.id, chunksOf(bytes), bytes.length);
    await db.update(images).set({ status: "published", visibility: "public", publishedAt: new Date() }).where(eq(images.id, row.id));
    const [version] = await db.select({ id: fileVersions.id }).from(fileVersions).where(eq(fileVersions.imageId, row.id));

    expect(await getClientImage(contacts.other, row.id)).toMatchObject({ fileVersionId: version.id, width: 64, height: 48 });
    expect(await getClientImage(contacts.other, ids.get("A1")!)).toMatchObject({ fileVersionId: null, width: null, height: null });
  });
});

// Story 5.4: the Licences tab links a row to its image only when it is visible now, decided in one query.
describe("visibleImageIds", () => {
  it.each(["listed", "other"] as const)("gives the %s client exactly the rows getClientImage returns, ignoring bad ids", async (client) => {
    const visible = await visibleImageIds(contacts[client], [...ids.values(), "not-a-uuid", crypto.randomUUID()]);
    const expected = ROWS.filter((row) => EXPECTED[row.row][client] !== null).map((row) => ids.get(row.row)!);
    expect([...visible].sort()).toEqual(expected.sort());
    // Archived and licensed (A12) stays visible to the holder; archived without a licence (A11) and internal (A9) do not.
    if (client === "listed") {
      expect(visible.has(ids.get("A12")!)).toBe(true);
      expect(visible.has(ids.get("A11")!)).toBe(false);
      expect(visible.has(ids.get("A9")!)).toBe(false);
    }
  });

  it("gives an empty set for no ids or only bad ids, and is refused to staff", async () => {
    expect(await visibleImageIds(contacts.listed, [])).toEqual(new Set());
    expect(await visibleImageIds(contacts.listed, ["not-a-uuid"])).toEqual(new Set());
    await expect(visibleImageIds(ida, [ids.get("A1")!])).rejects.toThrow(Forbidden);
  });

  it("drops an image once its only licence is revoked", async () => {
    const id = await createLibraryImage(ida, { status: "published", visibility: "internal", priceTier: "paid", title: "Access revoked", publishedAt: new Date() });
    // A fresh client, so the access table's clients keep their counts.
    const { userId, clientId } = await createTestContact(await createTestClient("Revoked Client AS"));
    const holder: Actor = { userId, role: "contact", clientId };
    const { licence } = await grant(holder, id);
    expect(await visibleImageIds(holder, [id])).toEqual(new Set([id]));
    await revokeLicences(ida, { imageId: id, licenceIds: [licence.id], reason: "Access test" });
    expect(await visibleImageIds(holder, [id])).toEqual(new Set());
  });
});

// Story 2.5: the staff client card reads the client's visible images through the same visibleTo condition.
describe("listVisibleImagesForStaff", () => {
  // The client's first Find images page and the staff list, read while no other test file published in
  // between: an attempt counts only when the client's page is the same before and after the staff read.
  async function readBoth(client: "listed" | "other", limit?: number) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const before = await listClientImages(contacts[client], { page: 1 });
      const staff = await listVisibleImagesForStaff(ida, clientIds[client], limit);
      const after = await listClientImages(contacts[client], { page: 1 });
      const same = before.total === after.total && before.items.map((item) => item.id).join() === after.items.map((item) => item.id).join();
      if (same) return { client: after, staff };
    }
    throw new Error("Other test files kept publishing; no stable read.");
  }

  it.each(["listed", "other"] as const)("gives staff the %s client's own Find images ids, total and own flags", async (client) => {
    const { client: own, staff } = await readBoth(client);
    expect(staff.total).toBe(own.total);
    expect(staff.items.map((item) => item.id)).toEqual(own.items.map((item) => item.id));
    expect(staff.items.map((item) => item.own)).toEqual(own.items.map((item) => item.own));
    // Every access row the client may see is counted, archived and internal licensed ones included (A10, A12).
    const visibleRows = ROWS.filter((row) => EXPECTED[row.row][client] !== null).map((row) => ids.get(row.row));
    const all = await listVisibleImagesForStaff(ida, clientIds[client], 100000);
    expect(all.items.map((item) => item.id)).toEqual(expect.arrayContaining(visibleRows));
    for (const row of ROWS.filter((r) => EXPECTED[r.row][client] === null)) {
      expect(all.items.map((item) => item.id)).not.toContain(ids.get(row.row));
    }
  });

  it("truncates the items to the limit but counts them all, with a title and a never-empty alt", async () => {
    const { client: own, staff } = await readBoth("listed", 2);
    expect(staff.items).toHaveLength(2);
    expect(staff.total).toBe(own.total);
    expect(staff.items.map((item) => item.id)).toEqual(own.items.slice(0, 2).map((item) => item.id));
    for (const item of staff.items) {
      expect(item.title.trim()).not.toBe("");
      expect(item.alt.trim()).not.toBe("");
    }
  });

  it("gives nothing for an id that is not a UUID, and is refused to a contact", async () => {
    expect(await listVisibleImagesForStaff(ida, "not-a-uuid")).toEqual({ total: 0, items: [] });
    await expect(listVisibleImagesForStaff(contacts.listed, clientIds.listed)).rejects.toThrow(Forbidden);
  });
});

it("clientMaySeeLocation is false in v1", () => {
  expect(clientMaySeeLocation()).toBe(false);
});
