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

  it("NFC-normalises names, so NFC and NFD twins are numbered like any repeat", () => {
    const nfc = "caf\u00e9.jpg";
    const nfd = "cafe\u0301.jpg";
    expect(zipEntryNames([nfc, nfd])).toEqual([nfc, "caf\u00e9 (2).jpg"]);
    expect(zipEntryNames([nfd])).toEqual([nfc]);
    for (const name of zipEntryNames([nfd, nfc])) expect(name).toBe(name.normalize("NFC"));
    expect(zipEntryNames(["CAF\u00c9.jpg", "cafe\u0301.jpg"])).toEqual(["CAF\u00c9.jpg", "caf\u00e9 (2).jpg"]);
  });

  it("normalises again after removing a character between a letter and its accent", () => {
    const names = zipEntryNames(["\u00e9.jpg", "e:\u0301.jpg"]);
    expect(names).toEqual(["\u00e9.jpg", "\u00e9 (2).jpg"]);
    for (const name of names) expect(name).toBe(name.normalize("NFC"));
  });

  it("removes the characters Windows refuses in a file name", () => {
    expect(zipEntryNames(["a:b*c?.jpg", 'q"<>|.png'])).toEqual(["abc.jpg", "q.png"]);
    expect(zipEntryNames(["***", ":"])).toEqual(["image", "image (2)"]);
  });

  it("puts _ in front of a Windows device name, also after cleaning", () => {
    expect(zipEntryNames(["CON", "nul.jpg", "Com1.tar.gz", "LPT9.png", "aux.", "CON:"])).toEqual([
      "_CON",
      "_nul.jpg",
      "_Com1.tar.gz",
      "_LPT9.png",
      "_aux",
      "_CON (2)",
    ]);
    expect(zipEntryNames(["prn.pdf", "com5", "COM\u00b9.jpg", "lpt\u00b3", "conout$", "CONIN$.txt"])).toEqual([
      "_prn.pdf",
      "_com5",
      "_COM\u00b9.jpg",
      "_lpt\u00b3",
      "_conout$",
      "_CONIN$.txt",
    ]);
  });

  it("removes dots and spaces at the end of the name and before the extension, as Windows does", () => {
    expect(zipEntryNames(["photo.", "photo .jpg", "scan. . ", "a. .png", "photo.jpg.", ".profile."])).toEqual([
      "photo",
      "photo.jpg",
      "scan",
      "a.png",
      "photo (2).jpg",
      ".profile",
    ]);
  });

  it("keeps a name whose part before the extension is only dots and spaces, and names one left empty image", () => {
    expect(zipEntryNames([". .jpg", "  .. .png", ". . .", ".jpg ."])).toEqual([". .jpg", ".. .png", "image", ".jpg"]);
  });

  it("numbers a name that only differs by a trailing dot or space from another, case-insensitively", () => {
    expect(zipEntryNames(["photo", "photo.", "Photo "])).toEqual(["photo", "photo (2)", "Photo (3)"]);
    expect(zipEntryNames(["photo .jpg", "PHOTO.jpg", "photo (2).jpg"])).toEqual(["photo.jpg", "PHOTO (3).jpg", "photo (2).jpg"]);
  });

  it("catches a device name after removing dots and spaces", () => {
    expect(zipEntryNames(["aux.", "CON .jpg", "nul . .png", "CON .tar.gz", "com1 "])).toEqual([
      "_aux",
      "_CON.jpg",
      "_nul.png",
      "_CON .tar.gz",
      "_com1",
    ]);
    expect(zipEntryNames(["CON .jpg", "_CON.jpg"])).toEqual(["_CON.jpg", "_CON (2).jpg"]);
  });

  it("leaves names that only start like a device name as they are", () => {
    const names = ["CONSOLE.jpg", "COM10.jpg", "COM0.jpg", "myCON.jpg"];
    expect(zipEntryNames(names)).toEqual(names);
  });

  it("numbers a renamed device name that clashes with a real name", () => {
    expect(zipEntryNames(["CON.jpg", "_CON.jpg"])).toEqual(["_CON.jpg", "_CON (2).jpg"]);
  });

  it("gives every entry a distinct name, case-insensitively", () => {
    const names = zipEntryNames(["x.jpg", "X.jpg", "x (2).jpg", "x.JPG", "x (3).jpg", "x.jpg"]);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
  });
});
