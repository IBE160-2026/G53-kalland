---
title: 'Story 4.1: Staff search and filter the library'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c7e6c62b95b920c382bb387140d298c0b202e8a6'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Library lists every image newest first with no way to narrow it. The header search submits `?q=` but nothing reads it, and the Filters sidebar is empty. Staff cannot find one image among thousands named by the camera (FR-27, FR-29, SC-9).

**Approach:** Add one shared `buildSearchCondition(terms, fields)` in the images module and a staff filter set. `listLibrary` applies both to the count and the page. The Filters sidebar (Status, Processing, Visibility, Price, Client, Date taken) and the header search write URL params. The wall shows removable chips and an empty state with "Clear filters". A scale script measures the search at 500 images.

## Boundaries & Constraints

**Always:**
- Matching: split the query on whitespace. Every term must match at least one field (title, description, any keyword, place name), ignoring case (AND over terms, OR over fields). Order is `createdAt desc, id desc`, 48 per page. The total comes from the same WHERE as the page.
- `buildSearchCondition` is the only search code. It takes a field set so that 4.4 can pass the client fields (title, description, alt text, keywords).
- Filters live only in the URL: `q`, `status`, `processing`, `visibility`, `price` (repeatable), `client` (a uuid), `from` and `to` (YYYY-MM-DD, inclusive on calendar day). Bad values are dropped through zod `.catch`, never a 500. Within a filter the values are ORed; between filters they are ANDed.
- No filter set means all images, including archived ones. The Status chips start unticked (UX decision).
- Every link that changes page or filters keeps the others, and a filter change resets `page`. The `?image` param is dropped when the filters change.
- All strings go in `messages/en.json`. The UI must meet WCAG 2.1 AA: chips are real checkboxes and each removable chip has the aria-label "Remove filter: …".
- Decision (user, 2026-11-30): the Processing filter uses checkbox chips like Status, Visibility and Price. It has no per-state counts, unlike the mockup's facet list.
- Decision (user, 2026-11-30): a new header search on `/library` keeps the active filters (they are carried as hidden fields) and resets `page`. Only "Clear filters" resets everything.

**Never:**
- No sort select. Ordering is fixed newest first (the mockup's Sort is not in the ACs).
- No client-side filtering, and no Apply button.
- No search on staff notes, alt text (staff set) or filenames.
- Never commit generated scale data or a scale database.
- No changes to the access module or client pages (4.4).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| All terms | `q=drone city winter` | only images where each term hits some field | N/A |
| Keyword-only hit | the term appears only as a keyword | the image is found once (no duplicates from joins) | N/A |
| LIKE wildcards | `q=50%_off` | `%` and `_` match literally | escaped |
| Blank query | `q=%20%20` | treated as no search | N/A |
| Date range | `from=2025-01-01` and an image with a null dateTaken | the image is excluded while a date filter is active | N/A |
| Bad params | `status=foo&client=abc&from=2025-13-40` | ignored, the page renders | zod catch |
| No match | any | "No images match your search and filters." + "Clear filters" (→ `/library`) | N/A |
| Empty library | no images, no filters | the existing "Upload images" empty state | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/images/library.ts` -- `listLibrary(actor, page)` (count-then-select, `pageWindow`, `LIBRARY_PAGE_SIZE`). Extend it to take `{ page, q, filters }` and use one shared WHERE for the count and the rows. Keep `itemColumns` and `pageWindow` unchanged; `listClientImages` in `src/modules/access/client-images.ts` reuses `pageWindow`.
- `src/modules/images/search.ts` (new) -- `parseTerms(q)`, `buildSearchCondition(terms, fields)` with fields from {title, description, altText, keywords, placeName}. Keywords via `EXISTS (select 1 from image_keywords k where k.image_id = images.id and k.keyword ILIKE …)`. Export `STAFF_SEARCH_FIELDS`.
- `src/modules/images/index.ts` -- the public API. Export the search builder, the field sets, and the `LibraryFilters` type and parser.
- `src/db/schema/images.ts` -- `images` columns: `title`, `description`, `placeName`, `status`, `processingState`, `visibility`, `priceTier` (free/paid), `dateTaken` (timestamp without zone, string mode), `createdAt`. Tables `imageKeywords(imageId, keyword, category)` and `imageClients(imageId, clientId)`. Existing index `images_created_at_idx`. There is no trigram or full-text index yet; the latest migration is `0010_place-name.sql`.
- `src/app/(staff)/library/page.tsx` -- parses `page` and `image` with zod. Add the filter parsing, pass it to `listLibrary`, render the sidebar filters, and swap the empty state when filters or a search are active.
- `src/app/(staff)/library/image-wall.tsx` -- `libraryHref(page, imageId)` must carry `q` and the filters. The toolbar gets the active chips.
- `src/app/_components/wall/wall.tsx` -- shared `Wall` (count `wall.count`, `hrefFor`) and `WallPagination`. Add a slot for toolbar chips without changing client use.
- `src/app/_components/shell/header-search.tsx` and `top-bar.tsx:39` -- a GET form with a bare `q` and no `defaultValue`. It is shared with the client portal (`searchTarget` in `nav.ts`).
- `src/app/_components/shell/sidebar.tsx` -- `ContextSidebar`, which already wraps the Library filters.
- `src/modules/accounts/clients.ts` -- `listClientsForStaff(actor)` gives all clients with their status, for the Client select ("(inactive)" suffix, ordered by name).
- `messages/en.json` -- has `search.staff`, `wall.count`, `library.filters*`, `library.tag.*`, `library.visibility.*`, `library.free`, `library.paid` and `library.empty*`.
- `src/modules/ai/providers/mock-fixtures.ts` -- the seed images' metadata with keyword categories. It is the source for the SC-9 expected results.
- Tests: Vitest `src/modules/images/library.test.ts` with `createLibraryImage` (`src/test/library-images.ts`), `loginAs` and `createTestClient`. The separate-database pattern is in `src/db/seed/sample-library.test.ts:17-42`. Playwright: `tests/e2e/library.spec.ts`. The "seeded library" project counts exact numbers.
- `docker-compose.yml` -- the database port is not published. Scripts run in the app image (`docker compose run --rm app node scripts/…`).
- `_bmad-output/implementation-artifacts/deferred-work.md` lines 20 and 23 -- the Library empty-state e2e and multi-page pagination tests become reachable through filters.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/search.ts` -- the term parser (trim, split, de-duplicate, max 10 terms of max 100 chars) and `buildSearchCondition` (ILIKE `%term%` with escaped `\ % _`, AND over terms, OR over fields) -- the one search builder (AD-6).
- [x] `src/modules/images/library-filters.ts` -- a zod schema that parses search params into `LibraryFilters`, plus `libraryFilterCondition(filters)` (status, processing, visibility, priceTier, `EXISTS image_clients`, dateTaken range with `to` exclusive of the next day) -- typed and testable without the UI.
- [x] `src/modules/images/library.ts` + `index.ts` -- `listLibrary(actor, { page, q, filters })` with one condition for the count and the rows -- correct counts and paging.
- [x] `src/app/(staff)/library/filters.tsx` (new, client) -- sidebar groups. Each change does `router.replace` with the new params (page and image removed). From/To date inputs -- filters apply at once.
- [x] `src/app/(staff)/library/image-wall.tsx`, `src/app/_components/wall/wall.tsx`, `page.tsx` -- href builder carrying all params, removable toolbar chips (e.g. "Taken from 1 Jan 2025", "Client: Fjordkaffe AS"), the filtered empty state with "Clear filters".
- [x] `src/app/_components/shell/header-search.tsx` -- `defaultValue` from the current `q` on its target path; hidden inputs for the active filters when on `/library` (staff only; the client form is unchanged).
- [x] `messages/en.json` -- filter group labels, chip labels, the empty-state copy and "Clear filters".
- [x] `scripts/generate-scale-data.ts` -- creates `crm_dam_scale` (dropped and recreated), migrates it, and inserts 10 clients and 500 images with keywords, place names and dates (deterministic PRNG). It runs a fixed set of staff searches 5 times each and prints the median and worst ms. Keep the default `DATABASE_URL` untouched; derive the scale URL from it -- the 1 s check. Add `npm run scale` and a README line.
- [x] `src/modules/images/search.test.ts`, `library-filters.test.ts`, `library.test.ts` -- unit and integration tests for every I/O matrix row, each filter, the count equalling the rows across pages, and filter combinations.
- [x] `src/modules/images/search-quality.test.ts` -- SC-9: against the seeded fixture, at least one search per keyword category (place, weather/season, emotion, colour/adjective, activity, object, perspective/composition) returns exactly the expected image set, derived from `mock-fixtures.ts`.
- [x] `tests/e2e/library.spec.ts` -- search from the header; toggle a chip, then see the URL, count and chip; remove the chip; no match leads to the empty state and Clear filters; pagination keeps `q` (covers deferred-work lines 20 and 23 where possible).

**Acceptance Criteria:**
- Given a search "drone city winter", when the Library renders, then only matching images show newest first with "{n} images, newest first", where n is the full filtered total.
- Given an active filter chip, when staff remove it, then that filter alone is cleared and the wall updates without an Apply button.
- Given a filtered result on more than one page, when staff go to page 2, then `q` and every filter are still in the URL and applied.
- Given the scale script, when it runs on a laptop, then every measured search's worst time is under 1 s; the result is recorded in the Implementation Notes for the D-xxx decision (ILIKE kept or switched to full-text).

## Implementation Notes

- **Scale check (2026-11-30, Docker on a MacBook, Postgres 18.7):** `docker compose run --rm app npm run scale` built `crm_dam_scale` with 10 clients, 500 images, 4418 keywords and 182 restricted-list rows, and ran 10 searches 5 times each through `listLibrary`. Worst times: one term "fjord" 11.1 ms, partial word "win" 8.2 ms, "drone city winter" 17.1 ms, place "Tromsø" 8.7 ms, no match 8.3 ms, ten one-letter terms 19.1 ms, filters only 2.1 ms, search + client 2.3 ms, search + date range 7.2 ms, last page without a search 6.4 ms. Every worst time is far under 1 s, so ILIKE substring is kept: no `pg_trgm` index and no full-text search (input for the D-xxx decision, not yet written in `docs/process/decisions.md`).
- The script runs the real `listLibrary` under plain Node: a module hook in the script resolves `@/` and extensionless imports, compiles `src/` TypeScript with the `typescript` package (Node 26's type stripping rejects parameter properties) and adds the JSON import attribute.
- SC-9 (`search-quality.test.ts`) makes the 21 sample images (the fail file has no metadata in the seed) from `MOCK_FIXTURES` in the shared test database and puts them on a fresh client's restricted list; the client filter scopes each search to them. This tests the fixture metadata, not a database seeded through `seedSampleLibrary` (that is ~1 min of image processing, already done once by `sample-library.test.ts`).
- The active-filter chips also show above the no-match state, so a filter can be removed there too (the wall and its toolbar are not rendered when nothing matches).
- A search chip ("Search: …") is shown with the filter chips, so the search can be removed on its own.
- The header search fills its box with the current `q` on both surfaces; only the staff form carries the filters as hidden fields.
- `a11y.spec.ts`: the edit-mode scan's `label` locator for Restricted is scoped to the Details panel (the Filters sidebar now has a Restricted chip); a new scan covers the Library with no match.
- Review patch #12 (pass 1): `LIBRARY_FILTER_PARAMS` lives in `src/app/_components/shell/nav.ts`, beside `searchTarget`, not in the images module. The Library's client components build links with it. No client component imports runtime code from a module, and `role-assertions.test.ts` forbids deep module imports from `src/app`. The shell owns the header search's per-surface settings, and the Library route depends on the shell, never the reverse.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | EC | A sidebar filter change while the Details panel has unsaved edits drops them silently | medium | The panel's leave guard (`details-panel.tsx:119-140`) only intercepts link clicks in the capture phase; `filters.tsx` calls `router.replace`, which drops `?image` and unmounts the panel | patch |
| 2 | EC | `q` with a NUL character gives a 500 | medium | Postgres rejects 0x00 in a text parameter; `parseTerms` passes it to ILIKE. The spec says bad input is never a 500 | patch |
| 3 | EC | The Visibility filter disagrees with the tile for S4 (restricted, no clients) | medium | The tile shows "Internal only" (`image-wall.tsx:38-43`), but `inArray(visibility)` puts it under Restricted and not Internal | patch |
| 4 | EC, BH | An unknown client uuid: the chip says "Unknown client", the select shows "All clients" | low | Real, but only reached through a hand-edited URL (clients are not deleted); the fix adds a branch | rejected |
| 5 | EC, BH | The search chip, the box and the links use raw `q`, not the terms searched (over 10 terms or over 100 chars), and `q` has no length limit | low | The chip label is built from raw `q` (`page.tsx` activeChips). The direct fix is to normalise `q` to `parseTerms(q).join(" ")` in `parseLibraryQuery` | patch |
| 6 | EC | A term cut at 100 UTF-16 units can split a surrogate pair | low | `word.slice(0, 100)` counts code units; the direct fix is to slice code points | patch |
| 7 | EC, BH | Date inputs navigate on every keystroke with a partial year (0002-…); an inverted range gives no message | low | Chrome's date input fires `change` with a partial year, and `calendarDay` accepts it. The fix is a one-line guard (4-digit year, 1000 or later). The inverted range is rejected: the picker's min/max prevents it, so only a hand-edited URL reaches it | patch (partial year) |
| 8 | EC | The header search prefills `q` on the client form too | false | The spec task asks for `defaultValue` on its target path for both surfaces; only the hidden filter fields are staff-only | rejected |
| 9 | BH, VG | Duplicated comment in `tests/e2e/library.spec.ts` | low | Two consecutive comment lines, the first a leftover draft | patch |
| 10 | BH | D-xxx for ILIKE is not written | false | By design the decision is written in the main folder's `docs/process/decisions.md` at `/wrap-up` (D-013/D-016), never in a code diff | rejected |
| 11 | BH, VG | 4.1 does not annotate the deferred-work entries for the empty Library and pagination; the unfiltered empty-Library branch is still untested | medium | `page.tsx`'s `total === 0 && !filtering` branch has no test (needs an unseeded app instance); the pagination entry is now covered by e2e | defer |
| 12 | BH | The shared shell (`top-bar.tsx`) imports a constant from the staff route folder | low | It couples the client surface's shell to `(staff)/library`; 4.4 will add client params there. A direct move to the images module | patch |
| 13 | BH | `CLIENT_SEARCH_FIELDS` is unused in production | false | It is the field set the frozen AC requires the builder to serve for 4.4, and `search.test.ts` uses it to prove alt text and place name scoping | rejected |
| 14 | BH | No pending state while a filter loads | low | Real on a slow network; local responses are about 20 ms, and a fix adds UI state (skeletons are 4.7) | rejected |
| 15 | BH | Filter results are not announced to screen readers | medium | The count and the no-match text are not live regions, but filters apply without a submit (WCAG 4.1.3). A direct fix: `role="status"` | patch |
| 16 | BH | Dates use `Intl` "en-GB" and not next-intl | false | The UI is English in v1 (NFR-8); the output is correct today | rejected |
| 17 | BH | Clients are sorted with the "en" collation, so Æ, Ø and Å sort among A and O | low | The client names are Norwegian; the direct fix is the "nb" collation | patch |
| 18 | BH, VG | `libraryHref` has no unit test; the page and image reset on a filter change, and removing the search chip, are never exercised | medium | VG: e2e never changes a filter while `page` or `image` is set, and never clicks the search chip; a regression would pass | patch |
| 19 | BH | The scale script's `client: "first"` placeholder | low | Works as written; developer-only, no named breakage | rejected |
| 20 | VG | The scale check is not in CI | low | Intended as a manual, repeatable check (frozen intent); noted for the D-xxx entry | rejected |
| 21 | VG | The "(inactive)" and "Unknown client" labels are untested | low | Display-only; adding tests is more than a direct correction | rejected |

## Design Notes

ILIKE substring was chosen as the starting technique: it matches partial words ("win" finds "winter"), needs no language configuration for Norwegian place names, and seed and scale sizes are small. Full-text search is only used if the scale script misses 1 s. The fallback before full-text is a `pg_trgm` GIN index. That needs a migration, so it is only done if it is measured as needed.

```ts
// AND over terms, OR over fields
and(...terms.map((t) => or(...fields.map((f) => matchField(f, `%${escapeLike(t)}%`)))))
```

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass.
- `docker compose run --rm app node scripts/generate-scale-data.ts` -- expected: the median and worst times are printed, each under 1000 ms.
- `npx tsc --noEmit && npm run lint` -- expected: clean.
