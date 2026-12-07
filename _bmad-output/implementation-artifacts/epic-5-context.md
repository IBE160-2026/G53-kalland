# Epic 5 Context: Licensing and downloads (UJ-3 steps 4–6)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Turn found images into usable files and recorded rights. Staff download a full-resolution staff copy carrying all current metadata, location included. Contacts download client copies that carry the current metadata and provably no location data, take free images with a 0 USD licence on first download, and see every licence their client holds. Staff filter the transaction log. Every downloaded file reflects what staff corrected in the app, no location ever leaks to a client (SC-6), and licences stay intact through later changes (SC-5). Spine stories 5.1–5.5; planned 5.6 adds the cart (fallback: checkout on one image, Story 1.9); bonus 5.7 adds revoking (fallback: no revoke, S11–S14 untested) and 5.8 ZIP downloads (fallback: one download per image).

## Stories

- Story 5.1: Staff download a staff copy with the current metadata
- Story 5.2: Contacts download client copies with no location data
- Story 5.3: A first download of a free image records a free licence
- Story 5.4: Contacts see their client's licence history
- Story 5.5: Staff filter the transaction log
- Story 5.6: Contacts collect images in a cart and check out together [planned, rank 5]
- Story 5.7: Staff revoke a licence [bonus, rank 6]
- Story 5.8: Contacts download several images as one ZIP [bonus, rank 17]

## Requirements & Constraints

- **Current metadata in every copy:** XMP always with full values; IPTC-IIM and EXIF description where the format supports them; UTF-8. IIM byte limits: title 64, description 2000, keyword 64 (æøå = 2 bytes). Shorten at the last whole word that fits, else at the last whole character, always valid UTF-8. A keyword over the limit is left out of IIM only. Test case: a title of 40 "æ" is written in full to XMP and as 32 "æ" to IIM; a 70-byte keyword is in XMP and not in IIM (SC-16).
- **Staff copy:** original bytes plus all current metadata, including date taken, GPS and place name.
- **Client copy:** original pixels untouched; keep only the whitelist (copyright notice, creator, credit line, date taken, camera make/model, lens, exposure, colour profile) plus EXIF `Orientation`, then the current agency fields. Maker notes, serial numbers and owner names are removed. Portrait photos open upright.
- **No location data to clients:** no coordinates, no structured location fields in EXIF/XMP/IPTC (city, sub-location, state, country, location shown/created), no place name, no embedded thumbnail or preview, in both JPEG and PNG. Checked against the location checklist in the metadata research (section C). A place name that staff wrote into an agency field is content and stays.
- **Integrity:** a failed build or check serves nothing partial and records no licence. The stored original never changes.
- **Licences:** each one stores client, contact, image, title at the time, licence type, licence text version, price ex VAT with currency, source and timestamp. Licences survive later changes to visibility, price, archiving and contact deactivation (FR-24).
- **Edge rules here:** S5 simultaneous purchases or first downloads give exactly one active licence (tested as parallel requests); S7 buying or adding a free or own image is refused; S11 revoke without a reason is refused; S12 revoked with no other access gives Not found, and history shows "removed by the agency"; S13 a revoked paid licence stays in the log, flagged for credit; S14 sharing again after a revoke follows normal rules and does not reactivate the old licence; S15 a downloaded free image stays own after the client is unlisted or the price changes.
- **Not found, never forbidden** for clients: downloads of images the client may not download return 404.
- **NFR-7 messages word for word**, e.g. "*title* was removed from your cart: it is no longer available." and "The price of *title* has changed from *old* to *new* USD. Confirm to continue." Repeated or double-submitted actions never crash or duplicate.
- WCAG 2.1 AA; works from 360 px; all UI strings in `messages/en.json`.

## Technical Decisions

- **Transport:** downloads go through Route Handlers. Staff copy sits behind the staff guard. A client download that can grant a licence is a **POST** that checks `Origin` and responds with the file; GET never writes. `Cache-Control: private, no-store`; copies are built on demand into a temp file and never cached.
- **Modules:** `media` owns the `FileStore` and every file pipeline (ExifTool via exiftool-vendored's write API, never a command line; control characters removed first). `downloads` has no tables; it orchestrates access → build → check → grant → stream. `licences` owns `licence_types`, `licence_texts`, `licences` and `cart_items`. Only the latest file version is downloaded.
- **Source of values:** every field staff can edit (agency fields, date taken, GPS, place name) is written from the image row, never from the original's embedded metadata. Place name is the single `images.place_name` column (D-076).
- **Fail closed:** each client copy is checked against the location checklist before anything streams; a hit or any build error gives an error response with a plain message.
- **One grant path:** `licences.grantLicence(tx, actor, …)` is the only licence creator and returns `{ licence, created }`. A partial unique index on `(clientId, imageId) where revokedAt is null` with insert on-conflict-do-nothing enforces S5. `source` is `purchase`, `free_download` or `staff_grant`. Licence texts are immutable versions. An image stores only `priceTier`; a paid image's price is its licence type's current price.
- **Serialisation:** one client's checkouts and free first downloads never run at the same time: `pg_try_advisory_xact_lock(clientId)`, and a second one is refused as busy (S1, D-133). A free first download builds and checks the copy, then grants, then streams.
- **Checkout (5.6):** cart lines store `licenceTypeId`, the price seen and its currency. One transaction re-checks every line through access. If anything changed, nothing is recorded, a separate transaction drops or updates the affected lines, and the NFR-7 messages are returned. The single-image fallback is the same code with one line.
- **Revoke (5.7):** in one transaction, set `revokedAt`, `revokedBy`, the reason and the credit flag (never delete), and remove the client from the restricted list through images (bumping `version`).
- **Access:** `getClientImage(actor, id)` decides visibility, and null gives 404. Licence history is the one client list not filtered by visibility: a row links to the image only when `getClientImage` is non-null. The client image page is `/find-images?image=<id>` (D-068).
- **Cross-module writes** take `tx` as their first argument; the owning use case opens the transaction. Money is integer minor units plus ISO currency, ex VAT. Tables page at 50 per page with `?page=`.
- **Tests:** read rules run through real routes in the shared seed fixture with `loginAs`. Mutation rules (S5, S7, S11, S13, S14) run at the module write function against a real DB, plus one browser test per rule. The seed's location files (JPEG with GPS and city, JPEG with an embedded thumbnail, PNG with location) drive SC-6.

## UX & Interaction Patterns

- **Staff:** a "Staff copy" action in the Details panel and on the image page.
- **Client panel by access row:** A1 shows Download under "Downloading accepts the licence terms. Read the terms" and uses the own layout after the first download (tick from then on). Own rows show "Your image", the Licence card and Download. A2/A5 show the Licence option and Add to cart, then "In cart" with a link to the cart and the summary ("Cart: 2 images, 270 USD") with "Go to checkout". An own image never shows Add to cart. Own tiles already show the tick and "Yours to download" (D-069); this epic adds the button.
- **Licence option card:** licence name and price on one line, a scope meta line, and "Read the licence terms" opening a dialog. Reachable from the panel, the cart, the checkout and the free-download note.
- **Cart button:** secondary, with a cart icon, "Cart" and a count badge (label visually hidden at ≤ 560 px). The cart has removable lines. An empty cart shows an empty state linking to Find images and no Check out. Check out stays disabled, with the reason shown, until the terms checkbox is ticked. The confirmation lists the bought images with Download for each, or one ZIP if 5.8 is built.
- **Client Licences tab:** a data table, newest first, with title at the time, type, price ("{n} USD" or "Free"), date and contact. Terms open in the accepted version. Revoked rows say "removed by the agency". The empty state links to Find images.
- **Staff Licences (transaction log):** filters for client, date range and paid only (no licence-type filter). Each row shows client, contact, title, type, price ex VAT with currency, source and date. Revoked rows also show who, when, why and the credit flag. Filters are kept across pages, and a filtered-empty result offers "Clear filters".
- **Revoke dialog:** a danger confirm that lists the affected licences. The confirm stays disabled until a reason is entered. For a public image it says the image stays available under its normal access row. Primary comes first, then "Go back"; Escape means Go back.
- Prices use the price style, never a status colour. A disabled button always shows its reason.

## Cross-Story Dependencies

- Builds on Epic 1: derived files and the location check at upload (1.4), `priceTier` and licence types (1.6), the seed fixture with location test files (1.7), checkout on one image, `grantLicence` and the first transaction log (1.9). Also builds on Epic 4: the access module, client panel and download placeholders (4.5), and the access matrix (4.6), which this epic extends with download routes.
- 5.2's client-copy build is reused by 5.3 (free first download) and 5.8 (ZIP); 5.1 and 5.2 share the metadata writer and the IIM shortening function.
- 5.4 and 5.5 show revoked rows only once 5.7 exists. 5.6 replaces 1.9's single-image path with the cart. 5.8 records free licences exactly as 5.3 does.
- 2.5's client card is a second entry point for revoking if it is built. Epic 6 (licence price and text in Settings, action log) reads the licences written here.
