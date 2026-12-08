import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { exiftool } from "exiftool-vendored";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  chunksOf,
  listFiles,
  makeJpeg,
  makeJpegWithChromaticity,
  makePng,
  useTempFileStore,
  withMakerNote,
  withPngSize,
  withTags,
} from "@/test/images";
import { deriveImages } from "./derive";
import { readEmbeddedMetadata } from "./embedded";
import { MediaRejected } from "./errors";
import { clearTempFiles } from "./files";
import { findClientCopyLeaks, findLocationTags, isLocationTag } from "./location-check";
import { MAX_UPLOAD_BYTES, receiveUpload } from "./receive";
import { MAX_INPUT_PIXELS } from "./sharp";
import { sniffMediaType } from "./sniff";

let storeDir: string;
let workDir: string;
beforeAll(async () => {
  storeDir = await useTempFileStore();
  workDir = await mkdtemp(path.join(tmpdir(), "media-"));
});
afterAll(async () => {
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
  await rm(workDir, { recursive: true, force: true });
});

async function fileOf(name: string, bytes: Buffer): Promise<string> {
  const file = path.join(workDir, name);
  await writeFile(file, bytes);
  return file;
}

async function rejection(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(MediaRejected);
  return (error as MediaRejected).reason;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("sniffMediaType", () => {
  it("decides by the first bytes", async () => {
    expect(sniffMediaType(await makeJpeg())).toBe("image/jpeg");
    expect(sniffMediaType(await makePng())).toBe("image/png");
    expect(sniffMediaType(Buffer.from("just some notes\n"))).toBeNull();
    expect(sniffMediaType(Buffer.from([0x89, 0x50, 0x4e]))).toBeNull();
    expect(sniffMediaType(Buffer.alloc(0))).toBeNull();
  });

  it("accepts a real PNG named .jpg as a PNG, without an error (FR-8)", async () => {
    const bytes = await makePng(40, 30);
    const file = await fileOf("renamed.jpg", bytes);
    const received = await receiveUpload(chunksOf(await readFile(file), 7));
    expect(received).toMatchObject({ mediaType: "image/png", hash: sha256(bytes), byteSize: bytes.length });
    expect(await deriveImages(file)).toMatchObject({ width: 40, height: 30 });
  });
});

describe("receiveUpload", () => {
  it("streams to tmp/<uuid> with the SHA-256 and size computed in-stream", async () => {
    const bytes = await makeJpeg({ width: 400, height: 300 });
    const received = await receiveUpload(chunksOf(bytes, 1000));
    expect(received.tmpKey).toMatch(/^tmp\/[0-9a-f-]{36}$/);
    expect(received).toMatchObject({ hash: sha256(bytes), byteSize: bytes.length, mediaType: "image/jpeg" });
    expect(sha256(await readFile(path.join(storeDir, received.tmpKey)))).toBe(sha256(bytes));
  });

  it("sniffs a type whose signature arrives split over chunks", async () => {
    const bytes = await makePng();
    const received = await receiveUpload(chunksOf(bytes, 3));
    expect(received.mediaType).toBe("image/png");
  });

  it("refuses a file over 50 MB while counting, and leaves nothing in tmp/", async () => {
    const before = await listFiles(storeDir);
    async function* oversized() {
      yield await makePng();
      const chunk = Buffer.alloc(1024 * 1024);
      for (let sent = 0; sent <= MAX_UPLOAD_BYTES; sent += chunk.length) yield chunk;
    }
    expect(await rejection(receiveUpload(oversized()))).toBe("tooLarge");
    expect(await listFiles(storeDir)).toEqual(before);
  });

  it("refuses content that is not JPEG or PNG, whatever it is called, and an empty body", async () => {
    const before = await listFiles(storeDir);
    expect(await rejection(receiveUpload(chunksOf(Buffer.from("notes.txt saved as x.jpg"))))).toBe("notImage");
    expect(await rejection(receiveUpload(chunksOf(Buffer.alloc(0))))).toBe("notImage");
    expect(await listFiles(storeDir)).toEqual(before);
  });

  it("leaves nothing in tmp/ when the body breaks off", async () => {
    const before = await listFiles(storeDir);
    async function* aborted() {
      yield (await makePng()).subarray(0, 100);
      throw new Error("aborted");
    }
    await expect(receiveUpload(aborted())).rejects.toThrow("aborted");
    expect(await listFiles(storeDir)).toEqual(before);
  });
});

describe("deriveImages", () => {
  it("auto-orients: an orientation-6 JPEG gives upright files and the oriented size", async () => {
    const file = await fileOf("rotated.jpg", await makeJpeg({ width: 40, height: 20, orientation: 6 }));
    const derived = await deriveImages(file);
    expect({ width: derived.width, height: derived.height }).toEqual({ width: 20, height: 40 });
    const thumbnail = await sharp(derived.thumbnail).metadata();
    expect(thumbnail).toMatchObject({ format: "webp", width: 20, height: 40 });
    expect(thumbnail.orientation).toBeUndefined();
  });

  it("makes a thumbnail of at most 480 px and a preview of at most 800 px on the long edge", async () => {
    const file = await fileOf("large.jpg", await makeJpeg({ width: 1600, height: 1000 }));
    const derived = await deriveImages(file);
    expect(await sharp(derived.thumbnail).metadata()).toMatchObject({ width: 480, height: 300 });
    expect(await sharp(derived.preview).metadata()).toMatchObject({ width: 800, height: 500 });
  });

  it("keeps only the ICC profile: no EXIF, IPTC or XMP, so no GPS", async () => {
    const tagged = await withTags(await makeJpeg({ icc: true }), "jpg", {
      "XMP-dc:Title": "Harbour",
      "IPTC:ObjectName": "Harbour",
      Make: "Canon",
      GPSLatitude: 59.9,
      GPSLongitude: 10.7,
    });
    const derived = await deriveImages(await fileOf("tagged.jpg", tagged));
    for (const [name, bytes] of [["thumbnail.webp", derived.thumbnail], ["preview.webp", derived.preview]] as const) {
      const tags = await exiftool.readRaw(await fileOf(name, bytes), { readArgs: ["-a", "-G0"] });
      const groups = new Set(Object.keys(tags).filter((key) => key.includes(":")).map((key) => key.split(":")[0]));
      expect(groups.has("ICC_Profile")).toBe(true);
      for (const group of ["EXIF", "IPTC", "XMP", "MakerNotes"]) expect(groups.has(group)).toBe(false);
    }
  });

  it("refuses a damaged file", async () => {
    const garbage = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("garbage ".repeat(200))]);
    expect(await rejection(deriveImages(await fileOf("damaged.jpg", garbage)))).toBe("damaged");
    const truncated = (await makePng(400, 300)).subarray(0, 200);
    expect(await rejection(deriveImages(await fileOf("truncated.png", truncated)))).toBe("damaged");
  });

  it("accepts an image of exactly the pixel limit and refuses one pixel row more as tooManyPixels", async () => {
    expect(await deriveImages(await fileOf("at-limit.png", await makePng(40, 30)), 40 * 30)).toMatchObject({ width: 40, height: 30 });
    expect(await rejection(deriveImages(await fileOf("over-limit.png", await makePng(40, 31)), 40 * 30))).toBe("tooManyPixels");
  });

  it("refuses a header over 100 MP as tooManyPixels before decoding, also above sharp's own default limit", async () => {
    expect(MAX_INPUT_PIXELS).toBe(100_000_000);
    const png = await makePng();
    // One pixel row over 100 MP, and 400 MP, above sharp's default of about 268 MP. The pixel data is
    // the small PNG's, so a decode would fail as damaged: tooManyPixels proves none was attempted.
    for (const [width, height] of [[10_000, 10_001], [20_000, 20_000]]) {
      const file = await fileOf(`huge-${width}.png`, withPngSize(png, width, height));
      expect(await rejection(deriveImages(file))).toBe("tooManyPixels");
    }
  });

  it("runs sharp with one thread per image on every platform", async () => {
    // sharp's own default is already 1 in the Docker image, so start from another value and load the
    // module again: only its own setting can bring it back to 1.
    const before = sharp.concurrency();
    try {
      sharp.concurrency(4);
      vi.resetModules();
      await import("./sharp");
      expect(sharp.concurrency()).toBe(1);
    } finally {
      sharp.concurrency(before);
    }
  });
});

describe("isLocationTag", () => {
  it("matches the checklist words in tag names and text-input labels", () => {
    for (const name of [
      "GPS:GPSLatitude",
      "XMP-exif:GPSLongitude",
      "XMP-exif:GPSDOP",
      "XMP-exif:GPSHPositioningError",
      "XMP-photoshop:City",
      "XMP-photoshop:State",
      "IPTC:Sub-location",
      "IPTC:Province-State",
      "IPTC:Country-PrimaryLocationName",
      "XMP-iptcCore:Location",
      "XMP-iptcExt:LocationShownCity",
      "XMP-iptcExt:LocationCreatedGPSLatitude",
      "IFD1:ThumbnailImage",
      "PreviewImageStart",
      "Keys:LocationISO6709",
      "GPS",
    ]) {
      expect(isLocationTag(name), name).toBe(true);
    }
  });

  it("does not match a checklist word inside another word (#78)", () => {
    for (const name of [
      "ICC-chrm:ChromaticityChannels",
      "ICC-chrm:ChromaticityColorant",
      "ICC-chrm:ChromaticityChannel1",
      "ICC_Profile:ProfileDescription",
      "XMP-xmpRights:WebStatement",
      "Camera",
      "Date taken",
    ]) {
      expect(isLocationTag(name), name).toBe(false);
    }
  });
});

describe("findLocationTags", () => {
  it("finds nothing in derived files whose ICC profile has chromaticity tags (#78)", async () => {
    const derived = await deriveImages(await fileOf("chrm.jpg", await makeJpegWithChromaticity()));
    for (const [name, bytes] of [["chrm-thumbnail.webp", derived.thumbnail], ["chrm-preview.webp", derived.preview]] as const) {
      const file = await fileOf(name, bytes);
      const tags = await exiftool.readRaw(file, { readArgs: ["-a", "-G1"] });
      expect(Object.keys(tags)).toContain("ICC-chrm:ChromaticityChannels");
      expect(await findLocationTags(file)).toEqual([]);
    }
  });

  it("finds nothing in sharp's output of a file with GPS", async () => {
    const withGps = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 59.9, GPSLongitude: 10.7, "XMP-photoshop:City": "Oslo" });
    const derived = await deriveImages(await fileOf("gps.jpg", withGps));
    expect(await findLocationTags(await fileOf("gps-thumbnail.webp", derived.thumbnail))).toEqual([]);
  });

  it("finds GPS planted in a derived file", async () => {
    const derived = await deriveImages(await fileOf("plain.jpg", await makeJpeg()));
    const planted = await withTags(derived.thumbnail, "webp", { GPSLatitude: 59.9, GPSLatitudeRef: "N" });
    expect(await findLocationTags(await fileOf("planted-gps.webp", planted))).toContain("GPS:GPSLatitude");
  });

  it("finds location text planted in a derived file", async () => {
    const derived = await deriveImages(await fileOf("plain2.jpg", await makeJpeg()));
    const planted = await withTags(derived.thumbnail, "webp", { "XMP-photoshop:City": "Oslo", "XMP-photoshop:Country": "Norway" });
    expect(await findLocationTags(await fileOf("planted-city.webp", planted))).toEqual(
      expect.arrayContaining(["XMP-photoshop:City", "XMP-photoshop:Country"]),
    );
  });
});

describe("findClientCopyLeaks", () => {
  it("finds nothing in a JPEG with only the whitelist and agency fields", async () => {
    const clean = await withTags(await makeJpeg({ orientation: 6, icc: true }), "jpg", {
      Copyright: "© Fjord Studio",
      Make: "Acme",
      Model: "Acme One",
      ExposureTime: "1/250",
      "XMP-dc:Title": "Ferry in Bodø harbour",
      "XMP-dc:Description": "Taken from the quay in Bodø.",
    });
    expect(await findClientCopyLeaks(await fileOf("clean.jpg", clean))).toEqual([]);
  });

  it("finds nothing in a JPEG whose ICC profile has chromaticity tags (#78)", async () => {
    // Client copies keep the ICC profile (FR-35), so its chrm tags reach this check too.
    expect(await findClientCopyLeaks(await fileOf("chrm-copy.jpg", await makeJpegWithChromaticity()))).toEqual([]);
  });

  it("finds a maker note, serial numbers and the owner name", async () => {
    const tagged = await withTags(withMakerNote(await makeJpeg(), "Acme", "Acme note"), "jpg", {
      SerialNumber: "SN-1",
      LensSerialNumber: "LSN-1",
      OwnerName: "Ida Berg",
    });
    expect(await findClientCopyLeaks(await fileOf("identifying.jpg", tagged))).toEqual(
      expect.arrayContaining([
        "EXIF:ExifIFD:MakerNoteUnknownText",
        "EXIF:ExifIFD:SerialNumber",
        "EXIF:ExifIFD:LensSerialNumber",
        "EXIF:ExifIFD:OwnerName",
      ]),
    );
  });

  it("finds GPS, location text and structures in EXIF, XMP and IIM (metadata research § C)", async () => {
    const tagged = await withTags(await makeJpeg(), "jpg", {
      GPSLatitude: 69.65,
      GPSLatitudeRef: "N",
      "XMP-exif:GPSLongitude": 18.96,
      "IPTC:City": "Tromsø",
      "IPTC:Sub-location": "Prostneset",
      "IPTC:Province-State": "Troms",
      "IPTC:Country-PrimaryLocationName": "Norway",
      "XMP-iptcCore:Location": "Quay",
    });
    const shown = await withTags(tagged, "jpg", { "XMP-iptcExt:LocationShownCity": "Tromsø", "XMP-iptcExt:LocationCreatedCity": "Tromsø" });
    const hits = await findClientCopyLeaks(await fileOf("located.jpg", shown));
    // Read with both group families; a tag whose two groups are the same has one ("IPTC:City").
    for (const tag of [
      "EXIF:GPS:GPSLatitude",
      "XMP:XMP-exif:GPSLongitude",
      "IPTC:City",
      "IPTC:Sub-location",
      "IPTC:Province-State",
      "IPTC:Country-PrimaryLocationName",
      "XMP:XMP-iptcCore:Location",
      "XMP:XMP-iptcExt:LocationShownCity",
      "XMP:XMP-iptcExt:LocationCreatedCity",
    ]) {
      expect(hits, tag).toContain(tag);
    }
  });
});

describe("readEmbeddedMetadata", () => {
  it("maps XMP, IPTC and EXIF to the image fields, XMP first", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", {
      "XMP-dc:Title": "Harbour at dawn",
      "IPTC:ObjectName": "IIM title",
      "XMP-dc:Description": "Boats in the harbour",
      "IPTC:Caption-Abstract": "IIM caption",
      ImageDescription: "EXIF description",
      "XMP-iptcCore:AltTextAccessibility": "Fishing boats moored at a quay at sunrise",
      "XMP-dc:Subject": ["Boat", "harbour", "boat", "Dawn"],
      "IPTC:Keywords": ["IIM keyword"],
      DateTimeOriginal: "2024:06:01 05:12:30",
      OffsetTimeOriginal: "+02:00",
      CreateDate: "2024:06:02 08:00:00",
      Make: "Canon",
      Model: "EOS R6",
      LensModel: "RF 24-70mm F2.8",
      ExposureTime: "1/250",
      FNumber: 8,
      ISO: 400,
      FocalLength: 35,
      GPSLatitude: -33.8568,
      GPSLongitude: 151.2153,
    });
    expect(await readEmbeddedMetadata(await fileOf("full.jpg", bytes))).toEqual({
      title: "Harbour at dawn",
      description: "Boats in the harbour",
      altText: "Fishing boats moored at a quay at sunrise",
      keywords: ["Boat", "harbour", "Dawn"],
      dateTaken: "2024-06-01 05:12:30",
      dateTakenOffset: "+02:00",
      cameraMake: "Canon",
      cameraModel: "EOS R6",
      lens: "RF 24-70mm F2.8",
      exposureTime: "1/250",
      fNumber: 8,
      focalLength: 35,
      iso: 400,
      latitude: -33.8568,
      longitude: 151.2153,
    });
  });

  it("falls back to IIM, then EXIF; strips control characters; cuts alt text to 250", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", {
      "IPTC:ObjectName": "Har\u0007bour\u001b view",
      ImageDescription: "EXIF only",
      "IPTC:Keywords": ["Quay", "QUAY", "Rope\u0007"],
      "XMP-iptcCore:AltTextAccessibility": "a".repeat(300),
      CreateDate: "2023:12:24 18:00:00",
    });
    expect(await readEmbeddedMetadata(await fileOf("fallback.jpg", bytes))).toMatchObject({
      title: "Harbour view",
      description: "EXIF only",
      altText: "a".repeat(250),
      keywords: ["Quay", "Rope"],
      dateTaken: "2023-12-24 18:00:00",
      dateTakenOffset: null,
    });
  });

  it("keeps line breaks in a description as \\n, and flattens a one-line title to single spaces", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", {
      "XMP-dc:Title": "Harbour\nat\tdawn",
      "XMP-dc:Description": "First line\nSecond line\r\nThird line",
    });
    expect(await readEmbeddedMetadata(await fileOf("lines.jpg", bytes))).toMatchObject({
      title: "Harbour at dawn",
      description: "First line\nSecond line\nThird line",
    });
  });

  it("gives empty fields for a file without metadata, and ignores an all-zero date", async () => {
    const bytes = await withTags(await makePng(), "png", { DateTimeOriginal: "0000:00:00 00:00:00" });
    expect(await readEmbeddedMetadata(await fileOf("plain.png", bytes))).toEqual({
      title: null,
      description: null,
      altText: null,
      keywords: [],
      dateTaken: null,
      dateTakenOffset: null,
      cameraMake: null,
      cameraModel: null,
      lens: null,
      exposureTime: null,
      fNumber: null,
      focalLength: null,
      iso: null,
      latitude: null,
      longitude: null,
    });
  });

  it("keeps no coordinates from a latitude without a longitude", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 59.9 });
    expect(await readEmbeddedMetadata(await fileOf("latitude-only.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps no coordinates from a longitude without a latitude", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLongitude: 10.7 });
    expect(await readEmbeddedMetadata(await fileOf("longitude-only.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps no coordinates from a latitude above 90", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 95, GPSLongitude: 10.7 });
    expect(await readEmbeddedMetadata(await fileOf("latitude-high.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps no coordinates from a longitude above 180", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 59.9, GPSLongitude: 190 });
    expect(await readEmbeddedMetadata(await fileOf("longitude-high.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps no coordinates from a latitude south of -90", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: -95, GPSLongitude: 10.7 });
    expect(await readEmbeddedMetadata(await fileOf("latitude-low.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps no coordinates from a longitude west of -180", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 59.9, GPSLongitude: -190 });
    expect(await readEmbeddedMetadata(await fileOf("longitude-low.jpg", bytes))).toMatchObject({ latitude: null, longitude: null });
  });

  it("keeps coordinates exactly on the bounds", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 90, GPSLongitude: -180 });
    expect(await readEmbeddedMetadata(await fileOf("bounds.jpg", bytes))).toMatchObject({ latitude: 90, longitude: -180 });
  });

  it("falls back to CreateDate, without the offset, when DateTimeOriginal is an impossible date", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", {
      DateTimeOriginal: "2024:02:30 12:00:00",
      OffsetTimeOriginal: "+01:00",
      CreateDate: "2024:03:01 09:00:00",
    });
    expect(await readEmbeddedMetadata(await fileOf("impossible-original.jpg", bytes))).toMatchObject({
      dateTaken: "2024-03-01 09:00:00",
      dateTakenOffset: null,
    });
  });

  it("gives no date taken when CreateDate alone is an impossible date", async () => {
    const bytes = await withTags(await makeJpeg(), "jpg", { CreateDate: "2024:02:30 12:00:00" });
    expect(await readEmbeddedMetadata(await fileOf("impossible-create.jpg", bytes))).toMatchObject({ dateTaken: null, dateTakenOffset: null });
  });
});

describe("clearTempFiles", () => {
  it("empties tmp/ and leaves originals/ and derived/ untouched", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sweep-store-"));
    const saved = process.env.FILE_STORE_DIR;
    process.env.FILE_STORE_DIR = dir;
    try {
      for (const key of ["tmp/a", "tmp/a-thumbnail", "originals/v1", "derived/v1/thumbnail", "derived/v1/preview"]) {
        await mkdir(path.dirname(path.join(dir, key)), { recursive: true });
        await writeFile(path.join(dir, key), "x");
      }
      await clearTempFiles();
      expect(await listFiles(dir)).toEqual(["derived/v1/preview", "derived/v1/thumbnail", "originals/v1"]);
    } finally {
      process.env.FILE_STORE_DIR = saved;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
