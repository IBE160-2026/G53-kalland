# Epic 4 Context: Finding images — staff library and client portal (UJ-1, UJ-3 steps 2–4)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make the library findable for both audiences. Staff search and filter the whole library (including drafts and archived images), open any image's full page, archive and restore images, and change visibility or price after publishing without affecting licences already sold. Contacts browse My images (their client's own images) and Find images (everything they may see), with search and filters, and see the right details and actions per image. Every read rule in the access table is proven through real routes, so no client ever sees another client's restricted image (SC-1). Spine stories 4.1–4.7 (4.7 is a cut candidate; fallback: captions always on, details panel stacked below the wall); planned story 4.8 adds the client Overview (fallback: contact lands on My images).

## Stories

- Story 4.1: Staff search and filter the library
- Story 4.2: Staff archive and restore images, and change access after publishing
- Story 4.3: Staff open an image's full page
- Story 4.4: Contacts browse My images and Find images
- Story 4.5: Contacts see the right details and actions for each image
- Story 4.6: Every read rule of the access table is proven through real routes
- Story 4.7: Image walls adapt to the screen and the viewer
- Story 4.8: Contacts land on their client's overview [planned, rank 4]

## Requirements & Constraints

- **Search behaviour (staff and client):** whitespace-split terms, case-insensitive, every term must match; newest first (`createdAt desc, id desc`); paged; an empty result says so and offers "Clear filters".
- **Staff search fields:** title, description, keywords, place name. **Staff filters:** status (draft/published/archived), processing state, visibility, price, client, date taken.
- **Client search fields:** title, description, alt text, keywords — never place name or staff notes. **Client filters:** price, date taken, "Only my images" (Find images only); no client filter.
- **Scale:** with 500 images and 10 clients (generated, never committed), a search answers in under 1 s on a laptop, measured by a repeatable script.
- **Search quality:** a fixed set of searches over seed fixture metadata, at least one per keyword category (place, weather/season, emotion, colour/adjective, activity, object, perspective/composition), returns exactly the expected images.
- **Access table (one client):** A1 published/public/free/no licence → sees it, "Free", no tick until first download. A2 public/paid, A5 restricted-listed/paid → preview (≤ 800 px) and licence option. Own image (tick, My images): A3, A6, A8, A10, A12 (active licence) and A4 (restricted, listed, free). Not found: A7 (restricted, not listed), A9 (internal-only), A11 (archived, no licence), A13 (draft). A revoked licence counts as no licence.
- **Edge rules covered in this epic:** S1 deactivated contact refused next request; S2 inactive client → all its contacts refused; S3 archived → licence holders keep it, gone for others; S4 restricted with empty list = internal-only; S6 contact on a staff route → 403, no data.
- **Not found, never forbidden** for clients: pages, previews, thumbnails, files. Lists, counts and search include only what the client may see.
- **Archiving:** archive instead of delete; restore → published if ever published, else draft. Licences survive later changes of visibility, price and archiving.
- **Client must never see:** GPS, place name, photographer credit, staff notes, provider details, other clients. Empty fields are left out; no title → "Untitled image" everywhere.
- **Alt attribute** = alt text → title → "Untitled image", never empty.
- **Overview (planned):** own images, licences, and images made visible since the contact's last login or in the last 30 days, whichever is longer; tested with a controlled clock (40 days ago → sees 35-day-old; 5 days ago → sees 20-day-old, not 35-day-old).
- WCAG 2.1 AA, works from 360 px with no horizontal scroll. All UI strings in `messages/en.json`.

## Technical Decisions

- **One search builder:** `buildSearchCondition(terms, fields)` in the images module is the only search code — staff field set in the Library, client field set via the access module. ILIKE vs Postgres full-text is decided in 4.1 against the 1 s target using `scripts/generate-scale-data.ts` (separate database).
- **One access module:** a single SQL condition "visible to client X" plus computed flags (own, free/price) used by every client list, count, search, page, thumbnail, preview and download. `getClientImage(actor, id)` → `ClientImage | null`; null → 404. `ClientImage` is built from a fixed column list that never includes GPS, place name, staff notes, client lists or provider data. Client price is `{ licenceTypeId, priceMinor, currency }` or Free. "Visible since" = latest of `publishedAt`, `visibleToAllSince`, `image_clients.addedAt`. Licence history is the one client list not filtered by visibility.
- **State transitions:** archive/restore are single conditional `UPDATE … WHERE … RETURNING`; 0 rows → `Conflict`. `publishedAt` set once, never cleared. Staff saves use `WHERE version = $v`; restricted-list changes are sent as a diff.
- **Routes thin:** `requireStaff()` / `requireContact()` first in every page, action and Route Handler → zod → module calls; a mutation calls exactly one module write function. No DB or FileStore in `src/app/`. Files reach browsers only through Route Handlers that ask access (client) or the staff guard; `Cache-Control: private, no-store`; no caching of session- or access-dependent data.
- **Lists:** `?page=` 1-based offset paging, 48 per image grid; total count from the same condition; empty state always.
- **Display helpers:** one `displayTitle()` / `altFor()` in images, used by every list and page.
- **IDs in URLs:** UUID v7, never sequential.
- **Access tests:** shared seed fixture `src/db/seed/fixture.ts` (one image per A-row and S-rule) and `loginAs`; read rules as table-driven Playwright request-API tests (with an `Origin` header) as contacts of Fjordkaffe and Nordlys, through page, thumbnail, preview, My images, Find images, counts and search. Guard test: every staff Route Handler as a contact → 403. Each e2e run starts from a freshly migrated and seeded DB; state-changing tests use fixture factories, never matrix rows.
- **Captions preference** is stored on the user account (holds across devices). Overview uses `lastLoginAt` / `previousLoginAt` owned by auth.

## UX & Interaction Patterns

- **Header search:** staff placeholder "Search title, description, keywords and places" → Library; client "Search images" → Find images.
- **Image wall:** justified rows, 168 px row height (120 px at ≤ 560 px); toolbar with semibold count ("{n} images, newest first"), removable active-filter chips, sort select (staff), "Show captions" switch; pagination below ("Showing 1–14 of 248", keeps search and filters); skeleton tiles on cold load. Library empty state: "No images match your search and filters." + "Clear filters".
- **Filters sidebar:** checkbox chips; filters apply at once (no Apply); each active filter appears as a removable toolbar chip (e.g. "Taken from 1 Jan 2025"). Client sidebar notes the own-image count.
- **Tile:** button with `aria-pressed` (plus `aria-expanded` at ≤ 1240 px); status tags top-left, own tick top-right; caption = title + meta line (staff: visibility + price; client: price or "Yours to download").
- **Own-image tick** on A3, A4, A6, A8, A10, A12 only; an own image never shows Add to cart. **Price** as "{n} USD" or "Free" in the price style, never a status colour.
- **Client display per row:** A1 "Free" + "Downloading accepts the licence terms. Read the terms"; A2/A5 preview + licence option card + "Read the licence terms" dialog; own → "Your image", licence card, download area. Sections "About the image" and "Technical details", empty fields left out.
- **Details panel:** 400 px column with Library (view → Edit → Save changes), Client (read-only) variants; "Open full image page" icon → staff image page with the same sections and states. Archive/Restore live in the more-actions menu. Changing visibility or price on a licensed image states the consequence ("Changing the price does not affect the 3 licences already sold.").
- **Responsive:** ≤ 1240 px details open inline below the selected full-row image with "Close details" (focus back to tile); ≤ 900 px sidebar becomes a drawer; ≤ 560 px compact wall, captions switch on its own line; 360 px floor.
- **Overview (planned):** sections each with a one-line empty state; selecting an image opens the client panel in place, selecting again closes it; links to My images and Find images stay.

## Cross-Story Dependencies

- Builds on Epic 1 (publish with visibility and price, seed fixture, first client browse in 1.8, staff/client shells) and Epic 2 (guards and contact-guard test cover every new route automatically). Epic 3's Library details panel and edit flow (3.4) is reused for 4.2's access changes and 4.3's image page; 3.10's place names (if built) feed staff search.
- 4.1's `buildSearchCondition` is reused by 4.4 through the access module; 4.4 and 4.5 build the client lists and panel that 4.6 tests and 4.7 and 4.8 reuse.
- 4.5's download area and licence actions are placeholders filled by Epic 5 (downloads, cart, free licences); S5 and other mutation rules are tested there. Overview's recent-activity section depends on 6.5 and is hidden if that is cut.
