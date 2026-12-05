// Public API of the access module (AD-3, AD-6): the only authority on what a client may see and download. Owns no tables.
export { CLIENT_PRICE_TIERS, NO_CLIENT_FILTERS, parseClientQuery, type ClientFilters, type ClientQuery } from "./client-filters";
export { countOwnImages, getClientImage, listClientImages, listNewClientImages, visibleImageIds, type ClientImage, type ClientPrice } from "./client-images";
export { clientMaySeeLocation, type AccessFlags } from "./visibility";
