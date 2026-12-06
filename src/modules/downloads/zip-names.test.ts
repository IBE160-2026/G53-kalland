import { describe, expect, it } from "vitest";
import { zipEntryNames } from "./zip-names";

// SC-12: files with the same name get distinct names inside the ZIP.
describe("zipEntryNames", () => {
  it("keeps distinct names as they are, in order", () => {
    expect(zipEntryNames(["harbour.jpg", "quay.png", "Brygge på kaia.jpg"])).toEqual(["harbour.jpg", "quay.png", "Brygge på kaia.jpg"]);
  });

  it("numbers a repeated name from 2, ignoring case, and keeps each file's own spelling", () => {
    expect(zipEntryNames(["photo.jpg", "photo.jpg", "PHOTO.jpg"])).toEqual(["photo.jpg", "photo (2).jpg", "PHOTO (3).jpg"]);
  });

  it("numbers a name without an extension at its end", () => {
    expect(zipEntryNames(["scan", "scan", ".profile", ".profile"])).toEqual(["scan", "scan (2)", ".profile", ".profile (2)"]);
  });

  it("never gives a generated name that another file has for real", () => {
    expect(zipEntryNames(["a.jpg", "a.jpg", "a (2).jpg"])).toEqual(["a.jpg", "a (3).jpg", "a (2).jpg"]);
    expect(zipEntryNames(["a (2).jpg", "a.jpg", "A.JPG"])).toEqual(["a (2).jpg", "a.jpg", "A (3).JPG"]);
  });

  it("removes folder separators and control characters, and names an empty or dot-only name image", () => {
    expect(zipEntryNames(["../etc/passwd", "a\\b.jpg", "tab\there.jpg\u0000", "  ", "..", "/"])).toEqual([
      "..etcpasswd",
      "ab.jpg",
      "tabhere.jpg",
      "image",
      "image (2)",
      "image (3)",
    ]);
  });

  it("gives every entry a distinct name, case-insensitively", () => {
    const names = zipEntryNames(["x.jpg", "X.jpg", "x (2).jpg", "x.JPG", "x (3).jpg", "x.jpg"]);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
  });
});
