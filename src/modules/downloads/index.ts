// Public API of the downloads module (AD-3, AD-19): orchestrates client and staff downloads. Owns no tables.
export { clientCopy, type ClientCopy } from "./client-copy";
export { clientZip } from "./client-zip";
export { staffCopy, type StaffCopy } from "./staff-copy";
export { zipEntryNames } from "./zip-names";
