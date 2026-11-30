import type { LibraryFilters } from "@/modules/images";


// One tab list and one search target per shell (UX-DR-6). Tabs for later surfaces are added with their stories.
export type Surface = "staff" | "client";

export type Tab = { href: string; labelKey: "library" | "upload" | "clients" | "licences" | "overview" | "findImages" };

export const tabs: Record<Surface, readonly Tab[]> = {
  staff: [
    { href: "/library", labelKey: "library" },
    { href: "/upload", labelKey: "upload" },
    { href: "/clients", labelKey: "clients" },
    { href: "/licences", labelKey: "licences" },
  ],
  client: [
    { href: "/overview", labelKey: "overview" },
    { href: "/find-images", labelKey: "findImages" },
  ],
};

// Header search submits as a GET to this surface: the Library searches (4.1); Find images follows in 4.4.
export const searchTarget: Record<Surface, string> = {
  staff: "/library",
  client: "/find-images",
};

// The Library's filter params, in the order they are written to the URL. A new staff header search on the
// Library carries them along (Story 4.1); the client search has none yet. Here, not in the images module,
// so client components (the Library's links) never pull module code into the browser bundle.
export const LIBRARY_FILTER_PARAMS = ["status", "processing", "visibility", "price", "client", "from", "to"] as const satisfies readonly (keyof LibraryFilters)[];

export const landingPath: Record<Surface, string> = {
  staff: "/library",
  client: "/overview",
};
