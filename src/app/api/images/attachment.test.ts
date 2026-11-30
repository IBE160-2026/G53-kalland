import { describe, expect, it } from "vitest";
import { attachmentDisposition } from "./attachment";

describe("attachmentDisposition (RFC 6266)", () => {
  it("gives a plain ASCII name twice", () => {
    expect(attachmentDisposition("harbour.jpg")).toBe(`attachment; filename="harbour.jpg"; filename*=UTF-8''harbour.jpg`);
  });

  it("replaces quotes and backslashes in the fallback and percent-encodes them in filename*", () => {
    expect(attachmentDisposition('a"b\\c.jpg')).toBe(`attachment; filename="a_b_c.jpg"; filename*=UTF-8''a%22b%5Cc.jpg`);
  });

  it("drops control characters", () => {
    expect(attachmentDisposition("bo\u0007at\r\n.jpg")).toBe(`attachment; filename="boat.jpg"; filename*=UTF-8''boat.jpg`);
  });

  it("percent-encodes ' ( ) * in filename*, which encodeURIComponent leaves alone", () => {
    expect(attachmentDisposition("it's (big)*.jpg")).toBe(
      `attachment; filename="it's (big)*.jpg"; filename*=UTF-8''it%27s%20%28big%29%2A.jpg`,
    );
  });

  it("gives non-ASCII as _ in the fallback and as UTF-8 in filename*", () => {
    expect(attachmentDisposition("Blåbær.png")).toBe(`attachment; filename="Bl_b_r.png"; filename*=UTF-8''Bl%C3%A5b%C3%A6r.png`);
  });

  it("falls back to image for a name of only control characters", () => {
    expect(attachmentDisposition("\u0000\u0001\u007F")).toBe(`attachment; filename="image"; filename*=UTF-8''image`);
  });
});
