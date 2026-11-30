import { and, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { images } from "@/db/schema";
import { parseTerms } from "@/modules/images";
import { ownedBy } from "./visibility";

type Image = typeof images.$inferSelect;

export const CLIENT_PRICE_TIERS = ["free", "paid"] as const satisfies readonly Image["priceTier"][];

// The client filters (FR-29, UX-DR-8): price tier, a date-taken range and "Only my images". Price filters
// by the image's tier, as the staff filter does, so an own paid image matches "Paid" (user, 2026-11-30).
// An empty list or a missing value means "any". Dates are calendar days (YYYY-MM-DD), both inclusive.
export type ClientFilters = {
  price: Image["priceTier"][];
  from?: string;
  to?: string;
  own: boolean;
};

// The client lists' search and filters as they live in the URL.
export type ClientQuery = { q: string; filters: ClientFilters };

export const NO_CLIENT_FILTERS: ClientFilters = { price: [], own: false };

type Param = string | string[] | undefined;

// The first value of a param that is repeated.
function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

// A real calendar day; Postgres has no year 0.
const calendarDay = z.iso.date().refine((day) => !day.startsWith("0000"));

const clientSearchParams = z.object({
  // As the search uses it: the terms it matches, so the box, the chip and the links never carry more.
  q: z.preprocess(first, z.string().optional()).catch(undefined).transform((q) => parseTerms(q).join(" ")),
  // The known tiers, each once, in display order; unknown values are dropped.
  price: z
    .preprocess((value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]), z.array(z.unknown()))
    .transform((list) => CLIENT_PRICE_TIERS.filter((tier) => list.includes(tier)))
    .catch([]),
  from: z.preprocess(first, calendarDay.optional()).catch(undefined),
  to: z.preprocess(first, calendarDay.optional()).catch(undefined),
  // "Only my images" is on only as `own=1`.
  own: z.preprocess(first, z.unknown()).transform((value) => value === "1"),
});

// The search and filters from a client page's search params. Bad values are dropped, never an error.
export function parseClientQuery(params: Record<string, Param>): ClientQuery {
  const { q, price, from, to, own } = clientSearchParams.parse(params);
  return {
    q,
    filters: { price, own, ...(from !== undefined && { from }), ...(to !== undefined && { to }) },
  };
}

// The filters as one SQL condition on the outer row "images" for the given client; undefined when no
// filter is set. An image without a date taken never matches while a date filter is set.
export function clientFilterCondition(clientId: string, filters: ClientFilters): SQL | undefined {
  return and(
    filters.price.length > 0 ? inArray(images.priceTier, filters.price) : undefined,
    filters.from ? sql`${images.dateTaken} >= ${filters.from}::date` : undefined,
    // Inclusive of the whole day: before the start of the next one.
    filters.to ? sql`${images.dateTaken} < ${filters.to}::date + 1` : undefined,
    filters.own ? ownedBy(clientId) : undefined,
  );
}
