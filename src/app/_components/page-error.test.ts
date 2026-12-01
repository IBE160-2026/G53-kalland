import { createElement, type ComponentProps, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import ClientError from "../(client)/error";
import StaffError from "../(staff)/error";
import RootError from "../error";
import GlobalError from "../global-error";
import { PageError } from "./page-error";

// next/font only runs in the Next.js build; here the font is its class name alone.
vi.mock("./font", () => ({ instrumentSans: { variable: "font-instrument-sans" } }));

// The alert every error boundary shows (UX-DR-48, NFR-7). A failed render cannot be caused from a test
// without a throw switch in app code, so the alert and the boundary files are rendered here directly.
function withMessages(element: ReactElement): string {
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The children come as the third argument, which createElement's types do not count.
      { locale: "en", messages } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      element,
    ),
  );
}

const boundaryProps = { error: new Error("secret detail"), retry: () => {} };

function expectAlert(html: string) {
  expect(html).toMatch(/<div [^>]*data-color="danger"[^>]*role="alert"|<div [^>]*role="alert"[^>]*data-color="danger"/);
  expect(html).toMatch(/<h1[^>]*>This page could not be loaded<\/h1>/);
  expect(html).toContain(`>${messages.errors.unexpected}</p>`);
  expect(html).toMatch(/<button [^>]*type="button"[^>]*>Try again<\/button>/);
  // The error's own text is never shown.
  expect(html).not.toContain("secret detail");
}

describe("PageError", () => {
  it("in a shell: main holds the danger alert with the title, the generic message and Try again", () => {
    const html = withMessages(createElement(PageError, { retry: () => {} }));
    expect(html).toMatch(/^<main id="main" class="page-main" tabindex="-1"><div [^>]*role="alert"/);
    expectAlert(html);
    expect(messages.pageError).toEqual({ title: "This page could not be loaded", retry: "Try again" });
  });

  it("outside the shells: the same alert on the centred card", () => {
    const html = withMessages(createElement(PageError, { retry: () => {}, centred: true }));
    expect(html).toMatch(/^<main id="main" class="centred-page"><div class="centred-card"><div [^>]*role="alert"/);
    expectAlert(html);
  });
});

describe("the error boundaries", () => {
  it("the staff and client boundaries show the alert in the shell's main", () => {
    for (const Boundary of [StaffError, ClientError]) {
      const html = withMessages(createElement(Boundary, boundaryProps));
      expect(html).toMatch(/^<main id="main" class="page-main" tabindex="-1">/);
      expectAlert(html);
    }
  });

  it("the root boundary shows the alert on the centred card", () => {
    const html = withMessages(createElement(RootError, boundaryProps));
    expect(html).toMatch(/^<main id="main" class="centred-page"><div class="centred-card">/);
    expectAlert(html);
  });

  it("the global error page brings its own document, font, title and messages", () => {
    const html = renderToStaticMarkup(createElement(GlobalError, boundaryProps));
    expect(html).toMatch(/^<html lang="en" data-color-scheme="light" class="font-instrument-sans"><head><title>CRM-DAM<\/title><\/head><body>/);
    expect(html).toContain('<main id="main" class="centred-page"><div class="centred-card">');
    expectAlert(html);
  });
});
