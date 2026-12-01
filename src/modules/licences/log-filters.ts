import { z } from "zod";

export const LICENCE_LOG_PAGE_SIZE = 50;

// The staff Licences filters (FR-41, UX-DR-42), ANDed; a missing value means "any". `client` is one client
// id. `from` and `to` are Europe/Oslo calendar days (YYYY-MM-DD) of the licence's date, both inclusive.
// `paid` keeps licences with a price above 0. `rangeInverted` is set when both days are given and the
// start is after the end: the range is then not applied, and the page says so on To.
export type LicenceLogFilters = {
  client?: string;
  from?: string;
  to?: string;
  paid: boolean;
  rangeInverted: boolean;
};

export const NO_LICENCE_LOG_FILTERS: LicenceLogFilters = { paid: false, rangeInverted: false };

type Param = string | string[] | undefined;

// A single param: the first value when it is repeated.
function one<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (Array.isArray(value) ? value[0] : value), schema.optional()).catch(undefined);
}

// A real calendar day; Postgres has no year 0.
const calendarDay = z.iso.date().refine((day) => !day.startsWith("0000"));

const licenceLogSearchParams = z.object({
  client: one(z.uuid()),
  from: one(calendarDay),
  to: one(calendarDay),
  paid: one(z.literal("1")),
});

// The filters from the page's search params. Bad values are dropped, never an error.
export function parseLicenceLogQuery(params: Record<string, Param>): LicenceLogFilters {
  const { client, from, to, paid } = licenceLogSearchParams.parse(params);
  return {
    ...(client !== undefined && { client }),
    ...(from !== undefined && { from }),
    ...(to !== undefined && { to }),
    paid: paid !== undefined,
    // ISO days compare correctly as strings.
    rangeInverted: from !== undefined && to !== undefined && from > to,
  };
}

// Whether any filter is set (the page then shows Clear filters and the filtered empty state).
export function hasLicenceLogFilters(filters: LicenceLogFilters): boolean {
  return filters.client !== undefined || filters.from !== undefined || filters.to !== undefined || filters.paid;
}

// The Licences `?page=` param, 1-based; anything else is page 1.
export const licenceLogPageParam = z.preprocess((value) => (Array.isArray(value) ? value[0] : value), z.coerce.number().int().min(1)).catch(1);

// Offset paging for the transaction log (Conventions: Lists): 1-based, 50 a page, a page past the end
// gives the last page.
export function licenceLogPageWindow(page: number, total: number): { page: number; pageCount: number; offset: number } {
  const pageCount = Math.max(1, Math.ceil(total / LICENCE_LOG_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
  return { page: current, pageCount, offset: (current - 1) * LICENCE_LOG_PAGE_SIZE };
}
