import { z } from "zod";
import { CLIENT_FILTER_PARAMS } from "@/app/_components/shell/nav";
import type { ClientQuery } from "@/modules/access";

// The two client walls; they share the layout, the search and the filters (UX-DR-39).
export type ClientWallBase = "/find-images" | "/my-images";

// The `?page=` param, 1-based; anything else is page 1.
export const clientPageParam = z.coerce.number().int().min(1).catch(1);

// A client wall address that keeps the search and every filter (`?q=&own=1&price=…&page=&image=`).
// Without a page it starts on page 1; without an image no Details panel is open.
export function clientHref(base: ClientWallBase, query: ClientQuery, at: { page?: number; image?: string } = {}): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const name of CLIENT_FILTER_PARAMS) {
    const value = query.filters[name];
    if (name === "own") {
      if (value) params.set("own", "1");
      continue;
    }
    for (const one of Array.isArray(value) ? value : typeof value === "string" ? [value] : []) params.append(name, one);
  }
  if (at.image) params.set("image", at.image);
  if (at.page !== undefined) params.set("page", String(at.page));
  const search = params.toString();
  return search ? `${base}?${search}` : base;
}
