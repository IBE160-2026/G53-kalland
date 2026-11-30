import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en.json";
import type { ClientImage } from "@/modules/access";
import { ClientDetailsPanel, type PanelLicence } from "./client-details-panel";

// The panel layouts the seed cannot reach (Story 4.5): a free image with no licence text, and an own image
// with no alt text whose title is the fallback (access hands the panel "Untitled image" for no title).
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace?: string) => createTranslator({ locale: "en", messages, namespace: namespace as never }),
}));

const image: ClientImage = {
  id: crypto.randomUUID(),
  title: "Latte art",
  description: null,
  altText: null,
  keywords: [],
  dateTaken: null,
  cameraMake: null,
  cameraModel: null,
  lens: null,
  exposureTime: null,
  fNumber: null,
  focalLength: null,
  iso: null,
  width: 800,
  height: 600,
  price: "free",
  fileVersionId: crypto.randomUUID(),
  own: false,
  canDownload: true,
  canBuy: false,
};

async function render(props: { image: ClientImage; licence: PanelLicence }): Promise<string> {
  const body = await ClientDetailsPanel(props);
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The children come as the third argument, which createElement's types do not count.
      { locale: "en", messages, timeZone: "UTC" } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      body,
    ),
  );
}

describe("ClientDetailsPanel", () => {
  it("shows the free terms note without Read the terms when the licence type has no text", async () => {
    const html = await render({ image, licence: { kind: "free", name: "Standard commercial use", priceLabel: "Free", text: null } });
    expect(html).toContain("Free to download");
    expect(html).toContain("Downloading accepts the licence terms.");
    expect(html).not.toContain("Read the terms");
    expect(html).not.toContain("Read the licence terms");
    expect(html).not.toContain("/checkout");
    expect(html).not.toContain("own-tick");
    // A free first download records a licence, which arrives with Story 5.3: Download is still the placeholder.
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Download<\/button>/);
    expect(html).toContain("Downloads open soon.");
  });

  it("gives an own image with no alt text the title as alt, the tick, and no licence to buy", async () => {
    const own = { ...image, title: "Untitled image", own: true };
    const licence: PanelLicence = { kind: "own", name: "Standard commercial use", priceLabel: "Free", line: messages.findImages.licence.madeFor, text: null };
    const html = await render({ image: own, licence });
    expect(html).toMatch(/<img [^>]*alt="Untitled image"/);
    expect(html).toContain("Your image");
    expect(html).toContain('class="icon own-tick"');
    expect(html).toContain("Made for you. Download it as often as you need.");
    // An own image downloads now (Story 5.2): an enabled Download, no "open soon" hint.
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Download<\/button>/);
    expect(html).not.toMatch(/<button[^>]*aria-disabled="true"[^>]*>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain("Downloads open soon.");
    expect(html).not.toContain("/checkout");
    expect(html).not.toContain("Downloading accepts the licence terms.");
  });
});
