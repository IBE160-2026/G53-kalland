import { rm } from "node:fs/promises";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listFiles, useTempFileStore } from "@/test/images";
import { zipEntries } from "@/test/zip-entries";
import type { BuiltCopy } from "./copy-metadata";
import { buildZip } from "./zip";

// buildZip (Story 5.8, FR-37): stored entries, the entries' copies deleted once the ZIP is written, and
// nothing left behind when an entry fails.

let storeDir: string;
beforeAll(async () => {
  storeDir = await useTempFileStore();
});
afterAll(async () => {
  await rm(storeDir, { recursive: true, force: true });
});

// A stand-in for a built copy: the bytes as a stream, and a cleanup that counts its calls.
function copyOf(source: Readable, size: number) {
  const copy = { stream: source, size, cleaned: 0, cleanup: async () => void (copy.cleaned += 1) };
  return copy satisfies BuiltCopy;
}

describe("buildZip", () => {
  it("writes each copy as a stored entry under its name, then deletes the entries' copies", async () => {
    const first = copyOf(Readable.from([Buffer.from("first bytes")]), 11);
    const second = copyOf(Readable.from([Buffer.from("second")]), 6);
    const zip = await buildZip([
      { name: "a.jpg", copy: first },
      { name: "a (2).jpg", copy: second },
    ]);
    const bytes = await buffer(zip.stream);
    expect(bytes.length).toBe(zip.size);
    expect(zipEntries(bytes).map(({ name, method, data }) => [name, method, data.toString()])).toEqual([
      ["a.jpg", 0, "first bytes"],
      ["a (2).jpg", 0, "second"],
    ]);
    expect([first.cleaned, second.cleaned]).toEqual([1, 1]);
    await zip.cleanup();
    expect(await listFiles(storeDir)).toEqual([]);
  });

  it("throws and leaves no ZIP behind when an entry's stream fails, and keeps the entries' copies for the caller", async () => {
    const broken = new Readable({
      read() {
        this.destroy(new Error("Planted read failure"));
      },
    });
    const good = copyOf(Readable.from([Buffer.from("fine")]), 4);
    const bad = copyOf(broken, 10);
    await expect(
      buildZip([
        { name: "good.jpg", copy: good },
        { name: "bad.jpg", copy: bad },
      ]),
    ).rejects.toThrow("Planted read failure");
    expect(await listFiles(storeDir)).toEqual([]);
    expect([good.cleaned, bad.cleaned]).toEqual([0, 0]);
  });

  it("throws and leaves no ZIP behind when an entry is shorter than its size", async () => {
    const short = copyOf(Readable.from([Buffer.from("abc")]), 10);
    await expect(buildZip([{ name: "short.jpg", copy: short }])).rejects.toThrow();
    expect(await listFiles(storeDir)).toEqual([]);
  });
});
