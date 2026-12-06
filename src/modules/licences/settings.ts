import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { licenceTexts, licenceTypes } from "@/db/schema";
import { record } from "@/modules/activity";
import { assertStaff, type Actor } from "@/modules/auth";
import { NotFound, Validation } from "@/modules/shared/errors";
import { formatAmount } from "./money";
import { currentLicenceText, currentLicenceType, LICENCE_TYPE_LOCK_ID } from "./types";

// The staff's licence settings (Story 6.2, FR-40): the price and the text of the one licence type. A new
// price applies at once to paid images and is re-checked at checkout for open cart lines; a new text is a
// new immutable version that only new licences get. Existing licences keep the price and the text version
// they copied when granted. No version number leaves this file.

export const LICENCE_TEXT_MAX = 20_000;
export const LICENCE_PRICE_MAX_MAJOR = 1_000_000;

export type LicenceSettingsField = "price" | "text";

// The message key of each refusal, by the field it is shown on.
export const LICENCE_SETTINGS_ERRORS = {
  price: "settings.licence.errors.price",
  text: "settings.licence.errors.text",
} as const satisfies Record<LicenceSettingsField, string>;

// The form's values as typed: the price in major units ("90", "90.5", "90.50") and the text.
export type LicenceSettingsInput = { price: string; text: string };

export type LicenceSettingsCheck =
  | { ok: true; priceMinor: number; text: string }
  | { ok: false; fieldErrors: Partial<Record<LicenceSettingsField, string>> };

// Up to 7 digits, then optionally a point and 1 or 2 decimals. A comma is refused.
const PRICE_PATTERN = /^(\d{1,7})(?:\.(\d{1,2}))?$/;

// Major units to minor units with integer math only, or null when the price is malformed or out of range.
function priceMinorOf(raw: string): number | null {
  const match = PRICE_PATTERN.exec(raw.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return minor > 0 && minor <= LICENCE_PRICE_MAX_MAJOR * 100 ? minor : null;
}

// Checks both fields and reports every refused one, so the form can show all inline errors at once. The text
// is trimmed, and its line breaks are stored as "\n" whatever the browser sent.
export function validateLicenceSettings(input: LicenceSettingsInput): LicenceSettingsCheck {
  const priceMinor = priceMinorOf(input.price);
  const text = input.text.replace(/\r\n?/g, "\n").trim();
  const fieldErrors: Partial<Record<LicenceSettingsField, string>> = {};
  if (priceMinor === null) fieldErrors.price = LICENCE_SETTINGS_ERRORS.price;
  if (text.length === 0 || text.length > LICENCE_TEXT_MAX) fieldErrors.text = LICENCE_SETTINGS_ERRORS.text;
  if (priceMinor === null || fieldErrors.text) return { ok: false, fieldErrors };
  return { ok: true, priceMinor, text };
}

// What the Settings page gets: the price as typed in major units, the currency (shown, never edited) and
// the current text. No version number.
export type LicenceSettingsView = { price: string; currency: string; text: string };

export async function getLicenceSettingsView(actor: Actor): Promise<LicenceSettingsView> {
  assertStaff(actor);
  const db = getDb();
  const type = await currentLicenceType(db);
  if (!type) throw new NotFound();
  const text = await currentLicenceText(db, type.id);
  return { price: formatAmount(type.priceMinor), currency: type.currency, text: text?.body ?? "" };
}

// Saves the price and the text in one transaction. The price is updated only when it differs, and a text
// that differs from the current one becomes the next version. A save that changes something is recorded
// once in the action log; an unchanged save writes nothing. Throws Validation with the first refused
// field's message key, and nothing is written then.
export async function saveLicenceSettings(actor: Actor, input: LicenceSettingsInput): Promise<{ changed: boolean }> {
  assertStaff(actor);
  const checked = validateLicenceSettings(input);
  if (!checked.ok) {
    const field = (["price", "text"] as const).find((name) => checked.fieldErrors[name]);
    throw new Validation(field ? LICENCE_SETTINGS_ERRORS[field] : undefined);
  }
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LICENCE_TYPE_LOCK_ID})`);
    const type = await currentLicenceType(tx);
    if (!type) throw new NotFound();
    const current = await currentLicenceText(tx, type.id);
    const priceChanged = type.priceMinor !== checked.priceMinor;
    const textChanged = current?.body !== checked.text;
    if (!priceChanged && !textChanged) return { changed: false };
    if (priceChanged) await tx.update(licenceTypes).set({ priceMinor: checked.priceMinor }).where(eq(licenceTypes.id, type.id));
    if (textChanged) {
      const [{ next }] = await tx
        .select({ next: sql<number>`coalesce(max(${licenceTexts.version}), 0)::int + 1` })
        .from(licenceTexts)
        .where(eq(licenceTexts.licenceTypeId, type.id));
      await tx.insert(licenceTexts).values({ licenceTypeId: type.id, version: next, body: checked.text });
    }
    await record(tx, { actorId: actor.userId, action: "settings.licence_update", subjectType: "settings", subjectId: type.id, label: "Licence settings" });
    return { changed: true };
  });
}
