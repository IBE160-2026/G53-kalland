---
title: "Story 4.4: Contacts browse My images and Find images"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '146cac1d53b69285fd8405b96127d7fc0e9874c1'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Contacts have only a bare Find images wall: no search, no filters, no own-only view, and no My images page. They cannot find images for a campaign on their own (FR-28, FR-29, UX-DR-6, -8, -39).

**Approach:** Extend the access module's client list with search (client field set), filters (Price, Date taken, Only my images) and an own-image count. Add a My images page with the same layout as Find images (own images only), a client Filters sidebar with removable chips, and a My images nav tab.

## Boundaries & Constraints

**Always:**
- Every client list, count, own count and search goes through `src/modules/access` and `visibleTo`. Search uses `buildSearchCondition(parseTerms(q), CLIENT_SEARCH_FIELDS)` (title, description, alt text, keywords). It never uses place name or staff notes.
- Newest first (`createdAt desc, id desc`), 48 per page, and the total comes from the same condition.
- My images = the visible images that `ownedBy` the client (A3, A4, A6, A8, A10, A12 for Fjordkaffe). Each has the tick and "Yours to download". Its sidebar has Price and Date taken but no "Only my images".
- Find images sidebar: Only my images, Price, Date taken. Both sidebars note the own-image count. There is no client filter.
- Filters apply at once. Each active filter (and the search) shows as a removable chip. Paging, chips and the selected image keep the search and filters. Bad params are ignored and never cause an error.
- Header search ("Search images") always goes to Find images. On Find images it keeps the active filters, as the staff search does.
- Empty result with search or filters → "No images match your search and filters." + "Clear filters". My images with no own images and no filters → says so and links to Find images. Find images with nothing visible → the existing empty text.
- Client HTML and props never contain `visibility`, `clientNames`, place name or staff fields (the role-separation `DATA_NAMES` check).
- Decision (user, 2026-11-30): the Price filter (Free / Paid) filters by the image's price tier, as the staff filter does. Own paid images (A3, A6, A8, A10, A12) match "Paid", even though they show "Yours to download".
- Nav order: Overview, My images, Find images. All strings go in `messages/en.json`. WCAG 2.1 AA, usable at 360 px.

**Never:**
- No migration, no new Route Handler, and no change to `visibleTo`, `ownedBy` or `getClientImage`.
- Do not change the client Details panel, licence offer or checkout (Story 4.5 / Epic 5). No captions switch, inline-details breakpoint or skeleton work (Story 4.7).
- Do not change staff Library behaviour. Moving a shared piece is fine if the staff tests still pass.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| My images | Jonas opens My images | 6 images: A3, A4, A6, A8, A10, A12, newest first, each ticked "Yours to download" | N/A |
| No own images | a contact of a client with no own images (test-made via fixture factory) | empty text + link to Find images | N/A |
| Search alt text | `q` matching only an image's alt text | that image is listed | N/A |
| Search place | `q` = an image's place name only | not listed | N/A |
| Multi-term | `q="fjord MORNING"` | only images matching both terms, any case | N/A |
| Only my images | Find images + own on | the same set as My images | N/A |
| Date taken | from/to set | images taken in range; undated images excluded | invalid date ignored |
| Hidden image | `q` matches A7, A9, A11 or A13 for Jonas | not listed and not counted | N/A |
| No match | filters match nothing | empty state + "Clear filters" → plain page | N/A |
| Remove chip | click the chip "Taken from 1 Jan 2025" | that filter is cleared, the others are kept, back to page 1 | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/access/client-images.ts:112` -- `listClientImages(actor, page)` → `listClientImages(actor, { page, q?, filters? })`. Add `where = and(visibleTo, search, filter condition)` for both count and page, and `countOwnImages(actor)` (`visibleTo AND ownedBy`). Reuse `clientColumns`, `pageWindow`, `LIBRARY_PAGE_SIZE`.
- `src/modules/access/client-filters.ts` (new) -- `ClientFilters { price[], from?, to?, own }`, `parseClientQuery(params)` (zod, lenient like `parseLibraryQuery` in `images/library-filters.ts:61`), `clientFilterCondition`. The date rule is the same as `libraryFilterCondition` (≥ from, < to + 1 day). Export from `access/index.ts`.
- `src/modules/access/visibility.ts:20,28` -- `ownedBy`, `visibleTo`: use them, do not change them.
- `src/modules/images/search.ts:9,17,55` -- `CLIENT_SEARCH_FIELDS`, `parseTerms`, `buildSearchCondition`. Already exported.
- Call sites of the new signature: `src/modules/role-assertions.test.ts:95`, `access.test.ts` (L128, 130, 172–175, 200, 206), `archive-access.test.ts` (L24–46), `find-images/page.tsx`.
- `src/app/(client)/find-images/page.tsx` -- parse `q`, filters and page. Sidebar, chips, the two empty states, and own count.
- `src/app/(client)/my-images/page.tsx` (new) -- the same layout with `own` forced and no own filter. Share the page body with Find images (e.g. `src/app/(client)/client-browse.tsx`) rather than copying it.
- `src/app/(client)/find-images/client-wall.tsx:10` -- `findImagesHref` is hard-wired. Replace it with a `clientHref(base, query, { page, image })` that keeps `q` and filters (pattern: `library/library-href.ts:14`).
- `src/app/(client)/client-filters.tsx` (new) -- the client `FilterSidebar` (`useOptimistic` + `router.replace`, as in `library/filters.tsx`, but without the unsaved-changes guard).
- `src/app/(staff)/library/image-wall.tsx` -- `ActiveFilters` / `ActiveFilterChip` are generic except for the `library.filter` labels. Move them to `src/app/_components/wall/` with the label from a prop or a shared key, and update the Library import.
- `src/app/_components/wall/wall.tsx:95` -- the `Wall` `toolbar` slot holds the chips. `shell/shell.tsx` `EmptyState({text, action})`, `shell/sidebar.tsx` `ContextSidebar`.
- `src/app/_components/shell/nav.ts:16,23,31` -- add the My images tab and a client keep-param list. `shell/top-bar.tsx:40-44` -- pass `keep` for client search too.
- `messages/en.json` -- `nav.myImages`, `myImages.*` (title, empty, findLink), `client.filter.*` (onlyMine, price, free, paid, dateTaken, from, to, ownCount "{n} of your images", chips).
- Tests: `tests/e2e/shell.spec.ts:83` (nav list), `tests/e2e/role-separation.spec.ts:95-98` (`clientUrls` needs `/my-images`), `tests/e2e/a11y.spec.ts:161-168`, `tests/e2e/find-images.spec.ts`, `tests/e2e/client-access.spec.ts` (`TITLES` map). Seed: `src/db/seed/fixture.ts:72-90`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/access/client-filters.ts`, `client-images.ts`, `index.ts` -- search, filters, own count, and the new signature. Update the module call sites.
- [x] `src/modules/access/access.test.ts` -- the matrix rows: alt text matches, place name does not, multiple terms with mixed case, hidden rows never match, own-only = 6 for Fjordkaffe, price, date range, own count, and the total equals the item count.
- [x] `src/app/_components/wall/active-filters.tsx` (moved), `library/image-wall.tsx` -- a shared chips component.
- [x] `src/app/(client)/client-browse.tsx`, `client-filters.tsx`, `find-images/page.tsx`, `find-images/client-wall.tsx`, `my-images/page.tsx` -- the pages.
- [x] `src/app/_components/shell/nav.ts`, `top-bar.tsx`, `messages/en.json` -- the tab, the search keep-params, and the strings.
- [x] `tests/e2e/my-images.spec.ts` (new), `find-images.spec.ts`, `shell.spec.ts`, `role-separation.spec.ts`, `a11y.spec.ts` -- the browser flows: My images list and empty state, header search, filter + chip removal, Clear filters, nav, S6/discovery, and axe on My images and filtered Find images.

**Acceptance Criteria:**
- Given Jonas, when he opens My images from the nav, then exactly his client's own images show, each with the tick and "Yours to download", and the sidebar notes the count.
- Given any client list or count, when it is built, then it is derived from `visibleTo` in the access module only.

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass.

## Implementation Notes

- `listClientImages(actor, { page, q?, filters? })` and `countOwnImages(actor)` in `access/client-images.ts`; `parseClientQuery`, `ClientFilters`, `ClientQuery`, `NO_CLIENT_FILTERS`, `CLIENT_PRICE_TIERS` in `access/client-filters.ts`. `clientFilterCondition` stays inside access (it takes a client id). "Only my images" is `own=1` in the URL.
- My images ignores an `own` param and never writes one. `?image=` of a visible image that is not own gives 404 on My images.
- Own-count note follows the prototype rather than "{n} of your images": "{n} images are yours to download." (zero: "You have no images of your own yet."). "Only my images" is a checkbox chip like the other filters (the prototype used a switch).
- `ActiveFilters` moved to `_components/wall/active-filters.tsx`; its labels moved from `library.filter.active/remove` to `wall.activeFilters/removeFilter` (same text). `formatDay` moved to `_components/wall/format-day.ts`.
- `my-images.spec.ts` runs in the "seeded library" Playwright project, so Fjordkaffe owns exactly six images there. The no-own-images case is proven at module level (factory client: own count 0, own list empty), since the e2e container has no DB factory.
- `src/app/(client)/client-browse.test.ts` renders the real `ClientBrowse` for `/my-images` with `@/modules/access` lists mocked to empty (real `parseClientQuery`, real messages): no params → the My images empty text and a Find images link, no Clear filters; `?price=paid` → the no-match text and Clear filters to `/my-images`.
- Verification after the review patches (orchestrator): tsc and lint clean; unit 58 files / 837 tests passed; e2e 191/191 passed.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | EC, BH | The ClientBrowse comment says an image the page does not list gives 404, but `?image=` is checked only for visibility (and own on My images), not against search and filters | low | `client-browse.tsx`: `getClientImage` plus the `mine && !selected.own` check. Opening the panel for a visible image is harmless, and app links drop `image` whenever the filters change. Only the comment is wrong | patch (reword the comment) |
| 2 | EC | A selected image plus filters that match nothing drops the panel with no 404 | low | Only a hand-made URL reaches it (filter changes drop `image`), and the fix adds a branch | rejected |
| 3 | EC | Editing one segment of a set date clears the filter mid-edit | medium | The incomplete input reports `""`, and `setDay` then deletes the key and replaces the URL. The fix is a one-line `validity.badInput` guard. The staff sidebar has the same flaw (pre-existing) | patch (client); defer (staff) |
| 4 | BH | Search on My images cannot be reached from the UI; the page comment says "with search" | low | The spec says the header search always goes to Find images (frozen Always). The behaviour is intended and only the comment misleads | patch (reword the comment) |
| 5 | BH | "from" after "to" gives no match with no hint | low | The picker's `min`/`max` prevent it, so only a typed URL reaches it, and the chips let the contact remove either date. The fix adds a branch | rejected |
| 6 | BH | The own-count assertion in `client-browse.test.ts` also matches the empty-state text | low | `messages.myImages.empty` starts with the same sentence. A direct test correction | patch |
| 7 | BH | A misleading comment in the "Price on My images" e2e test | low | The not-own 404 is tested in the next test. Direct correction | patch |
| 8 | BH | Parsing, the date guard and the date SQL rule are duplicated between the access and images modules | low | The two date rules could drift, but sharing them needs new public exports from images, a refactor beyond a direct fix, and devs rarely touch it | rejected |
| 9 | BH | An extra `countOwnImages` query on My images | low | One indexed count per request; negligible | rejected |
| 10 | BH | With nothing to filter, the sidebar shows only the own-count note under "Filters" | low | UX-DR-8 places the own-count note in that sidebar; showing the note alone is intended | rejected |
| 11 | BH | Decisions are recorded in code, not in `decisions.md`; the spec and sprint status are left out of the diff | false | The decision is in the spec's frozen block. Process files and `decisions.md` are written at `/wrap-up` (D-013), and the review diff left `_bmad-output` out on purpose | rejected |
| 12 | BH | No a11y scan of the client Filters drawer at narrow width or of the My images no-match state | low | The drawer is the shared `ContextSidebar`, already scanned on staff pages. Adding setups is beyond a direct fix | rejected |
| 13 | BH | The `client-access.spec.ts` My images check is a raw substring match | low | A collision would make the test fail loudly for non-own rows; for own rows a false pass needs one seeded title to contain another. Tests pass; low value | rejected |
| 14 | VG | The My images chip href is never asserted | low | `client-browse.test.ts` checks only the aria-label. A one-line assertion | patch |
| 15 | VG | My images ignoring `own=1` is untested | low | No test loads `/my-images` with `own`. A small test case in a file already being patched | patch |
