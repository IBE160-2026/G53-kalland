import { describe, expect, it } from "vitest";
import { shortenToBytes } from "./text";

const bytes = (value: string) => Buffer.byteLength(value, "utf8");

describe("shortenToBytes (D-028)", () => {
  it("returns a value that fits unchanged, also at exactly the limit", () => {
    expect(shortenToBytes("Harbour at dawn", 64)).toBe("Harbour at dawn");
    expect(shortenToBytes("æ".repeat(32), 64)).toBe("æ".repeat(32));
    expect(shortenToBytes("", 64)).toBe("");
  });

  it("shortens one long word at the last whole character: 40 × æ gives 32 × æ in 64 bytes (SC-16)", () => {
    const shortened = shortenToBytes("æ".repeat(40), 64);
    expect(shortened).toBe("æ".repeat(32));
    expect(bytes(shortened)).toBe(64);
  });

  it("never splits a two-byte character at an odd limit", () => {
    expect(shortenToBytes("æ".repeat(40), 63)).toBe("æ".repeat(31));
  });

  it("shortens at the last whole word that fits", () => {
    expect(shortenToBytes("Boats moored at the old quay", 20)).toBe("Boats moored at the");
    expect(shortenToBytes("Boats moored at the old quay", 19)).toBe("Boats moored at the");
    expect(shortenToBytes("Boats moored at the old quay", 18)).toBe("Boats moored at");
  });

  it("counts æøå as two bytes when it looks for the last word", () => {
    // "Blåbær på" is 12 bytes; " fjellet" would make it 20.
    expect(shortenToBytes("Blåbær på fjellet", 15)).toBe("Blåbær på");
  });

  it("keeps an emoji or an accent with its base character whole", () => {
    const family = "👨‍👩‍👧";
    expect(shortenToBytes(`ab${family}`, 10)).toBe("ab");
    const accented = "é".repeat(5);
    expect(shortenToBytes(accented, 7)).toBe("é".repeat(2));
  });

  it("always returns valid UTF-8 within the limit", () => {
    const value = "Fjord ✨ på kaia, 🚲 og æøå ".repeat(10);
    for (let max = 0; max <= 80; max++) {
      const shortened = shortenToBytes(value, max);
      expect(bytes(shortened)).toBeLessThanOrEqual(max);
      expect(Buffer.from(shortened, "utf8").toString("utf8")).toBe(shortened);
      expect(value.startsWith(shortened)).toBe(true);
    }
  });
});
