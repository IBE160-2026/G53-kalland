import { describe, expect, it } from "vitest";
import { hasLicenceLogFilters, licenceLogPageParam, licenceLogPageWindow, parseLicenceLogQuery } from "./log-filters";

const CLIENT = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const OTHER = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";

describe("parseLicenceLogQuery", () => {
  it("gives no filters for no params", () => {
    expect(parseLicenceLogQuery({})).toEqual({ paid: false, rangeInverted: false });
  });

  it("reads a client, a date range and Paid only", () => {
    expect(parseLicenceLogQuery({ client: CLIENT, from: "2025-02-01", to: "2025-02-28", paid: "1" })).toEqual({
      client: CLIENT,
      from: "2025-02-01",
      to: "2025-02-28",
      paid: true,
      rangeInverted: false,
    });
  });

  it.each([
    ["a client that is not a uuid", { client: "fjordkaffe" }],
    ["an empty client", { client: "" }],
    ["a date that is not a day", { from: "2025-02-30" }],
    ["a date in another format", { to: "01.02.2025" }],
    ["year 0", { from: "0000-01-01" }],
    ["paid other than 1", { paid: "true" }],
    ["an empty paid", { paid: "" }],
    ["an unknown param", { type: "standard" }],
  ])("drops %s", (_name, params) => {
    expect(parseLicenceLogQuery(params)).toEqual({ paid: false, rangeInverted: false });
  });

  it("takes the first value of a repeated param", () => {
    expect(parseLicenceLogQuery({ client: [CLIENT, OTHER], from: ["2025-01-01", "2025-06-01"], paid: ["1", "0"] })).toEqual({
      client: CLIENT,
      from: "2025-01-01",
      paid: true,
      rangeInverted: false,
    });
  });

  it("flags a start after the end, and not an equal or a one-sided range", () => {
    expect(parseLicenceLogQuery({ from: "2025-03-01", to: "2025-02-01" })).toMatchObject({ from: "2025-03-01", to: "2025-02-01", rangeInverted: true });
    expect(parseLicenceLogQuery({ from: "2025-02-01", to: "2025-02-01" }).rangeInverted).toBe(false);
    expect(parseLicenceLogQuery({ from: "2025-03-01" }).rangeInverted).toBe(false);
    expect(parseLicenceLogQuery({ to: "2025-02-01" }).rangeInverted).toBe(false);
  });
});

describe("hasLicenceLogFilters", () => {
  it("is true when any filter is set", () => {
    expect(hasLicenceLogFilters(parseLicenceLogQuery({}))).toBe(false);
    expect(hasLicenceLogFilters(parseLicenceLogQuery({ client: CLIENT }))).toBe(true);
    expect(hasLicenceLogFilters(parseLicenceLogQuery({ from: "2025-01-01" }))).toBe(true);
    expect(hasLicenceLogFilters(parseLicenceLogQuery({ to: "2025-01-01" }))).toBe(true);
    expect(hasLicenceLogFilters(parseLicenceLogQuery({ paid: "1" }))).toBe(true);
  });
});

describe("licenceLogPageParam", () => {
  it.each([
    [undefined, 1],
    ["2", 2],
    [["3", "4"], 3],
    ["0", 1],
    ["-2", 1],
    ["1.5", 1],
    ["two", 1],
  ])("reads %j as page %i", (value, page) => {
    expect(licenceLogPageParam.parse(value)).toBe(page);
  });
});

describe("licenceLogPageWindow", () => {
  it("pages at 50, and a page past the end gives the last page", () => {
    expect(licenceLogPageWindow(1, 0)).toEqual({ page: 1, pageCount: 1, offset: 0 });
    expect(licenceLogPageWindow(1, 50)).toEqual({ page: 1, pageCount: 1, offset: 0 });
    expect(licenceLogPageWindow(2, 51)).toEqual({ page: 2, pageCount: 2, offset: 50 });
    expect(licenceLogPageWindow(99, 51)).toEqual({ page: 2, pageCount: 2, offset: 50 });
  });
});
