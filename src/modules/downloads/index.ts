// Public API of the downloads module (AD-3, AD-19): orchestrates client and staff downloads. Owns no tables.
export { clientCopy, type ClientCopy } from "./client-copy";
export { clientZip, MAX_ZIP_IMAGES } from "./client-zip";
export { staffCopy, type StaffCopy } from "./staff-copy";
export { zipEntryNames } from "./zip-names";
