// Public API of the licences module (AD-3). Owns (writes) the tables: licence_types, licence_texts, licences, cart_items.
export { activeLicenceCount } from "./count";
export { checkOut, type CheckoutInput, type CheckoutResult } from "./checkout";
export { grantFreeLicence, grantLicence, type GrantInput, type Licence, type LicenceSource } from "./grant";
export {
  getActiveImageLicence,
  getClientLicence,
  listClientLicences,
  listLicences,
  type ActiveImageLicence,
  type ClientLicence,
  type ClientLicenceRow,
  type LicenceLogRow,
} from "./log";
export { formatAmount, formatPrice } from "./money";
export {
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  type LicenceText,
  type LicenceType,
} from "./types";
