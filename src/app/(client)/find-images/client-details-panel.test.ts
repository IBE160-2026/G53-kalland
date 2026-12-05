import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en.json";
import type { ClientImage } from "@/modules/access";
import { ClientDetailsPanel, type PanelLicence } from "./client-details-panel";

// The panel layouts the seed cannot reach (Story 4.5): a free image with no licence text, and an own image
// with no alt text whose title is the fallback (access hands the panel "Untitled image" for no title).
// Also the buyable panel's cart block in each cart state (Story 5.6).
// The Download button refreshes through the App Router, which a static render has no instance of.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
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
    expect(html).not.toContain("Add to cart");
    expect(html).not.toContain("own-tick");
    // A free first download records a licence (Story 5.3): an enabled Download.
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Download<\/button>/);
    expect(html).not.toMatch(/<button[^>]*aria-disabled="true"[^>]*>/);
  });

  it("gives an own image with no alt text the title as alt, the tick, and no licence to buy", async () => {
    const own = { ...image, title: "Untitled image", own: true };
    const licence: PanelLicence = {
      kind: "own",
      name: "Standard commercial use",
      priceLabel: "Free",
      line: messages.findImages.licence.licensedOn.replace("{date}", "30 November 2026"),
      text: null,
      grantsOnDownload: false,
    };
    const html = await render({ image: own, licence });
    expect(html).toMatch(/<img [^>]*alt="Untitled image"/);
    expect(html).toContain("Your image");
    expect(html).toContain('class="icon own-tick"');
    expect(html).toContain("Licensed to you on 30 November 2026.");
    // An own image downloads (Story 5.2): an enabled Download.
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Download<\/button>/);
    expect(html).not.toMatch(/<button[^>]*aria-disabled="true"[^>]*>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain("/checkout");
    expect(html).not.toContain("Add to cart");
    expect(html).not.toContain("In cart");
    expect(html).not.toContain("Downloading accepts the licence terms.");
  });

  it("shows the terms note under Download for an own image with no licence yet (A4), whose first download records one", async () => {
    const own = { ...image, own: true };
    const licence: PanelLicence = {
      kind: "own",
      name: "Standard commercial use",
      priceLabel: "Free",
      line: messages.findImages.licence.madeFor,
      text: "The licence text.",
      grantsOnDownload: true,
    };
    const html = await render({ image: own, licence });
    expect(html).toContain("Made for you. Download it as often as you need.");
    expect(html).toContain("Downloading accepts the licence terms.");
    expect(html).toContain("Read the terms");
    // The terms link appears once, in the note, not also on the licence card.
    expect(html.match(/<button[^>]*>Read the/g)).toHaveLength(1);
  });

  const buyable = { ...image, price: { licenceTypeId: crypto.randomUUID(), priceMinor: 9000, currency: "USD" }, canDownload: false, canBuy: true };
  const offer = (cart: { inCart: boolean; count: number; totalLabel: string }): PanelLicence => ({
    kind: "buyable",
    name: "Standard commercial use",
    priceLabel: "90 USD",
    text: "The licence text.",
    cart,
  });

  it("offers Add to cart on a buyable image with an empty cart, and no cart summary or Download", async () => {
    const html = await render({ image: buyable, licence: offer({ inCart: false, count: 0, totalLabel: "" }) });
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Add to cart<\/button>/);
    expect(html).not.toContain("In cart");
    expect(html).not.toContain("Cart:");
    expect(html).not.toContain("/checkout");
    expect(html).not.toContain(">Download<");
  });

  it("shows the cart summary and Go to checkout next to Add to cart when other images are in the cart", async () => {
    const html = await render({ image: buyable, licence: offer({ inCart: false, count: 1, totalLabel: "90 USD" }) });
    expect(html).toContain("Add to cart");
    expect(html).toContain("Cart: 1 image, 90 USD");
    expect(html).toMatch(/<a [^>]*href="\/checkout"[^>]*>Go to checkout<\/a>/);
  });

  it("shows In cart with a link to the cart instead of Add to cart once the image is in the cart", async () => {
    const html = await render({ image: buyable, licence: offer({ inCart: true, count: 2, totalLabel: "270 USD" }) });
    expect(html).toContain("In cart");
    expect(html).toMatch(/<a [^>]*href="\/cart"[^>]*>View cart<\/a>/);
    expect(html).not.toContain("Add to cart");
    expect(html).toContain("Cart: 2 images, 270 USD");
    expect(html).toMatch(/<a [^>]*href="\/checkout"[^>]*>Go to checkout<\/a>/);
  });
});
