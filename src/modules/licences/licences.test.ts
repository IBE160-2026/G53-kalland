import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { imageClients, images, licences, licenceTexts, licenceTypes, users } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import type { Actor } from "@/modules/auth";
import { Forbidden } from "@/modules/shared/errors";
import { createUploadRows } from "@/modules/images";
import { createTestClient, createTestContact } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  activeLicenceCount,
  checkOut,
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  formatAmount,
  formatPrice,
  getActiveImageLicence,
  getClientLicence,
  grantFreeLicence,
  grantLicence,
  listClientLicences,
  LICENCE_LOG_PAGE_SIZE,
  listLicences,
  NO_LICENCE_LOG_FILTERS,
  type LicenceLogFilters,
  type LicenceType,
} from ".";

const db = getDb();

async function counts() {
  const [types] = await db.select({ n: sql<number>`count(*)::int` }).from(licenceTypes);
  const [texts] = await db.select({ n: sql<number>`count(*)::int` }).from(licenceTexts);
  return { types: types.n, texts: texts.n };
}

describe("ensureStandardLicenceType", () => {
  // The Vitest global setup has already seeded the test database once.
  it("leaves exactly one licence type with text version 1, however often and concurrently it runs", async () => {
    await Promise.all([ensureStandardLicenceType(db), ensureStandardLicenceType(db), ensureStandardLicenceType(db)]);
    await db.transaction((tx) => ensureStandardLicenceType(tx));
    expect(await counts()).toEqual({ types: 1, texts: 1 });

    const type = await currentLicenceType(db);
    expect(type).toMatchObject({ name: "Standard commercial use", priceMinor: 9000, currency: "USD" });
    const texts = await db.select({ version: licenceTexts.version, body: licenceTexts.body }).from(licenceTexts).where(eq(licenceTexts.licenceTypeId, type!.id));
    expect(texts).toHaveLength(1);
    expect(texts[0].version).toBe(1);
    expect(texts[0].body.length).toBeGreaterThan(0);
  });
});

describe("currentLicenceText", () => {
  it("returns the id and body of the latest text version, and null for a type without text", async () => {
    const type = await currentLicenceType(db);
    const v1 = await currentLicenceText(db, type!.id);
    expect(v1?.body).toMatch(/^The client may use the image/);
    expect(v1?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await currentLicenceText(db, crypto.randomUUID())).toBeNull();

    // Version 2 inside a transaction that is rolled back, so other test files never see it.
    const rollback = new Error("rollback");
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(licenceTexts).values({ licenceTypeId: type!.id, version: 2, body: "Version two." });
        expect((await currentLicenceText(tx, type!.id))?.body).toBe("Version two.");
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await currentLicenceText(db, type!.id)).toEqual(v1);
  });
});

describe("formatPrice", () => {
  it.each([
    [9000, "90 USD"],
    [0, "0 USD"],
    [9050, "90.50 USD"],
    [9005, "90.05 USD"],
    [99, "0.99 USD"],
  ])("formats %i minor units as %s", (minor, expected) => {
    expect(formatPrice(minor, "USD")).toBe(expected);
  });

  it.each([-1, 1.5, Number.NaN])("refuses %d", (minor) => {
    expect(() => formatPrice(minor, "USD")).toThrow(RangeError);
    expect(() => formatAmount(minor)).toThrow(RangeError);
  });

  it("gives the amount in major units without the currency, for the NFR-7 price message", () => {
    expect(formatAmount(9000)).toBe("90");
    expect(formatAmount(12050)).toBe("120.50");
  });
});

// Story 1.9: the grant path, single-image checkout and the logs. Every test uses fresh clients, contacts
// and images (AD-7), so other test files never see these licences change their access rows.
let ida: Actor;
let type: LicenceType;

// A contact of a fresh client, or of the given one.
async function newContact(clientId?: string): Promise<Extract<Actor, { role: "contact" }>> {
  const contact = await createTestContact(clientId ?? (await createTestClient("Licence Client AS")));
  return { userId: contact.userId, role: "contact", clientId: contact.clientId };
}

// A published image in the given state, titled uniquely.
async function newImage(state: { visibility?: "internal" | "restricted" | "public"; priceTier?: "free" | "paid"; title?: string | null } = {}) {
  return createLibraryImage(ida, {
    status: "published",
    visibility: "public",
    priceTier: "paid",
    title: `Licence ${crypto.randomUUID()}`,
    publishedAt: new Date(),
    ...state,
  });
}

async function licenceRows(clientId: string, imageId: string) {
  return db.select().from(licences).where(and(eq(licences.clientId, clientId), eq(licences.imageId, imageId)));
}

async function titleOf(imageId: string): Promise<string> {
  const [row] = await db.select({ title: images.title }).from(images).where(eq(images.id, imageId));
  return row.title ?? "";
}

function line(imageId: string, title: string, seenPriceMinor = 9000) {
  return { imageId, licenceTypeId: type.id, seenPriceMinor, seenTitle: title };
}

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  type = (await currentLicenceType(db))!;
});

describe("grantLicence", () => {
  it("stores the client, contact, source, image, its title, licence type, text version, price, currency and time", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const before = new Date();
    const { licence, created } = await db.transaction((tx) =>
      grantLicence(tx, contact, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: 9000, currency: "USD" }),
    );
    const text = await currentLicenceText(db, type.id);
    expect(created).toBe(true);
    expect(licence).toMatchObject({
      tenantId: DEFAULT_TENANT_ID,
      clientId: contact.clientId,
      contactId: contact.userId,
      imageId,
      imageTitle: await titleOf(imageId),
      licenceTypeId: type.id,
      licenceTextId: text!.id,
      source: "purchase",
      priceMinor: 9000,
      currency: "USD",
      revokedAt: null,
    });
    expect(licence.createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
  });

  it("keeps the raw title: null for an untitled image", async () => {
    const contact = await newContact();
    const imageId = await newImage({ title: null });
    const { licence } = await grantLicence(db, contact, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: 9000, currency: "USD" });
    expect(licence.imageTitle).toBeNull();
  });

  it("returns the existing licence with created = false when the client already holds one, also in parallel (S5)", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const grant = () =>
      db.transaction((tx) => grantLicence(tx, contact, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: 9000, currency: "USD" }));
    const results = await Promise.all([grant(), grant(), grant()]);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.licence.id)).size).toBe(1);
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("allows a new licence once the active one is revoked", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const input = { imageId, source: "purchase" as const, licenceTypeId: type.id, priceMinor: 9000, currency: "USD" };
    const first = await grantLicence(db, contact, input);
    await db.update(licences).set({ revokedAt: new Date() }).where(eq(licences.id, first.licence.id));
    const second = await grantLicence(db, contact, input);
    expect(second.created).toBe(true);
    expect(second.licence.id).not.toBe(first.licence.id);
  });

  it("is refused to staff", async () => {
    const imageId = await newImage();
    await expect(grantLicence(db, ida, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: 9000, currency: "USD" })).rejects.toThrow(Forbidden);
  });
});

describe("grantFreeLicence", () => {
  it("records 0 in the licence type's currency, under its current text, as a free download", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const text = await currentLicenceText(db, type.id);
    const { licence, created } = await grantFreeLicence(db, contact, imageId);
    expect(created).toBe(true);
    expect(licence).toMatchObject({ source: "free_download", priceMinor: 0, currency: type.currency, licenceTypeId: type.id, licenceTextId: text!.id });
    const again = await grantFreeLicence(db, contact, imageId);
    expect(again).toMatchObject({ created: false, licence: { id: licence.id } });
  });

  it("is refused to staff", async () => {
    await expect(grantFreeLicence(db, ida, await newImage())).rejects.toThrow(Forbidden);
  });
});

describe("checkOut", () => {
  it("records one purchase at the current price for a buyable image", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const title = await titleOf(imageId);
    const result = await checkOut(contact, line(imageId, title));
    expect(result).toEqual({ ok: true, licenceId: expect.any(String) });
    const rows = await licenceRows(contact.clientId, imageId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: (result as { licenceId: string }).licenceId, source: "purchase", contactId: contact.userId, priceMinor: 9000, currency: "USD", imageTitle: title });
  });

  it("records nothing when the price changed, and records the licence at the new price once confirmed", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const title = await titleOf(imageId);
    expect(await checkOut(contact, line(imageId, title, 8000))).toEqual({
      priceChanged: true,
      title,
      licenceTypeId: type.id,
      oldMinor: 8000,
      newMinor: 9000,
      currency: "USD",
    });
    expect(await checkOut(contact, { ...line(imageId, title), licenceTypeId: crypto.randomUUID() })).toMatchObject({ priceChanged: true });
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);

    expect(await checkOut(contact, line(imageId, title, 9000))).toMatchObject({ ok: true });
    expect((await licenceRows(contact.clientId, imageId)).map((row) => row.priceMinor)).toEqual([9000]);
  });

  it.each([
    ["hidden (internal)", { visibility: "internal" as const }],
    ["hidden (restricted, not on the list)", { visibility: "restricted" as const }],
    ["now free", { priceTier: "free" as const }],
  ])("removes a line that is %s, with the title the form sent, and records nothing", async (_, state) => {
    const contact = await newContact();
    const imageId = await newImage(state);
    expect(await checkOut(contact, line(imageId, "The title I saw"))).toEqual({ removed: true, title: "The title I saw" });
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);
  });

  it("removes a line the client already holds, and records nothing more", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const title = await titleOf(imageId);
    expect(await checkOut(contact, line(imageId, title))).toMatchObject({ ok: true });
    expect(await checkOut(contact, line(imageId, title))).toEqual({ removed: true, title });
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("refuses a direct request for a free or own image at the write function (S7)", async () => {
    const contact = await newContact();
    const free = await newImage({ priceTier: "free" });
    const own = await newImage({ visibility: "restricted", priceTier: "free" });
    await db.insert(imageClients).values({ imageId: own, clientId: contact.clientId });
    for (const imageId of [free, own]) {
      expect(await checkOut(contact, line(imageId, "Sent directly"))).toEqual({ removed: true, title: "Sent directly" });
      expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);
    }
  });

  it("records exactly one active licence when two checkouts of one image run in parallel for one client (S5)", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const imageId = await newImage();
    const title = await titleOf(imageId);
    const results = await Promise.all([checkOut(contact, line(imageId, title)), checkOut(colleague, line(imageId, title))]);
    expect(results.filter((result) => "ok" in result)).toHaveLength(1);
    expect(results.filter((result) => "removed" in result)).toEqual([{ removed: true, title }]);
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("is refused to staff", async () => {
    await expect(checkOut(ida, line(crypto.randomUUID(), "x"))).rejects.toThrow(Forbidden);
  });
});

describe("activeLicenceCount", () => {
  it("counts the image's licences that are not revoked, and is refused to a contact", async () => {
    const imageId = await newImage();
    expect(await activeLicenceCount(ida, imageId)).toBe(0);
    const input = { imageId, source: "purchase" as const, licenceTypeId: type.id, priceMinor: 9000, currency: "USD" };
    const grants = [];
    for (let n = 0; n < 3; n += 1) grants.push(await grantLicence(db, await newContact(), input));
    expect(await activeLicenceCount(ida, imageId)).toBe(3);
    await db.update(licences).set({ revokedAt: new Date() }).where(eq(licences.id, grants[0].licence.id));
    expect(await activeLicenceCount(ida, imageId)).toBe(2);
    await expect(activeLicenceCount(await newContact(), imageId)).rejects.toThrow(Forbidden);
  });
});

// Story 5.5: the staff transaction log, filtered and paged. Each test filters on its own fresh client, so
// licences from other tests never land in its rows.
describe("listLicences", () => {
  function filters(set: Partial<LicenceLogFilters> = {}): LicenceLogFilters {
    return { ...NO_LICENCE_LOG_FILTERS, ...set };
  }

  async function ofClient(clientId: string, set: Partial<LicenceLogFilters> = {}, page = 1) {
    return listLicences(ida, { page, filters: filters({ client: clientId, ...set }) });
  }

  // Licences inserted for this test's own client and images, with the price and time given.
  async function insertLicences(clientId: string, contactId: string, rows: { priceMinor: number; createdAt?: Date }[]) {
    const {
      images: created,
    } = await createUploadRows(db, ida, { filenames: rows.map(() => `log-${crypto.randomUUID()}.jpg`) });
    const text = (await currentLicenceText(db, type.id))!;
    return db
      .insert(licences)
      .values(
        rows.map((row, n) => ({
          tenantId: DEFAULT_TENANT_ID,
          clientId,
          contactId,
          imageId: created[n].id,
          imageTitle: `Log ${n}`,
          licenceTypeId: type.id,
          licenceTextId: text.id,
          source: row.priceMinor > 0 ? ("purchase" as const) : ("free_download" as const),
          priceMinor: row.priceMinor,
          currency: "USD",
          ...(row.createdAt && { createdAt: row.createdAt }),
        })),
      )
      .returning({ id: licences.id });
  }

  it("lists the client's licences newest first, with client, contact, title (or the fallback), licence type, price and source", async () => {
    const contact = await newContact();
    const first = await newImage();
    const second = await newImage({ title: null });
    await checkOut(contact, line(first, await titleOf(first)));
    await checkOut(contact, line(second, "Untitled image"));

    const ours = await db.select({ id: licences.id, imageId: licences.imageId }).from(licences).where(eq(licences.clientId, contact.clientId));
    const idOf = (imageId: string) => ours.find((row) => row.imageId === imageId)!.id;
    const result = await ofClient(contact.clientId);
    expect(result).toMatchObject({ total: 2, page: 1, pageCount: 1 });
    expect(result.rows.map((row) => row.id)).toEqual([idOf(second), idOf(first)]);
    expect(result.rows[0]).toMatchObject({ clientName: "Licence Client AS", contactName: "Factory Contact", source: "purchase" });
    expect(result.rows[0]).toMatchObject({
      imageTitle: "Untitled image",
      licenceTypeName: "Standard commercial use",
      priceMinor: 9000,
      currency: "USD",
    });
    expect(result.rows[1].imageTitle).toBe(await titleOf(first));
  });

  it("without filters counts every client's licences and gives at most 50 on a page", async () => {
    const contact = await newContact();
    await insertLicences(contact.clientId, contact.userId, [{ priceMinor: 9000 }]);
    // Other test files may grant licences meanwhile, so the total is at least the count read first.
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(licences);
    const all = await listLicences(ida, { page: 1, filters: filters() });
    expect(all.total).toBeGreaterThanOrEqual(n);
    expect(all.rows).toHaveLength(Math.min(all.total, LICENCE_LOG_PAGE_SIZE));
    expect(all.pageCount).toBe(Math.ceil(all.total / LICENCE_LOG_PAGE_SIZE));
  });

  it("is refused to contacts", async () => {
    await expect(listLicences(await newContact(), { page: 1, filters: filters() })).rejects.toThrow(Forbidden);
  });

  it("keeps the facts from grant time: a later title change does not change the licence (AD-18)", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const title = await titleOf(imageId);
    const { licenceId } = (await checkOut(contact, line(imageId, title))) as { licenceId: string };
    // The image is this test's own, so renaming it touches nothing another test reads.
    await db.update(images).set({ title: "Renamed after the grant" }).where(eq(images.id, imageId));

    expect((await ofClient(contact.clientId)).rows.find((row) => row.id === licenceId)?.imageTitle).toBe(title);
    expect((await getClientLicence(contact, licenceId))?.imageTitle).toBe(title);
  });

  it("filters on one client: only its licences, and none for a client id that does not exist", async () => {
    const a = await newContact();
    const b = await newContact();
    const [mine] = await insertLicences(a.clientId, a.userId, [{ priceMinor: 9000 }]);
    const [theirs] = await insertLicences(b.clientId, b.userId, [{ priceMinor: 9000 }]);
    expect((await ofClient(a.clientId)).rows.map((row) => row.id)).toEqual([mine.id]);
    expect((await ofClient(b.clientId)).rows.map((row) => row.id)).toEqual([theirs.id]);
    expect(await ofClient(crypto.randomUUID())).toEqual({ rows: [], total: 0, page: 1, pageCount: 1 });
  });

  it("filters on the licence's Europe/Oslo day, both ends inclusive: 23:30 UTC on 31 January is 1 February", async () => {
    const contact = await newContact();
    const [late] = await insertLicences(contact.clientId, contact.userId, [{ priceMinor: 9000, createdAt: new Date("2025-01-31T23:30:00Z") }]);
    const ids = async (set: Partial<LicenceLogFilters>) => (await ofClient(contact.clientId, set)).rows.map((row) => row.id);

    expect(await ids({ from: "2025-02-01", to: "2025-02-01" })).toEqual([late.id]);
    expect(await ids({ from: "2025-02-01" })).toEqual([late.id]);
    expect(await ids({ to: "2025-02-01" })).toEqual([late.id]);
    expect(await ids({ to: "2025-01-31" })).toEqual([]);
    expect(await ids({ from: "2025-02-02" })).toEqual([]);
    // An inverted range is not applied.
    expect(await ids({ from: "2025-03-01", to: "2025-01-01", rangeInverted: true })).toEqual([late.id]);
  });

  it("Paid only keeps licences with a price above 0, ANDed with the other filters", async () => {
    const contact = await newContact();
    const [paid, free] = await insertLicences(contact.clientId, contact.userId, [
      { priceMinor: 9000, createdAt: new Date("2025-05-10T10:00:00Z") },
      { priceMinor: 0, createdAt: new Date("2025-05-11T10:00:00Z") },
    ]);
    expect((await ofClient(contact.clientId)).rows.map((row) => row.id)).toEqual([free.id, paid.id]);
    expect((await ofClient(contact.clientId, { paid: true })).rows.map((row) => row.id)).toEqual([paid.id]);
    expect((await ofClient(contact.clientId, { paid: true, from: "2025-05-11" })).rows).toEqual([]);
    expect((await ofClient(contact.clientId, { from: "2025-05-11" })).rows.map((row) => row.id)).toEqual([free.id]);
  });

  it("pages at 50 with the filters kept: 51 matching licences give 50 and 1, and a page past the end gives the last", async () => {
    const contact = await newContact();
    const base = Date.parse("2025-06-01T08:00:00Z");
    const inserted = await insertLicences(contact.clientId, contact.userId, [
      ...Array.from({ length: 51 }, (_, n) => ({ priceMinor: 9000, createdAt: new Date(base + n * 60_000) })),
      { priceMinor: 0, createdAt: new Date(base + 51 * 60_000) },
    ]);
    const paidIds = inserted.slice(0, 51).map((row) => row.id).reverse();

    const first = await ofClient(contact.clientId, { paid: true }, 1);
    expect(first).toMatchObject({ total: 51, page: 1, pageCount: 2 });
    expect(first.rows.map((row) => row.id)).toEqual(paidIds.slice(0, 50));
    const second = await ofClient(contact.clientId, { paid: true }, 2);
    expect(second).toMatchObject({ total: 51, page: 2, pageCount: 2 });
    expect(second.rows.map((row) => row.id)).toEqual([paidIds[50]]);
    expect(await ofClient(contact.clientId, { paid: true }, 99)).toEqual(second);
    expect(await ofClient(contact.clientId)).toMatchObject({ total: 52, pageCount: 2 });
  });

  // SC-5: a licence by checkout and one by free download carry every FR-23 fact, and show in both logs.
  it("records a checkout and a free download with every fact, in the client's history and the staff log (SC-5)", async () => {
    const contact = await newContact();
    const paidImage = await newImage();
    const freeImage = await newImage({ priceTier: "free" });
    const paidTitle = await titleOf(paidImage);
    const before = new Date(Date.now() - 1000);
    const { licenceId: paidId } = (await checkOut(contact, line(paidImage, paidTitle))) as { licenceId: string };
    const { licence: free } = await db.transaction((tx) => grantFreeLicence(tx, contact, freeImage));
    const text = (await currentLicenceText(db, type.id))!;

    const stored = await db.select().from(licences).where(eq(licences.clientId, contact.clientId));
    const facts = { tenantId: DEFAULT_TENANT_ID, clientId: contact.clientId, contactId: contact.userId, licenceTypeId: type.id, licenceTextId: text.id, currency: "USD" };
    expect(stored.find((row) => row.id === paidId)).toMatchObject({ ...facts, imageId: paidImage, imageTitle: paidTitle, source: "purchase", priceMinor: 9000 });
    expect(stored.find((row) => row.id === free.id)).toMatchObject({ ...facts, imageId: freeImage, imageTitle: await titleOf(freeImage), source: "free_download", priceMinor: 0 });
    for (const row of stored) expect(row.createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime());

    expect((await listClientLicences(contact)).map((row) => row.id).toSorted()).toEqual([paidId, free.id].toSorted());
    const log = await ofClient(contact.clientId);
    expect(log.rows.map((row) => [row.id, row.source, row.priceMinor]).toSorted()).toEqual(
      [
        [paidId, "purchase", 9000],
        [free.id, "free_download", 0],
      ].toSorted(),
    );
    expect((await ofClient(contact.clientId, { paid: true })).rows.map((row) => row.id)).toEqual([paidId]);
  });
});

describe("getClientLicence", () => {
  it("returns a licence of the contact's own client only", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const stranger = await newContact();
    const imageId = await newImage();
    const title = await titleOf(imageId);
    const result = (await checkOut(contact, line(imageId, title))) as { licenceId: string };

    const expected = { id: result.licenceId, imageId, imageTitle: title, licenceTypeName: "Standard commercial use", priceMinor: 9000, currency: "USD" };
    expect(await getClientLicence(contact, result.licenceId)).toMatchObject(expected);
    expect(await getClientLicence(colleague, result.licenceId)).toMatchObject(expected);
    expect(await getClientLicence(stranger, result.licenceId)).toBeNull();
    expect(await getClientLicence(contact, crypto.randomUUID())).toBeNull();
    expect(await getClientLicence(contact, "not-a-uuid")).toBeNull();
    await expect(getClientLicence(ida, result.licenceId)).rejects.toThrow(Forbidden);
  });
});

describe("getActiveImageLicence", () => {
  it("returns the client's active licence for the image with the text agreed to; null when revoked, absent or another client's", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const stranger = await newContact();
    const imageId = await newImage();
    expect(await getActiveImageLicence(contact, imageId)).toBeNull();

    const result = (await checkOut(contact, line(imageId, await titleOf(imageId)))) as { licenceId: string };
    const text = await currentLicenceText(db, type.id);
    const expected = { licenceTypeName: "Standard commercial use", priceMinor: 9000, currency: "USD", text: text!.body };
    expect(await getActiveImageLicence(contact, imageId)).toMatchObject(expected);
    expect(await getActiveImageLicence(colleague, imageId)).toMatchObject(expected);
    expect(await getActiveImageLicence(stranger, imageId)).toBeNull();
    expect(await getActiveImageLicence(contact, "not-a-uuid")).toBeNull();
    await expect(getActiveImageLicence(ida, imageId)).rejects.toThrow(Forbidden);

    await db.update(licences).set({ revokedAt: new Date() }).where(eq(licences.id, result.licenceId));
    expect(await getActiveImageLicence(contact, imageId)).toBeNull();
  });
});

// Story 5.4: the client's Licences tab, from the facts stored with each licence (FR-24, FR-33, SC-5).
describe("listClientLicences", () => {
  async function named(name: string, clientId?: string) {
    const contact = await newContact(clientId);
    await db.update(users).set({ name }).where(eq(users.id, contact.userId));
    return contact;
  }

  it("gives every contact of the client the same rows, newest first, with the acquiring contact; never another client's", async () => {
    const anna = await named("Anna Licence");
    const bo = await named("Bo Licence", anna.clientId);
    const stranger = await newContact();
    const first = await newImage();
    const second = await newImage({ priceTier: "free" });
    const theirs = await newImage();
    const firstTitle = await titleOf(first);
    const { licenceId: firstId } = (await checkOut(anna, line(first, firstTitle))) as { licenceId: string };
    const { licence: free } = await db.transaction((tx) => grantFreeLicence(tx, bo, second));
    await checkOut(stranger, line(theirs, await titleOf(theirs)));

    const text = (await currentLicenceText(db, type.id))!.body;
    const expected = [
      { id: free.id, imageId: second, imageTitle: await titleOf(second), licenceTypeName: "Standard commercial use", priceMinor: 0, currency: "USD", contactName: "Bo Licence", text },
      { id: firstId, imageId: first, imageTitle: firstTitle, licenceTypeName: "Standard commercial use", priceMinor: 9000, currency: "USD", contactName: "Anna Licence", text },
    ];
    expect(await listClientLicences(anna)).toMatchObject(expected);
    expect(await listClientLicences(bo)).toMatchObject(expected);
    expect((await listClientLicences(anna)).map((row) => row.imageId)).not.toContain(theirs);
    expect((await listClientLicences(stranger)).map((row) => row.imageId)).toEqual([theirs]);
    expect(await listClientLicences(await newContact())).toEqual([]);
  });

  it("keeps the facts from grant time: title change, untitled image, deactivated contact, revoke, archive and a new text version", async () => {
    const contact = await named("Cleo Licence");
    const titled = await newImage();
    const untitled = await newImage({ title: null });
    const title = await titleOf(titled);
    await checkOut(contact, line(titled, title));
    const { licenceId: untitledId } = (await checkOut(contact, line(untitled, "Untitled image"))) as { licenceId: string };
    const before = await listClientLicences(contact);

    await db.update(images).set({ title: "Renamed after the grant", status: "archived", visibility: "internal", priceTier: "free" }).where(eq(images.id, titled));
    await db.update(users).set({ status: "inactive" }).where(eq(users.id, contact.userId));
    await db.update(licences).set({ revokedAt: new Date() }).where(eq(licences.id, untitledId));

    const after = await listClientLicences(contact);
    expect(after).toEqual(before);
    expect(after.map((row) => [row.imageTitle, row.contactName])).toEqual([
      ["Untitled image", "Cleo Licence"],
      [title, "Cleo Licence"],
    ]);

    // A new text version and a new licence price, in a transaction that is rolled back so other test files
    // never see them: the rows still show the version accepted and the price paid at grant time.
    const rollback = new Error("rollback");
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(licenceTexts).values({ licenceTypeId: type.id, version: 2, body: "Version two." });
        expect((await currentLicenceText(tx, type.id))?.body).toBe("Version two.");
        await tx.update(licenceTypes).set({ priceMinor: 12000 }).where(eq(licenceTypes.id, type.id));
        const inside = await listClientLicences(contact, tx);
        expect(inside.map((row) => row.text)).toEqual(before.map((row) => row.text));
        expect(inside.map((row) => row.priceMinor)).toEqual([9000, 9000]);
        expect(before[0].text).not.toBe("Version two.");
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it("gives a licence granted without a contact a null contact name", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const text = (await currentLicenceText(db, type.id))!;
    await db.insert(licences).values({
      tenantId: DEFAULT_TENANT_ID,
      clientId: contact.clientId,
      contactId: null,
      imageId,
      imageTitle: await titleOf(imageId),
      licenceTypeId: type.id,
      licenceTextId: text.id,
      source: "staff_grant",
      priceMinor: 0,
      currency: "USD",
    });
    expect(await listClientLicences(contact)).toMatchObject([{ imageId, contactName: null }]);
  });

  it("is refused to staff", async () => {
    await expect(listClientLicences(ida)).rejects.toThrow(Forbidden);
  });
});

// Story 2.4: a contact's client and user come only from the Actor (AD-5).
describe("another client's ids in a contact's input", () => {
  it("are ignored by checkOut: the licence is the Actor's client's and contact's", async () => {
    const contact = await newContact();
    const emil = (await loginAs(fixtureUsers.emil)).actor;
    const imageId = await newImage();
    const title = await titleOf(imageId);
    const input = { ...line(imageId, title), clientId: emil.clientId, contactId: emil.userId } as Parameters<typeof checkOut>[1];
    expect(await checkOut(contact, input)).toEqual({ ok: true, licenceId: expect.any(String) });
    expect(await licenceRows(emil.clientId!, imageId)).toHaveLength(0);
    expect(await licenceRows(contact.clientId, imageId)).toMatchObject([{ clientId: contact.clientId, contactId: contact.userId }]);
  });

  it("reach nothing through getClientLicence: Jonas gets null for Emil's licence", async () => {
    const jonas = (await loginAs(fixtureUsers.jonas)).actor;
    const emil = (await loginAs(fixtureUsers.emil)).actor;
    const imageId = await newImage();
    const result = (await checkOut(emil, line(imageId, await titleOf(imageId)))) as { licenceId: string };
    expect(await getClientLicence(emil, result.licenceId)).toMatchObject({ id: result.licenceId });
    expect(await getClientLicence(jonas, result.licenceId)).toBeNull();
  });
});
