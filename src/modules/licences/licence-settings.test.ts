import { and, asc, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { actionLog, images, licences, licenceTexts, licenceTypes, tenants } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { Forbidden, Validation } from "@/modules/shared/errors";
import { createTestContact } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  addToCart,
  checkOutCart,
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  getLicenceSettingsView,
  LICENCE_SETTINGS_ERRORS,
  LICENCE_TEXT_MAX,
  saveLicenceSettings,
  validateLicenceSettings,
  type LicenceType,
} from ".";

// Story 6.2 (FR-40). These tests change the licence price and text, so they run under a tenant of their own:
// no other test file sees the changed price (as in src/modules/ai/settings.test.ts).
const tenant = vi.hoisted(() => ({ id: "019ab0c0-0000-7000-8000-00000000e605" }));
vi.mock("@/db/tenant", () => ({ DEFAULT_TENANT_ID: tenant.id }));

const db = getDb();
let ida: Actor;
let jonas: Actor;
let type: LicenceType;

async function priceMinor(): Promise<number> {
  return (await currentLicenceType(db))!.priceMinor;
}

async function textVersions() {
  return db
    .select({ id: licenceTexts.id, version: licenceTexts.version, body: licenceTexts.body })
    .from(licenceTexts)
    .where(eq(licenceTexts.licenceTypeId, type.id))
    .orderBy(asc(licenceTexts.version));
}

async function entries() {
  return db
    .select()
    .from(actionLog)
    .where(and(eq(actionLog.tenantId, tenant.id), eq(actionLog.action, "settings.licence_update")))
    .orderBy(asc(actionLog.createdAt), asc(actionLog.id));
}

async function currentBody(): Promise<string> {
  return (await currentLicenceText(db, type.id))!.body;
}

// Everything the save may write, to show that a refused or forbidden save wrote nothing.
async function snapshot() {
  return { priceMinor: await priceMinor(), texts: await textVersions(), entries: (await entries()).length };
}

async function validationOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(Validation);
  return (error as Validation).messageKey;
}

// A published, public, paid image in this tenant.
async function paidImage(): Promise<string> {
  return createLibraryImage(ida, { status: "published", visibility: "public", priceTier: "paid", title: `Settings ${crypto.randomUUID()}`, publishedAt: new Date() });
}

beforeAll(async () => {
  await db.insert(tenants).values({ id: tenant.id, name: "Licence settings test tenant" }).onConflictDoNothing();
  await ensureStandardLicenceType(db);
  type = (await currentLicenceType(db))!;
  ida = (await loginAs(fixtureUsers.ida)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
});

// Each test starts from the seeded price; the text versions only grow, so tests read the current one.
beforeEach(async () => {
  await db.update(licenceTypes).set({ priceMinor: 9000 }).where(eq(licenceTypes.id, type.id));
});

describe("validateLicenceSettings", () => {
  it.each([
    ["90", 9000],
    ["90.5", 9050],
    ["90.50", 9050],
    ["0.01", 1],
    [" 120 ", 12000],
    ["1000000", 100_000_000],
  ])("reads the price %j as %i minor units", (price, minor) => {
    expect(validateLicenceSettings({ price, text: "Terms." })).toEqual({ ok: true, priceMinor: minor, text: "Terms." });
  });

  it.each(["0", "0.00", "-5", "abc", "1,5", "90.123", "", "1000000.01", "1e3", ".5", "90."])("refuses the price %j", (price) => {
    expect(validateLicenceSettings({ price, text: "Terms." })).toEqual({ ok: false, fieldErrors: { price: LICENCE_SETTINGS_ERRORS.price } });
  });

  it("trims the text and stores its line breaks as \\n", () => {
    expect(validateLicenceSettings({ price: "90", text: "  First line.\r\nSecond line.\n " })).toMatchObject({ text: "First line.\nSecond line." });
  });

  it.each([
    ["empty", ""],
    ["only spaces", "   \n "],
    ["too long", "x".repeat(LICENCE_TEXT_MAX + 1)],
  ])("refuses a text that is %s", (_name, text) => {
    expect(validateLicenceSettings({ price: "90", text })).toEqual({ ok: false, fieldErrors: { text: LICENCE_SETTINGS_ERRORS.text } });
  });

  it("accepts a text of exactly the maximum length", () => {
    expect(validateLicenceSettings({ price: "90", text: "x".repeat(LICENCE_TEXT_MAX) }).ok).toBe(true);
  });

  it("reports both refused fields at once", () => {
    expect(validateLicenceSettings({ price: "0", text: "" })).toEqual({
      ok: false,
      fieldErrors: { price: LICENCE_SETTINGS_ERRORS.price, text: LICENCE_SETTINGS_ERRORS.text },
    });
  });
});

describe("getLicenceSettingsView", () => {
  it("gives the price in major units, the currency and the current text, and no version number", async () => {
    const view = await getLicenceSettingsView(ida);
    expect(view).toEqual({ price: "90", currency: "USD", text: await currentBody() });
    expect(Object.keys(view).sort()).toEqual(["currency", "price", "text"]);
  });

  it("shows decimals only when the price has them", async () => {
    await db.update(licenceTypes).set({ priceMinor: 9050 }).where(eq(licenceTypes.id, type.id));
    expect((await getLicenceSettingsView(ida)).price).toBe("90.50");
  });

  it("is refused to a contact", async () => {
    await expect(getLicenceSettingsView(jonas)).rejects.toThrow(Forbidden);
  });
});

describe("saveLicenceSettings", () => {
  it("saves a new price in place, leaves the text versions alone, and records one entry by the actor", async () => {
    const before = await snapshot();
    expect(await saveLicenceSettings(ida, { price: "120", text: await currentBody() })).toEqual({ changed: true });

    expect(await currentLicenceType(db)).toMatchObject({ id: type.id, priceMinor: 12000, currency: "USD" });
    expect(await textVersions()).toEqual(before.texts);
    const after = await entries();
    expect(after).toHaveLength(before.entries + 1);
    expect(after.at(-1)).toMatchObject({ actorId: ida.userId, subjectType: "settings", subjectId: type.id, label: "Licence settings", clientId: null, imageId: null });
  });

  it("saves a changed text as the next immutable version, which becomes the current text, and records one entry", async () => {
    const before = await snapshot();
    const body = `Changed terms ${crypto.randomUUID()}.`;
    expect(await saveLicenceSettings(ida, { price: "90", text: `  ${body}  ` })).toEqual({ changed: true });

    const texts = await textVersions();
    expect(texts.slice(0, -1)).toEqual(before.texts);
    expect(texts.at(-1)).toMatchObject({ version: before.texts.at(-1)!.version + 1, body });
    expect(await currentLicenceText(db, type.id)).toEqual({ id: texts.at(-1)!.id, body });
    expect(await priceMinor()).toBe(9000);
    expect(await entries()).toHaveLength(before.entries + 1);
    expect((await getLicenceSettingsView(ida)).text).toBe(body);
  });

  it("saves a new price and text together with one entry", async () => {
    const before = await snapshot();
    const body = `Both changed ${crypto.randomUUID()}.`;
    expect(await saveLicenceSettings(ida, { price: "75.5", text: body })).toEqual({ changed: true });

    expect(await priceMinor()).toBe(7550);
    expect(await currentBody()).toBe(body);
    expect(await textVersions()).toHaveLength(before.texts.length + 1);
    expect(await entries()).toHaveLength(before.entries + 1);
  });

  it("writes and records nothing when the price and the trimmed text are unchanged", async () => {
    const before = await snapshot();
    expect(await saveLicenceSettings(ida, { price: "90.00", text: `\n  ${await currentBody()}   ` })).toEqual({ changed: false });
    expect(await snapshot()).toEqual(before);
  });

  it("gives two saves at the same time each its own text version", async () => {
    const before = await snapshot();
    const bodies = [`Parallel A ${crypto.randomUUID()}.`, `Parallel B ${crypto.randomUUID()}.`];
    await Promise.all(bodies.map((text) => saveLicenceSettings(ida, { price: "90", text })));
    const added = (await textVersions()).slice(before.texts.length);
    expect(added.map((text) => text.version)).toEqual([before.texts.length + 1, before.texts.length + 2]);
    expect(added.map((text) => text.body).sort()).toEqual([...bodies].sort());
    expect(await entries()).toHaveLength(before.entries + 2);
  });

  it.each(["0", "-5", "abc", "1,5", "90.123", ""])("refuses the price %j on the price field and writes nothing", async (price) => {
    const before = await snapshot();
    expect(await validationOf(saveLicenceSettings(ida, { price, text: `New text ${crypto.randomUUID()}` }))).toBe(LICENCE_SETTINGS_ERRORS.price);
    expect(await snapshot()).toEqual(before);
  });

  it.each(["", "   "])("refuses the text %j on the text field and writes nothing", async (text) => {
    const before = await snapshot();
    expect(await validationOf(saveLicenceSettings(ida, { price: "120", text }))).toBe(LICENCE_SETTINGS_ERRORS.text);
    expect(await snapshot()).toEqual(before);
  });

  it("refuses a bad price and an empty text together, and writes nothing", async () => {
    const before = await snapshot();
    expect(await validationOf(saveLicenceSettings(ida, { price: "0", text: "" }))).toBe(LICENCE_SETTINGS_ERRORS.price);
    expect(await snapshot()).toEqual(before);
  });

  it("is refused to a contact, who writes nothing", async () => {
    const before = await snapshot();
    await expect(saveLicenceSettings(jonas, { price: "120", text: `Contact text ${crypto.randomUUID()}` })).rejects.toThrow(Forbidden);
    expect(await snapshot()).toEqual(before);
  });

  it("leaves an existing licence with the price and text version it was granted under", async () => {
    const contact = await createTestContact();
    const buyer: Actor = { userId: contact.userId, role: "contact", clientId: contact.clientId };
    const imageId = await paidImage();
    const textBefore = (await currentLicenceText(db, type.id))!;
    await addToCart(buyer, imageId);
    expect(await checkOutCart(buyer)).toMatchObject({ ok: true });

    await saveLicenceSettings(ida, { price: "150", text: `Later terms ${crypto.randomUUID()}.` });
    const [licence] = await db.select().from(licences).where(and(eq(licences.clientId, contact.clientId), eq(licences.imageId, imageId)));
    expect(licence).toMatchObject({ priceMinor: 9000, currency: "USD", licenceTextId: textBefore.id });
  });

  it("gives a licence granted after a text save the new text version", async () => {
    const contact = await createTestContact();
    const buyer: Actor = { userId: contact.userId, role: "contact", clientId: contact.clientId };
    const imageId = await paidImage();
    const textBefore = (await currentLicenceText(db, type.id))!;
    await addToCart(buyer, imageId);

    await saveLicenceSettings(ida, { price: "90", text: `Newer terms ${crypto.randomUUID()}.` });
    const textAfter = (await currentLicenceText(db, type.id))!;
    expect(await checkOutCart(buyer)).toMatchObject({ ok: true });
    const [licence] = await db.select().from(licences).where(and(eq(licences.clientId, contact.clientId), eq(licences.imageId, imageId)));
    expect(licence.licenceTextId).toBe(textAfter.id);
    expect(licence.licenceTextId).not.toBe(textBefore.id);
  });

  it("makes an open cart line at the old price get the price-change answer at checkout, with the new price", async () => {
    const contact = await createTestContact();
    const buyer: Actor = { userId: contact.userId, role: "contact", clientId: contact.clientId };
    const imageId = await paidImage();
    await addToCart(buyer, imageId);

    await saveLicenceSettings(ida, { price: "120", text: await currentBody() });
    const [{ title }] = await db.select({ title: images.title }).from(images).where(eq(images.id, imageId));
    expect(await checkOutCart(buyer)).toEqual({ changes: [{ priceChanged: true, title, oldMinor: 9000, newMinor: 12000, currency: "USD" }] });
    expect(await checkOutCart(buyer)).toMatchObject({ ok: true });
    const [licence] = await db.select({ priceMinor: licences.priceMinor }).from(licences).where(eq(licences.imageId, imageId));
    expect(licence.priceMinor).toBe(12000);
  });
});

