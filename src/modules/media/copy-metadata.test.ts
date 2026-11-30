import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFound } from "@/modules/shared/errors";
import { listFiles, makeJpeg, makePng, useTempFileStore, withTags } from "@/test/images";
import { buildStaffCopy, type CopyMetadataFields } from "./copy-metadata";
import { readEmbeddedMetadata } from "./embedded";
import { findLocationTags } from "./location-check";

// The staff copy against the real ExifTool (FR-34, AD-16, D-028, SC-16).
let storeDir: string;
let workDir: string;
beforeAll(async () => {
  storeDir = await useTempFileStore();
  workDir = await mkdtemp(path.join(tmpdir(), "copy-"));
});
afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
  await rm(workDir, { recursive: true, force: true });
});

const EMPTY: CopyMetadataFields = {
  title: null,
  description: null,
  altText: null,
  keywords: [],
  dateTaken: null,
  dateTakenOffset: null,
  latitude: null,
  longitude: null,
  placeName: null,
};

const FULL: CopyMetadataFields = {
  title: "Ferry at the quay in Bodø",
  description: "A ferry leaves the quay.\nGulls follow it out of the harbour.",
  altText: "A white ferry with gulls above it",
  keywords: ["ferry", "harbour", "gulls"],
  dateTaken: "2024-06-01 12:34:56",
  dateTakenOffset: "+02:00",
  latitude: 67.2804,
  longitude: -14.4049,
  placeName: "Bodø harbour",
};

// Stores bytes as a file version's original, as an upload would.
async function storeOriginal(bytes: Buffer): Promise<string> {
  const fileVersionId = randomUUID();
  await mkdir(path.join(storeDir, "originals"), { recursive: true });
  await writeFile(path.join(storeDir, "originals", fileVersionId), bytes);
  return fileVersionId;
}

async function bytesOf(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

// Builds the copy, saves it in the work directory for ExifTool, cleans up, and checks tmp/ is empty.
async function copyOf(bytes: Buffer, mediaType: "image/jpeg" | "image/png", fields: CopyMetadataFields): Promise<string> {
  const copy = await buildStaffCopy(await storeOriginal(bytes), mediaType, fields);
  const copied = await bytesOf(copy.stream);
  expect(copied.length).toBe(copy.size);
  await copy.cleanup();
  expect(await tmpFiles()).toEqual([]);
  const file = path.join(workDir, `${randomUUID()}.${mediaType === "image/png" ? "png" : "jpg"}`);
  await writeFile(file, copied);
  return file;
}

async function tmpFiles(): Promise<string[]> {
  return (await listFiles(storeDir)).filter((file) => file.startsWith("tmp"));
}

function iim(file: string) {
  return exiftool.readRaw(file, { readArgs: ["-IPTC:all"] });
}

describe("buildStaffCopy", () => {
  it("writes the row's fields over the embedded ones in a JPEG, in XMP, IIM and EXIF, and reads back as the row", async () => {
    const original = await withTags(await makeJpeg(), "jpg", {
      "XMP-dc:Title": "Embedded title",
      "IPTC:ObjectName": "Embedded title",
      "XMP-dc:Subject": ["old"],
      "EXIF:DateTimeOriginal": "2001:01:01 01:01:01",
    });
    const file = await copyOf(original, "image/jpeg", FULL);

    const read = await readEmbeddedMetadata(file);
    expect(read).toMatchObject({
      title: FULL.title,
      description: FULL.description,
      altText: FULL.altText,
      keywords: FULL.keywords,
      dateTaken: FULL.dateTaken,
      dateTakenOffset: FULL.dateTakenOffset,
    });
    expect(read.latitude).toBeCloseTo(FULL.latitude!, 5);
    expect(read.longitude).toBeCloseTo(FULL.longitude!, 5);

    expect(await iim(file)).toMatchObject({
      CodedCharacterSet: "UTF8",
      ObjectName: FULL.title,
      "Caption-Abstract": FULL.description,
      Keywords: FULL.keywords,
    });
    const raw = await exiftool.readRaw(file, {
      readArgs: ["-EXIF:ImageDescription", "-XMP-iptcCore:Location", "-XMP-photoshop:DateCreated"],
    });
    expect(raw).toMatchObject({ ImageDescription: FULL.description, Location: FULL.placeName, DateCreated: "2024:06:01 12:34:56+02:00" });
  });

  it("writes the full title and keyword to XMP and the IIM-shortened title without the long keyword (SC-16)", async () => {
    const title = "æ".repeat(40);
    const longKeyword = "k".repeat(70);
    const file = await copyOf(await makeJpeg(), "image/jpeg", { ...EMPTY, title, keywords: ["short", longKeyword] });

    const xmp = await exiftool.readRaw(file, { readArgs: ["-XMP-dc:Title", "-XMP-dc:Subject"] });
    expect(xmp.Title).toBe(title);
    expect(xmp.Subject).toEqual(["short", longKeyword]);
    const tags = await iim(file);
    expect(tags.ObjectName).toBe("æ".repeat(32));
    // ExifTool reads a one-item list as a single value.
    expect(tags.Keywords).toBe("short");
  });

  it("writes XMP and EXIF to a PNG and no IIM", async () => {
    const file = await copyOf(await makePng(), "image/png", FULL);
    const read = await readEmbeddedMetadata(file);
    expect(read).toMatchObject({ title: FULL.title, description: FULL.description, keywords: FULL.keywords, dateTaken: FULL.dateTaken });
    expect(read.latitude).toBeCloseTo(FULL.latitude!, 5);
    expect(await exiftool.readRaw(file, { readArgs: ["-EXIF:ImageDescription"] })).toMatchObject({ ImageDescription: FULL.description });
    const iimTags = Object.keys(await exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-IPTC:all"] })).filter((key) => key.includes(":"));
    expect(iimTags).toEqual([]);
  });

  it("removes every field that is empty in the row, GPS included, so the copy reads back empty", async () => {
    const original = await withTags(await makeJpeg(), "jpg", {
      "XMP-dc:Title": "Embedded title",
      "IPTC:ObjectName": "Embedded title",
      "XMP-dc:Description": "Embedded description",
      "EXIF:ImageDescription": "Embedded description",
      "XMP-iptcCore:AltTextAccessibility": "Embedded alt",
      "IPTC:Keywords": ["embedded"],
      "EXIF:DateTimeOriginal": "2001:01:01 01:01:01",
      "EXIF:CreateDate": "2001:01:01 01:01:01",
      "XMP-iptcCore:Location": "Embedded place",
      GPSLatitude: 69.65,
      GPSLatitudeRef: "N",
      GPSLongitude: 18.96,
      GPSLongitudeRef: "E",
      GPSAltitude: 12,
    });
    expect((await readEmbeddedMetadata(await fileFrom(original))).latitude).toBeCloseTo(69.65);
    const file = await copyOf(original, "image/jpeg", EMPTY);

    expect(await readEmbeddedMetadata(file)).toMatchObject({
      title: null,
      description: null,
      altText: null,
      keywords: [],
      dateTaken: null,
      dateTakenOffset: null,
      latitude: null,
      longitude: null,
    });
    expect((await findLocationTags(file)).filter((tag) => /gps/i.test(tag))).toEqual([]);
    expect(await exiftool.readRaw(file, { readArgs: ["-XMP-iptcCore:Location"] })).not.toHaveProperty("Location");
  });

  it("replaces the original's position and dates everywhere with the row's (EXIF, XMP and IIM)", async () => {
    const original = await withTags(await makeJpeg(), "jpg", {
      GPSLatitude: 69.65,
      GPSLatitudeRef: "N",
      GPSLongitude: 18.96,
      GPSLongitudeRef: "E",
      GPSAltitude: 12,
      "XMP-exif:GPSLatitude": 69.65,
      "XMP-exif:GPSLongitude": 18.96,
      "XMP-exif:GPSAltitude": 12,
      "EXIF:DateTimeOriginal": "2001:01:01 01:01:01",
      "EXIF:CreateDate": "2001:01:01 01:01:01",
      "XMP-exif:DateTimeOriginal": "2001:01:01 01:01:01",
      "XMP-xmp:CreateDate": "2001:01:01 01:01:01",
      "XMP-photoshop:DateCreated": "2001:01:01 01:01:01",
      "IPTC:DateCreated": "2001:01:01",
      "IPTC:TimeCreated": "01:01:01+00:00",
    });
    const file = await copyOf(original, "image/jpeg", FULL);

    const tags: Record<string, unknown> = await exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-n", "-GPS:all", "-XMP-exif:all", "-XMP-xmp:all", "-XMP-photoshop:all", "-ExifIFD:all", "-IPTC:all"] });
    const keys = Object.keys(tags).filter((key) => key.includes(":"));
    // Only the row's latitude and longitude (with their refs, and the version ExifTool adds to a GPS IFD)
    // remain; no altitude, no XMP position.
    expect(keys.filter((key) => /gps/i.test(key)).sort()).toEqual(
      ["GPS:GPSLatitude", "GPS:GPSLatitudeRef", "GPS:GPSLongitude", "GPS:GPSLongitudeRef", "GPS:GPSVersionID"].sort(),
    );
    expect(tags["GPS:GPSLatitude"] as number).toBeCloseTo(67.2804, 5);
    expect(tags["GPS:GPSLongitude"] as number).toBeCloseTo(14.4049, 5);
    expect(tags).toMatchObject({
      "ExifIFD:DateTimeOriginal": "2024:06:01 12:34:56",
      "ExifIFD:CreateDate": "2024:06:01 12:34:56",
      "ExifIFD:OffsetTimeOriginal": "+02:00",
      "XMP-exif:DateTimeOriginal": "2024:06:01 12:34:56+02:00",
      "XMP-xmp:CreateDate": "2024:06:01 12:34:56+02:00",
      "XMP-photoshop:DateCreated": "2024:06:01 12:34:56+02:00",
      "IPTC:DateCreated": "2024:06:01",
      "IPTC:TimeCreated": "12:34:56+02:00",
    });
    const values = JSON.stringify(tags);
    expect(values).not.toContain("2001");
    expect(values).not.toContain("69.65");
  });

  it("removes IIM that a PNG original carried", async () => {
    const original = await withTags(await makePng(), "png", { "IPTC:ObjectName": "Embedded title", "IPTC:Keywords": ["embedded"] });
    const before = Object.keys(await exiftool.readRaw(await fileFrom(original, "png"), { readArgs: ["-a", "-G1", "-IPTC:all"] }));
    expect(before).toContain("IPTC:ObjectName");
    const file = await copyOf(original, "image/png", FULL);
    const after = Object.keys(await exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-IPTC:all"] })).filter((key) => key.includes(":"));
    expect(after).toEqual([]);
  });

  it("writes no IIM title or description when not even the first character fits", async () => {
    // One grapheme of 81 bytes: "e" with 40 combining accents.
    const title = `e${"\u0301".repeat(40)}`;
    const file = await copyOf(await makeJpeg(), "image/jpeg", { ...EMPTY, title, description: title.repeat(30) });
    const tags = await iim(file);
    expect(tags).not.toHaveProperty("ObjectName");
    expect(tags).toHaveProperty("Caption-Abstract");
    expect((await exiftool.readRaw(file, { readArgs: ["-XMP-dc:Title"] })).Title).toBe(title);
  });

  it("writes hostile text literally, without its control characters", async () => {
    const title = '"-all= $(rm -rf /)\u0007';
    const file = await copyOf(await makeJpeg(), "image/jpeg", { ...EMPTY, title, description: "line one\u0000\nline two" });
    const read = await readEmbeddedMetadata(file);
    expect(read.title).toBe('"-all= $(rm -rf /)');
    expect(read.description).toBe("line one\nline two");
    expect((await iim(file)).ObjectName).toBe('"-all= $(rm -rf /)');
  });

  it("never changes the stored original", async () => {
    const original = await withTags(await makeJpeg(), "jpg", { "XMP-dc:Title": "Embedded title" });
    const fileVersionId = await storeOriginal(original);
    const before = createHash("sha256").update(original).digest("hex");
    const copy = await buildStaffCopy(fileVersionId, "image/jpeg", FULL);
    await bytesOf(copy.stream);
    await copy.cleanup();
    const stored = await readFile(path.join(storeDir, "originals", fileVersionId));
    expect(createHash("sha256").update(stored).digest("hex")).toBe(before);
  });

  it("throws NotFound for a missing original and leaves nothing in tmp/", async () => {
    await expect(buildStaffCopy(randomUUID(), "image/jpeg", FULL)).rejects.toBeInstanceOf(NotFound);
    expect(await tmpFiles()).toEqual([]);
  });

  it("throws when ExifTool cannot write the file, and deletes the temp file", async () => {
    const fileVersionId = await storeOriginal(Buffer.from("not an image at all"));
    await expect(buildStaffCopy(fileVersionId, "image/jpeg", FULL)).rejects.toThrow();
    expect(await tmpFiles()).toEqual([]);
  });
});

async function fileFrom(bytes: Buffer, extension = "jpg"): Promise<string> {
  const file = path.join(workDir, `${randomUUID()}.${extension}`);
  await writeFile(file, bytes);
  return file;
}
