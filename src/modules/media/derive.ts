import type { Metadata } from "sharp";
import { MediaRejected } from "./errors";
import { MAX_INPUT_PIXELS, openImage, readHeader } from "./sharp";

const THUMBNAIL_EDGE = 480;
const PREVIEW_EDGE = 800;

export type DerivedImages = { thumbnail: Buffer; preview: Buffer; width: number; height: number };

function derive(file: string, edge: number, maxPixels: number): Promise<Buffer> {
  // Auto-orient first; keep only the ICC profile (AD-16). sharp drops all other metadata by default.
  return openImage(file, maxPixels)
    .autoOrient()
    .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
    .keepIccProfile()
    .webp()
    .toBuffer();
}

// Makes the thumbnail (≤ 480 px long edge) and preview (≤ 800 px) of an original, and returns its
// oriented size. The original is only read. A file over `maxPixels` (width × height in its header) is
// `tooManyPixels` and is never decoded (D-137); a file sharp cannot decode is `damaged`.
export async function deriveImages(file: string, maxPixels = MAX_INPUT_PIXELS): Promise<DerivedImages> {
  let header: Metadata;
  try {
    header = await readHeader(file);
  } catch (error) {
    throw new MediaRejected("damaged", { cause: error });
  }
  if (header.width * header.height > maxPixels) throw new MediaRejected("tooManyPixels");
  try {
    const [thumbnail, preview] = await Promise.all([derive(file, THUMBNAIL_EDGE, maxPixels), derive(file, PREVIEW_EDGE, maxPixels)]);
    return { thumbnail, preview, width: header.autoOrient.width, height: header.autoOrient.height };
  } catch (error) {
    throw new MediaRejected("damaged", { cause: error });
  }
}
