import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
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
