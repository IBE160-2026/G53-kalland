import { createElement, type ComponentProps, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { AccessControls, type AccessValue } from "./access-controls";

// The consequence lines under a changed Visibility or Price group on a licensed image (FR-24, UX-DR-5).
// The provider with children optional, so createElement can take them as its third argument.
const IntlProvider = NextIntlClientProvider as FunctionComponent<
  Omit<ComponentProps<typeof NextIntlClientProvider>, "children"> & { children?: ReactNode }
>;
const value: AccessValue = { visibility: "internal", priceTier: "free", clients: [] };
const PRICE = "Changing the price does not affect the 2 licences already sold.";
const VISIBILITY = "Changing who can see it does not affect the 2 licences already sold; those clients keep the image.";

function render(changed: { visibility: boolean; priceTier: boolean; clients?: boolean }, activeLicences: number): string {
  return renderToStaticMarkup(
    createElement(
      IntlProvider,
      { locale: "en", messages, timeZone: "Europe/Oslo" },
      createElement(AccessControls, {
        value,
        changed: { clients: false, ...changed },
        onChange: () => {},
        activeClients: [],
        // The panel passes the image's active licences; only their number shows here.
        activeLicences: Array.from({ length: activeLicences }, (_, n) => ({
          id: `licence-${n}`,
          clientName: `Client ${n}`,
          priceMinor: 9000,
          currency: "USD",
          createdAt: new Date(),
        })),
        paidPrice: "80 USD",
      }),
    ),
  );
}

describe("AccessControls consequence lines", () => {
  it("names the number of licences under each changed group", () => {
    const html = render({ visibility: true, priceTier: true }, 2);
    expect(html).toContain(PRICE);
    expect(html).toContain(VISIBILITY);
  });

  it("shows only the line of the group that changed", () => {
    const html = render({ visibility: false, priceTier: true }, 2);
    expect(html).toContain(PRICE);
    expect(html).not.toContain(VISIBILITY);
  });

  it("shows the visibility line when only the restricted list changed", () => {
    const html = render({ visibility: false, priceTier: false, clients: true }, 2);
    expect(html).toContain(VISIBILITY);
    expect(html).not.toContain(PRICE);
  });

  it("shows nothing for an image without active licences", () => {
    const html = render({ visibility: true, priceTier: true }, 0);
    expect(html).not.toContain("does not affect");
  });
});
