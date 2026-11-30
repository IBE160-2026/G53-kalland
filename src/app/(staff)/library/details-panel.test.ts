import { createElement, type ComponentProps, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { DraftFields, LibraryImage } from "@/modules/images";
import messages from "../../../../messages/en.json";
import { DetailsPanel } from "./details-panel";

// The panel and page variants of the Library Details panel (Story 4.3), rendered without a router or
// Server Actions: only the markup each variant gives is checked here; the flows are in library.spec.ts.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("./actions", () => ({}));

const IntlProvider = NextIntlClientProvider as FunctionComponent<
  Omit<ComponentProps<typeof NextIntlClientProvider>, "children"> & { children?: ReactNode }
>;

const ID = "0195f0a0-0000-7000-8000-000000000001";

const image: LibraryImage = {
  id: ID,
  title: "Untitled image",
  status: "draft",
  processingState: "ready",
  visibility: "internal",
  priceTier: "free",
  clientNames: [],
  width: 1200,
  height: 800,
  version: 1,
  filename: "farm.jpg",
  description: null,
  altText: null,
  keywords: [],
  publishedAt: null,
  clients: [],
  missingFields: ["title", "description", "altText", "keywords"],
};

const fields: DraftFields = {
  id: ID,
  version: 1,
  status: "draft",
  processingState: "ready",
  title: null,
  description: null,
  altText: null,
  placeName: null,
  latitude: null,
  longitude: null,
  cameraMake: "Canon",
  cameraModel: null,
  lens: null,
  exposureTime: null,
  fNumber: null,
  focalLength: null,
  iso: null,
  dateTaken: null,
  keywords: [],
};

const OPEN_HREF = `/library/${ID}?status=draft&page=2`;

function render(variant: "panel" | "page", overrides: Partial<LibraryImage> = {}): string {
  return renderToStaticMarkup(
    createElement(
      IntlProvider,
      { locale: "en", messages, timeZone: "Europe/Oslo" },
      createElement(DetailsPanel, {
        variant,
        image: { ...image, ...overrides },
        fields,
        latestRun: null,
        activeClients: [],
        activeLicences: 0,
        paidPrice: "80 USD",
        openHref: variant === "panel" ? OPEN_HREF : undefined,
      }),
    ),
  );
}

describe("DetailsPanel variants", () => {
  it("the panel has an h2, the thumbnail and a link to the image page", () => {
    const html = render("panel");
    expect(html).toMatch(/<h2[^>]*>Untitled image<\/h2>/);
    expect(html).toContain(`src="/api/images/${ID}/thumbnail"`);
    expect(html).toContain(`href="${OPEN_HREF.replace("&", "&amp;")}"`);
    expect(html).toContain('aria-label="Open full image page"');
  });

  it("the page has an h1, the preview and no link to itself", () => {
    const html = render("page");
    expect(html).toMatch(/<h1[^>]*>Untitled image<\/h1>/);
    expect(html).toContain(`src="/api/images/${ID}/preview"`);
    expect(html).not.toContain("Open full image page");
  });

  it("the image alt is the alt text, else the display title, never empty", () => {
    expect(render("page")).toContain('alt="Untitled image"');
    expect(render("page", { altText: "A red barn under snow." })).toContain('alt="A red barn under snow."');
    expect(render("page", { altText: "" })).toContain('alt="Untitled image"');
    expect(render("page", { altText: "  " })).toContain('alt="Untitled image"');
  });

  it("an image still uploading shows no image but keeps its sections", () => {
    const html = render("page", { processingState: "uploading", width: null, height: null });
    expect(html).not.toContain("<img");
    for (const section of ["Who can see it", "Metadata", "Camera details"]) expect(html).toContain(section);
    expect(html).not.toContain("staff-copy");
  });

  it("an image with a stored file offers a staff copy download in view mode", () => {
    expect(render("panel")).toMatch(new RegExp(`<a[^>]*href="/api/images/${ID}/staff-copy"[^>]*download`));
    expect(render("page")).toContain(`href="/api/images/${ID}/staff-copy"`);
  });
});
