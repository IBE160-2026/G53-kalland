import { createElement, type ComponentProps, type FunctionComponent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import type { ImageLicence } from "./load-image";
import { RevokeDialog } from "./revoke-dialog";

// The Revoke dialog's markup as it opens (Story 5.7, UX-DR-46); the typing and confirming flow is in
// tests/e2e/revoke.spec.ts.
const IntlProvider = NextIntlClientProvider as FunctionComponent<
  Omit<ComponentProps<typeof NextIntlClientProvider>, "children"> & { children?: ReactNode }
>;

const CREATED = new Date("2026-11-25T13:05:00Z");
const PAID: ImageLicence = { id: "licence-paid", clientName: "Fjordkaffe AS", priceMinor: 9000, currency: "USD", priceLabel: "90 USD", createdAt: CREATED };
const FREE: ImageLicence = { id: "licence-free", clientName: "Nordlys Sykkel AS", priceMinor: 0, currency: "USD", priceLabel: "0 USD", createdAt: CREATED };

function render(
  visibility: "internal" | "restricted" | "public",
  licences: ImageLicence[],
  status: "published" | "archived" = "published",
): string {
  return renderToStaticMarkup(
    createElement(
      IntlProvider,
      { locale: "en", messages, timeZone: "Europe/Oslo" },
      createElement(RevokeDialog, { open: true, status, visibility, licences, pending: false, error: null, onConfirm: () => {}, onCancel: () => {} }),
    ),
  );
}

// The opening tag of the button whose text is `label`.
function buttonTag(html: string, label: string): string {
  const match = new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`).exec(html);
  if (!match) throw new Error(`No button "${label}"`);
  return match[0].slice(0, match[0].indexOf(">") + 1);
}

describe("RevokeDialog", () => {
  it("lists every active licence ticked, with client, price or Free, and date", () => {
    const html = render("restricted", [PAID, FREE]);
    expect(html).toContain("Revoke licences?");
    expect(html).toContain("Fjordkaffe AS, 90 USD, 25 November 2026, 14:05");
    expect(html).toContain("Nordlys Sykkel AS, Free, 25 November 2026, 14:05");
    expect(html.match(/type="checkbox"[^>]*checked=""/g)).toHaveLength(2);
  });

  it("keeps Revoke licences disabled with its reason shown until a reason is entered; Go back follows it", () => {
    const html = render("restricted", [PAID]);
    const confirm = buttonTag(html, "Revoke licences");
    expect(confirm).toContain("disabled");
    expect(confirm).toMatch(/aria-describedby="[^"]+"/);
    expect(html).toContain("Enter a reason to revoke.");
    expect(html.indexOf(confirm)).toBeLessThan(html.indexOf("Go back"));
    expect(html).toMatch(/<textarea[^>]*maxLength="1000"/i);
  });

  it("says what revoking means for the image's visibility", () => {
    expect(render("public", [PAID])).toContain("stays available to these clients under its normal access row");
    expect(render("restricted", [PAID])).toContain("removed from the image&#x27;s client list");
    expect(render("internal", [PAID])).toContain("can no longer see the image");
    // An archived image is gone for clients without a licence (S3), even when public.
    const archived = render("public", [PAID], "archived");
    expect(archived).toContain("can no longer see the image");
    expect(archived).not.toContain("stays available");
  });

  it("notes the credit only when a ticked licence is paid", () => {
    expect(render("public", [PAID, FREE])).toContain("Paid licences are flagged for a possible credit.");
    expect(render("public", [FREE])).not.toContain("flagged for a possible credit");
  });
});
