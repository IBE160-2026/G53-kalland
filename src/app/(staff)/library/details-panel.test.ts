import { createElement, type ComponentProps, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { DraftFields, LibraryImage } from "@/modules/images";
import messages from "../../../../messages/en.json";
import { DetailsPanel } from "./details-panel";
import type { ImageLicence } from "./load-image";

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
  alt: "Untitled image",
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

function render(variant: "panel" | "page", overrides: Partial<LibraryImage> = {}, activeLicences: ImageLicence[] = []): string {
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
        activeLicences,
        paidPrice: "80 USD",
        openHref: variant === "panel" ? OPEN_HREF : undefined,
        closeHref: "/library?status=draft&page=2",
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

  // The module works the alt out with altFor (library.test.ts); the panel shows it as given.
  it("the image alt is the image's alt from the module", () => {
    expect(render("page")).toContain('alt="Untitled image"');
    expect(render("panel", { alt: "A red barn under snow." })).toContain('alt="A red barn under snow."');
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

  // Story 5.7: the more-actions menu offers Revoke licences only while the image has active licences.
  it("offers Revoke licences in the more-actions menu only for an image with active licences", () => {
    const licence: ImageLicence = { id: "licence-1", clientName: "Fjordkaffe AS", priceMinor: 9000, currency: "USD", priceLabel: "90 USD", createdAt: new Date() };
    const none = render("page", { status: "published" });
    expect(none).toContain('aria-label="More actions: archive"');
    expect(none).not.toContain("Revoke licences");
    const held = render("page", { status: "published" }, [licence]);
    expect(held).toContain('aria-label="More actions: archive, revoke licences"');
    expect(render("page", { status: "archived" }, [licence])).toContain('aria-label="More actions: restore, revoke licences"');
  });

  // Story 3.12: only a draft that was never published and is ready or failed can be discarded.
  it("offers Discard draft in the more-actions menu only for a ready or failed draft that was never published", () => {
    for (const processingState of ["ready", "failed"] as const) {
      const html = render("panel", { processingState });
      expect(html).toContain('aria-label="More actions: archive, discard draft"');
      expect(html).toContain("Discard draft");
    }
    for (const overrides of [
      { status: "published", publishedAt: new Date() },
      { status: "archived", publishedAt: null },
      { status: "archived", publishedAt: new Date() },
      { processingState: "uploading" },
      { processingState: "queued" },
      { processingState: "generating" },
    ] as const) {
      expect(render("panel", overrides)).not.toContain("Discard draft");
    }
  });
});
