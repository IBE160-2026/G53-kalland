import { describe, expect, it } from "vitest";
import { NO_LICENCE_LOG_FILTERS, parseLicenceLogQuery } from "@/modules/licences";
import { licencesHref } from "./licences-href";

const CLIENT = "019ab0c0-0000-7000-8000-0000000000c1";

describe("licencesHref", () => {
  it("is the bare Licences tab for no filters and no page", () => {
    expect(licencesHref(NO_LICENCE_LOG_FILTERS)).toBe("/licences");
  });

  it("writes every filter in a fixed order, then the page", () => {
    const filters = { paid: true, to: "2025-02-28", from: "2025-02-01", client: CLIENT, rangeInverted: false };
    expect(licencesHref(filters, 2)).toBe(`/licences?client=${CLIENT}&from=2025-02-01&to=2025-02-28&paid=1&page=2`);
  });

  it("keeps an inverted range in the address, so staff can correct it", () => {
    const filters = parseLicenceLogQuery({ from: "2025-03-01", to: "2025-02-01" });
    expect(licencesHref(filters)).toBe("/licences?from=2025-03-01&to=2025-02-01");
  });

  it("round-trips through the parser", () => {
    const filters = parseLicenceLogQuery({ client: CLIENT, from: "2025-02-01", paid: "1" });
    const params = Object.fromEntries(new URL(licencesHref(filters, 3), "http://x").searchParams);
    expect(parseLicenceLogQuery(params)).toEqual(filters);
  });
});
