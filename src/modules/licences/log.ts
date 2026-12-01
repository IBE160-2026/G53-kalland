import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { clients, licences, licenceTexts, licenceTypes, users } from "@/db/schema";
import { assertContact, assertStaff, type Actor } from "@/modules/auth";
import { displayTitle } from "@/modules/images";

// One row of the staff Licences tab (FR-41, first cut), from the facts stored with the licence.
export type LicenceLogRow = {
  id: string;
  clientName: string;
  contactName: string | null;
  imageTitle: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  createdAt: Date;
};

// The transaction log for staff: every licence, newest first. Filters and paging come with Epic 5.
export async function listLicences(actor: Actor): Promise<LicenceLogRow[]> {
  assertStaff(actor);
  const rows = await getDb()
    .select({
      id: licences.id,
      clientName: clients.name,
      contactName: users.name,
      imageTitle: licences.imageTitle,
      licenceTypeName: licenceTypes.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      createdAt: licences.createdAt,
    })
    .from(licences)
    .innerJoin(clients, eq(clients.id, licences.clientId))
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .leftJoin(users, eq(users.id, licences.contactId))
    .orderBy(desc(licences.createdAt), desc(licences.id));
  return rows.map((row) => ({ ...row, imageTitle: displayTitle(row.imageTitle) }));
}

// What the checkout confirmation shows of one licence.
export type ClientLicence = {
  id: string;
  imageId: string;
  imageTitle: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
  createdAt: Date;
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
    })
    .from(licences)
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .where(and(eq(licences.id, licenceId), eq(licences.clientId, actor.clientId)));
  return row ? { ...row, imageTitle: displayTitle(row.imageTitle) } : null;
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
};

// Every licence of the contact's client, newest first (AD-5: the client comes from the Actor). Not filtered
// by visibility, status or revocation: later changes never touch a licence (FR-24, SC-5). `db` lets a test
// read inside a transaction it rolls back (a new licence text version must never reach other test files).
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
    })
    .from(licences)
    .innerJoin(licenceTypes, eq(licenceTypes.id, licences.licenceTypeId))
    .innerJoin(licenceTexts, eq(licenceTexts.id, licences.licenceTextId))
    .leftJoin(users, eq(users.id, licences.contactId))
    .where(eq(licences.clientId, actor.clientId))
    .orderBy(desc(licences.createdAt), desc(licences.id));
  return rows.map((row) => ({ ...row, imageTitle: displayTitle(row.imageTitle) }));
}
