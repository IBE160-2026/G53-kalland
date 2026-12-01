import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../../../messages/en.json";
import { LicencesPagination } from "./licences-pagination";

const CLIENT = "019ab0c0-0000-7000-8000-0000000000c1";

function render(props: ComponentProps<typeof LicencesPagination>): string {
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The children come as the third argument, which createElement's types do not count.
      { locale: "en", messages, timeZone: "UTC" } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      createElement(LicencesPagination, props),
    ),
  );
}

// The opening tag of the link whose text is `text`.
function linkTo(html: string, text: string): string {
  return new RegExp(`<a [^>]*>${text}</a>`).exec(html)?.[0] ?? "";
}

describe("LicencesPagination", () => {
  const filters = { client: CLIENT, paid: true, rangeInverted: false };

  it("shows the range of the last page and page links that keep the filters", () => {
    const html = render({ filters, page: 2, pageCount: 2, pageSize: 50, total: 51 });
    expect(html).toContain("Showing 51–51 of 51");
    const keep = `/licences?client=${CLIENT}&amp;paid=1&amp;page=1`;
    expect(linkTo(html, "1")).toContain(`href="${keep}"`);
    expect(linkTo(html, "Previous")).toContain(`href="${keep}"`);
    expect(linkTo(html, "2")).toContain('aria-current="page"');
    expect(linkTo(html, "Next")).toBe("");
  });

  it("shows only the range when there is one page", () => {
    const html = render({ filters, page: 1, pageCount: 1, pageSize: 50, total: 2 });
    expect(html).toContain("Showing 1–2 of 2");
    expect(html).not.toContain("<a ");
  });
});
