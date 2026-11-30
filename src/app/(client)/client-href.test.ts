import { describe, expect, it } from "vitest";
import { NO_CLIENT_FILTERS, parseClientQuery } from "@/modules/access";
import { clientHref } from "./client-href";

const IMAGE = "019ab0c0-0000-7000-8000-0000000000e1";

describe("clientHref", () => {
  it("is the bare wall for no search, filters, page or image", () => {
    expect(clientHref("/find-images", { q: "", filters: NO_CLIENT_FILTERS })).toBe("/find-images");
    expect(clientHref("/my-images", { q: "", filters: NO_CLIENT_FILTERS })).toBe("/my-images");
  });

  it("writes the search, then every filter in a fixed order, then image and page", () => {
    const href = clientHref(
      "/find-images",
      { q: "fjord morning", filters: { to: "2025-06-30", from: "2025-01-01", price: ["free", "paid"], own: true } },
      { page: 2, image: IMAGE },
    );
    expect(href).toBe(`/find-images?q=fjord+morning&own=1&price=free&price=paid&from=2025-01-01&to=2025-06-30&image=${IMAGE}&page=2`);
  });

  it("round-trips through parseClientQuery, so paging and selecting keep the search and filters", () => {
    const query = { q: "fjord", filters: { price: ["paid" as const], from: "2025-01-01", own: true } };
    const params = new URLSearchParams(clientHref("/find-images", query, { page: 3 }).split("?")[1]);
    const record: Record<string, string | string[]> = {};
    for (const key of new Set(params.keys())) {
      const values = params.getAll(key);
      record[key] = values.length > 1 ? values : values[0];
    }
    expect(parseClientQuery(record)).toEqual(query);
  });
});
