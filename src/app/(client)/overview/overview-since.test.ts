import { describe, expect, it } from "vitest";
import { overviewSince } from "./overview-since";

const NOW = new Date("2026-12-05T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

describe("overviewSince", () => {
  it("goes back to a login more than 30 days ago", () => {
    expect(overviewSince(daysAgo(40), NOW)).toEqual({ since: daysAgo(40), sinceLogin: true });
  });

  it("keeps 30 days after a recent login", () => {
    expect(overviewSince(daysAgo(5), NOW)).toEqual({ since: daysAgo(30), sinceLogin: false });
  });

  it("uses 30 days on a first login", () => {
    expect(overviewSince(null, NOW)).toEqual({ since: daysAgo(30), sinceLogin: false });
  });
});
