import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import { exiftool, type WriteTags } from "exiftool-vendored";
import sharp from "sharp";

// Test images, made on the fly so the repo holds no image files. Noise makes every image's bytes unique,
// so tests never collide on the unique hash index.
export async function makeJpeg(options: { width?: number; height?: number; orientation?: number; icc?: boolean } = {}): Promise<Buffer> {
  const { width = 64, height = 48, orientation, icc } = options;
  let image = sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } });
  if (orientation) image = image.withMetadata({ orientation });
  if (icc) image = image.withIccProfile("p3");
  return image.jpeg().toBuffer();
}

export async function makePng(width = 64, height = 48): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } })
    .png()
    .toBuffer();
}

// A copy of a PNG whose header (IHDR) claims another size; the pixel data stays as it was. For the
// pixel limit, which reads the size from the header (D-137), with no large image in memory.
export function withPngSize(png: Buffer, width: number, height: number): Buffer {
  const copy = Buffer.from(png);
  // Signature (8), IHDR length (4) and type (4); then width and height; the CRC covers type and data.
  copy.writeUInt32BE(width, 16);
  copy.writeUInt32BE(height, 20);
  copy.writeUInt32BE(crc32(copy.subarray(12, 29)), 29);
  return copy;
}

// Writes metadata into a copy of `bytes` with ExifTool and returns the new bytes.
// Tags are named as ExifTool names them, optionally with their group ("XMP-dc:Title").
export async function withTags(
  bytes: Buffer,
  extension: "jpg" | "png" | "webp",
  tags: Record<string, string | number | string[]>,
): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), "tags-"));
  const file = path.join(dir, `image.${extension}`);
  try {
    await writeFile(file, bytes);
    await exiftool.write(file, tags as WriteTags, { writeArgs: ["-overwrite_original"] });
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// A fresh FILE_STORE_DIR for one test file, so parallel test files never share tmp/.
export async function useTempFileStore(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "file-store-"));
  process.env.FILE_STORE_DIR = dir;
  return dir;
}

// Every file under a directory, as paths relative to it.
export async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}

export async function* chunksOf(bytes: Buffer, size = 16 * 1024): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

// A JPEG with an EXIF maker note (tag 0x927C in the Exif IFD) and Make, inserted as an APP1 segment by hand:
// ExifTool cannot create maker notes and sharp does not write them. ExifTool reads an unknown maker's note
// as ExifIFD:MakerNoteUnknownText.
export function withMakerNote(jpeg: Buffer, make: string, note: string): Buffer {
  const makeBytes = Buffer.from(`${make}\0`, "latin1");
  const noteBytes = Buffer.from(note, "latin1");
  // TIFF header (8), IFD0 with Make and the Exif IFD pointer (2 + 2 × 12 + 4), the Exif IFD with the maker
  // note (2 + 12 + 4), then the two values.
  const ifd0 = 8;
  const exifIfd = ifd0 + 30;
  const makeAt = exifIfd + 18;
  const noteAt = makeAt + makeBytes.length;
  const tiff = Buffer.alloc(noteAt + noteBytes.length);
  tiff.write("II", 0, "latin1");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(ifd0, 4);
  tiff.writeUInt16LE(2, ifd0);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(count, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  };
  entry(ifd0 + 2, 0x010f, 2, makeBytes.length, makeAt);
  entry(ifd0 + 14, 0x8769, 4, 1, exifIfd);
  tiff.writeUInt32LE(0, ifd0 + 26);
  tiff.writeUInt16LE(1, exifIfd);
  entry(exifIfd + 2, 0x927c, 7, noteBytes.length, noteAt);
  tiff.writeUInt32LE(0, exifIfd + 14);
  makeBytes.copy(tiff, makeAt);
  noteBytes.copy(tiff, noteAt);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from("Exif\0\0", "latin1"), tiff]);
  app1.writeUInt16BE(app1.length - 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

// A JPEG whose ICC profile has a chromaticity (`chrm`) tag, like many camera and editor profiles: ExifTool
// reads it as ICC-chrm:ChromaticityChannels, ChromaticityColorant and ChromaticityChannel1–3 (#78). sharp's
// built-in profiles have no `chrm` and ExifTool cannot write ICC tags, so the tag is added to the P3 profile
// by hand: the tag table grows by one entry, every tag's data moves 12 bytes, and `chrm` goes last.
export async function makeJpegWithChromaticity(): Promise<Buffer> {
  const jpeg = await makeJpeg({ icc: true });
  const icc = (await sharp(jpeg).metadata()).icc!;
  const count = icc.readUInt32BE(128);
  const data = icc.subarray(132 + count * 12);
  // Signature, reserved, three channels, colorant type 1 (ITU-R BT.709), then x, y per channel (u16Fixed16).
  const chrm = Buffer.alloc(12 + 3 * 8);
  chrm.write("chrm", 0, "latin1");
  chrm.writeUInt16BE(3, 8);
  chrm.writeUInt16BE(1, 10);
  [0.64, 0.33, 0.3, 0.6, 0.15, 0.06].forEach((value, i) => chrm.writeUInt32BE(Math.round(value * 65536), 12 + i * 4));
  const table = Buffer.alloc(4 + (count + 1) * 12);
  table.writeUInt32BE(count + 1, 0);
  for (let i = 0; i < count; i++) {
    icc.copy(table, 4 + i * 12, 132 + i * 12, 136 + i * 12);
    table.writeUInt32BE(icc.readUInt32BE(136 + i * 12) + 12, 8 + i * 12);
    table.writeUInt32BE(icc.readUInt32BE(140 + i * 12), 12 + i * 12);
  }
  const padding = Buffer.alloc((4 - (data.length % 4)) % 4);
  table.write("chrm", 4 + count * 12, "latin1");
  table.writeUInt32BE(128 + table.length + data.length + padding.length, 8 + count * 12);
  table.writeUInt32BE(chrm.length, 12 + count * 12);
  const profile = Buffer.concat([icc.subarray(0, 128), table, data, padding, chrm]);
  profile.writeUInt32BE(profile.length, 0);
  profile.fill(0, 84, 100); // The profile ID (an MD5 of the old profile) no longer applies; zero means unset.
  const dir = await mkdtemp(path.join(tmpdir(), "icc-"));
  try {
    const file = path.join(dir, "chrm.icc");
    await writeFile(file, profile);
    return await sharp(jpeg).withIccProfile(file).jpeg().toBuffer();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
