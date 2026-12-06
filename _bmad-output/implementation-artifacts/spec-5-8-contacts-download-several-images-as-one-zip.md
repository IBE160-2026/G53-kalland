---
title: 'Story 5.8: Contacts download several images as one ZIP'
type: 'feature'
created: '2026-12-06'
status: done
baseline_commit: 'f30c32439ad5b4f88b51cca1c893f696cbc51d3e'
baseline_revision: d7f3a0ebe2a8df7d8c689afdf958b54fae2bfbba
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** A contact who bought or owns several images must click Download once per image (FR-37 fallback). FR-37, AD-17, AD-19, SC-12 and UX-DR-37 ask for one ZIP of client copies, from a checkout confirmation or from a selection of own images.

**Approach:** A new contact-only POST Route Handler `/api/images/zip` takes a list of image ids and answers one ZIP of client copies. Each copy is built exactly as a single client download (same access check, location check, free-licence grant and action-log entry), under the client's advisory lock in one transaction. The whole ZIP is written to a temp file before the first byte streams. The confirmation page gets "Download both as ZIP" / "Download all {n} as ZIP". The client Licences tab (`/licence-history`) gets a checkbox per downloadable row and "Download {n} selected as ZIP".

**Human decision (Marthe, 2026-12-06, resolves the intent gap; D-110):** A contact selects several own images on the client Licences tab only. Own images without a licence (restricted free images such as A4/A7) are not selectable in the UI; that is an accepted gap for v1, and FR-37's "several own images" is met for licensed images. The server still handles a free image without a licence in a selection (the "Free in selection" row), proven by the route tests, not from the UI. No selection on My images or any image wall.

## Boundaries & Constraints

**Always:**
- Body `{ imageIds: uuid[] }`, 1–200 ids, duplicates collapsed. Bad JSON or an invalid list → 422 `errors.zipSelection`. Checks `Origin` (`assertSameOrigin`), `requireContact()` first, `Cache-Control: private, no-store`, `nosniff`, `Content-Type: application/zip`, `Content-Disposition` via `attachmentDisposition("images.zip")`, `Content-Length`.
- `downloads.clientZip(actor, imageIds)`: `assertContact`; one transaction; lock `pg_advisory_xact_lock(hashtextextended(clientId::text, 0))` as `clientCopy` does. For each id, in order: `getClientImage(actor, id, tx)` (null → NotFound), build the client copy, `grantFreeLicence` when `price === "free"`, `record` an `image.download` entry. This is the same per-image step as `clientCopy`, factored into one shared helper. Then `media.buildZip` writes every copy into one temp ZIP (stored entries, no compression). The transaction commits only after the ZIP is complete. Any failure (an image that is not downloadable, a failed build or location check, a failed ZIP write) records no licence and no log entry, deletes every temp file and serves nothing (AD-19).
- Entry names (SC-12): the stored file name of each image, cleaned (no `/`, `\`, control characters; empty → `image`). A name that equals an earlier one (case-insensitive) becomes `name (2).ext`, `name (3).ext`, …, and is never equal to any other entry's name.
- Messages: 404 → `findImages.download.zipNotFound` "One of these images is no longer available to download, so no ZIP was made. Reload the page to see what you can download."; any other failure → `findImages.download.zipFailed` "The ZIP could not be made, so nothing was downloaded. Try again, and contact the agency if it keeps happening." Success announces `findImages.download.zipStarted` "Downloading {count} images as one ZIP." in a `role="status"` line.
- Confirmation: when the licences cover more than one distinct image, a secondary small button with the download icon, at the top of the list: "Download both as ZIP" (2) or "Download all {count} as ZIP" (3+). Licences tab: a first column "Select" with one checkbox per row whose licence is active and whose image is visible (`aria-label` "Select {title} for the ZIP"), and a button "Download {count} selected as ZIP" above the table. The button is disabled until two rows are ticked, with the reason "Tick at least two images to download them as one ZIP." shown and linked by `aria-describedby`.
- Strings in `messages/en.json`; WCAG 2.1 AA; works at 360 px.

**Never:** No staff ZIP, no GET route, no ZIP of images the client may not download (all or nothing, never a partial ZIP), no compression of entries, no change to single downloads' behaviour or to access, grant or checkout rules, no multi-select on image walls, no new runtime dependency other than `yazl@3.3.1` (`@types/yazl` as a dev dependency).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Checkout ZIP | 2 own paid images | 200 ZIP with 2 client copies, no location; 2 `image.download` log entries; no new licence | N/A |
| Same name (SC-12) | 3 own images all stored as `photo.jpg` (one `PHOTO.jpg`) | entries `photo.jpg`, `photo (2).jpg`, `PHOTO (3).jpg`: all distinct, case-insensitively | N/A |
| Free in selection | own image + free public image without a licence | ZIP holds both; exactly one new `free_download` licence at 0 USD for the free image | N/A |
| Repeat | same free image zipped again | no second licence (S5) | N/A |
| Not downloadable | one id is a paid image without a licence, or unknown | no ZIP, no licence for the free image in the same request, no temp files left | 404 `errors.notFound` |
| Failed copy | one original unreadable | no ZIP, nothing recorded, no temp files left | 500 `errors.unexpected` |
| Bad input | `[]`, 201 ids, a non-uuid, or not JSON | nothing built | 422 `errors.zipSelection` |
| Wrong origin / staff / logged out | missing or foreign Origin; staff session; no session | nothing built | 403 / Forbidden / redirect to Login, as for `client-copy` |

</intent-contract>

## Code Map

- `src/modules/downloads/client-copy.ts` -- `clientCopy`: the per-image step (`getClientImage` → `getClientCopySource` → `buildClientCopy` → `grantFreeLicence` if free → `record`). Factor it into a shared `copyInTx(tx, actor, imageId)` used by `clientCopy` and the new `clientZip`; `clientCopy`'s behaviour stays the same.
- `src/modules/downloads/client-zip.ts` (new) + `zip-names.ts` (new, pure `zipEntryNames(filenames)`) -- export both from `downloads/index.ts`. On any error, clean up every built copy and the ZIP.
- `src/modules/media/zip.ts` (new) -- `buildZip(entries: { name: string; copy: BuiltCopy }[]): Promise<BuiltCopy>` with yazl `addReadStream(copy.stream, name, { compress: false })`, `outputStream` → `getFileStore().put("tmp/<uuid>", …)`, then size and stream like `buildCopy` (`copy-metadata.ts:137`). It cleans up the ZIP temp file when it fails, and the entry copies once the ZIP is written. Export from `media/index.ts` (media owns every file pipeline).
- `src/app/api/images/zip/route.ts` (new) -- modelled on `src/app/api/images/[id]/client-copy/route.ts`; zod schema; `toErrorResponse`. The static `zip` segment sits next to `[id]`. Add `Validation("errors.zipSelection")`.
- `src/app/(client)/find-images/client-download.ts` -- add `fetchClientZip(imageIds, fetchFn)` (POST JSON, `redirect: "manual"`, only 200 + `application/zip` is a file) and a shared `saveBlob(blob, filename)`. `client-download-button.tsx` uses `saveBlob` instead of its inline save.
- `src/app/(client)/find-images/zip-download-button.tsx` (new, client) -- `ZipDownloadButton({ imageIds, label, disabledReason? })`: secondary, `DownloadIcon`, status line and danger Alert.
- `src/app/(client)/checkout/confirmation/page.tsx` -- the button for more than one distinct `imageId`.
- `src/app/(client)/licence-history/page.tsx` + new `licence-zip-selection.tsx` (client) -- a `<form id>` wrapper that counts ticked `name="image"` checkboxes (form `onChange`) and renders the ZIP button; the server table renders the checkboxes only for `!row.revoked && visible.has(row.imageId)`.
- `messages/en.json` -- `findImages.download.zip*`, `checkout.confirmation.zipBoth|zipAll`, `licenceHistory.select|selectImage|zipSelected|zipReason`, `errors.zipSelection`.
- `src/app/globals.css` -- small layout rules for the ZIP action rows (look at `.checkout`, line ~1430).
- Tests to extend: `src/app/api/images/images-routes.test.ts` (has `uploadedImage`, `tmpFiles`, `originalPath`, `licenceRows` helpers next to the client-copy tests at line ~369), `src/app/(client)/find-images/client-download.test.ts`, `tests/e2e/checkout.spec.ts` / `licence-history.spec.ts` (`buyThroughCart`, `createClientWithContact`, `publishPaidImage` in `tests/e2e/helpers.ts`). `src/app/route-handlers.test.ts` checks the guard statically; the new route must pass it unchanged. A small `src/test/zip-entries.ts` helper (reads entry names from the central directory) serves Vitest and Playwright.
- README: the test counts paragraph and the FR-37 row/status.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` / lockfile -- add `yazl@3.3.1` and dev `@types/yazl` (exact versions) -- the library the architecture names for FR-37.
- [x] `zip-names.ts` + `zip-names.test.ts` -- the SC-12 naming, with tests for duplicates, case, cleaning, names without an extension, and a generated name that clashes with a real one.
- [x] `media/zip.ts`, `downloads/client-copy.ts` refactor, `downloads/client-zip.ts`, the route -- with route tests that cover every matrix row against the real DB: entry names read from the ZIP, no location tags in an extracted JPEG entry, licence rows, `activity` rows and `tmp/` empty afterwards.
- [x] `client-download.ts` + tests for `fetchClientZip` outcomes; `zip-download-button.tsx`; confirmation page; Licences tab selection; `en.json`; CSS.
- [x] e2e: a fresh contact buys two paid images uploaded with the same file name. On the confirmation, "Download both as ZIP" saves `images.zip` with two distinct entry names, and the status line shows. On the Licences tab, the button is disabled with its reason until two rows are ticked; then it downloads a ZIP. Add the Licences tab with a ticked row to `a11y.spec.ts` if cheap.
- [x] README -- test counts, FR-37 marked as built.

**Acceptance Criteria:**
- Given the README test command, when it runs, then all Vitest and Playwright tests pass, and `npm run lint` and `npm run typecheck` are clean.
- Given a confirmation with a single image, when it renders, then no ZIP button shows.
- Given a single-image client download, when it runs after the refactor, then its existing tests pass unchanged.

## Spec Change Log

### 2026-12-06 — Resolved intent gap (human)
- Decision above: Licences tab only; unlicensed own images are not selectable in the UI.
- **Do not re-implement.** Start from the attempt-1 code: `git apply` the saved patch, which applies cleanly on `f30c324` (checked). It is at `/private/tmp/claude-501/s/190891278710/scratchpad/spec-5-8-attempt-1.patch` (outside the repo; do not commit it). Its tests passed (1286 Vitest, 278 Playwright).
- Fix in this pass, from the attempt-1 review: (1) the confirmation's ZIP leaves out images whose licence is revoked, and shows no ZIP button when fewer than two remain; (2) the README label wording for 2 vs 3+ images; (3) the stale status line after the selection changes; (4) an e2e test that renders the `zipNotFound` and `zipFailed` alerts (stub `**/api/images/zip` with 404 and 500).
- Defer to `deferred-work.md`: NFC normalisation and Windows-reserved characters in entry names; the 200-id cap in the UI; restored checkboxes after back navigation.

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 26 findings — high 0, medium 1, low 20, false 3, maybe-false 2 (duplicates across layers keep their own rows)
- attempted change saved as `spec-5-8-attempt-1.patch` (kept outside the repo; see the Spec Change Log)
- findings:
  - Blind Hunter
    - `[low]` `[reject]` Confirmation offers a ZIP that always 404s once one of its licences is revoked (`getClientLicence` does not filter `revokedAt`) — real; needs a revoke after checkout plus a revisit of the confirmation; moot this pass (intent_gap halts).
    - `[low]` `[reject]` One transaction and the client's advisory lock are held for the whole build of up to 200 copies — real trade-off chosen by the spec (all-or-nothing grants under AD-19); moot this pass.
    - `[low]` `[reject]` UI does not cap the selection at 200, and `errors.zipSelection` reaches users only as the generic failure — real; needs over 200 licences; moot this pass.
    - `[low]` `[reject]` Entry names keep Windows-reserved characters and do not normalise NFC/NFD before the case-insensitive dedupe — real; rare on uploaded names; moot this pass.
    - `[maybe-false]` `[reject]` UTF-8 flag (bit 11) of entry names untested — settle by reading yazl 3.3.1's header writer; if-true only low.
    - `[low]` `[reject]` No D-xxx decision or UX/epics update for the Licences-tab selection and the yazl dependency — real process gap; `docs/process/` is written by `/wrap-up` in the main folder, not by this loop; moot this pass.
    - `[false]` `[reject]` `epic-5-context.md` edits are out of scope — the file was regenerated by this workflow's compile-epic-context step because planning artifacts were newer (git log), which is its documented purpose.
    - `[low]` `[reject]` README says "Download both as ZIP" for every confirmation with more than one image — real wording slip; moot this pass.
    - `[low]` `[reject]` Status/alert line stays stale after the selection changes — real; moot this pass.
    - `[low]` `[reject]` No "Select all" and a bare "Select" header — enhancement; no harm named beyond extra clicks.
    - `[false]` `[reject]` Disabled ZIP button's reason unreachable by keyboard — the project's established pattern (checkout's Check out, revoke dialog) is native `disabled` plus visible reason linked by `aria-describedby`, and the reason text is visible on screen.
    - `[low]` `[reject]` ZIP downloads not grouped in the action log — FR-42a asks for each download, which is recorded; no named harm.
    - `[low]` `[reject]` Missing tests (200 boundary, revoked selection, ZIP/checkout concurrency, double cleanup) — `store.delete` is idempotent ("Safe to call more than once", `copy-metadata.ts:34`); rest moot this pass.
  - Edge Case Hunter
    - `[low]` `[reject]` Confirmation ZIP with a revoked licence — duplicate of the Blind Hunter row; same verdict.
    - `[low]` `[reject]` Browser-restored ticked boxes on back navigation leave the count at 0 — real; moot this pass.
    - `[low]` `[reject]` Stale status after selection change — duplicate; same verdict.
    - `[low]` `[reject]` Windows-reserved characters — duplicate; same verdict.
    - `[low]` `[reject]` NFC/NFD collisions — duplicate; same verdict.
    - `[low]` `[reject]` Lock held for the whole build — duplicate; same verdict.
    - `[maybe-false]` `[reject]` Up to 200 open read streams before the ZIP is written could hit EMFILE — settle by checking the container's `ulimit -n`; Docker's default is high, so if-true only low.
    - `[false]` `[reject]` Unbounded JSON body before the 200-id check — Next.js route handlers sit behind the server's body handling and the route is contact-only and same-origin; no path shown that a contact gains anything, and the parse fails closed with 422.
    - `[low]` `[reject]` epic-5-context says the button sits "in the section header" while it renders above the list — wording only.
    - `[low]` `[reject]` README label claim — duplicate; same verdict.
  - Verification Gap (pre-verified)
    - `[low]` `[reject]` ZIP button's `zipNotFound`/`zipFailed` alerts never rendered in a test (filed `patch`) — moot this pass; carry into the next attempt's e2e (stub `**/api/images/zip` with 404 and 500).
    - `[low]` `[reject]` "Download all {n} as ZIP" (3+) label untested (filed `defer`) — moot this pass.
  - Intent Alignment
    - `[medium]` `[intent_gap]` "Several own images selected" is only reachable for licensed images: the Licences tab lists licences, so own images without one (restricted free A4/A7, the agency's usual way to deliver a shoot) can never be selected, and acceptance criterion 3 (a free image without a licence in the selection) is reachable only through the API — verified: `access/client-images.ts` `ownedBy` counts restricted-listed free images as own; `/licence-history` rows come from `listClientLicences`. A contact given 40 free restricted images must still click Download 40 times, which the story's "so that" exists to remove. The fix needs a selection surface over own images (My images), which the intent-contract excludes ("no multi-select on image walls") and the UX never designs.

### 2026-12-06 — Review pass
- verdicts: 28 findings — high 0, medium 0, low 22, false 6, maybe-false 0
- findings:
  - Blind Hunter
    - `[low]` `[reject]` Confirmation offers a ZIP for a non-revoked licence whose image the client can no longer see (archived or access changed), which 404s on every try — real but needs an archive/access change after checkout plus a revisit; the fix adds an access lookup per licence on the page.
    - `[low]` `[reject]` Status line can show the old count if the selection changes while a ZIP request is pending — real; needs ticking during the request; fix adds a guard (ref check).
    - `[low]` `[reject]` No "Preparing the ZIP" announcement while the ZIP is built — enhancement; the button shows its loading state; no everyday harm.
    - `[low]` `[reject]` 200-image cap ignores total bytes (disk ~2x, browser blob in memory) — real for huge originals; v1 libraries are small; fix needs a new size policy.
    - `[low]` `[reject]` carried — lock held for the whole build of up to 200 copies — same as the earlier row; code unchanged.
    - `[low]` `[reject]` No ZIP route test for another client's restricted image or a revoked licence — access goes through the shared `getClientImage`, which client-copy and access tests already cover; the revoked confirmation case is now covered by the patched e2e test.
    - `[low]` `[reject]` The failed-ZIP e2e test does not assert that no download fired — `fetchClientZip` returns no blob on failure (unit-tested), so `saveBlob` is never reached.
    - `[false]` `[reject]` UI needs 2 images while the API accepts 1 — both thresholds are what the spec requires (API 1–200, UI disabled below 2); the fix would edit the spec.
    - `[low]` `[reject]` No component unit tests for the selection dedupe, threshold and reset — covered end to end in `checkout.spec.ts`; no named defect.
    - `[low]` `[reject]` carried — action log does not group ZIP downloads — same as the earlier row.
    - `[false]` `[reject]` Every ZIP is named `images.zip` — the spec requires `attachmentDisposition("images.zip")`; the fix would edit the spec.
    - `[low]` `[reject]` Entry names are not shortened to 255 bytes — real; needs a very long uploaded name; fix adds truncation logic.
    - `[low]` `[reject]` carried — no Select all — same as the earlier row.
  - Edge Case Hunter
    - `[false]` `[reject]` Nested `<form>` from `LicenceTermsDialog` inside the selection form — Designsystemet's Dialog (dialog.cjs) renders a `<dialog>` with a `command="close"` Button, no `<form>`, and Button defaults to `type="button"`; the Licences e2e tests open the terms dialog without trouble.
    - `[low]` `[reject]` Stale status after a selection change during a pending request — duplicate of the Blind Hunter row; same verdict.
    - `[maybe-false]` `[reject]` carried — up to 200 open read streams could hit EMFILE — same as the earlier row; if true only low.
    - `[low]` `[reject]` Bidi/format characters (U+202E, U+200B) kept in entry names — real; names come from files the agency uploaded; joins DW-5's naming gaps; not everyday.
    - `[false]` `[reject]` carried — unbounded JSON body before the 200-id check — same as the earlier row.
    - `[false]` `[reject]` Over 200 ids that collapse to 200 or fewer are refused — the spec caps the list as sent; the UI always sends distinct ids, so no user reaches it.
    - `[false]` `[reject]` A visible image whose licence was revoked gets no checkbox — the spec requires a checkbox only where the licence is active.
  - Verification Gap (pre-verified)
    - `[low]` `[patch]` The confirmation's ZIP button was never tested with 3+ images ("Download all {n} as ZIP") or after a revoke — added `tests/e2e/revoke.spec.ts` "the checkout confirmation's ZIP leaves out revoked licences, and goes when fewer than two remain (Story 5.8)": three bought, "Download all 3", one revoked → "Download both" with two entries, second revoked → no button; passes.
  - Intent Alignment
    - `[low]` `[patch]` "Download all {count} as ZIP" (3+) untested at the page — same root cause as the Verification Gap row; fixed by the same test.
    - `[low]` `[patch]` The confirmation's revoked-licence filter untested at the page — same root cause; fixed by the same test.
    - `[low]` `[reject]` `zipNotFound`/`zipFailed` e2e uses a stubbed route — the real 404/500 answers are tested at the route; the stub tests the mapping, as the spec change log asked.
    - `[low]` `[reject]` Two licence rows for one image count as one image — the Set dedupe is intended (one entry per image); untested, but no defect named.
    - `[low]` `[reject]` No axe scan of the confirmation's ZIP button — standard Designsystemet Button with text label, as elsewhere; Licences tab with a ticked row is scanned.
    - `[low]` `[reject]` No 360 px test of the new controls — CSS wraps; no project-wide 360 px tests exist for comparable controls.
    - `[false]` `[reject]` `errors.zipSelection` never reaches the UI — the spec maps every non-404 failure to `zipFailed`; the message key is the API's answer.

## Design Notes

The UX shows the ZIP button only on the confirmation; image walls use single-select tiles (`aria-pressed`), so wall multi-select would break that pattern. The Licences tab is a data table where every row with an active licence and a visible image is an own image, so a checkbox column there gives "several own images selected" without a new interaction model. One transaction under the client lock makes free-licence grants in a ZIP behave exactly like single first downloads (S5), and the rollback makes the ZIP all or nothing. Entries are stored, not compressed: JPEG and PNG are already compressed.

## Verification

**Commands:**
- README test command (Docker `crm-dam-test`: `unit` then `e2e`) -- expected: all pass
- `npm run lint && npm run typecheck` (inside the test image or with `npm ci`) -- expected: clean

## Auto Run Result

Status: done

**Summary:** Contacts download several images as one ZIP of client copies (FR-37, SC-12). New contact-only `POST /api/images/zip` builds each copy through the shared `copyInTx` step (access, location check, free-licence grant, action-log entry) in one transaction under the client's advisory lock, writes a stored-entry ZIP with yazl to `tmp/` and streams it only once complete; any failure records nothing and deletes every temp file. The checkout confirmation shows "Download both as ZIP" / "Download all {n} as ZIP" for active licences (revoked ones left out); the Licences tab gets a Select checkbox column and "Download {n} selected as ZIP" (disabled with a reason below two). Resumed from the attempt-1 patch with the four spec-log fixes applied.

**Files changed:**
- `package.json`, `package-lock.json`, `Dockerfile` — yazl 3.3.1 + @types/yazl; ZIP reader copied into the e2e image.
- `src/modules/downloads/client-copy.ts` — `lockClient` and shared `copyInTx`; `clientCopy` unchanged in behaviour.
- `src/modules/downloads/client-zip.ts`, `zip-names.ts`, `index.ts` — `clientZip` and SC-12 entry naming.
- `src/modules/media/zip.ts`, `index.ts` — `buildZip` (stored entries, temp file, cleanup).
- `src/modules/licences/log.ts` — `getClientLicence` returns `revoked`.
- `src/app/api/images/zip/route.ts` — the route.
- `src/app/(client)/find-images/client-download.ts`, `client-download-button.tsx`, `zip-download-button.tsx` — `fetchClientZip`, shared `saveBlob`, ZIP button.
- `src/app/(client)/checkout/confirmation/page.tsx` — ZIP button for 2+ active licences.
- `src/app/(client)/licence-history/page.tsx`, `licence-zip-selection.tsx` — checkbox column and selection form.
- `messages/en.json`, `src/app/globals.css` — strings and layout.
- Tests: `images-routes.test.ts`, `zip-names.test.ts`, `media/zip.test.ts`, `client-download.test.ts`, `licences.test.ts`, `role-assertions.test.ts`, `src/test/zip-entries.ts`, e2e `checkout`, `licence-history`, `revoke`, `a11y`.
- `README.md` — FR-37 built, SC-12, test counts; `deferred-work.md` — DW-5 to DW-7.

**Review findings:** 28 findings. Patches applied: 1 entry (3 low rows, one root cause): e2e test for the confirmation ZIP with 3+ images and after revokes. Deferred: none new (DW-5–DW-7 were deferred by the spec change log). Rejected: 25 — see the Review Triage Log for each reason (6 false, 19 low not worth fixing or carried).

**Follow-up review recommendation:** false — patched entries this pass: high 0, medium 0, low 1.

**Verification:** README test command run twice in Docker `crm-dam-test`: final run 1369 Vitest tests (89 files) and 283 Playwright tests, all passed. `npm run lint` and `npm run typecheck` clean in the test image. Every I/O matrix row is covered by a passing route test in `src/app/api/images/images-routes.test.ts`.

**Residual risks:** the client's advisory lock is held for the whole build of up to 200 copies; no byte cap on a ZIP; up to 200 read streams open at once; entry-name gaps in DW-5 (NFC, Windows-reserved, bidi, length); a confirmation licence whose image became invisible without a revoke still offers a ZIP that 404s.
