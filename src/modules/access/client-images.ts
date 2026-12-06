import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { fileVersions, imageKeywords, images, licenceTypes } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { assertContact, assertStaff, type Actor } from "@/modules/auth";
import { altFor, buildSearchCondition, CLIENT_SEARCH_FIELDS, displayTitle, LIBRARY_PAGE_SIZE, pageWindow, parseTerms } from "@/modules/images";
import { clientFilterCondition, NO_CLIENT_FILTERS, type ClientFilters } from "./client-filters";
import { accessFlags, ownedBy, visibleSince, visibleTo, type AccessFlags } from "./visibility";

// A paid image's price from its licence type (AD-6, AD-18), or "free".
export type ClientPrice = { licenceTypeId: string; priceMinor: number; currency: string } | "free";

// Everything a client route gets about an image (AD-6). Built from the explicit column list below: never
// coordinates, place names, field sources, client lists, filenames or other staff-only fields.
export type ClientImage = {
  id: string;
  title: string;
  description: string | null;
  altText: string | null;
  keywords: string[];
  dateTaken: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lens: string | null;
  exposureTime: string | null;
  fNumber: number | null;
  focalLength: number | null;
  iso: number | null;
  width: number | null;
  height: number | null;
  price: ClientPrice;
  // The latest file version, for the thumbnail and preview routes (AD-15).
  fileVersionId: string | null;
} & AccessFlags;

// The latest file version's column; null while an image has no file.
function latestVersion<T>(column: "id" | "width" | "height") {
  return sql<T | null>`(select fv.${sql.identifier(column)} from ${fileVersions} fv where fv.image_id = ${images}.id order by fv.created_at desc, fv.id desc limit 1)`;
}

function clientColumns(clientId: string) {
  return {
    id: images.id,
    title: images.title,
    description: images.description,
    altText: images.altText,
    dateTaken: images.dateTaken,
    cameraMake: images.cameraMake,
    cameraModel: images.cameraModel,
    lens: images.lens,
    exposureTime: images.exposureTime,
    fNumber: images.fNumber,
    focalLength: images.focalLength,
    iso: images.iso,
    width: latestVersion<number>("width"),
    height: latestVersion<number>("height"),
    fileVersionId: latestVersion<string>("id"),
    keywords: sql<string[]>`array(select k.keyword from ${imageKeywords} k where k.image_id = ${images}.id order by k.keyword)`,
    // Read to compute the flags and price; not part of ClientImage.
    visibility: images.visibility,
    priceTier: images.priceTier,
    own: sql<boolean>`${ownedBy(clientId)}`,
  };
}

function selectClientRows(db: Tx, clientId: string) {
  return db.select(clientColumns(clientId)).from(images).$dynamic();
}

type ClientRow = Awaited<ReturnType<typeof selectClientRows>>[number];

type PaidPrice = Exclude<ClientPrice, "free">;

// The licence type a paid image is sold under (the oldest of the tenant's, as licences.currentLicenceType).
// Read here, not through the licences module, which itself calls access (AD-3: access calls only images).
async function currentPrice(db: Tx): Promise<PaidPrice | null> {
  const [row] = await db
    .select({ licenceTypeId: licenceTypes.id, priceMinor: licenceTypes.priceMinor, currency: licenceTypes.currency })
    .from(licenceTypes)
    .where(eq(licenceTypes.tenantId, DEFAULT_TENANT_ID))
    .orderBy(asc(licenceTypes.createdAt), asc(licenceTypes.id))
    .limit(1);
  return row ?? null;
}

function toClientImage(row: ClientRow, paidPrice: PaidPrice | null): ClientImage {
  if (row.priceTier === "paid" && !paidPrice) throw new Error("A paid image has no licence type; the seed creates it.");
  return {
    id: row.id,
    title: displayTitle(row.title),
    description: row.description,
    altText: row.altText,
    keywords: row.keywords,
    dateTaken: row.dateTaken,
    cameraMake: row.cameraMake,
    cameraModel: row.cameraModel,
    lens: row.lens,
    exposureTime: row.exposureTime,
    fNumber: row.fNumber,
    focalLength: row.focalLength,
    iso: row.iso,
    width: row.width,
    height: row.height,
    price: row.priceTier === "paid" ? paidPrice! : "free",
    fileVersionId: row.fileVersionId,
    ...accessFlags(row),
  };
}

// Find images and My images (FR-28, FR-29): the images visible to the contact's client, narrowed by the
// search (title, description, alt text and keywords; never place name or staff notes) and the filters,
// newest first, 48 a page, with the total from the same condition. A page past the end gives the last page.
export async function listClientImages(
  actor: Actor,
  { page, q = "", filters = NO_CLIENT_FILTERS }: { page: number; q?: string; filters?: ClientFilters },
): Promise<{ items: ClientImage[]; total: number; page: number; pageCount: number }> {
  assertContact(actor);
  const db = getDb();
  const where = and(
    visibleTo(actor.clientId),
    buildSearchCondition(parseTerms(q), CLIENT_SEARCH_FIELDS),
    clientFilterCondition(actor.clientId, filters),
  );
  const [{ total }] = await db.select({ total: count() }).from(images).where(where);
  const window = pageWindow(page, total);
  const rows = await selectClientRows(db, actor.clientId)
    .where(where)
    .orderBy(desc(images.createdAt), desc(images.id))
    .limit(LIBRARY_PAGE_SIZE)
    .offset(window.offset);
  const paidPrice = await currentPrice(db);
  return { items: rows.map((row) => toClientImage(row, paidPrice)), total, page: window.page, pageCount: window.pageCount };
}

// The Overview's New section (FR-38a): the images visible to the contact's client whose "visible since" is
// on or after `since`, newest "visible since" first, at most `limit`, with the total from the same condition.
export async function listNewClientImages(actor: Actor, since: Date, limit: number): Promise<{ items: ClientImage[]; total: number }> {
  assertContact(actor);
  const db = getDb();
  const where = and(visibleTo(actor.clientId), sql`${visibleSince(actor.clientId)} >= ${since.toISOString()}::timestamptz`);
  const [{ total }] = await db.select({ total: count() }).from(images).where(where);
  const rows = await selectClientRows(db, actor.clientId)
    .where(where)
    .orderBy(desc(visibleSince(actor.clientId)), desc(images.id))
    .limit(limit);
  const paidPrice = await currentPrice(db);
  return { items: rows.map((row) => toClientImage(row, paidPrice)), total };
}

// How many of the visible images are the client's own (the sidebars' note, UX-DR-8).
export async function countOwnImages(actor: Actor): Promise<number> {
  assertContact(actor);
  const [{ total }] = await getDb()
    .select({ total: count() })
    .from(images)
    .where(and(visibleTo(actor.clientId), ownedBy(actor.clientId)));
  return total;
}

// One image for the contact's client, or null when it does not exist or is not visible to them. Every
// route turns null into 404, never 403 (AD-6). Checkout passes its transaction, so the re-check reads
// what the grant will see (AD-19, AD-20).
export async function getClientImage(actor: Actor, imageId: string, db: Tx = getDb()): Promise<ClientImage | null> {
  assertContact(actor);
  if (!z.uuid().safeParse(imageId).success) return null;
  const [row] = await selectClientRows(db, actor.clientId).where(and(eq(images.id, imageId), visibleTo(actor.clientId)));
  if (!row) return null;
  return toClientImage(row, await currentPrice(db));
}

// Which of the given images are visible to the contact's client now, by the same rule as getClientImage, in
// one query. The client's Licences tab links a row to its image only when the id is in the set (FR-33).
// Ids that are not UUIDs are ignored.
export async function visibleImageIds(actor: Actor, ids: string[]): Promise<Set<string>> {
  assertContact(actor);
  const valid = [...new Set(ids)].filter((id) => z.uuid().safeParse(id).success);
  if (valid.length === 0) return new Set();
  const rows = await getDb()
    .select({ id: images.id })
    .from(images)
    .where(and(inArray(images.id, valid), visibleTo(actor.clientId)));
  return new Set(rows.map((row) => row.id));
}

// One image on the staff client card (Story 2.5): enough for a thumbnail that links to the staff full page.
export type StaffVisibleImage = { id: string; title: string; alt: string; width: number | null; own: boolean };

// The images visible to a client, for staff (FR-7, Story 2.5): the same visibleTo condition as the client's
// own lists, so the total equals the client's Find images total. Newest first, at most `limit` items; the
// total counts them all. An id that is not a UUID matches no client.
export async function listVisibleImagesForStaff(
  actor: Actor,
  clientId: string,
  limit: number = LIBRARY_PAGE_SIZE,
): Promise<{ total: number; items: StaffVisibleImage[] }> {
  assertStaff(actor);
  if (!z.uuid().safeParse(clientId).success) return { total: 0, items: [] };
  const db = getDb();
  const where = visibleTo(clientId);
  const [{ total }] = await db.select({ total: count() }).from(images).where(where);
  const rows = await db
    .select({
      id: images.id,
      title: images.title,
      altText: images.altText,
      width: latestVersion<number>("width"),
      own: sql<boolean>`${ownedBy(clientId)}`,
    })
    .from(images)
    .where(where)
    .orderBy(desc(images.createdAt), desc(images.id))
    .limit(limit);
  return {
    total,
    items: rows.map((row) => ({ id: row.id, title: displayTitle(row.title), alt: altFor(row), width: row.width, own: row.own })),
  };
}
