import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en.json";
import { Wall, WallTile } from "./wall";

// Where the wall puts the selected image's details (Story 4.7, UX-DR-19). The browser decides the width;
// here the width hook is set per case. The e2e tests in tests/e2e/walls.spec.ts cover the real layout.
const width = vi.hoisted(() => ({ inline: false }));
vi.mock("../use-inline-details", () => ({ useInlineDetails: () => width.inline }));

const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
const hrefFor = (page: number, image?: string) => `/find-images?page=${page}${image ? `&image=${image}` : ""}`;

function tile(id: string, selectedId?: string) {
  return createElement(WallTile, {
    key: id,
    imageId: id,
    href: hrefFor(1, id),
    selected: id === selectedId,
    width: 4,
    height: 3,
    showImage: true,
    title: `Title ${id}`,
    alt: `Alt ${id}`,
    meta: "Free",
  });
}

function render({ selectedId, selectedOnPage = true, showCaptions = true }: { selectedId?: string; selectedOnPage?: boolean; showCaptions?: boolean }) {
  const wall = createElement(
    Wall,
    {
      total: 2,
      page: 1,
      pageCount: 1,
      selectedId,
      selectedOnPage,
      hrefFor,
      details: selectedId ? createElement("section", { className: "details-panel" }, "DETAILS") : undefined,
      showCaptions,
    } as ComponentProps<typeof Wall>,
    tile(first, selectedId),
    tile(second, selectedId),
  );
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The children come as the third argument, which createElement's types do not count.
      { locale: "en", messages, timeZone: "UTC" } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      wall,
    ),
  );
}

// The opening tag of the element with `data-image-id` = id.
function tileTag(html: string, id: string): string {
  return new RegExp(`<a [^>]*data-image-id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
}

beforeEach(() => {
  width.inline = false;
});

describe("the wall above 1240 px", () => {
  it("puts the details beside the wall, and tiles are toggle buttons without aria-expanded", () => {
    const html = render({ selectedId: first });
    expect(html).toMatch(/^<div class="library" data-panel="open">/);
    expect(html).toMatch(/<\/ul>.*<section class="details-panel">DETAILS<\/section><\/div>$/);
    expect(tileTag(html, first)).toContain('role="button"');
    expect(tileTag(html, first)).toContain('aria-pressed="true"');
    expect(tileTag(html, second)).toContain('aria-pressed="false"');
    expect(tileTag(html, first)).not.toContain("aria-expanded");
    expect(html).not.toContain("Close details");
  });

  it("has no panel column when nothing is selected", () => {
    expect(render({})).toMatch(/^<div class="library">/);
  });
});

describe("the wall at 1240 px or less", () => {
  beforeEach(() => {
    width.inline = true;
  });

  it("opens the details in the list item right after the selected tile, before the next tile", () => {
    const html = render({ selectedId: first });
    expect(html).toMatch(/^<div class="library">/);
    const selected = tileTag(html, first);
    expect(selected).toContain('aria-expanded="true"');
    expect(selected).toContain('aria-controls="wall-details"');
    // A second activation closes the details: the tile links to the wall without the image.
    expect(selected).toContain('href="/find-images?page=1"');
    expect(tileTag(html, second)).toContain('aria-expanded="false"');
    expect(html).toMatch(
      new RegExp(
        `data-expanded="true".*?</li><li class="wall-details" id="wall-details"><a [^>]*href="/find-images\\?page=1"[^>]*>Close details</a><section class="details-panel">DETAILS</section></li><li class="wall-tile".*data-image-id="${second}"`,
      ),
    );
    expect(html).toContain(`/api/images/${first}/preview`);
    expect(html).toContain(`/api/images/${second}/thumbnail`);
  });

  it("shows the details above the tiles when the selected image is not on this page", () => {
    const html = render({ selectedId: crypto.randomUUID(), selectedOnPage: false });
    expect(html).toMatch(/<div class="wall-details" id="wall-details"><a [^>]*>Close details<\/a><section class="details-panel">DETAILS<\/section><\/div><ul/);
    expect(html).not.toContain('data-expanded="true"');
  });
});

describe("the captions switch", () => {
  it("is on by default and leaves the wall as it is", () => {
    const html = render({});
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*role="switch"[^>]*checked=""|<input[^>]*checked=""[^>]*role="switch"/);
    expect(html).not.toContain("data-captions");
    expect(html).toContain("Show captions");
  });

  it("off marks the wall, and the captions stay in the markup as each tile's name", () => {
    const html = render({ showCaptions: false });
    expect(html).toContain('<div class="wall" data-captions="off">');
    expect(html).toContain(`<span class="wall-tile-title">Title ${first}</span>`);
    expect(html).not.toMatch(/role="switch"[^>]*checked=""/);
  });
});
