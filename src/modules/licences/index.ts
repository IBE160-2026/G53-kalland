// Public API of the licences module (AD-3). Owns (writes) the tables: licence_types, licence_texts, licences, cart_items.
export { listActiveImageLicences, type ActiveImageLicenceRow } from "./count";
export { addToCart, cartCount, cartTotal, listCart, removeFromCart, type CartLine } from "./cart";
export { checkOutCart, type CheckoutChange, type CheckoutResult } from "./checkout";
export { grantFreeLicence, grantLicence, type GrantInput, type Licence, type LicenceSource } from "./grant";
export {
  getActiveImageLicence,
  getClientLicence,
  listClientLicences,
  listClientLicencesForStaff,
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
export { revokeLicences, type RevokeInput } from "./revoke";
export {
  getLicenceSettingsView,
  LICENCE_PRICE_MAX_MAJOR,
  LICENCE_SETTINGS_ERRORS,
  LICENCE_TEXT_MAX,
  saveLicenceSettings,
  validateLicenceSettings,
  type LicenceSettingsCheck,
  type LicenceSettingsField,
  type LicenceSettingsInput,
  type LicenceSettingsView,
} from "./settings";
export {
  currentLicenceText,
  currentLicenceType,
  ensureStandardLicenceType,
  type LicenceText,
  type LicenceType,
} from "./types";
