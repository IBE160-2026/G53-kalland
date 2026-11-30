import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { imageClients, images } from "@/db/schema";
import { parseTerms } from "./search";

type Image = typeof images.$inferSelect;

export const LIBRARY_STATUSES = ["draft", "published", "archived"] as const satisfies readonly Image["status"][];
export const LIBRARY_PROCESSING_STATES = ["uploading", "queued", "generating", "ready", "failed"] as const satisfies readonly Image["processingState"][];
export const LIBRARY_VISIBILITIES = ["internal", "restricted", "public"] as const satisfies readonly Image["visibility"][];
export const LIBRARY_PRICE_TIERS = ["free", "paid"] as const satisfies readonly Image["priceTier"][];

// The staff Library filters (FR-27, FR-29). Within a filter the values are ORed, between filters ANDed;
// an empty list or a missing value means "any". Dates are calendar days (YYYY-MM-DD), both inclusive.
export type LibraryFilters = {
  status: Image["status"][];
  processing: Image["processingState"][];
  visibility: Image["visibility"][];
  price: Image["priceTier"][];
  client?: string;
  from?: string;
  to?: string;
};

// The Library's search and filters as they live in the URL.
export type LibraryQuery = { q: string; filters: LibraryFilters };

export const NO_LIBRARY_FILTERS: LibraryFilters = { status: [], processing: [], visibility: [], price: [] };

type Param = string | string[] | undefined;

// A repeatable param: the known values, each once, in the order given; unknown values are dropped.
function many<const T extends readonly [string, ...string[]]>(values: T) {
  return z
    .preprocess((value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]), z.array(z.enum(values).nullable().catch(null)))
    .transform((list) => [...new Set(list.filter((value): value is T[number] => value !== null))])
    .catch([]);
}

// A single param: the first value when it is repeated.
function one<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (Array.isArray(value) ? value[0] : value), schema.optional()).catch(undefined);
}

// A real calendar day; Postgres has no year 0.
const calendarDay = z.iso.date().refine((day) => !day.startsWith("0000"));

const librarySearchParams = z.object({
  // As the search uses it: the terms it matches, so the box, the chip and the links never carry more.
  q: one(z.string()).transform((q) => parseTerms(q).join(" ")),
  status: many(LIBRARY_STATUSES),
  processing: many(LIBRARY_PROCESSING_STATES),
  visibility: many(LIBRARY_VISIBILITIES),
  price: many(LIBRARY_PRICE_TIERS),
  client: one(z.uuid()),
  from: one(calendarDay),
  to: one(calendarDay),
});

// The search and filters from the page's search params. Bad values are dropped, never an error.
export function parseLibraryQuery(params: Record<string, Param>): LibraryQuery {
  const { q, client, from, to, ...lists } = librarySearchParams.parse(params);
  return {
    q,
    filters: {
      ...lists,
      ...(client !== undefined && { client }),
      ...(from !== undefined && { from }),
      ...(to !== undefined && { to }),
    },
  };
}

// Visibility as the tile shows it: restricted with an empty client list behaves as internal only (S4).
function visibilityCondition(visibility: Image["visibility"]): SQL | undefined {
  const listed = sql`exists (select 1 from ${imageClients} ic where ic.image_id = ${images}.id)`;
  if (visibility === "public") return eq(images.visibility, "public");
  if (visibility === "restricted") return and(eq(images.visibility, "restricted"), listed);
  return or(eq(images.visibility, "internal"), and(eq(images.visibility, "restricted"), sql`not ${listed}`));
}

// The filters as one SQL condition on the outer row "images"; undefined when no filter is set. An image
// without a date taken never matches while a date filter is set.
export function libraryFilterCondition(filters: LibraryFilters): SQL | undefined {
  const conditions: (SQL | undefined)[] = [
    filters.status.length > 0 ? inArray(images.status, filters.status) : undefined,
    filters.processing.length > 0 ? inArray(images.processingState, filters.processing) : undefined,
    filters.visibility.length > 0 ? or(...filters.visibility.map(visibilityCondition)) : undefined,
    filters.price.length > 0 ? inArray(images.priceTier, filters.price) : undefined,
    filters.client
      ? sql`exists (select 1 from ${imageClients} ic where ic.image_id = ${images}.id and ic.client_id = ${filters.client})`
      : undefined,
    filters.from ? sql`${images.dateTaken} >= ${filters.from}::date` : undefined,
    // Inclusive of the whole day: before the start of the next one.
    filters.to ? sql`${images.dateTaken} < ${filters.to}::date + 1` : undefined,
  ];
  return and(...conditions);
}
