import type { LicenceLogFilters } from "@/modules/licences";

// A Licences address that keeps every filter (`?client=&from=&to=&paid=1&page=`). Without a page it
// starts on page 1.
export function licencesHref(filters: LicenceLogFilters, page?: number): string {
  const params = new URLSearchParams();
  if (filters.client) params.set("client", filters.client);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.paid) params.set("paid", "1");
  if (page !== undefined) params.set("page", String(page));
  const search = params.toString();
  return search ? `/licences?${search}` : "/licences";
}
