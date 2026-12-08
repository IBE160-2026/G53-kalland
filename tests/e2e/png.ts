import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

// PNGs made in the test with node:zlib, so the repo holds no image files. Random pixels make every
// PNG's bytes unique, so tests never collide on the duplicate check unless they mean to.
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// An XMP packet with dc:title, in an iTXt chunk as ExifTool and Adobe write it.
function xmpChunk(title: string): Buffer {
  const xmp =
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">' +
    escapeXml(title) +
    '</rdf:li></rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
  // keyword \0, compression flag 0, method 0, language "" \0, translated keyword "" \0, text.
  return chunk("iTXt", Buffer.concat([Buffer.from("XML:com.adobe.xmp\0\0\0\0\0", "latin1"), Buffer.from(xmp, "utf8")]));
}

// An eXIf chunk with one EXIF tag, Make (the camera maker): a big-endian TIFF header, one IFD entry of
// type ASCII pointing at the text after the IFD, and no next IFD.
function exifMakeChunk(make: string): Buffer {
  const text = Buffer.from(`${make}\0`, "latin1");
  const ifd = Buffer.alloc(2 + 12 + 4);
  ifd.writeUInt16BE(1, 0);
  ifd.writeUInt16BE(0x010f, 2);
  ifd.writeUInt16BE(2, 4);
  ifd.writeUInt32BE(text.length, 6);
  ifd.writeUInt32BE(8 + ifd.length, 10);
  return chunk("eXIf", Buffer.concat([Buffer.from("MM\0*\0\0\0\x08", "latin1"), ifd, text]));
}

export function makePng({
  width = 32,
  height = 24,
  title,
  make,
}: { width?: number; height?: number; title?: string; make?: string } = {}): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(Buffer.from([0]), randomBytes(width * 3));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    ...(make ? [exifMakeChunk(make)] : []),
    ...(title ? [xmpChunk(title)] : []),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// A small PNG whose header claims width × height, for the 100 MP limit (D-137): the server reads the
// size from the header and refuses the file before decoding it, so no large image is made.
export function makePngClaimingSize(width: number, height: number): Buffer {
  const png = makePng();
  // Signature (8 bytes), IHDR length (4) and type (4), the 13 data bytes (16–29), then its CRC (29–33).
  // The same patch as withPngSize in src/test/images.ts, which builds on sharp; this file uses node:zlib only.
  const header = Buffer.from(png.subarray(16, 29));
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  return Buffer.concat([png.subarray(0, 8), chunk("IHDR", header), png.subarray(33)]);
}

// A PNG signature followed by bytes that are no image.
export function makeDamagedPng(): Buffer {
  return Buffer.concat([makePng().subarray(0, 8), randomBytes(400)]);
}
