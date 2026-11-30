---
title: "Story 4.3: Staff open an image's full page"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '45e62ee7d10575481b830404e10cd7e781c4ad05'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Staff can only see an image in the 400 px Library Details panel. There is no page with a larger image and no address to share with a colleague (FR-30 staff part, FR-17, UX-DR-18, UX-DR-25).

**Approach:** Add a staff image page at `/library/<imageId>` that renders the existing `DetailsPanel` in a page variant: an `h1` title, the preview (≤ 800 px) instead of the thumbnail, and a "Back to Library" link. The panel gets an "Open full image page" icon link in its header. Both pages load the image through one shared loader.

## Boundaries & Constraints

**Always:**
- The page calls `requireStaff()` first. A malformed or unknown id → the Not found page. A contact → 403 with no data (S6), which the role-separation test proves through route discovery.
- The page reuses `DetailsPanel` and its view / edit / unsaved / pending states, Archive/Restore, Publish and the unsaved-changes guard. No second copy of the sections.
- The title comes from `getLibraryImage` (already `displayTitle()`), so a blank title reads "Untitled image" on the page, as on the wall.
- The image `alt` is the alt text, else the display title. Never empty.
- The icon link is a Designsystemet tertiary icon button (`asChild` around `NextLink`) named "Open full image page". It is shown in view and edit mode; while there are unsaved changes the existing guard opens the Unsaved-changes dialog.
- The page variant has no "Open full image page" link and no context sidebar (the top-bar toggle stays hidden).
- Every mutation on the page refreshes the page: the actions revalidate `/library` with the `layout` scope, so nested image pages are covered.
- Decision (user, 2026-11-30): staff views keep "None" for an empty description, alt text, keywords and date taken, so missing metadata stays visible. "Empty fields are left out" applies to client views (Story 4.5); for staff it means no empty sections (Place and How the metadata was made stay hidden when empty, as now).
- Decision (user, 2026-11-30, review finding 1): "Back to Library" keeps the staff member's place. The panel's open link carries the Library's search, filters and page; the page rebuilds the Back address from them with `libraryHref` (never a raw URL) and selects the image. With none of those params (a shared address), Back goes to plain `/library`.
- All strings go in `messages/en.json`. WCAG 2.1 AA, usable at 360 px.

**Never:**
- No new module functions, no migration and no new Route Handler. The larger image uses the existing preview route.
- No previous/next navigation between images on the page, and no client image page (Story 4.5).
- No changes to `getLibraryImage`, `visibleTo` or the client pages.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Open from panel | Ida selects an image and chooses the icon | `/library/<uuid>` with h1 title, preview image, the same sections and actions | N/A |
| Direct address | staff open a shared `/library/<uuid>` | same page; the reload keeps it | N/A |
| Bad or unknown id | `/library/abc` or an unused uuid | Not found page | `notFound()` |
| Contact | Jonas requests `/library/<uuid>` | 403 "No access", no image data | `requireStaff` → `forbidden()` |
| Untitled | image with blank title | h1 and unsaved dialog read "Untitled image" | N/A |
| Edit and save | change a field, Save changes | "Changes saved", the page shows the new value | errors as in the panel |
| Leave with changes | unsaved change, click "Back to Library" | Unsaved-changes dialog; Discard goes to `/library` | N/A |
| Archive on page | more-actions → Archive | Archived tag on the page, status line "Image archived" | Conflict → refresh |
| Still uploading | no width/height yet | no image shown, sections still shown | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(staff)/library/page.tsx:84-96` -- the loads the panel needs (`getLibraryImage`, `getDraftFields`, `latestSuccessfulRun`, `listActiveClients`, `activeLicenceCount`, `currentLicenceType` → `paidPrice`). Move them into the new loader and call it here.
- `src/app/(staff)/library/load-image.ts` (new) -- `loadImageDetails(actor, id)` → `{ image, fields, latestRun, activeClients, activeLicences, paidPrice } | null`. Pattern: `src/app/(staff)/clients/load-client.ts`.
- `src/app/(staff)/library/[imageId]/page.tsx` (new) -- `requireStaff()` → `z.uuid()` → loader → `notFound()` on null; `PageMain` with a back link and `<DetailsPanel variant="page">`; `generateMetadata` title = the display title.
- `src/app/(staff)/library/details-panel.tsx` -- add `variant?: "panel" | "page"`: `h1` vs `h2`, `/preview` vs `/thumbnail`, the open link only in `panel`. `alt={image.altText ?? image.title}`. The header actions area (`panel-actions`, `data-actions`) now holds the link always and the menu in view mode only. `leavingHref` already guards the link and the back link.
- `src/app/(staff)/library/actions.ts:51,66,80,93` -- `revalidatePath("/library", "layout")`.
- `src/app/_components/shell/icons.tsx` -- add an `OpenIcon` (expand/arrow-out), same shape as `MoreIcon`.
- `src/app/globals.css` -- a page modifier (e.g. `.details-panel[data-variant="page"]`): full width up to ~960 px, larger loupe. Check the existing `.details-panel` and `.panel-loupe` rules.
- `messages/en.json` -- `library.panel.openFullPage`, `library.imagePage.back` (and any page title key).
- `tests/e2e/role-separation.spec.ts:10,66-90` -- add `/library/[imageId]` to `KNOWN_STAFF_PAGES`, and set `segments.imageId` to the id of `emilImage` (Nordlys-visible, so the Ida control shows real data). The staff-200 control would fail with a client id, so the segment must be `[imageId]`, not `[id]`.
- `tests/e2e/a11y.spec.ts:136-165` -- add an "Image page" entry (h1 = the image title) using an image id from the sample library.
- `tests/e2e/library.spec.ts` -- the Ida flows (creates its own images; never matrix rows).

## Tasks & Acceptance

**Execution:**
- [x] `src/app/(staff)/library/load-image.ts`, `page.tsx` -- shared loader; Library page uses it unchanged in behaviour.
- [x] `src/app/(staff)/library/[imageId]/page.tsx` -- the image page.
- [x] `src/app/(staff)/library/details-panel.tsx`, `icons.tsx`, `globals.css`, `messages/en.json` -- variant, open link, alt, layout.
- [x] `src/app/(staff)/library/actions.ts` -- layout-scoped revalidation.
- [x] `tests/e2e/library.spec.ts` -- Ida opens the page from the panel (URL is `/library/<uuid>`, h1, preview `src`, the four section headings); reloads it; edits a field and saves; clears the title and sees "Untitled image"; leaves with a change and gets the dialog; archives and restores; `/library/<random uuid>` → Not found.
- [x] `tests/e2e/role-separation.spec.ts`, `tests/e2e/a11y.spec.ts` -- S6 via discovery with an image id; axe scan of the page.

**Acceptance Criteria:**
- Given an image in the Library Details panel, when staff choose "Open full image page", then the page opens at `/library/<uuid>` with the larger image, the same sections and the same view / edit / unsaved states.
- Given an image with no title, when it appears on the page or on the wall, then it reads "Untitled image".
- Given a contact, when they request `/library/<uuid>`, then they get 403 and none of the image's data.

## Implementation Notes

- `load-image.ts` also exports `loadPaidPrice()`, because the Library wall needs the price when no image is selected.
- `alt` uses `image.altText || image.title` (not `??`), so an empty-string alt text never gives an empty `alt`.
- In the page variant the header has no actions in edit mode (no open link, and the menu is view-only).
- `generateMetadata` sets the tab title to the display title. It calls `requireStaff()` first and reads the image a second time.
- The e2e helper `uploadImage` gained an optional `buffer` parameter (a PNG with a camera make, so Camera details shows).
- Matrix audit (orchestrator): the "Still uploading" row had no test. A new `src/app/(staff)/library/details-panel.test.ts` renders both variants (with `next/navigation` and the actions mocked). It checks the h1/h2, the preview/thumbnail `src`, the open link only in the panel, the alt fallback (null and "" → "Untitled image"), and that no `<img>` but all sections show while uploading. 4/4 passed.
- Verification (implementation subagent): tsc and lint clean; unit 55 files / 813 tests; e2e 180/180 after one locator fix (`exact: true` on "Metadata"). After the new render test: tsc and lint clean, the new file passed 4/4. The full suites were not rerun after it.
- The 360 px layout was checked in the CSS only, not in a browser.
- Review pass 1 patches applied by the implementation subagent: Back keeps the place (`imagePageHref` and `libraryPageParam` in `library-href.ts`, an `openHref` prop on `DetailsPanel`, the Back address rebuilt with `libraryHref`); `revalidatePath("/library", "layout")` asserted in `actions.test.ts`; the comment moved; `altText?.trim()`; the page preview is no longer stretched. Because Library tiles always carry `page`, the open link from the wall always has `page=…`.
- Verification after the patches (orchestrator): tsc and lint clean; unit 56 files / 820 tests passed; e2e 180/180 passed.

## Spec Change Log

- 2026-11-30, review pass 1, finding 1 (intent_gap): Back to Library lost the search, filters, page and selection. The user decided Back keeps the place (recorded in the frozen block). By the user's choice the code was not reverted and re-derived; the change is applied on top of the reviewed code. Known-bad state avoided: Back always opening a fresh `/library`. KEEP: everything else in the pass-1 implementation (shared loader, `variant` prop, layout-scoped revalidation, the tests).

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG: no gaps found).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | BH, EC | "Back to Library" drops the search, filters, page and selected image | medium | `[imageId]/page.tsx` links to bare `/library`; the open link carries no Library query. Staff who search, open the page and go back lose their place. The spec does not say where Back goes | intent_gap (asked the user) |
| 2 | BH | No test asserts the `"layout"` revalidation scope | low | `actions.test.ts:25` mocks `revalidatePath` but never checks its arguments; the fix is one assertion per action | patch |
| 3 | BH | Changes outside `library/actions.ts` (upload, generation, licences) leave the image page stale | false | Every staff page calls `requireStaff()` (cookies), so it renders dynamically per request; there is no route cache to go stale. `/library` was in the same position before this change | rejected |
| 4 | BH | S6 is tested with Jonas, not Emil who licenses the image | false | `requireStaff()` refuses on role alone (`guards.ts:16`) before any image read, so the image's licence holder takes the same path as Jonas | rejected |
| 5 | BH | No test of the page variant in edit mode (no header actions) | low | The e2e flow edits on the page; only the absence of the header actions is untested. Cosmetic, and a static render cannot enter edit mode | rejected |
| 6 | BH | `generateMetadata` reads the image again | low | Two extra indexed reads per page view; negligible. The fix (`cache()`) adds structure | rejected |
| 7 | BH | The tab title has no app name | low | The root layout title is the app name and no other page sets one. The spec asked for the display title; a template would change every page | rejected |
| 8 | BH | The icon-only open link has no visible label or tooltip | low | Same pattern as the 4.2 more-actions button (`aria-label`, UX-DR labels list); consistent with the design system use in the app | rejected |
| 9 | BH | The preview loads at normal priority | maybe-false | Would need an LCP measurement; at worst low | rejected |
| 10 | BH | 360 px was not checked in a browser | maybe-false | The header grid uses `minmax(0, 1fr) auto`, titles wrap with `overflow-wrap: anywhere`, the page is `max-width: 960px` with no fixed widths. A browser check would settle it; at worst low | rejected |
| 11 | BH | The `generateMetadata` comment depends on `getLibraryImage` applying `displayTitle()` | false | That is the documented contract of `getLibraryImage` (`library.ts:126`), and the e2e test checks "Untitled image" on the page | rejected |
| 12 | BH | The new e2e test covers too much in one test | low | Style; the existing library flows are written the same way | rejected |
| 13 | BH | The revalidation comment in `actions.ts` sits above `imageInput`, not the calls | low | Direct correction: move the comment | patch |
| 14 | BH | Traceability files and the Code Map's `??` | false | The spec and sprint status go into the docs commit at `/wrap-up`; the `||` choice is recorded in Implementation Notes. Editing the frozen intent or this spec is not a code fix | rejected |
| 15 | EC | Browser Back with unsaved edits leaves without the dialog | low | The guard has no `popstate` handler since Story 3.4 (`details-panel.tsx` dirty effect); pre-existing for the panel too | defer |
| 16 | EC | A whitespace-only alt text gives a blank `alt` | low | `alt={image.altText \|\| image.title}` keeps "  "; direct fix with `.trim()` | patch |
| 17 | EC | A preview narrower than the page panel is scaled up and looks blurry | low | `.panel-loupe img { width: 100% }` is inherited by the page variant; a 400 px preview stretches to ~930 px. Direct CSS fix | patch |

## Design Notes

Reusing `DetailsPanel` keeps one implementation of edit, save, conflict and leave-guard logic. The variant changes only the heading level, the image source, the open link and the layout. Splitting the panel into reusable sections would be cleaner in theory, but it is a refactor of a 550-line component for a ~1 h story.

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass, including role-separation with the new page.
