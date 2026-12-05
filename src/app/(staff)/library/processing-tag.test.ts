import { describe, expect, it } from "vitest";
import { processingTag } from "./processing-tag";

const PUBLISHED_AT = new Date("2026-12-01T10:00:00Z");

describe("processingTag", () => {
  it("shows no processing tag for a ready image, published or not", () => {
    expect(processingTag({ processingState: "ready", publishedAt: null })).toBeNull();
    expect(processingTag({ processingState: "ready", publishedAt: PUBLISHED_AT })).toBeNull();
  });

  it("keeps Failed on a draft that was never published, archived or not", () => {
    expect(processingTag({ processingState: "failed", publishedAt: null })).toBe("failed");
  });

  it("drops Failed once the image has been published, also after archiving it", () => {
    expect(processingTag({ processingState: "failed", publishedAt: PUBLISHED_AT })).toBeNull();
  });

  it("shows the unfinished states as they are", () => {
    for (const state of ["uploading", "queued", "generating"] as const) {
      expect(processingTag({ processingState: state, publishedAt: null })).toBe(state);
    }
  });
});
