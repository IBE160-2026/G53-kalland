import { describe, expect, it } from "vitest";
import { NO_LIBRARY_FILTERS } from "@/modules/images";
import { imagePageHref, libraryHref } from "./library-href";

const CLIENT = "019ab0c0-0000-7000-8000-0000000000c1";
const IMAGE = "019ab0c0-0000-7000-8000-0000000000e1";

describe("libraryHref", () => {
  it("is the bare Library for no search, filters, page or image", () => {
    expect(libraryHref({ q: "", filters: NO_LIBRARY_FILTERS })).toBe("/library");
  });

  it("writes the search, then every filter in a fixed order with repeated values, then image and page", () => {
    const href = libraryHref(
      {
        q: "drone city",
        filters: {
          to: "2025-01-31",
          from: "2025-01-01",
          client: CLIENT,
          price: ["paid"],
          visibility: ["internal", "public"],
          processing: ["failed"],
          status: ["draft", "archived"],
        },
      },
      { page: 2, image: IMAGE },
    );
    expect(href).toBe(
      `/library?q=drone+city&status=draft&status=archived&processing=failed&visibility=internal&visibility=public&price=paid&client=${CLIENT}&from=2025-01-01&to=2025-01-31&image=${IMAGE}&page=2`,
    );
  });

  it("writes a page or an image only when given", () => {
    const query = { q: "", filters: { ...NO_LIBRARY_FILTERS, status: ["published" as const] } };
    expect(libraryHref(query)).toBe("/library?status=published");
    expect(libraryHref(query, { page: 1 })).toBe("/library?status=published&page=1");
    expect(libraryHref(query, { image: IMAGE })).toBe(`/library?status=published&image=${IMAGE}`);
  });

  it("encodes the search", () => {
    expect(libraryHref({ q: "50%_off & more", filters: NO_LIBRARY_FILTERS })).toBe("/library?q=50%25_off+%26+more");
  });
});

describe("imagePageHref", () => {
  it("is the bare image page for no search, filters or page", () => {
    expect(imagePageHref(IMAGE, { q: "", filters: NO_LIBRARY_FILTERS })).toBe(`/library/${IMAGE}`);
  });

  it("keeps the search, filters and page that libraryHref writes, never an image param", () => {
    const query = { q: "drone city", filters: { ...NO_LIBRARY_FILTERS, status: ["draft" as const], client: CLIENT } };
    expect(imagePageHref(IMAGE, query, 3)).toBe(`/library/${IMAGE}?q=drone+city&status=draft&client=${CLIENT}&page=3`);
    expect(imagePageHref(IMAGE, query, 3)).toBe(libraryHref(query, { page: 3 }).replace("/library", `/library/${IMAGE}`));
  });

  it("writes the page alone when it is the only param", () => {
    expect(imagePageHref(IMAGE, { q: "", filters: NO_LIBRARY_FILTERS }, 1)).toBe(`/library/${IMAGE}?page=1`);
  });
});
