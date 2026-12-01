---
title: "Story 7.1: Accessibility pass and error messages"
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '1ef1a20a6da6ae8faa3319e186b97efbb02610cf'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Most pages are scanned and most errors are worded right, but the proof has gaps. The axe list misses the Clients pages and a valid Set password page. Upload previews can have empty alt text. No page has an error boundary, so a failed render has no alert and no "Try again". The e2e tests check the fixed messages against copied strings, not `messages/en.json`. Nothing records a keyboard pass (NFR-5a, NFR-7, SC-11, UX-DR-48/50/51/52).

**Approach:** Close each gap where it is. Extend `SCAN_LIST`, route every image's alt through `altFor()`, add one shared error alert used by `error.tsx` boundaries and `global-error.tsx` and log server render errors, pin the NFR-7 texts in a unit test and assert them in e2e through en.json, add the missing edge-case and reduced-motion tests, and add `docs/accessibility.md` for the keyboard pass.

## Boundaries & Constraints

**Always:**
- Axe filter unchanged: tags wcag2a/2aa/21a/21aa, fail on serious or critical. Entries are added to `SCAN_LIST`, never in a second list.
- Every `<Image>` gets a non-empty alt: `altFor()` where an image record exists; the upload file row uses the file name.
- Error alert: Designsystemet `Alert` (danger) at the top of `main`, heading "This page could not be loaded", text `errors.unexpected`, and a "Try again" button that retries the render. All strings in `messages/en.json`. The error's details are never shown; render errors are logged with pino in `onRequestError` using the route pattern (`/setup/[token]`), never the real URL.
- e2e assertions of the fixed messages read the text from en.json through one helper, filling the `{placeholders}`.

**Never:**
- No new features, no change to access rules, no restyle beyond what a found violation requires.
- No test-only routes or throw switches in app code to trigger the error boundary.
- No changes to `docs/process/`.

**Decisions (2026-12-01):**
- Message 7 ("locked") is cut with Story 3.13: the other nine are tested; `errors.locked` stays unchanged; 7.3 lists it in the README cut line.
- The manual keyboard pass happens in this story: Marthe walks the list in `docs/accessibility.md` before the PR, and findings are fixed on this branch.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Published without alt text | title "Fjord", alt null | alt="Fjord"; no title → "Untitled image" | N/A |
| Render throws on a staff/client page | server component error | Shell stays; alert at top of main with "Try again" | logged with route pattern |
| Root layout throws | global error | Standalone page with the same alert | logged |
| PNG renamed to .jpg | real PNG bytes | Stored as PNG, no error | N/A |
| Text renamed to .jpg / damaged / > 50 MB | upload | `upload.rejected.*` message | no crash |
| Reduced motion | `prefers-reduced-motion: reduce`, dialog opened | no running animation longer than 1 ms | N/A |

</frozen-after-approval>

## Code Map

- `tests/e2e/a11y.spec.ts:166` -- `SCAN_LIST` + loop; setup helpers L8-162. Add: Clients list, client card, new client, edit client, new contact, edit contact, Set password with a valid link, `/login?reason=expired`, staff 404 (`/library/<unknown uuid>`).
- `tests/e2e/clients.spec.ts:221,256,276` -- `expectNoBlockingAxeViolations` copy; reuse its setup-link creation for the Set password entry, then remove the duplicated helper and its calls (moved into SCAN_LIST).
- `tests/e2e/helpers.ts:12` -- `loginAs`; `fixtureUsers` from `src/db/seed/fixture.ts`.
- `src/modules/images/display.ts:5,12` -- `displayTitle`, `altFor`; reuse, do not change.
- `src/app/(staff)/upload/upload-details.tsx:135` (`altText ?? ""`), `file-row.tsx:34` (`""`), `duplicate-alert.tsx:62` (`""`), `library/details-panel.tsx:403` (inline chain), `library/image-wall.tsx:39` -- alt fixes.
- `src/app/(staff)/layout.tsx`, `(client)/layout.tsx`, `_components/shell/shell.tsx:23` -- `error.tsx` in each group renders inside `<main id="main">`; root `src/app/error.tsx` covers Login/Set password; add `src/app/global-error.tsx`.
- `src/instrumentation.ts` (+ `instrumentation.test.ts`) -- add `onRequestError` logging via `src/modules/shared/log.ts`.
- `src/modules/shared/errors.ts` -- `UNEXPECTED_KEY`; reuse.
- `messages/en.json:12-14,273-281,440-441,599-608` -- the NFR-7 keys. PRD table: `_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/prd.md:394-405`.
- Hard-coded message assertions to switch to en.json: `tests/e2e/auth.spec.ts:5-6`, `clients.spec.ts:287`, `upload.spec.ts:12,103,110,124`, `library.spec.ts:243`, `checkout.spec.ts:91,112`.
- `src/modules/media/sniff.ts`, `media.test.ts:48` -- renamed-file test site.
- `src/app/globals.css:1659` -- global reduced-motion rule (exists).

## Tasks & Acceptance

**Execution:**
- [x] `src/app/_components/page-error.tsx` + `src/app/error.tsx`, `(staff)/error.tsx`, `(client)/error.tsx`, `global-error.tsx` -- shared alert with "Try again" (use the Next 16 retry API documented in `node_modules/next/dist/docs`); `global-error` imports en.json directly since no provider is mounted.
- [x] `src/app/_components/page-error.test.ts` -- render with `react-dom/server` + `NextIntlClientProvider` (createElement, `.test.ts`); assert alert role, heading, text and the button.
- [x] `src/instrumentation.ts` + test -- `onRequestError` logs message, digest, `routePath`, `routeType`; never `request.path`.
- [x] `messages/en.json` -- `pageError.title`, `pageError.retry`.
- [x] Alt fixes in the five files above; unit-test any new alt logic.
- [x] `src/messages.test.ts` -- the nine PRD texts (all but "locked") verbatim against en.json.
- [x] `tests/e2e/messages.ts` -- `message(key, values)` helper; switch the listed assertions to it.
- [x] `src/modules/media/media.test.ts` -- real PNG bytes named `.jpg` are accepted as PNG.
- [x] `tests/e2e/a11y.spec.ts` -- new SCAN_LIST entries; a reduced-motion test (emulate `reduce`, open the publish dialog, assert `document.getAnimations()` all ≤ 1 ms); remove the copy in `clients.spec.ts`.
- [x] `docs/accessibility.md` -- scope, axe list summary, keyboard walk list, results table (date, pages, findings, fixes).
- [x] `README.md` -- NFR-5a known exception; link to `docs/accessibility.md`; update the test count.

**Acceptance Criteria:**
- Given the test profile, when the README test command runs, then unit and e2e pass and every SCAN_LIST entry, the new ones included, has no serious or critical violation.
- Given en.json, when the message unit test runs, then each tested NFR-7 text matches the PRD word for word, and each has at least one e2e assertion on a real route that reads it from en.json.
- Given any `<Image>` in `src/app`, when it renders, then its alt is non-empty.

## Verification

**Commands:**
- `npx tsc --noEmit && npx eslint .` -- expected: clean.
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all pass.
- `grep -rn 'alt=""' src/app` -- expected: no hits.

**Manual checks:**
- Marthe's keyboard pass recorded in `docs/accessibility.md`; every finding fixed or listed as open.

## Implementation Notes

- Alt in client components: the four staff files are client components, and importing `altFor` from `@/modules/images` pulls server code into the client bundle (the build fails), while a deep import is refused by the role-assertions test. So the images module works the alt out with `altFor()` and hands it over: `LibraryItem.alt` (wall, and `LibraryImage` for both Details panels) and `ExistingImage.alt` (duplicate card). The file row uses the file name. `display.ts` is unchanged.
- `tests/e2e/messages.ts` reads `messages/en.json` from disk; the e2e image now copies that file (Dockerfile).
- The duplicated axe helper in `clients.spec.ts` covered the setup-link panel and Set password with an inline error; both are SCAN_LIST entries now ("Contact added with its setup link", "Set password with an inline error"), next to the valid-link Set password entry.
- The reduced-motion test reads `document.getAnimations()` right after the publish dialog opens, without waiting for the fade, so a running fade would be caught.
- The error alert's heading is an h1, since it replaces the page and its h1.
- The new Clients scan entries found one serious violation: `color-contrast` on the selected client's sidebar subtitle (`.client-list a[aria-current="true"] small`, subtle text on the active surface). Fixed in `globals.css` with the default text colour there; recorded in `docs/accessibility.md`.

- **Keyboard pass (2026-12-01).** The frozen decision says Marthe walks the list; at Marthe's request in chat, Claude walked it through Claude in Chrome instead, and `docs/accessibility.md` says so. Fixed on this branch: the edit-mode unsaved count is a polite live region (`aria-live`, so the panel keeps one `role="status"`); refused Add client / Add contact submits move focus to the first invalid field (`src/app/_components/use-focus-first-error.ts`); the tile meta line's own label is inline so it ends with an ellipsis at 360 px. Left open (recorded in the doc): Details panel late in the tab order, focus after the header search, duplicate `aria-describedby` id. One dev image was published by mistake during the pass; at Marthe's request it was set back to draft in the dev database.

- **Upload temp-file race (pre-existing, fixed here).** A full run failed once in `media.test.ts`: a rejected upload could leave its file in `tmp/`, because the write stream opened the file after the failure's delete. Waiting for the stream's `close` did not help (it fires before the deferred open); `FileStore.put` now opens the file handle before streaming, so the delete always comes last. It is in the SC-11 "bad input has no effect" path this story checks.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|---|
| 1 | blind | README says the keyboard pass "is recorded", table empty | low | True until Marthe's pass, which the frozen decisions put before the PR; handled at the checkpoint, not in code | reject |
| 2 | blind, verif-gap, edge | Reduced-motion test can pass with no animations listed; the design system already sets `animation: none` on the dialog | medium | `getAnimations()` may be empty, so `filter(...).toEqual([])` passes vacuously; the project rule in `globals.css:1673` is never observed | patch |
| 3 | blind | Client-component errors are not sent to the server log; the `page-error.tsx` comment says "the server logs it"; the digest claim in `instrumentation.ts` is unused | low | React logs caught errors to the browser console; only the comments overclaim | patch (comments) |
| 4 | blind | `onRequestError` logs only `message`, no stack | medium | The codebase logs `{ err }` (pino serializer, stack included) elsewhere, e.g. `uploads.ts` `findImageByHash`; a render error cannot be located without the stack | patch |
| 5 | blind | `PageError` copies the `PageMain` markup | low | `shell.tsx` imports server-only `getTranslations`, so the client component cannot import it; drift is unlikely and the fix means moving a component | reject |
| 6 | blind | File-row and duplicate-card alts repeat the visible text | false | The frozen intent sets the rule: every `<Image>` has a non-empty alt, and the file row uses the file name (NFR-5a: no image is decorative) | reject |
| 7 | blind, edge | `messages.ts` skips ICU args and prototype-named placeholders, and does not reject unused values | low | No tested key uses ICU or such names; the fix adds a formatter; unlikely to be met | reject |
| 8 | blind | Reason strings built from other keys are not pinned to the PRD | false | The PRD table leaves *reason* open; there is no PRD text to pin | reject |
| 9 | blind | `page-error.test.ts` escapes only dots | low | Direct correction: use `toContain` | patch |
| 10 | blind | No automated 360 px overflow check | false | The 360 px check is part of the manual pass by design (AC 2); the doc says so in its walk list | reject |
| 11 | blind | Scan entries leave "Scan … AS" clients behind for the clients project | false | `clients.spec.ts` never counts or lists all clients (counts are scoped to a named client or button) | reject |
| 12 | blind | `global-error.tsx` lacks the font variable; `<title>` sits in body | low | Root layout sets `instrumentSans.variable` on `<html>`; direct fix | patch |
| 13 | blind, edge | Alt fallbacks untested at module level: whitespace title; "Untitled image" via `listLibrary`; duplicate twin without alt text | medium | `library.test.ts` checks untitled only through `getLibraryImage`; `uploads.test.ts:213` only with alt text present | patch |
| 14 | verif-gap | No render-level assertion of the four staff thumbnail alts | medium | Pre-verified: reverting any of the four to `""` or title passes every test (axe accepts `alt=""`) | patch |
| 15 | verif-gap | No boundary file is rendered by a test; `GlobalError` without an outer provider is unproven | medium | Pre-verified: `page-error.test.ts` supplies its own provider | patch |
| 16 | verif-gap | The "Copied" state of the setup-link panel is no longer scanned | low | Only a status text changes; restoring needs the clipboard stub in the scan setup | reject |
| 17 | verif-gap | Stale comment `library.spec.ts:101` | low | Direct correction | patch |
| 18 | edge | Error message may embed a URL or token | maybe-false | Would need a thrown error whose message holds the path; no code builds one; codebase logs `{ err }` elsewhere | reject (low if true) |
| 19 | edge | `library.test.ts` gives a TypeError, not a clear message, if search misses | low | Still fails; cosmetic | reject |
| 20 | edge | A `/clients` page error drops the clients sidebar | low | `(staff)/clients/layout.tsx` sits below the `(staff)` boundary; the shell stays as the spec requires | reject |
| 21 | edge | A group layout error shows the centred card without shell | false | Intended: `src/app/error.tsx` comment states it | reject |
