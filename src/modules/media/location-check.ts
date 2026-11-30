import { exiftool } from "exiftool-vendored";

// Where location hides (metadata research § C): GPS tags, IPTC/XMP location text and structures (City,
// Sub-location, State/Province, Country, Iptc4xmpCore:Location, LocationShown/LocationCreated), and embedded
// thumbnail or preview images that may carry the uncropped original. Matched on "Group:Tag".
export const LOCATION_TAG = /gps|location|city|province|state|country|thumbnailimage|previewimage/i;

// What else a client copy must not carry (FR-34): maker notes (a block of their own, which may hold
// serial numbers and positions), serial numbers and owner names.
export const IDENTIFYING_TAG = /makernote|serialnumber|ownername/i;

async function tagNames(file: string, groups: string): Promise<string[]> {
  const tags = await exiftool.readRaw(file, { readArgs: ["-a", groups, "-u"] });
  return Object.keys(tags).filter((key) => key.includes(":"));
}

// Every tag of a file that matches the location checklist (AD-17). Empty means the file is clean.
export async function findLocationTags(file: string): Promise<string[]> {
  return (await tagNames(file, "-G1")).filter((key) => LOCATION_TAG.test(key));
}

// Every tag of a client copy that may not leave the agency (FR-34, FR-35, SC-6): the location checklist plus
// maker notes, serial numbers and owner names. Read with both group families ("MakerNotes:Canon:…"), so a
// maker note's tags are found by their family-0 group whatever the maker. Empty means the copy is clean.
export async function findClientCopyLeaks(file: string): Promise<string[]> {
  return (await tagNames(file, "-G0:1")).filter((key) => LOCATION_TAG.test(key) || IDENTIFYING_TAG.test(key));
}
