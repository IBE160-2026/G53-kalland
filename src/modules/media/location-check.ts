import { exiftool } from "exiftool-vendored";

// Where location hides (metadata research § C): GPS tags, IPTC/XMP location text and structures (City,
// Sub-location, State/Province, Country, Iptc4xmpCore:Location, LocationShown/LocationCreated), and embedded
// thumbnail or preview images that may carry the uncropped original. Matched on whole words of "Group:Tag",
// so "ICC-chrm:ChromaticityChannels" is not a city (#78). "gps" also matches as the start of a word, because
// ExifTool glues it to a following capital run ("GPSDOP", "GPSHPositioningError").
const LOCATION_WORDS = /\bgps|\b(?:location|city|province|state|country|thumbnail image|preview image)\b/;

// A tag name as lower-case words, split at separators, camelCase and letter/digit boundaries:
// "XMP-iptcExt:LocationShownCity" → "xmp iptc ext location shown city", "GPS:GPSLatitude" → "gps gps latitude".
function words(name: string): string {
  return name
    .replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[A-Za-z])(?=[0-9])|(?<=[0-9])(?=[A-Za-z])/g, " ")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .toLowerCase();
}

// Whether a tag name (or a text-input label such as "GPS") is on the location checklist (AD-17).
export function isLocationTag(name: string): boolean {
  return LOCATION_WORDS.test(words(name));
}

// What else a client copy must not carry (FR-34): maker notes (a block of their own, which may hold
// serial numbers and positions), serial numbers and owner names.
export const IDENTIFYING_TAG = /makernote|serialnumber|ownername/i;

async function tagNames(file: string, groups: string): Promise<string[]> {
  const tags = await exiftool.readRaw(file, { readArgs: ["-a", groups, "-u"] });
  return Object.keys(tags).filter((key) => key.includes(":"));
}

// Every tag of a file that matches the location checklist (AD-17). Empty means the file is clean.
export async function findLocationTags(file: string): Promise<string[]> {
  return (await tagNames(file, "-G1")).filter(isLocationTag);
}

// Every tag of a client copy that may not leave the agency (FR-34, FR-35, SC-6): the location checklist plus
// maker notes, serial numbers and owner names. Read with both group families ("MakerNotes:Canon:…"), so a
// maker note's tags are found by their family-0 group whatever the maker. Empty means the copy is clean.
export async function findClientCopyLeaks(file: string): Promise<string[]> {
  return (await tagNames(file, "-G0:1")).filter((key) => isLocationTag(key) || IDENTIFYING_TAG.test(key));
}
