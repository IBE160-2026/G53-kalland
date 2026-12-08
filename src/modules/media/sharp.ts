import sharp, { type Metadata, type Sharp } from "sharp";

// The largest image media decodes: 100 megapixels (D-137, the 12-07 security review's note). sharp's own
// default is about 268 MP, where a 50 MB PNG decodes to about 1 GB. Common cameras (45–61 MP) are well
// below 100 MP.
export const MAX_INPUT_PIXELS = 100_000_000;

// One libvips thread per image, on every platform. sharp's default depends on the platform (1 on glibc
// without jemalloc, as in the Docker image, else one per CPU), so memory use would too (D-137).
sharp.concurrency(1);

// Opens an image for decoding with the pixel limit, so no pipeline decodes more than MAX_INPUT_PIXELS.
export function openImage(file: string, limitInputPixels = MAX_INPUT_PIXELS): Sharp {
  return sharp(file, { limitInputPixels });
}

// Reads the header with no pixel limit, so a size above the limit can be reported as such: with a limit,
// sharp's metadata() refuses the file as well. Decodes no pixels.
export function readHeader(file: string): Promise<Metadata> {
  return sharp(file, { limitInputPixels: false }).metadata();
}
