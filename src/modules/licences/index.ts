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
  type LicenceLogPage,
  type LicenceLogQuery,
  type LicenceLogRow,
} from "./log";
export {
  hasLicenceLogFilters,
  LICENCE_LOG_PAGE_SIZE,
  licenceLogPageParam,
  NO_LICENCE_LOG_FILTERS,
  parseLicenceLogQuery,
  type LicenceLogFilters,
} from "./log-filters";
export { formatAmount, formatPrice } from "./money";
export {
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  type LicenceText,
  type LicenceType,
} from "./types";
