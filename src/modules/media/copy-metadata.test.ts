import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable } from "node:stream";
import { exiftool } from "exiftool-vendored";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fixtureImages, SEED_IMAGES_DIR } from "@/db/seed/fixture";
import { NotFound } from "@/modules/shared/errors";
import { listFiles, makeJpeg, makePng, useTempFileStore, withMakerNote, withTags } from "@/test/images";
import { buildClientCopy, buildStaffCopy, type AgencyFields, type CopyMetadataFields } from "./copy-metadata";
import { readEmbeddedMetadata } from "./embedded";
import { findClientCopyLeaks, findLocationTags, isLocationTag } from "./location-check";

// Plants a leak in a client copy on demand (fail closed), without touching the real check otherwise.
const plant = vi.hoisted(() => ({ leak: false }));
vi.mock("./location-check", async (importOriginal) => {
  const original = await importOriginal<typeof import("./location-check")>();
  return {
    ...original,
    findClientCopyLeaks: async (file: string) => (plant.leak ? ["EXIF:GPS:GPSLatitude"] : original.findClientCopyLeaks(file)),
  };
});
afterEach(() => {
  plant.leak = false;
});

// The staff and client copies against the real ExifTool (FR-34, FR-35, AD-16, D-028, D-085, SC-6, SC-16).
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
async function copyOf(
  bytes: Buffer,
  mediaType: "image/jpeg" | "image/png",
  fields: CopyMetadataFields,
  build: typeof buildStaffCopy = buildStaffCopy,
): Promise<string> {
  const copy = await build(await storeOriginal(bytes), mediaType, fields);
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

  // Dates and places the row never writes, planted in an original (DW-20). The year 1987 and the place
  // names appear nowhere else, so finding them in a copy means an original value survived.
  const LEFTOVER_DATES = {
    "EXIF:DateTimeOriginal": "1987:01:01 01:01:01",
    "EXIF:CreateDate": "1987:01:01 01:01:01",
    "EXIF:ModifyDate": "1987:02:02 02:02:02",
    "EXIF:OffsetTime": "+05:00",
    "EXIF:OffsetTimeOriginal": "+05:00",
    "EXIF:OffsetTimeDigitized": "+05:00",
    "EXIF:SubSecTime": "987",
    "EXIF:SubSecTimeOriginal": "987",
    "EXIF:SubSecTimeDigitized": "987",
    "XMP-exif:DateTimeOriginal": "1987:01:01 01:01:01",
    "XMP-exif:DateTimeDigitized": "1987:01:01 01:01:01",
    "XMP-xmp:CreateDate": "1987:01:01 01:01:01",
    "XMP-xmp:ModifyDate": "1987:02:02 02:02:02",
    "XMP-xmp:MetadataDate": "1987:02:02 02:02:02",
    "XMP-tiff:DateTime": "1987:02:02 02:02:02",
    "XMP-photoshop:DateCreated": "1987:01:01 01:01:01",
  };
  const LEFTOVER_PLACES = {
    "XMP-photoshop:City": "Tromsø",
    "XMP-photoshop:State": "Troms",
    "XMP-photoshop:Country": "Norway",
    "XMP-iptcCore:CountryCode": "NOR",
    "XMP-iptcCore:Location": "Prostneset",
    "XMP-iptcExt:LocationShownCity": "Tromsø",
    "XMP-iptcExt:LocationCreatedCountryName": "Norway",
  };
  const LEFTOVER_IIM = {
    "IPTC:DateCreated": "1987:01:01",
    "IPTC:TimeCreated": "01:01:01+05:00",
    "IPTC:DigitalCreationDate": "1987:01:01",
    "IPTC:DigitalCreationTime": "01:01:01+05:00",
    "IPTC:City": "Tromsø",
    "IPTC:Sub-location": "Prostneset",
    "IPTC:ContentLocationName": "Prostneset",
    "IPTC:ContentLocationCode": "NOR",
    "IPTC:Province-State": "Troms",
    "IPTC:Country-PrimaryLocationName": "Norway",
    "IPTC:Country-PrimaryLocationCode": "NOR",
  };
  const LEFTOVER_VALUE = /1987|\b987\b|\+05:00|\bTroms|\bNorway\b|\bNOR\b|\bProstneset\b/;
  // What the staff copy keeps of the original (FR-34, AD-16): everything that is not a date or a place.
  const KEPT = { "EXIF:Make": "Acme", "EXIF:Copyright": "© Fjord Studio", "XMP-dc:Creator": "Ida Berg" };

  // Every stored tag, without ExifTool's composite tags (they are computed from the stored ones).
  async function allTags(file: string): Promise<Record<string, unknown>> {
    const tags: Record<string, unknown> = await exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-u", "-e"] });
    return Object.fromEntries(Object.entries(tags).filter(([key]) => key.includes(":") && !key.startsWith("System:")));
  }

  it.each([
    ["JPEG", "image/jpeg", "jpg"],
    ["PNG", "image/png", "png"],
  ] as const)("keeps none of a %s original's other date and place tags, only the row's (DW-20)", async (_, mediaType, extension) => {
    const leftovers =
      mediaType === "image/jpeg"
        ? { ...LEFTOVER_DATES, ...LEFTOVER_PLACES, ...LEFTOVER_IIM }
        : { ...LEFTOVER_DATES, ...LEFTOVER_PLACES, "PNG:CreationTime": "1987:01:01 01:01:01", "PNG:ModifyDate": "1987:02:02 02:02:02" };
    const original = await withTags(mediaType === "image/jpeg" ? await makeJpeg() : await makePng(), extension, { ...leftovers, ...KEPT });
    // Every planted tag is really in the original, so its absence from a copy proves something.
    const written = await exiftool.readRaw(await fileFrom(original, extension), {
      readArgs: ["-a", "-G1", ...Object.keys(leftovers).map((tag) => `-${tag}`)],
    });
    expect(Object.keys(written).filter((key) => key.includes(":"))).toHaveLength(Object.keys(leftovers).length);

    const full = await allTags(await copyOf(original, mediaType, FULL));
    expect(Object.keys(full).filter(isLocationTag).sort()).toEqual(
      ["GPS:GPSLatitude", "GPS:GPSLatitudeRef", "GPS:GPSLongitude", "GPS:GPSLongitudeRef", "GPS:GPSVersionID", "XMP-iptcCore:Location"].sort(),
    );
    expect(full["XMP-iptcCore:Location"]).toBe(FULL.placeName);
    expect(JSON.stringify(full)).not.toMatch(LEFTOVER_VALUE);
    expect(full).toMatchObject({
      "ExifIFD:DateTimeOriginal": "2024:06:01 12:34:56",
      "ExifIFD:CreateDate": "2024:06:01 12:34:56",
      "ExifIFD:OffsetTimeOriginal": "+02:00",
      "ExifIFD:OffsetTimeDigitized": "+02:00",
      "XMP-exif:DateTimeDigitized": "2024:06:01 12:34:56+02:00",
      "IFD0:Make": "Acme",
      "IFD0:Copyright": "© Fjord Studio",
      "XMP-dc:Creator": "Ida Berg",
    });
    if (mediaType === "image/jpeg") expect(full).toMatchObject({ "IPTC:DigitalCreationDate": "2024:06:01", "IPTC:DigitalCreationTime": "12:34:56+02:00" });

    // A row date without an offset never pairs with the original's offset.
    const noOffset = await allTags(await copyOf(original, mediaType, { ...FULL, dateTakenOffset: null }));
    expect(noOffset).toMatchObject({ "ExifIFD:DateTimeOriginal": "2024:06:01 12:34:56", "XMP-exif:DateTimeDigitized": "2024:06:01 12:34:56" });
    expect(Object.keys(noOffset).filter((key) => /offset/i.test(key))).toEqual([]);
    expect(JSON.stringify(noOffset)).not.toMatch(LEFTOVER_VALUE);

    const empty = await allTags(await copyOf(original, mediaType, EMPTY));
    expect(Object.keys(empty).filter(isLocationTag)).toEqual([]);
    expect(Object.keys(empty).filter((key) => /date|time|offset/i.test(key) && !key.startsWith("ICC"))).toEqual([]);
    expect(empty).toMatchObject({ "IFD0:Make": "Acme", "XMP-dc:Creator": "Ida Berg" });
    expect(JSON.stringify(empty)).not.toMatch(LEFTOVER_VALUE);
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

// The agency fields of FULL, as a client copy gets them: no position, no place name.
const AGENCY: AgencyFields = {
  title: FULL.title,
  description: "Ferry at the quay in Bodø harbour.",
  altText: FULL.altText,
  keywords: FULL.keywords,
  dateTaken: FULL.dateTaken,
  dateTakenOffset: FULL.dateTakenOffset,
};

function clientCopyOf(bytes: Buffer, mediaType: "image/jpeg" | "image/png", fields: AgencyFields = AGENCY): Promise<string> {
  return copyOf(bytes, mediaType, { ...fields, latitude: null, longitude: null, placeName: null }, buildClientCopy);
}

// The decoded pixels, as stored (no auto-orientation), so a metadata-only write leaves them equal.
async function pixelHash(file: string): Promise<string> {
  const raw = await sharp(file, { autoOrient: false }).raw().toBuffer();
  return createHash("sha256").update(raw).digest("hex");
}

async function groupedTags(file: string): Promise<Record<string, unknown>> {
  return exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-u"] });
}

describe("buildClientCopy", () => {
  it("keeps the whitelist, Orientation and the ICC profile, drops serials, owner and maker note, and leaves the pixels alone", async () => {
    const base = withMakerNote(await makeJpeg({ width: 40, height: 20, icc: true }), "Acme", "Acme maker note, body 1234");
    const original = await withTags(base, "jpg", {
      Orientation: "Rotate 90 CW",
      "EXIF:Copyright": "© Fjord Studio",
      "XMP-dc:Rights": "© Fjord Studio",
      "IPTC:CopyrightNotice": "© Fjord Studio",
      "IPTC:By-line": "Bjørn Ås",
      "EXIF:Artist": "Ida Berg",
      "XMP-dc:Creator": ["Ida Berg"],
      "IPTC:Credit": "Fjord Studio",
      "XMP-photoshop:Credit": "Fjord Studio",
      Model: "Acme One",
      LensMake: "Acme",
      LensModel: "Acme 35 mm",
      ExposureTime: "1/250",
      FNumber: 4,
      ISO: 200,
      FocalLength: 35,
      ExposureProgram: "Manual",
      ExposureCompensation: -0.7,
      MeteringMode: "Multi-segment",
      "EXIF:Flash": "Off, Did not fire",
      SerialNumber: "SN-123456",
      LensSerialNumber: "LSN-999",
      OwnerName: "Ida Berg",
      GPSLatitude: 69.65,
      GPSLatitudeRef: "N",
      GPSLongitude: 18.96,
      GPSLongitudeRef: "E",
      "XMP-photoshop:City": "Tromsø",
      "IPTC:Sub-location": "Prostneset",
    });
    const originalFile = await fileFrom(original);
    expect(Object.keys(await groupedTags(originalFile))).toEqual(
      expect.arrayContaining(["ExifIFD:MakerNoteUnknownText", "ExifIFD:SerialNumber", "ExifIFD:OwnerName", "GPS:GPSLatitude"]),
    );

    const file = await clientCopyOf(original, "image/jpeg");
    const tags = await groupedTags(file);
    expect(tags).toMatchObject({
      "IFD0:Copyright": "© Fjord Studio",
      "XMP-dc:Rights": "© Fjord Studio",
      "IPTC:CopyrightNotice": "© Fjord Studio",
      "IPTC:By-line": "Bjørn Ås",
      "IFD0:Artist": "Ida Berg",
      "XMP-dc:Creator": "Ida Berg",
      "IPTC:Credit": "Fjord Studio",
      "XMP-photoshop:Credit": "Fjord Studio",
      "IFD0:Make": "Acme",
      "IFD0:Model": "Acme One",
      "ExifIFD:LensMake": "Acme",
      "ExifIFD:LensModel": "Acme 35 mm",
      "ExifIFD:ExposureTime": "1/250",
      "ExifIFD:FNumber": 4,
      "ExifIFD:ISO": 200,
      "ExifIFD:FocalLength": "35.0 mm",
      "ExifIFD:ExposureProgram": "Manual",
      "ExifIFD:ExposureCompensation": -0.7,
      "ExifIFD:MeteringMode": "Multi-segment",
      "ExifIFD:Flash": "Off, Did not fire",
      "IFD0:Orientation": "Rotate 90 CW",
    });
    expect(Object.keys(tags).some((key) => key.startsWith("ICC_Profile:"))).toBe(true);
    const keys = Object.keys(tags).join(" ");
    expect(keys).not.toMatch(/MakerNote|SerialNumber|OwnerName|GPS|City|Sub-location/);
    expect(await findClientCopyLeaks(file)).toEqual([]);

    // Opens upright: the viewer rotates by the kept Orientation, as the original.
    expect((await sharp(file).metadata()).orientation).toBe(6);
    expect(await pixelHash(file)).toBe(await pixelHash(originalFile));
  });

  it("writes the row's agency fields over the embedded ones, a place name typed into the description included, and no position", async () => {
    const original = await withTags(await makeJpeg(), "jpg", {
      "XMP-dc:Title": "Embedded title",
      "IPTC:ObjectName": "Embedded title",
      "XMP-dc:Subject": ["old"],
      "XMP-iptcCore:Location": "Embedded place",
      "EXIF:DateTimeOriginal": "2001:01:01 01:01:01",
    });
    const file = await clientCopyOf(original, "image/jpeg");

    expect(await readEmbeddedMetadata(file)).toMatchObject({
      title: AGENCY.title,
      description: AGENCY.description,
      altText: AGENCY.altText,
      keywords: AGENCY.keywords,
      dateTaken: AGENCY.dateTaken,
      dateTakenOffset: AGENCY.dateTakenOffset,
      latitude: null,
      longitude: null,
    });
    expect(await iim(file)).toMatchObject({ ObjectName: AGENCY.title, "Caption-Abstract": AGENCY.description, Keywords: AGENCY.keywords });
    const tags = await groupedTags(file);
    expect(tags).not.toHaveProperty("XMP-iptcCore:Location");
    expect(JSON.stringify(tags)).not.toContain("2001");
    expect(await findClientCopyLeaks(file)).toEqual([]);
  });

  it("writes the IIM-shortened title and leaves a long keyword out of IIM, as the staff copy (SC-16)", async () => {
    const title = "æ".repeat(40);
    const longKeyword = "k".repeat(70);
    const file = await clientCopyOf(await makeJpeg(), "image/jpeg", { ...AGENCY, title, keywords: ["short", longKeyword] });
    expect((await exiftool.readRaw(file, { readArgs: ["-XMP-dc:Title"] })).Title).toBe(title);
    const tags = await iim(file);
    expect(tags.ObjectName).toBe("æ".repeat(32));
    expect(tags.Keywords).toBe("short");
  });

  it("writes a PNG's agency fields to XMP and EXIF, with no IIM and no location", async () => {
    const original = await withTags(await makePng(), "png", {
      "XMP-exif:GPSLatitude": 69.65,
      "XMP-exif:GPSLongitude": 18.96,
      "XMP-photoshop:City": "Tromsø",
      "XMP-photoshop:Country": "Norway",
      "IPTC:ObjectName": "Embedded title",
    });
    const file = await clientCopyOf(original, "image/png");
    expect(await readEmbeddedMetadata(file)).toMatchObject({ title: AGENCY.title, keywords: AGENCY.keywords, latitude: null });
    const keys = Object.keys(await exiftool.readRaw(file, { readArgs: ["-a", "-G1", "-IPTC:all"] })).filter((key) => key.includes(":"));
    expect(keys).toEqual([]);
    expect(await findClientCopyLeaks(file)).toEqual([]);
    expect(await pixelHash(file)).toBe(await pixelHash(await fileFrom(original, "png")));
  });

  const SEED_LOCATION_FILES = [
    [fixtureImages.gpsJpeg.file, "image/jpeg"],
    [fixtureImages.thumbnailJpeg.file, "image/jpeg"],
    [fixtureImages.locationPng.file, "image/png"],
  ] as const;

  it.each(SEED_LOCATION_FILES)("strips every location tag and embedded thumbnail from the seed file %s (SC-6)", async (name, mediaType) => {
    const original = await readFile(path.join(SEED_IMAGES_DIR, name));
    expect(await findClientCopyLeaks(await fileFrom(original, mediaType === "image/png" ? "png" : "jpg"))).not.toEqual([]);
    const file = await clientCopyOf(original, mediaType);
    expect(await findClientCopyLeaks(file)).toEqual([]);
    expect(await findLocationTags(file)).toEqual([]);
    const tags = await exiftool.read(file);
    expect(tags.ThumbnailImage).toBeUndefined();
    expect(tags.PreviewImage).toBeUndefined();
    expect(tags.GPSLatitude).toBeUndefined();
    expect(tags.City).toBeUndefined();
    expect(tags.Country).toBeUndefined();
  });

  it("never changes the stored original", async () => {
    const original = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 69.65, GPSLatitudeRef: "N", "XMP-dc:Title": "Embedded title" });
    const fileVersionId = await storeOriginal(original);
    const before = createHash("sha256").update(original).digest("hex");
    const copy = await buildClientCopy(fileVersionId, "image/jpeg", AGENCY);
    await bytesOf(copy.stream);
    await copy.cleanup();
    const stored = await readFile(path.join(storeDir, "originals", fileVersionId));
    expect(createHash("sha256").update(stored).digest("hex")).toBe(before);
  });

  it("rejects a copy the check finds a leak in, and deletes the temp file", async () => {
    const fileVersionId = await storeOriginal(await makeJpeg());
    plant.leak = true;
    await expect(buildClientCopy(fileVersionId, "image/jpeg", AGENCY)).rejects.toThrow("location check");
    expect(await tmpFiles()).toEqual([]);
  });

  it("throws NotFound for a missing original and throws for an unwritable one, leaving nothing in tmp/", async () => {
    await expect(buildClientCopy(randomUUID(), "image/jpeg", AGENCY)).rejects.toBeInstanceOf(NotFound);
    const broken = await storeOriginal(Buffer.from("not an image at all"));
    await expect(buildClientCopy(broken, "image/jpeg", AGENCY)).rejects.toThrow();
    expect(await tmpFiles()).toEqual([]);
  });
});
