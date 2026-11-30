import { describe, expect, it } from "vitest";
import { altFor, displayTitle } from "./display";

describe("altFor", () => {
  it("uses the alt text, else the title, else the untitled label, and is never empty", () => {
    expect(altFor({ altText: "A cup on a table", title: "Latte" })).toBe("A cup on a table");
    expect(altFor({ altText: "  ", title: "Latte" })).toBe("Latte");
    expect(altFor({ altText: null, title: " Latte " })).toBe("Latte");
    expect(altFor({ altText: null, title: null })).toBe("Untitled image");
    expect(altFor({ altText: "", title: "   " })).toBe(displayTitle(null));
  });
});
