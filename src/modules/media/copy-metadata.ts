import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { exiftool, type WriteTags } from "exiftool-vendored";
import { shortenToBytes, stripControlCharacters } from "@/modules/shared/text";
import { getFileStore } from "./file-store";
import { originalKey } from "./files";
import type { ImageMediaType } from "./sniff";

// Every field staff can edit, as stored on the image row and its keywords (AD-16). A copy carries these
// values, never the original's embedded ones.
export type CopyMetadataFields = {
  title: string | null;
  description: string | null;
  altText: string | null;
  keywords: string[];
  // As captured: "YYYY-MM-DD HH:MM:SS" local time, plus the offset ("+02:00") when the camera recorded one.
  dateTaken: string | null;
  dateTakenOffset: string | null;
  latitude: number | null;
  longitude: number | null;
  placeName: string | null;
};

export type BuiltCopy = {
  stream: Readable;
  size: number;
  // Deletes the temp file. Safe to call more than once.
  cleanup: () => Promise<void>;
};

// IPTC-IIM byte limits (D-028). XMP and EXIF have none and keep the full values.
const IIM_TITLE_BYTES = 64;
const IIM_DESCRIPTION_BYTES = 2000;
const IIM_KEYWORD_BYTES = 64;

type TagValue = string | number | string[] | null;

function oneLine(value: string | null): string | null {
  return value === null ? null : stripControlCharacters(value) || null;
}

function multiLine(value: string | null): string | null {
  return value === null ? null : stripControlCharacters(value, { multiline: true }) || null;
}

const ROW_DATE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

type RowDate = { exif: string; xmp: string; iimDate: string; iimTime: string };

// The row's date in EXIF form ("2024:06:01 12:34:56"), XMP form ("2024-06-01T12:34:56+02:00") and IIM
// form (date "2024:06:01", time "12:34:56+02:00").
function dates(dateTaken: string | null, offset: string | null): RowDate | null {
  const match = dateTaken === null ? null : ROW_DATE.exec(dateTaken);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  return {
    exif: `${y}:${mo}:${d} ${h}:${mi}:${s}`,
    xmp: `${y}-${mo}-${d}T${h}:${mi}:${s}${offset ?? ""}`,
    iimDate: `${y}:${mo}:${d}`,
    iimTime: `${h}:${mi}:${s}${offset ?? ""}`,
  };
}

// An IIM value shortened to its byte limit; null (no tag) when nothing whole fits.
function iimValue(value: string | null, maxBytes: number): string | null {
  return value === null ? null : shortenToBytes(value, maxBytes) || null;
}

// The tags a staff copy writes (D-028, SC-16). An empty field is written as null, which removes the tag,
// so the copy reads back exactly as the row. Values go only into tag values, never into arguments.
function staffCopyTags(mediaType: ImageMediaType, fields: CopyMetadataFields): Record<string, TagValue> {
  const title = oneLine(fields.title);
  const description = multiLine(fields.description);
  const altText = oneLine(fields.altText);
  const placeName = oneLine(fields.placeName);
  const keywords = fields.keywords.map((keyword) => stripControlCharacters(keyword)).filter((keyword) => keyword !== "");
  const offset = fields.dateTakenOffset && /^[+-]\d{2}:\d{2}$/.test(fields.dateTakenOffset) ? fields.dateTakenOffset : null;
  const date = dates(fields.dateTaken, offset);
  const hasPosition = fields.latitude !== null && fields.longitude !== null;

  const tags: Record<string, TagValue> = {
    "XMP-dc:Title": title,
    "XMP-dc:Description": description,
    "EXIF:ImageDescription": description,
    "XMP-iptcCore:AltTextAccessibility": altText,
    "XMP-dc:Subject": keywords.length > 0 ? keywords : null,
    "EXIF:DateTimeOriginal": date?.exif ?? null,
    "EXIF:OffsetTimeOriginal": date && offset ? offset : null,
    // Every other date tag carries the row's date too, or is cleared, so no original date survives.
    "EXIF:CreateDate": date?.exif ?? null,
    "XMP-photoshop:DateCreated": date?.xmp ?? null,
    "XMP-exif:DateTimeOriginal": date?.xmp ?? null,
    "XMP-xmp:CreateDate": date?.xmp ?? null,
    "XMP-iptcCore:Location": placeName,
    // The old position goes first, wherever it was, so only the row's position remains.
    "GPS:all": null,
    "XMP-exif:GPS*": null,
  };
  if (hasPosition) {
    const latitude = fields.latitude as number;
    const longitude = fields.longitude as number;
    tags["EXIF:GPSLatitude"] = Math.abs(latitude);
    tags["EXIF:GPSLatitudeRef"] = latitude < 0 ? "S" : "N";
    tags["EXIF:GPSLongitude"] = Math.abs(longitude);
    tags["EXIF:GPSLongitudeRef"] = longitude < 0 ? "W" : "E";
  }
  if (mediaType === "image/jpeg") {
    const iimKeywords = keywords.filter((keyword) => Buffer.byteLength(keyword, "utf8") <= IIM_KEYWORD_BYTES);
    tags["IPTC:CodedCharacterSet"] = "UTF8";
    tags["IPTC:ObjectName"] = iimValue(title, IIM_TITLE_BYTES);
    tags["IPTC:Caption-Abstract"] = iimValue(description, IIM_DESCRIPTION_BYTES);
    tags["IPTC:Keywords"] = iimKeywords.length > 0 ? iimKeywords : null;
    tags["IPTC:DateCreated"] = date?.iimDate ?? null;
    tags["IPTC:TimeCreated"] = date?.iimTime ?? null;
  } else {
    // A PNG gets no IIM, so any IIM the original carried is removed.
    tags["IPTC:all"] = null;
  }
  return tags;
}

// Builds a staff copy (FR-34, AD-16): the latest original copied into tmp/, with every current field
// written by ExifTool. The stored original is never touched. The copy is complete before it is returned;
// on any error the temp file is deleted and the error is thrown. The caller streams it, then calls cleanup.
export async function buildStaffCopy(
  fileVersionId: string,
  mediaType: ImageMediaType,
  fields: CopyMetadataFields,
): Promise<BuiltCopy> {
  const store = getFileStore();
  const tmpKey = `tmp/${randomUUID()}`;
  const cleanup = () => store.delete(tmpKey);
  try {
    await store.put(tmpKey, await store.get(originalKey(fileVersionId)));
    const file = await store.localPath(tmpKey);
    await exiftool.write(file, staffCopyTags(mediaType, fields) as WriteTags, { writeArgs: ["-overwrite_original"] });
    const { size } = await stat(file);
    return { stream: await store.get(tmpKey), size, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
