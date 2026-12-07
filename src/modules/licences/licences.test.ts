import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { cartItems, imageClients, images, licences, licenceTexts, licenceTypes, users } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import type { Actor } from "@/modules/auth";
import { getClientImage } from "@/modules/access";
import { clientCopy } from "@/modules/downloads";
import { Conflict, Forbidden, NotFound, Validation } from "@/modules/shared/errors";
import { createUploadRows, saveAccess } from "@/modules/images";
import { createTestClient, createTestContact } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  addToCart,
  cartCount,
  cartTotal,
  checkOutCart,
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  formatAmount,
  formatPrice,
  getActiveImageLicence,
  getClientLicence,
  grantFreeLicence,
  grantLicence,
  listActiveImageLicences,
  listCart,
  listClientLicences,
  listClientLicencesForStaff,
  LICENCE_LOG_PAGE_SIZE,
  listLicences,
  NO_LICENCE_LOG_FILTERS,
  removeFromCart,
  revokeLicences,
  type LicenceLogFilters,
  type LicenceType,
} from ".";

const db = getDb();

// Under the default tenant only: licence-settings.test.ts adds a type of its own under another tenant.
async function counts() {
  const [types] = await db.select({ n: sql<number>`count(*)::int` }).from(licenceTypes).where(eq(licenceTypes.tenantId, DEFAULT_TENANT_ID));
  const [texts] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(licenceTexts)
    .innerJoin(licenceTypes, eq(licenceTexts.licenceTypeId, licenceTypes.id))
    .where(eq(licenceTypes.tenantId, DEFAULT_TENANT_ID));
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

// Stories 1.9 and 5.6: the grant path, the cart, checkout and the logs. Every test uses fresh clients, contacts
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

// Revokes licences as staff, with a reason.
async function revoke(imageId: string, licenceIds: string[]) {
  return revokeLicences(ida, { imageId, licenceIds, reason: "Test revoke" });
}

async function titleOf(imageId: string): Promise<string> {
  const [row] = await db.select({ title: images.title }).from(images).where(eq(images.id, imageId));
  return row.title ?? "";
}

function fulfilled<T>(results: PromiseSettledResult<T>[]): T[] {
  return results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}

// The message key of each Conflict a settled call threw, and any other error as it is.
function refused<T>(results: PromiseSettledResult<T>[]): unknown[] {
  return results.flatMap((result) => (result.status === "rejected" ? [result.reason instanceof Conflict ? result.reason.messageKey : result.reason] : []));
}

// Buys one image the way a contact does: adds it to their (empty) cart and checks out; gives the licence id.
async function buy(contact: Actor, imageId: string): Promise<string> {
  await addToCart(contact, imageId);
  const result = await checkOutCart(contact);
  if (!("ok" in result)) throw new Error(`The checkout recorded nothing: ${JSON.stringify(result)}`);
  return result.licenceIds[0];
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
    await revoke(imageId, [first.licence.id]);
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

describe("the cart", () => {
  it("keeps one line per image with the title, licence type and price seen, however often the image is added", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    await addToCart(contact, imageId);
    await addToCart(contact, imageId);
    await Promise.all([addToCart(contact, imageId), addToCart(contact, imageId)]);
    expect(await listCart(contact)).toEqual([
      { id: expect.any(String), imageId, title: await titleOf(imageId), licenceTypeId: type.id, licenceTypeName: type.name, priceMinor: 9000, currency: "USD" },
    ]);
    expect(await cartCount(contact)).toBe(1);
  });

  it("lists the lines oldest first and removes one line, and nothing for an image not in the cart", async () => {
    const contact = await newContact();
    const first = await newImage();
    const second = await newImage();
    await addToCart(contact, first);
    await addToCart(contact, second);
    expect((await listCart(contact)).map((line) => line.imageId)).toEqual([first, second]);
    await removeFromCart(contact, first);
    await removeFromCart(contact, crypto.randomUUID());
    await removeFromCart(contact, "not-a-uuid");
    expect((await listCart(contact)).map((line) => line.imageId)).toEqual([second]);
    expect(await cartCount(contact)).toBe(1);
  });

  it("refuses a free, own or held image with Conflict and stores nothing (S7)", async () => {
    const contact = await newContact();
    const free = await newImage({ priceTier: "free" });
    const own = await newImage({ visibility: "restricted", priceTier: "free" });
    await db.insert(imageClients).values({ imageId: own, clientId: contact.clientId });
    const held = await newImage();
    await buy(contact, held);
    for (const imageId of [free, own, held]) await expect(addToCart(contact, imageId)).rejects.toThrow(Conflict);
    expect(await listCart(contact)).toEqual([]);
  });

  it("gives Not found for an image the client cannot see, and stores nothing", async () => {
    const contact = await newContact();
    const internal = await newImage({ visibility: "internal" });
    const restricted = await newImage({ visibility: "restricted" });
    for (const imageId of [internal, restricted, crypto.randomUUID(), "not-a-uuid"]) await expect(addToCart(contact, imageId)).rejects.toThrow(NotFound);
    expect(await listCart(contact)).toEqual([]);
  });

  it("belongs to one contact: two contacts of one client each see and change only their own cart", async () => {
    const jonas = await newContact();
    const emil = await newContact(jonas.clientId);
    const shared = await newImage();
    const his = await newImage();
    await addToCart(jonas, shared);
    await addToCart(jonas, his);
    await addToCart(emil, shared);
    await removeFromCart(emil, his);
    expect((await listCart(jonas)).map((line) => line.imageId)).toEqual([shared, his]);
    expect((await listCart(emil)).map((line) => line.imageId)).toEqual([shared]);
    await removeFromCart(emil, shared);
    expect(await cartCount(jonas)).toBe(2);
    expect(await cartCount(emil)).toBe(0);
  });

  it("sums the lines' prices per currency", () => {
    expect(cartTotal([])).toBe("");
    expect(cartTotal([{ priceMinor: 12000, currency: "USD" }, { priceMinor: 15050, currency: "USD" }])).toBe("270.50 USD");
    expect(cartTotal([{ priceMinor: 9000, currency: "USD" }, { priceMinor: 5000, currency: "EUR" }])).toBe("90 USD + 50 EUR");
  });

  it("is refused to staff", async () => {
    await expect(addToCart(ida, crypto.randomUUID())).rejects.toThrow(Forbidden);
    await expect(listCart(ida)).rejects.toThrow(Forbidden);
  });
});

describe("checkOutCart", () => {
  it("records one purchase per line at the price seen, empties the cart, and returns the licences in line order", async () => {
    const contact = await newContact();
    const first = await newImage();
    const second = await newImage();
    await addToCart(contact, first);
    await addToCart(contact, second);
    const result = await checkOutCart(contact);
    expect(result).toEqual({ ok: true, licenceIds: [expect.any(String), expect.any(String)] });
    const { licenceIds } = result as { licenceIds: string[] };
    for (const [index, imageId] of [first, second].entries()) {
      expect(await licenceRows(contact.clientId, imageId)).toMatchObject([
        { id: licenceIds[index], source: "purchase", contactId: contact.userId, priceMinor: 9000, currency: "USD", imageTitle: await titleOf(imageId) },
      ]);
    }
    expect(await listCart(contact)).toEqual([]);
  });

  it("records nothing for an empty cart", async () => {
    const contact = await newContact();
    expect(await checkOutCart(contact)).toEqual({ empty: true });
    expect(await db.select().from(licences).where(eq(licences.clientId, contact.clientId))).toEqual([]);
  });

  it("records nothing when a line's price changed, moves the line to the new price, and records both once confirmed", async () => {
    const contact = await newContact();
    const changed = await newImage();
    const unchanged = await newImage();
    await addToCart(contact, changed);
    await addToCart(contact, unchanged);
    // The price the contact saw differs from the current one (as after a price change in Settings).
    await db.update(cartItems).set({ priceMinor: 12000 }).where(and(eq(cartItems.contactId, contact.userId), eq(cartItems.imageId, changed)));

    expect(await checkOutCart(contact)).toEqual({
      changes: [{ priceChanged: true, title: await titleOf(changed), oldMinor: 12000, newMinor: 9000, currency: "USD" }],
    });
    for (const imageId of [changed, unchanged]) expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);
    expect((await listCart(contact)).map((line) => [line.imageId, line.priceMinor])).toEqual([
      [changed, 9000],
      [unchanged, 9000],
    ]);

    expect(await checkOutCart(contact)).toMatchObject({ ok: true });
    for (const imageId of [changed, unchanged]) expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("records nothing when a line's currency differs at the same price, and moves the line to the current currency", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    await addToCart(contact, imageId);
    await db.update(cartItems).set({ currency: "EUR" }).where(eq(cartItems.contactId, contact.userId));

    expect(await checkOutCart(contact)).toEqual({
      changes: [{ priceChanged: true, title: await titleOf(imageId), oldMinor: 9000, newMinor: 9000, currency: "USD" }],
    });
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);
    expect((await listCart(contact)).map((line) => line.currency)).toEqual(["USD"]);
    await removeFromCart(contact, imageId);
  });

  it("records nothing when a line has another licence type at the same price, and moves the line to the current type", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    await addToCart(contact, imageId);
    // A second, newer type; access keeps pricing paid images by the oldest, the current one.
    const [other] = await db.insert(licenceTypes).values({ tenantId: DEFAULT_TENANT_ID, name: "Temporary type", priceMinor: 9000, currency: "USD" }).returning();
    try {
      await db.update(cartItems).set({ licenceTypeId: other.id }).where(eq(cartItems.contactId, contact.userId));
      expect(await checkOutCart(contact)).toEqual({
        changes: [{ priceChanged: true, title: await titleOf(imageId), oldMinor: 9000, newMinor: 9000, currency: "USD" }],
      });
      expect(await licenceRows(contact.clientId, imageId)).toHaveLength(0);
      expect((await listCart(contact)).map((line) => line.licenceTypeId)).toEqual([type.id]);
    } finally {
      // counts() reads the number of licence types, so the line and the temporary type go again.
      await db.delete(cartItems).where(eq(cartItems.contactId, contact.userId));
      await db.delete(licenceTypes).where(eq(licenceTypes.id, other.id));
    }
  });

  it("drops lines now hidden, free or held, with the title the contact saw, and records nothing until confirmed", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const hidden = await newImage();
    const nowFree = await newImage();
    const held = await newImage();
    const kept = await newImage();
    for (const imageId of [hidden, nowFree, held, kept]) await addToCart(contact, imageId);
    const seen = await titleOf(hidden);
    // The images are this test's own, so changing them touches nothing another test reads.
    await db.update(images).set({ visibility: "internal", title: "Renamed while hidden" }).where(eq(images.id, hidden));
    await db.update(images).set({ priceTier: "free" }).where(eq(images.id, nowFree));
    await buy(colleague, held);

    expect(await checkOutCart(contact)).toEqual({
      changes: [
        { removed: true, title: seen },
        { removed: true, title: await titleOf(nowFree) },
        { removed: true, title: await titleOf(held) },
      ],
    });
    expect(await licenceRows(contact.clientId, kept)).toHaveLength(0);
    expect((await listCart(contact)).map((line) => line.imageId)).toEqual([kept]);

    expect(await checkOutCart(contact)).toMatchObject({ ok: true, licenceIds: [expect.any(String)] });
    expect(await licenceRows(contact.clientId, kept)).toHaveLength(1);
    expect(await licenceRows(contact.clientId, held)).toHaveLength(1);
    expect(await licenceRows(contact.clientId, nowFree)).toHaveLength(0);
  });

  // However the two interleave, one goes through, the other is refused as busy or finds nothing left to buy
  // (S5, S1); the busy answer itself is tested with the lock held (checkout/actions.test.ts).
  it("records exactly one licence per image when two checkouts of one cart run in parallel (S5, S1)", async () => {
    const contact = await newContact();
    const first = await newImage();
    const second = await newImage();
    await addToCart(contact, first);
    await addToCart(contact, second);
    const results = await Promise.allSettled([checkOutCart(contact), checkOutCart(contact)]);
    expect(fulfilled(results).filter((result) => "ok" in result)).toHaveLength(1);
    for (const reason of refused(results)) expect(reason).toBe("errors.checkoutBusy");
    for (const imageId of [first, second]) expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("records exactly one licence when two contacts of one client check out the same image in parallel (S5, S1)", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const imageId = await newImage();
    await addToCart(contact, imageId);
    await addToCart(colleague, imageId);
    const results = await Promise.allSettled([checkOutCart(contact), checkOutCart(colleague)]);
    expect(fulfilled(results).filter((result) => "ok" in result)).toHaveLength(1);
    for (const reason of refused(results)) expect(reason).toBe("errors.checkoutBusy");
    expect(await licenceRows(contact.clientId, imageId)).toHaveLength(1);
  });

  it("is refused to staff", async () => {
    await expect(checkOutCart(ida)).rejects.toThrow(Forbidden);
  });
});

describe("listActiveImageLicences", () => {
  it("lists the image's licences that are not revoked, oldest first with client and price, and is refused to a contact", async () => {
    const imageId = await newImage();
    expect(await listActiveImageLicences(ida, imageId)).toEqual([]);
    const input = { imageId, source: "purchase" as const, licenceTypeId: type.id, priceMinor: 9000, currency: "USD" };
    const grants = [];
    for (let n = 0; n < 3; n += 1) grants.push(await grantLicence(db, await newContact(), input));
    const listed = await listActiveImageLicences(ida, imageId);
    expect(listed.map((row) => row.id)).toEqual(grants.map((grant) => grant.licence.id));
    expect(listed[0]).toEqual({
      id: grants[0].licence.id,
      clientName: "Licence Client AS",
      priceMinor: 9000,
      currency: "USD",
      createdAt: grants[0].licence.createdAt,
    });
    await revoke(imageId, [grants[0].licence.id]);
    expect((await listActiveImageLicences(ida, imageId)).map((row) => row.id)).toEqual(grants.slice(1).map((grant) => grant.licence.id));
    await expect(listActiveImageLicences(await newContact(), imageId)).rejects.toThrow(Forbidden);
  });
});

// Story 5.7: staff revoke licences (FR-25, SC-1 S11–S14). Each test uses fresh clients and images.
describe("revokeLicences", () => {
  // A restricted image listed for each contact's client, each holding a licence; gives the image and licences.
  async function listedAndHeld(holders: Extract<Actor, { role: "contact" }>[], priceTier: "free" | "paid" = "paid") {
    const imageId = await newImage({ visibility: "restricted", priceTier });
    await db.insert(imageClients).values(holders.map((holder) => ({ imageId, clientId: holder.clientId })));
    const licenceIds = [];
    for (const holder of holders) {
      const { licence } = await grantLicence(db, holder, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: 9000, currency: "USD" });
      licenceIds.push(licence.id);
    }
    return { imageId, licenceIds };
  }

  async function listedClients(imageId: string) {
    return (await db.select({ clientId: imageClients.clientId }).from(imageClients).where(eq(imageClients.imageId, imageId))).map((row) => row.clientId);
  }

  async function versionOf(imageId: string) {
    const [row] = await db.select({ version: images.version }).from(images).where(eq(images.id, imageId));
    return row.version;
  }

  async function licence(id: string) {
    const [row] = await db.select().from(licences).where(eq(licences.id, id));
    return row;
  }

  it("revokes one holder's licence with who, when and why, takes that client off the list and bumps the version; the other is untouched", async () => {
    const a = await newContact();
    const b = await newContact();
    const { imageId, licenceIds } = await listedAndHeld([a, b]);
    const version = await versionOf(imageId);
    const before = new Date(Date.now() - 1000);

    expect(await revokeLicences(ida, { imageId, licenceIds: [licenceIds[0]], reason: "  Client asked us to withdraw it.  " })).toEqual({ revoked: 1 });

    const revoked = await licence(licenceIds[0]);
    expect(revoked).toMatchObject({ revokedBy: ida.userId, revokeReason: "Client asked us to withdraw it.", creditFlagged: true });
    expect(revoked.revokedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(await licence(licenceIds[1])).toMatchObject({ revokedAt: null, revokedBy: null, revokeReason: null, creditFlagged: false });
    expect(await listedClients(imageId)).toEqual([b.clientId]);
    expect(await versionOf(imageId)).toBe(version + 1);
  });

  it("refuses a blank or too long reason with its message and writes nothing (S11)", async () => {
    const a = await newContact();
    const { imageId, licenceIds } = await listedAndHeld([a]);
    const version = await versionOf(imageId);
    for (const reason of ["", "   ", "x".repeat(1001)]) {
      const refused = revokeLicences(ida, { imageId, licenceIds, reason });
      await expect(refused).rejects.toThrow(Validation);
      await expect(refused).rejects.toMatchObject({ messageKey: "errors.revokeReasonRequired" });
    }
    await expect(revokeLicences(ida, { imageId, licenceIds: [], reason: "No licences" })).rejects.toThrow(Validation);
    expect(await licence(licenceIds[0])).toMatchObject({ revokedAt: null });
    expect(await listedClients(imageId)).toEqual([a.clientId]);
    expect(await versionOf(imageId)).toBe(version);
  });

  it("flags a revoked paid licence for a credit and a free one not; both stay in the staff log with who and why (S13)", async () => {
    const paidHolder = await newContact();
    const freeHolder = await newContact();
    const imageId = await newImage();
    const paid = await buy(paidHolder, imageId);
    const { licence: free } = await grantFreeLicence(db, freeHolder, imageId);

    expect(await revoke(imageId, [paid, free.id])).toEqual({ revoked: 2 });
    expect(await licence(paid)).toMatchObject({ creditFlagged: true });
    expect(await licence(free.id)).toMatchObject({ creditFlagged: false });

    const [idaRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, ida.userId));
    for (const [holder, id, flagged] of [
      [paidHolder, paid, true],
      [freeHolder, free.id, false],
    ] as const) {
      const { rows } = await listLicences(ida, { page: 1, filters: { ...NO_LICENCE_LOG_FILTERS, client: holder.clientId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id, revokedByName: idaRow.name, revokeReason: "Test revoke", creditFlagged: flagged });
      expect(rows[0].revokedAt).toBeInstanceOf(Date);
    }
  });

  it("gives Conflict and writes nothing for a licence already revoked or of another image, also when two revoke at once", async () => {
    const a = await newContact();
    const b = await newContact();
    const { imageId, licenceIds } = await listedAndHeld([a, b]);
    const other = await listedAndHeld([await newContact()]);
    await revoke(imageId, [licenceIds[0]]);
    const version = await versionOf(imageId);

    await expect(revoke(imageId, [licenceIds[0]])).rejects.toThrow(Conflict);
    await expect(revoke(imageId, [licenceIds[1], licenceIds[0]])).rejects.toThrow(Conflict);
    await expect(revoke(imageId, [licenceIds[1], other.licenceIds[0]])).rejects.toThrow(Conflict);
    await expect(revoke(imageId, [crypto.randomUUID()])).rejects.toThrow(Conflict);
    expect(await licence(licenceIds[1])).toMatchObject({ revokedAt: null });
    expect(await licence(other.licenceIds[0])).toMatchObject({ revokedAt: null });
    expect(await listedClients(imageId)).toEqual([b.clientId]);
    expect(await versionOf(imageId)).toBe(version);

    const results = await Promise.allSettled([revoke(imageId, [licenceIds[1]]), revoke(imageId, [licenceIds[1]])]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")?.reason).toBeInstanceOf(Conflict);
    expect(await versionOf(imageId)).toBe(version + 1);
  });

  it("leaves a client without other access with Not found for the image and its download, and the row in its history (S12)", async () => {
    const internalHolder = await newContact();
    const internal = await newImage({ visibility: "internal" });
    const internalLicence = await grantLicence(db, internalHolder, {
      imageId: internal,
      source: "staff_grant",
      licenceTypeId: type.id,
      priceMinor: 9000,
      currency: "USD",
    });
    const listedHolder = await newContact();
    const restricted = await listedAndHeld([listedHolder]);
    expect(await getClientImage(internalHolder, internal)).not.toBeNull();
    expect(await getClientImage(listedHolder, restricted.imageId)).not.toBeNull();

    await revoke(internal, [internalLicence.licence.id]);
    await revoke(restricted.imageId, restricted.licenceIds);

    for (const [holder, imageId] of [
      [internalHolder, internal],
      [listedHolder, restricted.imageId],
    ] as const) {
      expect(await getClientImage(holder, imageId)).toBeNull();
      await expect(clientCopy(holder, imageId)).rejects.toThrow(NotFound);
      expect(await listClientLicences(holder)).toMatchObject([{ imageId, revoked: true }]);
    }
  });

  it("leaves a public image visible and buyable again for the client", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const licenceId = await buy(contact, imageId);
    expect(await getClientImage(contact, imageId)).toMatchObject({ canBuy: false });
    await revoke(imageId, [licenceId]);
    expect(await getClientImage(contact, imageId)).toMatchObject({ id: imageId, canBuy: true });
  });

  it("does not reactivate the old licence when the client is listed again and buys again (S14)", async () => {
    const contact = await newContact();
    const { imageId, licenceIds } = await listedAndHeld([contact]);
    await revoke(imageId, licenceIds);
    expect(await getClientImage(contact, imageId)).toBeNull();

    await saveAccess(ida, imageId, {
      version: await versionOf(imageId),
      visibility: "restricted",
      priceTier: "paid",
      clients: { added: [contact.clientId], removed: [] },
    });
    const again = await buy(contact, imageId);
    expect(again).not.toBe(licenceIds[0]);
    expect(await licence(again)).toMatchObject({ revokedAt: null });
    expect(await licence(licenceIds[0])).toMatchObject({ revokeReason: "Test revoke" });
    expect((await listClientLicences(contact)).map((row) => [row.id, row.revoked])).toEqual([
      [again, false],
      [licenceIds[0], true],
    ]);
  });

  it("is refused to a contact, and writes nothing", async () => {
    const contact = await newContact();
    const { imageId, licenceIds } = await listedAndHeld([contact]);
    await expect(revokeLicences(contact, { imageId, licenceIds, reason: "Not staff" })).rejects.toThrow(Forbidden);
    expect(await licence(licenceIds[0])).toMatchObject({ revokedAt: null });
    expect(await listedClients(imageId)).toEqual([contact.clientId]);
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
    await buy(contact, first);
    await buy(contact, second);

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
    const licenceId = await buy(contact, imageId);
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
    const paidId = await buy(contact, paidImage);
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
    const licenceId = await buy(contact, imageId);

    const expected = { id: licenceId, imageId, imageTitle: title, licenceTypeName: "Standard commercial use", priceMinor: 9000, currency: "USD", revoked: false };
    expect(await getClientLicence(contact, licenceId)).toMatchObject(expected);
    expect(await getClientLicence(colleague, licenceId)).toMatchObject(expected);
    expect(await getClientLicence(stranger, licenceId)).toBeNull();
    expect(await getClientLicence(contact, crypto.randomUUID())).toBeNull();
    expect(await getClientLicence(contact, "not-a-uuid")).toBeNull();
    await expect(getClientLicence(ida, licenceId)).rejects.toThrow(Forbidden);
  });

  it("still returns a revoked licence, marked as revoked", async () => {
    const contact = await newContact();
    const imageId = await newImage();
    const licenceId = await buy(contact, imageId);
    await revoke(imageId, [licenceId]);

    expect(await getClientLicence(contact, licenceId)).toMatchObject({ id: licenceId, revoked: true });
  });
});

describe("getActiveImageLicence", () => {
  it("returns the client's active licence for the image with the text agreed to; null when revoked, absent or another client's", async () => {
    const contact = await newContact();
    const colleague = await newContact(contact.clientId);
    const stranger = await newContact();
    const imageId = await newImage();
    expect(await getActiveImageLicence(contact, imageId)).toBeNull();

    const licenceId = await buy(contact, imageId);
    const text = await currentLicenceText(db, type.id);
    const expected = { licenceTypeName: "Standard commercial use", priceMinor: 9000, currency: "USD", text: text!.body };
    expect(await getActiveImageLicence(contact, imageId)).toMatchObject(expected);
    expect(await getActiveImageLicence(colleague, imageId)).toMatchObject(expected);
    expect(await getActiveImageLicence(stranger, imageId)).toBeNull();
    expect(await getActiveImageLicence(contact, "not-a-uuid")).toBeNull();
    await expect(getActiveImageLicence(ida, imageId)).rejects.toThrow(Forbidden);

    await revoke(imageId, [licenceId]);
    expect(await getActiveImageLicence(contact, imageId)).toBeNull();
  });
});

// Story 2.5: every licence of one client on the staff client card, with the Licences tab's facts.
describe("listClientLicencesForStaff", () => {
  it("lists only that client's licences, newest first, revoked ones marked with who, when and why", async () => {
    const contact = await newContact();
    const stranger = await newContact();
    const first = await newImage();
    const second = await newImage({ priceTier: "free" });
    const paid = await buy(contact, first);
    const { licence: free } = await grantFreeLicence(db, contact, second);
    await buy(stranger, first);
    await revoke(first, [paid]);

    const rows = await listClientLicencesForStaff(ida, contact.clientId);
    expect(rows.map((row) => row.id)).toEqual([free.id, paid]);
    expect(rows.every((row) => row.clientName === "Licence Client AS")).toBe(true);
    expect(rows[0]).toMatchObject({ priceMinor: 0, source: "free_download", revokedAt: null, revokedByName: null, revokeReason: null });
    const [idaRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, ida.userId));
    expect(rows[1]).toMatchObject({ imageTitle: await titleOf(first), priceMinor: 9000, revokedByName: idaRow.name, revokeReason: "Test revoke", creditFlagged: true });
    expect(rows[1].revokedAt).toBeInstanceOf(Date);
    // The same facts as the staff Licences tab, filtered on the client.
    const log = await listLicences(ida, { page: 1, filters: { ...NO_LICENCE_LOG_FILTERS, client: contact.clientId } });
    expect(rows).toEqual(log.rows);
  });

  it("gives an empty list for a client without licences or an id that is not a UUID, and is refused to a contact", async () => {
    const contact = await newContact();
    expect(await listClientLicencesForStaff(ida, contact.clientId)).toEqual([]);
    expect(await listClientLicencesForStaff(ida, "not-a-uuid")).toEqual([]);
    await expect(listClientLicencesForStaff(contact, contact.clientId)).rejects.toThrow(Forbidden);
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
    const firstId = await buy(anna, first);
    const { licence: free } = await db.transaction((tx) => grantFreeLicence(tx, bo, second));
    await buy(stranger, theirs);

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
    await buy(contact, titled);
    const untitledId = await buy(contact, untitled);
    const before = await listClientLicences(contact);

    await db.update(images).set({ title: "Renamed after the grant", status: "archived", visibility: "internal", priceTier: "free" }).where(eq(images.id, titled));
    await db.update(users).set({ status: "inactive" }).where(eq(users.id, contact.userId));
    await revoke(untitled, [untitledId]);

    // The revoked row stays with the same facts, marked as revoked.
    const after = await listClientLicences(contact);
    expect(after).toEqual(before.map((row) => (row.id === untitledId ? { ...row, revoked: true } : row)));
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
  it("are never read by the cart or checkout: the licence is the Actor's client's and contact's", async () => {
    const contact = await newContact();
    const emil = (await loginAs(fixtureUsers.emil)).actor;
    const imageId = await newImage();
    await buy(contact, imageId);
    expect(await licenceRows(emil.clientId!, imageId)).toHaveLength(0);
    expect(await licenceRows(contact.clientId, imageId)).toMatchObject([{ clientId: contact.clientId, contactId: contact.userId }]);
  });

  it("reach nothing through getClientLicence: Jonas gets null for Emil's licence", async () => {
    const jonas = (await loginAs(fixtureUsers.jonas)).actor;
    const emil = (await loginAs(fixtureUsers.emil)).actor;
    const imageId = await newImage();
    const licenceId = await buy(emil, imageId);
    expect(await getClientLicence(emil, licenceId)).toMatchObject({ id: licenceId });
    expect(await getClientLicence(jonas, licenceId)).toBeNull();
  });
});
