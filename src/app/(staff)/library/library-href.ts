import { z } from "zod";
import { LIBRARY_FILTER_PARAMS } from "@/app/_components/shell/nav";
import type { LibraryQuery } from "@/modules/images";

// The Library's `?page=` param, 1-based; anything else is page 1.
export const libraryPageParam = z.coerce.number().int().min(1).catch(1);

// Dispatched (cancellable, `detail.href`) on window before a filter change navigates. A Details panel
// with unsaved edits cancels it and asks first, as it does for a link.
export const LIBRARY_LEAVE_EVENT = "library:leave";

// A Library address that keeps the search and every filter (`?q=&status=…&page=&image=`). Without a page
// it starts on page 1; without an image no Details panel is open.
export function libraryHref(query: LibraryQuery, at: { page?: number; image?: string } = {}): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const name of LIBRARY_FILTER_PARAMS) {
    const value = query.filters[name];
    for (const one of Array.isArray(value) ? value : value ? [value] : []) params.append(name, one);
  }
  if (at.image) params.set("image", at.image);
  if (at.page !== undefined) params.set("page", String(at.page));
  const search = params.toString();
  return search ? `/library?${search}` : "/library";
}

// An image's full page (Story 4.3) that keeps the Library's search, filters and page in its params, so
// its "Back to Library" can return there: `/library/<id>` with the params `libraryHref(query, { page })` gives.
export function imagePageHref(imageId: string, query: LibraryQuery, page?: number): string {
  return libraryHref(query, { page }).replace(/^\/library/, `/library/${imageId}`);
}
