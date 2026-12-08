import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { exiftool, type WriteTags } from "exiftool-vendored";
import { log } from "@/modules/shared/log";
import { shortenToBytes, stripControlCharacters } from "@/modules/shared/text";
import { getFileStore } from "./file-store";
import { originalKey } from "./files";
import { findClientCopyLeaks } from "./location-check";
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

// The fields a client copy carries (FR-34, D-085): the agency fields and date taken. Never a position or a
// place name, so a client copy cannot be given one.
export type AgencyFields = Omit<CopyMetadataFields, "latitude" | "longitude" | "placeName">;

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

// The agency fields' tags, which both copies write (D-028, D-085, SC-16): title, description, alt text,
// keywords and date taken. An empty field is written as null, which removes the tag, so the copy reads back
// exactly as the row. Values go only into tag values, never into arguments.
function agencyTags(mediaType: ImageMediaType, fields: AgencyFields): Record<string, TagValue> {
  const title = oneLine(fields.title);
  const description = multiLine(fields.description);
  const altText = oneLine(fields.altText);
  const keywords = fields.keywords.map((keyword) => stripControlCharacters(keyword)).filter((keyword) => keyword !== "");
  const offset = fields.dateTakenOffset && /^[+-]\d{2}:\d{2}$/.test(fields.dateTakenOffset) ? fields.dateTakenOffset : null;
  const date = dates(fields.dateTaken, offset);

  const tags: Record<string, TagValue> = {
    "XMP-dc:Title": title,
    "XMP-dc:Description": description,
    "EXIF:ImageDescription": description,
    "XMP-iptcCore:AltTextAccessibility": altText,
    "XMP-dc:Subject": keywords.length > 0 ? keywords : null,
    "EXIF:DateTimeOriginal": date?.exif ?? null,
    "EXIF:OffsetTimeOriginal": date && offset ? offset : null,
    // Every other "taken" or "digitized" date carries the row's date too, or is cleared when the row has
    // none. Modify and metadata dates, sub-seconds and the modify date's offset are always cleared, so no
    // standard EXIF, XMP, IIM or PNG date of the original survives (DW-20). A maker note's own dates and
    // the XMP edit history are not date fields of the image and stay.
    "EXIF:CreateDate": date?.exif ?? null,
    "EXIF:OffsetTimeDigitized": date && offset ? offset : null,
    "XMP-photoshop:DateCreated": date?.xmp ?? null,
    "XMP-exif:DateTimeOriginal": date?.xmp ?? null,
    "XMP-exif:DateTimeDigitized": date?.xmp ?? null,
    "XMP-xmp:CreateDate": date?.xmp ?? null,
    "EXIF:ModifyDate": null,
    "EXIF:OffsetTime": null,
    "EXIF:SubSecTime": null,
    "EXIF:SubSecTimeOriginal": null,
    "EXIF:SubSecTimeDigitized": null,
    "XMP-xmp:ModifyDate": null,
    "XMP-xmp:MetadataDate": null,
    "XMP-tiff:DateTime": null,
  };
  if (mediaType === "image/jpeg") {
    const iimKeywords = keywords.filter((keyword) => Buffer.byteLength(keyword, "utf8") <= IIM_KEYWORD_BYTES);
    tags["IPTC:CodedCharacterSet"] = "UTF8";
    tags["IPTC:ObjectName"] = iimValue(title, IIM_TITLE_BYTES);
    tags["IPTC:Caption-Abstract"] = iimValue(description, IIM_DESCRIPTION_BYTES);
    tags["IPTC:Keywords"] = iimKeywords.length > 0 ? iimKeywords : null;
    tags["IPTC:DateCreated"] = date?.iimDate ?? null;
    tags["IPTC:TimeCreated"] = date?.iimTime ?? null;
    tags["IPTC:DigitalCreationDate"] = date?.iimDate ?? null;
    tags["IPTC:DigitalCreationTime"] = date?.iimTime ?? null;
  } else {
    // A PNG gets no IIM, so any IIM the original carried is removed, as are its own text and tIME dates.
    tags["IPTC:all"] = null;
    tags["PNG:CreationTime"] = null;
    tags["PNG:ModifyDate"] = null;
  }
  return tags;
}

// The tags a staff copy writes (FR-34): the agency fields plus the row's place name and position, and the
// original's other place tags removed.
function staffCopyTags(mediaType: ImageMediaType, fields: CopyMetadataFields): Record<string, TagValue> {
  const tags: Record<string, TagValue> = {
    ...agencyTags(mediaType, fields),
    "XMP-iptcCore:Location": oneLine(fields.placeName),
    // The original's other place tags are cleared, so only the row's place name names a place (DW-20).
    "IPTC:City": null,
    "IPTC:Sub-location": null,
    "IPTC:ContentLocationName": null,
    "IPTC:ContentLocationCode": null,
    "IPTC:Province-State": null,
    "IPTC:Country-PrimaryLocationName": null,
    "IPTC:Country-PrimaryLocationCode": null,
    "XMP-photoshop:City": null,
    "XMP-photoshop:State": null,
    "XMP-photoshop:Country": null,
    "XMP-iptcCore:CountryCode": null,
    "XMP-iptcExt:LocationCreated": null,
    "XMP-iptcExt:LocationShown": null,
    // The old position goes first, wherever it was, so only the row's position remains.
    "GPS:all": null,
    "XMP-exif:GPS*": null,
  };
  if (fields.latitude !== null && fields.longitude !== null) {
    tags["EXIF:GPSLatitude"] = Math.abs(fields.latitude);
    tags["EXIF:GPSLatitudeRef"] = fields.latitude < 0 ? "S" : "N";
    tags["EXIF:GPSLongitude"] = Math.abs(fields.longitude);
    tags["EXIF:GPSLongitudeRef"] = fields.longitude < 0 ? "W" : "E";
  }
  return tags;
}

// Copies the latest original into tmp/ and runs `write` on the copy. The stored original is never
// touched. The copy is complete before it is returned; on any error the temp file is deleted and the error
// is thrown. The caller streams it, then calls cleanup.
async function buildCopy(fileVersionId: string, write: (file: string) => Promise<void>): Promise<BuiltCopy> {
  const store = getFileStore();
  const tmpKey = `tmp/${randomUUID()}`;
  const cleanup = () => store.delete(tmpKey);
  try {
    await store.put(tmpKey, await store.get(originalKey(fileVersionId)));
    const file = await store.localPath(tmpKey);
    await write(file);
    const { size } = await stat(file);
    return { stream: await store.get(tmpKey), size, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

// Builds a staff copy (FR-34, AD-16): the latest original with every current field written by ExifTool,
// location included, and the original's other date and place tags removed (DW-20).
export async function buildStaffCopy(
  fileVersionId: string,
  mediaType: ImageMediaType,
  fields: CopyMetadataFields,
): Promise<BuiltCopy> {
  return buildCopy(fileVersionId, (file) => writeTags(file, staffCopyTags(mediaType, fields)));
}

// What a client copy keeps from the original (FR-34): copyright notice, creator, credit line, camera and
// lens make and model, exposure, the ICC profile and EXIF Orientation, so a portrait opens upright. Fixed
// tag names, never values. No serial numbers, owner names or maker notes.
const CLIENT_WHITELIST = [
  "EXIF:Copyright",
  "XMP-dc:Rights",
  "IPTC:CopyrightNotice",
  "EXIF:Artist",
  "XMP-dc:Creator",
  "IPTC:By-line",
  "IPTC:Credit",
  "XMP-photoshop:Credit",
  "EXIF:Make",
  "EXIF:Model",
  "EXIF:LensMake",
  "EXIF:LensModel",
  "EXIF:ExposureTime",
  "EXIF:FNumber",
  "EXIF:ISO",
  "EXIF:FocalLength",
  "EXIF:ExposureProgram",
  "EXIF:ExposureCompensation",
  "EXIF:MeteringMode",
  "EXIF:Flash",
  "ICC_Profile",
  "EXIF:Orientation",
] as const;

// Builds a client copy (FR-34, FR-35, SC-6, NFR-10): the latest original's pixels untouched, every
// metadata block removed, the whitelist copied back from the original, then the row's agency fields
// written. `-all=` comes before `-tagsFromFile @`, so the copy-back reads the original's tags into the
// emptied file in the same write. ExifTool's removal is incomplete for PNG, so the finished copy is always
// checked (fail closed): any location tag, embedded thumbnail or preview, maker note, serial number or
// owner name throws, the temp file is deleted and nothing is returned.
export async function buildClientCopy(fileVersionId: string, mediaType: ImageMediaType, fields: AgencyFields): Promise<BuiltCopy> {
  return buildCopy(fileVersionId, async (file) => {
    // A JPEG's emptied IIM is marked UTF-8 before the copy-back, so the copied IIM values are written in
    // UTF-8, as the agency fields that follow (D-028).
    const charset = mediaType === "image/jpeg" ? ["-IPTC:CodedCharacterSet=UTF8"] : [];
    await exiftool.write(file, {}, {
      writeArgs: ["-all=", ...charset, "-tagsFromFile", "@", ...CLIENT_WHITELIST.map((tag) => `-${tag}`), "-overwrite_original"],
    });
    await writeTags(file, agencyTags(mediaType, fields));
    const leaks = await findClientCopyLeaks(file);
    if (leaks.length > 0) {
      log.error({ tags: leaks }, "A client copy carried location or identifying metadata; nothing was served.");
      throw new Error("A client copy failed the location check.");
    }
  });
}

async function writeTags(file: string, tags: Record<string, TagValue>): Promise<void> {
  await exiftool.write(file, tags as WriteTags, { writeArgs: ["-overwrite_original"] });
}
