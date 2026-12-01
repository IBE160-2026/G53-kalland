import type { ClientFilters } from "@/modules/access";
import type { LibraryFilters } from "@/modules/images";


// One tab list and one search target per shell (UX-DR-6). Tabs for later surfaces are added with their stories.
export type Surface = "staff" | "client";

export type Tab = { href: string; labelKey: "library" | "upload" | "clients" | "licences" | "overview" | "myImages" | "findImages" };

export const tabs: Record<Surface, readonly Tab[]> = {
  staff: [
    { href: "/library", labelKey: "library" },
    { href: "/upload", labelKey: "upload" },
    { href: "/clients", labelKey: "clients" },
    { href: "/licences", labelKey: "licences" },
  ],
  client: [
    { href: "/overview", labelKey: "overview" },
    { href: "/my-images", labelKey: "myImages" },
    { href: "/find-images", labelKey: "findImages" },
    { href: "/licence-history", labelKey: "licences" },
  ],
};

// Header search submits as a GET to this surface: the Library (4.1) and Find images (4.4) search.
export const searchTarget: Record<Surface, string> = {
  staff: "/library",
  client: "/find-images",
};

// The filter params of the Library and of the client lists, in the order they are written to the URL. A new
// header search on the Library or Find images carries them along (Stories 4.1, 4.4). Here, not in the
// modules, so client components (the walls' links) never pull module code into the browser bundle.
export const LIBRARY_FILTER_PARAMS = ["status", "processing", "visibility", "price", "client", "from", "to"] as const satisfies readonly (keyof LibraryFilters)[];
export const CLIENT_FILTER_PARAMS = ["own", "price", "from", "to"] as const satisfies readonly (keyof ClientFilters)[];

// The params a new header search keeps on its target page.
export const searchKeep: Record<Surface, readonly string[]> = {
  staff: LIBRARY_FILTER_PARAMS,
  client: CLIENT_FILTER_PARAMS,
};

export const landingPath: Record<Surface, string> = {
  staff: "/library",
  client: "/overview",
};
