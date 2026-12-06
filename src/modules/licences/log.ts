import { and, count, desc, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { clients, licences, licenceTexts, licenceTypes, users } from "@/db/schema";
import { assertContact, assertStaff, type Actor } from "@/modules/auth";
import { displayTitle } from "@/modules/images";
import type { LicenceSource } from "./grant";
import { LICENCE_LOG_PAGE_SIZE, licenceLogPageWindow, type LicenceLogFilters } from "./log-filters";

// One row of the staff Licences tab (FR-41), from the facts stored with the licence.
export type LicenceLogRow = {
  id: string;
  clientName: string;
  contactName: string | null;
  imageTitle: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  source: LicenceSource;
  createdAt: Date;
  // Set when the licence was revoked (FR-25): when, by whom, why, and whether it is flagged for a credit.
  revokedAt: Date | null;
  revokedByName: string | null;
  revokeReason: string | null;
  creditFlagged: boolean;
};

// The staff user who revoked a licence, beside the contact who acquired it.
const revoker = alias(users, "revoker");

export type LicenceLogQuery = { page: number; filters: LicenceLogFilters };

export type LicenceLogPage = { rows: LicenceLogRow[]; total: number; page: number; pageCount: number };

// The filters as one SQL condition on "licences"; undefined when none is set. A day is the licence's date in
// Europe/Oslo, so a licence granted at 23:30 UTC on 31 January belongs to 1 February. The days become
// instants, so `created_at` itself is compared and its index can be used. An inverted range is not applied.
function licenceLogCondition(filters: LicenceLogFilters): SQL | undefined {
  const range = !filters.rangeInverted;
  return and(
    filters.client ? eq(licences.clientId, filters.client) : undefined,
    range && filters.from ? sql`${licences.createdAt} >= (${filters.from}::date)::timestamp at time zone 'Europe/Oslo'` : undefined,
    range && filters.to ? sql`${licences.createdAt} < (${filters.to}::date + 1)::timestamp at time zone 'Europe/Oslo'` : undefined,
    filters.paid ? gt(licences.priceMinor, 0) : undefined,
  );
}

// The licence log's rows with their joins (client, licence type, contact, revoker), from the facts stored
// with each licence. Shared by the Licences tab and the client card, so both show the same facts.
function selectLicenceLogRows(db: Tx) {
  return db
    .select({
      id: licences.id,
      clientName: clients.name,
      contactName: users.name,
      imageTitle: licences.imageTitle,
      licenceTypeName: licenceTypes.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      source: licences.source,
      createdAt: licences.createdAt,
      revokedAt: licences.revokedAt,
      revokedByName: revoker.name,
      revokeReason: licences.revokeReason,
      creditFlagged: licences.creditFlagged,
    })
    .from(licences)
    .innerJoin(clients, eq(clients.id, licences.clientId))
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .leftJoin(users, eq(users.id, licences.contactId))
    .leftJoin(revoker, eq(revoker.id, licences.revokedBy))
    .$dynamic();
}

function toLicenceLogRow(row: Omit<LicenceLogRow, "imageTitle"> & { imageTitle: string | null }): LicenceLogRow {
  return { ...row, imageTitle: displayTitle(row.imageTitle) };
}

// The transaction log for staff: the licences matching the filters, newest first, 50 a page. A page past
// the end gives the last page.
export async function listLicences(actor: Actor, query: LicenceLogQuery): Promise<LicenceLogPage> {
  assertStaff(actor);
  const db = getDb();
  const where = licenceLogCondition(query.filters);
  const [{ total }] = await db.select({ total: count() }).from(licences).where(where);
  const { page, pageCount, offset } = licenceLogPageWindow(query.page, total);
  const rows = await selectLicenceLogRows(db)
    .where(where)
    .orderBy(desc(licences.createdAt), desc(licences.id))
    .limit(LICENCE_LOG_PAGE_SIZE)
    .offset(offset);
  return { rows: rows.map(toLicenceLogRow), total, page, pageCount };
}

// Every licence of one client for the staff client card (FR-7, Story 2.5), newest first and unpaged, with the
// same facts as the Licences tab; revoked ones included and marked by their revocation fields. An id that is
// not a UUID matches no client.
export async function listClientLicencesForStaff(actor: Actor, clientId: string): Promise<LicenceLogRow[]> {
  assertStaff(actor);
  if (!z.uuid().safeParse(clientId).success) return [];
  const rows = await selectLicenceLogRows(getDb())
    .where(eq(licences.clientId, clientId))
    .orderBy(desc(licences.createdAt), desc(licences.id));
  return rows.map(toLicenceLogRow);
}

// What the checkout confirmation shows of one licence. `revoked` is true once the agency revoked it (FR-25).
export type ClientLicence = {
  id: string;
  imageId: string;
  imageTitle: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  createdAt: Date;
  revoked: boolean;
};

// One licence of the contact's own client, or null when it does not exist or belongs to another client
// (the route turns null into 404).
export async function getClientLicence(actor: Actor, licenceId: string): Promise<ClientLicence | null> {
  assertContact(actor);
  if (!z.uuid().safeParse(licenceId).success) return null;
  const [row] = await getDb()
    .select({
      id: licences.id,
      imageId: licences.imageId,
      imageTitle: licences.imageTitle,
      licenceTypeName: licenceTypes.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      createdAt: licences.createdAt,
      revokedAt: licences.revokedAt,
    })
    .from(licences)
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .where(and(eq(licences.id, licenceId), eq(licences.clientId, actor.clientId)));
  if (!row) return null;
  const { revokedAt, ...licence } = row;
  return { ...licence, imageTitle: displayTitle(licence.imageTitle), revoked: revokedAt !== null };
}

// What the client Details panel shows of an own image's licence: the licence type, price and date it was
// granted at, and the licence text the client agreed to.
export type ActiveImageLicence = {
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  createdAt: Date;
  text: string;
};

// The contact's client's active (unrevoked) licence for one image, or null when it holds none. Another
// client's licence is never returned (AD-5: the client comes from the Actor).
export async function getActiveImageLicence(actor: Actor, imageId: string): Promise<ActiveImageLicence | null> {
  assertContact(actor);
  if (!z.uuid().safeParse(imageId).success) return null;
  const [row] = await getDb()
    .select({
      licenceTypeName: licenceTypes.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      createdAt: licences.createdAt,
      text: licenceTexts.body,
    })
    .from(licences)
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .innerJoin(licenceTexts, eq(licenceTexts.id, licences.licenceTextId))
    .where(and(eq(licences.imageId, imageId), eq(licences.clientId, actor.clientId), isNull(licences.revokedAt)))
    .orderBy(desc(licences.createdAt), desc(licences.id))
    .limit(1);
  return row ?? null;
}

// One row of the client's Licences tab (FR-33), from the facts stored with the licence: the title at the
// time, the licence type, price and date, the contact who acquired it, and the licence text accepted.
export type ClientLicenceRow = {
  id: string;
  imageId: string;
  imageTitle: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  createdAt: Date;
  // Null when the agency granted it without a contact.
  contactName: string | null;
  text: string;
  // The agency revoked it (FR-25): the row stays, marked "Removed by the agency".
  revoked: boolean;
};

// Every licence of the contact's client, newest first (AD-5: the client comes from the Actor). Not filtered
// by visibility, status or revocation: later changes never touch a licence (FR-24, SC-5); a revoked one is
// marked. `db` lets a test read inside a transaction it rolls back (a new licence text version must never
// reach other test files).
export async function listClientLicences(actor: Actor, db: Tx = getDb()): Promise<ClientLicenceRow[]> {
  assertContact(actor);
  const rows = await db
    .select({
      id: licences.id,
      imageId: licences.imageId,
      imageTitle: licences.imageTitle,
      licenceTypeName: licenceTypes.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      createdAt: licences.createdAt,
      contactName: users.name,
      text: licenceTexts.body,
      revoked: sql<boolean>`${licences.revokedAt} is not null`,
    })
    .from(licences)
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .innerJoin(licenceTexts, eq(licenceTexts.id, licences.licenceTextId))
    .leftJoin(users, eq(users.id, licences.contactId))
    .where(eq(licences.clientId, actor.clientId))
    .orderBy(desc(licences.createdAt), desc(licences.id));
  return rows.map((row) => ({ ...row, imageTitle: displayTitle(row.imageTitle) }));
}
