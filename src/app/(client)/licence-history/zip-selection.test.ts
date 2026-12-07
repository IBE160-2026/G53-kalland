import { describe, expect, it } from "vitest";
import { MAX_ZIP_IMAGES } from "@/modules/downloads";
import { tickedImageIds, ZIP_BLOCK_REASON, zipSelectionBlock } from "./zip-selection";

// The Licences tab's ZIP selection (Story 5.8, DW-6, DW-7): which ids are ticked, and when the button is blocked.

function form(...ids: string[]): FormData {
  const data = new FormData();
  for (const id of ids) data.append("image", id);
  return data;
}

describe("tickedImageIds", () => {
  it("reads the ticked ids in form order and drops duplicates", () => {
    expect(tickedImageIds(form())).toEqual([]);
    expect(tickedImageIds(form("a", "a", "b"))).toEqual(["a", "b"]);
  });

  it("ignores other fields", () => {
    const data = form("a");
    data.append("other", "b");
    expect(tickedImageIds(data)).toEqual(["a"]);
  });
});

describe("zipSelectionBlock", () => {
  it("blocks fewer than two images", () => {
    expect(zipSelectionBlock(0, MAX_ZIP_IMAGES)).toBe("tooFew");
    expect(zipSelectionBlock(1, MAX_ZIP_IMAGES)).toBe("tooFew");
  });

  it("allows two up to the route's limit", () => {
    expect(MAX_ZIP_IMAGES).toBe(200);
    expect(zipSelectionBlock(2, MAX_ZIP_IMAGES)).toBeNull();
    expect(zipSelectionBlock(200, MAX_ZIP_IMAGES)).toBeNull();
  });

  it("blocks more than the route accepts", () => {
    expect(zipSelectionBlock(201, MAX_ZIP_IMAGES)).toBe("tooMany");
  });

  it("uses the limit it is given", () => {
    expect(zipSelectionBlock(3, 3)).toBeNull();
    expect(zipSelectionBlock(4, 3)).toBe("tooMany");
  });
});

describe("ZIP_BLOCK_REASON", () => {
  it("shows the at-least-two reason below two and the at-most reason above the limit", () => {
    const reason = (count: number) => {
      const block = zipSelectionBlock(count, MAX_ZIP_IMAGES);
      return block ? ZIP_BLOCK_REASON[block] : null;
    };
    expect(reason(0)).toBe("zipReason");
    expect(reason(1)).toBe("zipReason");
    expect(reason(2)).toBeNull();
    expect(reason(201)).toBe("zipTooMany");
  });
});
