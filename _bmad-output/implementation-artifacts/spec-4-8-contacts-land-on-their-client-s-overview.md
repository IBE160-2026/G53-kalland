---
title: "Story 4.8: Contacts land on their client's overview"
type: 'feature'
created: '2026-12-05'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '8608b1aa5f18e1e3d2c60c039fcb878d307f70f4'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** D-095 removed `/overview` and contacts land on My images (FR-38a fallback). FR-38a (UX-DR-38) wants a start page that shows the client's own images, its licences and what is new since the contact last looked.

**Approach:** Bring back `/overview` as the contact landing page (login, setup link, wordmark, `/`) with its tab. It has three sections: New for {client}, Your images and Licences. Selecting an image in any of them opens the client Details panel in place. Revert the D-095 test and `docs/accessibility.md` changes.

## Boundaries & Constraints

**Always:**
- Header (mockup `more-screens.html` Overview): h1 "Welcome back, {first name}" (or "Welcome, {first name}" with no earlier login). Sub-line "{client}. Your last login was {d MMM yyyy}." (no date part on a first login). Links: My images (secondary button) and Find images (primary). No Context sidebar.
- **New:** visible images whose "visible since" (the latest of `publishedAt`, `visibleToAllSince` and this client's `image_clients.addedAt`) is on or after `since`, where `since` = the earlier of the previous login (`credentials.previousLoginAt`) and now − 30 days (just now − 30 days with no earlier login). Newest "visible since" first, up to 24 tiles, with the count line "{n} images made available to you since your last login" or "… in the last 30 days", whichever period applies.
- **Your images:** the newest 12 own images, with the count and "See all in My images".
- **Licences:** the newest 5 of the client's licences (title, date, contact or "the agency", price), the count and "See all licences" (`/licence-history`). A title is a selectable toggle only while access says the image is visible, otherwise plain text (as on the Licences tab).
- Each section's one-line empty state; the links always stay. Recent activity (FR-38b) is not shown (6.5 is cut).
- Selecting = `?image=<id>`. Tiles reuse `WallTile` (toggle, `aria-pressed`; the selected image's href clears `image`). Above 1240 px the `ClientDetailsPanel` sits beside the sections; at ≤ 1240 px it goes below the page and is scrolled into view. An image that is not visible, or a bad id → 404.
- Every image read goes through the access module (`visibleTo`). Time comes in as a `now: Date` argument so tests control the clock.
- Strings in `messages/en.json`; WCAG 2.1 AA; no horizontal scroll at 360 px.

**Never:** No migration. No change to My images, Find images, the Wall's inline behaviour, staff pages or access rules. No activity section, no "new" filter on Find images, no thumbnails in licence rows.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Long absence | previous login 40 d ago; image visible 35 d ago | in New | N/A |
| Short absence | previous login 5 d ago; images visible 20 d and 35 d ago | 20 d in, 35 d out | N/A |
| First login | previousLoginAt null | window = 30 days, "Welcome," | N/A |
| Restricted later listed | published 60 d ago, client added 3 d ago | in New (addedAt counts) | N/A |
| Other client's image | restricted to another client, published today | never in any section | N/A |
| New contact, nothing | no own images, no licences, nothing new | three empty states, links stay | N/A |
| Select twice | tile clicked, then again | panel opens, then closes; URL without `image` | invisible/bad id → 404 |

</frozen-after-approval>

## Code Map

- Revert of `8f39097` (D-095) is the guide: `git show 8f39097`. Restore the `overview` tab first in `src/app/_components/shell/nav.ts` (Tab type, `tabs.client`, `landingPath.client`), `src/modules/auth/actor.ts` `landingPathFor`, `messages/en.json` (`nav.overview`, new `overview.*`), and flip `/my-images` back to `/overview` in the tests that commit touched: `actions.test.ts`, `auth.test.ts`, `guards.test.ts`, `return-to.test.ts`, `setup-links.test.ts`, e2e `helpers.ts`, `auth.spec.ts` (drop "old Overview is Not found"), `clients.spec.ts`, `licence-history.spec.ts`, `role-separation.spec.ts`, `shell.spec.ts`, `a11y.spec.ts`, `walls.spec.ts`. Also `grep -rn 'my-images\$/' tests src` for later landings (e.g. `my-images.spec.ts`, `client-access.spec.ts`, `access-rules.spec.ts`).
- `src/modules/access/client-images.ts` -- add `listNewClientImages(actor, since: Date, limit)` → `{ items: ClientImage[]; total }`, built with `visibleTo` + `selectClientRows` + `toClientImage`; "visible since" SQL as a helper in `visibility.ts` (`greatest(...)`, with a subquery on `image_clients` for this client; `greatest` ignores nulls). Export it from `index.ts`, add it to CONTACT_ONLY in `src/modules/role-assertions.test.ts`.
- Your images: reuse `listClientImages(actor, { page: 1, filters: { ...NO_CLIENT_FILTERS, own: true } })` and slice the items to 12.
- `src/modules/auth/sessions.ts` + `index.ts` -- `getPreviousLoginAt(userId): Promise<Date | null>`; EXEMPT in `role-assertions.test.ts` ("the caller's own login time, read with the guard's actor.userId").
- `src/app/(client)/overview/` (new): `page.tsx` (`requireContact()` first, zod on `image`), `overview-since.ts` (pure `overviewSince(previous, now)` + unit test), a small client component that scrolls the panel into view when `useInlineDetails()` is true (`src/app/_components/use-inline-details.ts`).
- Reuse from `client-browse.tsx`: the `priceLabel` and `panelLicence` logic (export or move into a shared file; no copy), `ClientDetailsPanel`, `altFor`, `getShowCaptions` for `data-captions`, `listCart` for the in-cart labels.
- Licences: `listClientLicences` + `visibleImageIds` as in `licence-history/page.tsx`; `formatPrice`, the date format as there.
- `src/app/globals.css` -- `.overview` grid like `.library` (`data-panel="open"` → second column `var(--panel-width)`; ≤ 1240 px one column, panel last). Section heads as in the mockup's `.ov-head`.
- `docs/accessibility.md` -- Overview back in the Client scan row and as UJ-3's first step, and drop the "removed in 7.3" note.

## Tasks & Acceptance

**Execution:**
- [x] nav, landing, strings, test reverts -- landing and tab back on Overview.
- [x] `src/modules/auth/sessions.ts`, `index.ts`, `auth.test.ts` -- `getPreviousLoginAt`.
- [x] `src/modules/access/visibility.ts`, `client-images.ts`, `index.ts`, `access.test.ts` (or a new `overview-access.test.ts`), `role-assertions.test.ts` -- `listNewClientImages` with the matrix's clock cases (set `publishedAt`, `visibleToAllSince`, `addedAt` directly), the other-client case.
- [x] `src/app/(client)/overview/*`, `client-browse.tsx` (shared panel helpers), `globals.css` -- the page.
- [x] e2e `tests/e2e/overview.spec.ts` -- Jonas sees three sections and the links; select/deselect at 1280 px and at 1024 px (panel below, in view); a factory contact sees three empty states; axe for Overview and Overview with the panel open in `a11y.spec.ts`; 360 px no horizontal scroll.
- [x] `docs/accessibility.md`.

**Acceptance Criteria:**
- Given a contact logs in or sets a password, when they land, then the URL is `/overview` and the Overview tab is current.
- Given the full test run, when it finishes, then unit and all Playwright projects pass.

## Design Notes

`previousLoginAt` is the login before the current one, because `startSession` moves `lastLoginAt` into it at every login. So it is the "last login" the contact sees.

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all pass.

## Implementation Notes

- e2e "a factory contact sees three empty states": in an e2e run every seeded public image was published when the database was seeded, so New is never empty for a new client. The e2e test checks the Your images and Licences empty states and that every link stays; the "nothing new" window is proven in `overview-access.test.ts` with a controlled clock.
- `priceLabel` became part of a shared `clientTile()` in `src/app/(client)/client-panel.ts` (with `panelLicence`), and the tile markup became `ClientWallTile` in `client-wall.tsx`, so the walls and the Overview share both.
- At ≤ 1240 px the Overview panel also gets "Close details" (as the walls' inline details), since it sits below the page.
- `formatOsloShortDate` added to `src/modules/shared/time.ts` for "Your last login was 16 Nov 2026".

- Implemented by a subagent; verified in the main session against the diff. Matrix audit: "New contact, nothing" had no test for an empty New result, so the main session added one to `overview-access.test.ts`. Its first version was wrong: a public test image is visible to every client, so the window was narrowed to 2 days. The New empty line on the real page stays untested (see above).
- Licences: the page reads every licence of the client (`listClientLicences` has no limit) to count them and show five. A count line for Licences ("{n} licences for {client}") was added. New has no "See them in Find images" link, because there is no "new" filter.
- Tests ran as compose project `crm-dam-test-48`, because another session was using `crm-dam-test`. Subagent: tsc and lint clean; unit 1126 passed; e2e 262 passed in all three projects. Main session after the added test: unit 78 files passed.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-05): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | BH | README still says contacts land on My images (lines 21, 54, 60, seed table, ranked list rank 4) | medium | `README.md:21,54,231` read; CLAUDE.md requires the README to be current | patch |
| 2 | VG | Space on the Overview licence-title toggle is never tested | medium | Pre-verified: only `walls.spec.ts:106` presses Space, on `WallTile` | patch (e2e Space step) |
| 3 | VG | `ToggleLink`'s Space handler copies `WallTile`'s | low | `toggle-link.tsx` and `wall.tsx:84-89` are the same 4 lines; direct correction | patch (one shared handler) |
| 4 | BH | Returning-user wording ("Welcome back", "Your last login was …") is never asserted exactly | medium | Every e2e check uses `Welcome( back)?` and an optional date; a factory contact logging in twice can pin it | patch (e2e) |
| 5 | BH | `docs/accessibility.md` lost the note that the manual passes predate the Overview | low | The 2026-12-01 manual rows were run on the old empty placeholder; deleting the note is a direct correction to undo | patch (note: manual passes predate the new Overview) |
| 6 | BH | `visibleImageIds` and `panelLicence` wait for `listNewClientImages` though they don't depend on it | low | `page.tsx` awaits the three in sequence; direct correction | patch (`Promise.all`) |
| 7 | BH | Stale `nav.ts` comment re-added; `NEW_WINDOW_MS` exported with no outside use | low | The comment came back with the revert of `8f39097` but no longer applies; the test recomputes 30 days itself | patch |
| 8 | EC, BH, VG | The New empty state and the since-login/30-day wording are not tested on the real page | medium | Pre-verified (VG): every seeded image counts as new in an e2e run; helper and query are unit-tested | defer |
| 9 | VG, BH | A licence row whose image is no longer visible (plain-text title) is not tested on the page | low | Can only happen after a revoke (5.7, backlog); `visibleImageIds` is tested at module level | defer (with 5.7) |
| 10 | EC, BH | An old image the agency licenses to the client never appears in New | low | Real, but the frozen intent and AD-6 define "visible since" as exactly three dates; adding the licence date edits the spec | rejected (raised with the user) |
| 11 | EC | An archived licensed image with `publishedAt` in the window shows as new | low | It is visible and the client's own (A12); needs publish then archive within the window; rare | rejected |
| 12 | EC | Count and rows read outside one transaction | low | Same pattern as `listClientImages`; a mismatch needs a publish between two reads; fix adds a transaction | rejected |
| 13 | EC, BH | A name with leading whitespace gives "Welcome, " | false | Names are trimmed on write: `users.ts:33`, `contact-actions.ts:42` | rejected |
| 14 | EC, BH | The panel scrolls into view when the window is resized across 1240 px | low | Real; but `useInlineDetails` starts false, so depending on `imageId` alone would lose the scroll on selection, and a fix needs a ref and extra logic | rejected |
| 15 | BH | No D-entry reverses D-095; `epics.md` FR-38a status | low | Process files: D-095's consequences already foresee this; a D-entry is written at `/wrap-up` in the main folder, not in the code diff | rejected for code (wrap-up) |
| 16 | BH | Licences reads every licence and Your images a full page to show 5 and 12 | low | Negligible at v1 scale; a fix adds a new module function | rejected |
| 17 | BH | "Your newest images" is ordered by upload time, not by when it became the client's | false | `listClientImages` orders by `createdAt` like My images ("newest first" across the app, epic context) | rejected |
| 18 | BH | `getPreviousLoginAt` takes a bare `userId` | low | Same exemption pattern as `getShowCaptions`; checked by `role-assertions.test.ts` | rejected |

Patches 1–7 applied by the implementation subagent: README landing and FR-38a built; Space step on a licence title; one shared `pressOnSpace` (`src/app/_components/link-button-keys.ts`) for `WallTile` and `ToggleLink`; exact returning-user wording in a new e2e test; accessibility note on the manual passes; one `Promise.all` in the page; nav comment restored and `NEW_WINDOW_MS` module-local. Afterwards in the main session: tsc and lint clean; unit 78 files / 1127 tests passed. e2e: first run 248 passed and 14 did not run (the failing test was not captured); the two runs after it passed 257/257.
