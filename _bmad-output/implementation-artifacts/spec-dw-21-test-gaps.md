---
title: 'Close the boundary test gaps (DW-21), move the ZIP limit (R7) and put queued back (DW-24)'
type: 'chore'
created: '2026-12-07'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f6ca9dd4de5cd41ffc6637ba563c1fd45c1c3e2b'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The pre-freeze review found four guards that no test pins (DW-21): the Licences tab's revoked check, the Login Server Action's ending of the earlier session and its return-to check, `readEmbeddedMetadata`'s coordinate-pair and impossible-date checks, and `discardDraft` resolving when deleting the files fails. The ZIP limit `MAX_ZIP_IMAGES` lives in a UI file (R7). Three test files still leave `queued` out of their `it.each` lists for a reason DW-19 removed (DW-24).

**Approach:** Three commits on `fix/dw-21-test-gaps`, in this order: DW-21 (the Licences tab uses the tested `downloadable()`, plus the four tests), R7 (the limit moves into the downloads module next to `clientZip`), DW-24 (`queued` back in the lists, their comments deleted).

## Boundaries & Constraints

**Always:** Tests only change test files, except the Licences tab's one-line switch to `downloadable()` and the R7 move. Behaviour stays the same. Each commit passes typecheck, lint and its tests on its own.

**Never:** No change to `docs/process/`. No production change to the Login action, `readEmbeddedMetadata` or `discardDraft`. No client component imports a module's `index.ts` for a value (it would pull pg and ExifTool into the browser bundle). Do not run Vitest or Playwright without asking Marthe first (another worktree shares the `crm-dam` Docker stack).

</frozen-after-approval>

## Code Map

- `src/app/(client)/licence-history/page.tsx:60` -- Server Component. `!row.revoked && visible.has(row.imageId)` → `downloadable(row, visible)`. Renders `<LicenceZipSelection>`.
- `src/app/(client)/checkout/confirmation/zip-selection.ts` -- `downloadable()` with its unit tests; its comment already calls the rule "the Licences tab's rule". Leave the file alone.
- `tests/e2e/revoke.spec.ts` -- `revokeAll(page, imageId)` helper; `publishPaidImage(browser, filename, title)` from `helpers.ts:188` publishes a Public paid image; `buyThroughCart`, `createClientWithContact`. A Public image stays visible after a revoke, so only `revoked` hides its checkbox.
- `src/app/login/actions.ts` -- `logIn(previous, formData)`: `login` → `endCurrentSession` → `setSessionCookie` → `safeReturnTo(returnTo) ?? landingPathFor(actor)` → `redirect`. A failed `login` returns `{ ...toFormState(error), email }` before the session is touched.
- `src/app/setup/[token]/actions.test.ts:11-25,47-57` -- pattern to copy: mocks `next/headers` cookies with a Map and `redirect` as a throw; `loginAs`, `resolveSession`, `SESSION_COOKIE`, `createTestContact` + `FACTORY_PASSWORD`.
- `src/modules/media/embedded.ts:86-111` -- `exifDate` (calendar check after `Date.UTC`) and `coordinates` (both or neither, |lat| ≤ 90, |lon| ≤ 180).
- `src/modules/media/media.test.ts:296-388` -- `describe("readEmbeddedMetadata")`, `withTags`, `makeJpeg`, `fileOf`. ExifTool writes impossible dates and out-of-range coordinates as given, and adds the GPS Ref tags.
- `src/modules/images/publish.ts:102-144` -- `discardDraft` catches `deleteStoredFiles` errors per file version and logs `log.error({ err, imageId, fileVersionId }, …)`.
- `src/modules/images/discard.test.ts` -- `upload()` helper, `rowsOf()`, `listFiles`. Partial-mock pattern: `src/app/api/images/images-routes.test.ts:41-59` (hoisted flag + `importOriginal`).
- `src/app/(client)/find-images/client-download.ts:4-5` -- `MAX_ZIP_IMAGES = 200`; importers: `src/app/api/images/zip/route.ts`, `licence-history/zip-selection.ts` (`zipSelectionBlock`), `zip-selection.test.ts`, `licence-zip-selection.tsx` ("use client").
- `src/modules/role-assertions.test.ts:377-404` -- AD-3 guard: no non-test file under `src/app` may import a module path other than its index (only `shared` is exempt). Client components cannot import `@/modules/downloads` either (pg and ExifTool in the browser bundle). So the limit reaches the client the AD-1 way: the page passes it down as plain data.
- `src/app/(client)/checkout/confirmation/page.tsx:28` -- its `slice(0, 200)` bounds licence queries, not the ZIP; leave it.
- DW-24 lists: `src/app/(staff)/upload/actions.test.ts:157-159`, `src/modules/images/publish.test.ts:61-66` and `:115-119`, `src/modules/images/discard.test.ts:118-122`.

## Tasks & Acceptance

**Execution:**

Commit 1 -- `test: close the boundary test gaps from the pre-freeze review (DW-21) [S-5.4]`
- [x] `src/app/(client)/licence-history/page.tsx` -- import `downloadable` from `../checkout/confirmation/zip-selection` and use it for the checkbox.
- [x] `tests/e2e/revoke.spec.ts` -- new test: a fresh client buys a Public paid image; on `/licence-history` its row has a checkbox (positive control); staff revoke it (`revokeAll`); the row then says "Removed by the agency", still links the title, and has no checkbox.
- [x] `src/app/login/actions.test.ts` (new) -- `logIn` with a factory contact: (a) a browser holding another user's session ends up with a new session cookie for the contact and the earlier token resolves to `none`; (b) a wrong password returns `{ error: "login.incorrect", email }` and the earlier session still resolves `active` with its cookie unchanged; (c) a safe `returnTo` (`/find-images?image=x`) is the redirect target; an off-site one (`//evil.example`, `https://evil.example`) falls back to `/overview`. Match redirects with anchored regexes (`/^redirect:\/overview$/`), not substrings.
- [x] `src/modules/media/media.test.ts` -- in `readEmbeddedMetadata`, each giving both coordinates null: a latitude without a longitude, a longitude without a latitude, a latitude above 90, a longitude above 180. And: an impossible `DateTimeOriginal` (30 February) falls back to `CreateDate` with no offset; an impossible `CreateDate` alone gives null.
- [x] `src/modules/images/discard.test.ts` -- partial-mock `@/modules/media` so `deleteStoredFiles` rejects with a planted error on demand; `discardDraft` resolves, the rows are gone, the stored files remain (non-empty, unchanged; no hard-coded count), and `log.error` was called with `imageId`, `fileVersionId` and `err` carrying the planted message.

Commit 2 -- `refactor(downloads): the ZIP limit lives next to clientZip (R7) [S-5.8]`
- [x] `src/modules/downloads/client-zip.ts` -- define and export `MAX_ZIP_IMAGES = 200` above `clientZip`, with the comment from client-download.ts.
- [x] `src/modules/downloads/index.ts` -- export it with `clientZip`.
- [x] `src/app/api/images/zip/route.ts` -- import it from `@/modules/downloads`.
- [x] `src/app/(client)/licence-history/zip-selection.ts` -- no import; `zipSelectionBlock(count, max)` takes the limit.
- [x] `src/app/(client)/licence-history/licence-zip-selection.tsx` -- takes a `maxImages: number` prop; uses it for the block and the `{ max }` message.
- [x] `src/app/(client)/licence-history/page.tsx` -- imports `MAX_ZIP_IMAGES` from `@/modules/downloads` and passes it as `maxImages`.
- [x] `src/app/(client)/licence-history/zip-selection.test.ts` -- pass a limit to `zipSelectionBlock`; keep the check that `MAX_ZIP_IMAGES` is 200, imported from `@/modules/downloads` (tests are not bundled).
- [x] `src/app/(client)/find-images/client-download.ts` -- delete the constant and its comment.

Commit 3 -- `test(images): put queued back in the not-ready lists (DW-24) [S-1.6]`
- [x] The four lists -- add `queued`, delete the "left out" sentences; keep publish.test.ts's "The generating draft holds a live lease" sentence.

Do not commit; Claude commits after the test runs.

**Acceptance Criteria:**
- Given the Licences tab's checkbox guarded by `visible.has` alone (the revoked check removed), when the new e2e test runs, then it fails on the checkbox.
- Given `logIn` without `endCurrentSession()`, with it moved above `login()`, or without `safeReturnTo`, when the new Login tests run, then one fails.
- Given `exifDate` without its calendar check, or `coordinates` without any one of its four conditions, when the media tests run, then one fails.
- Given `discardDraft` without its try/catch around `deleteStoredFiles`, when the discard test runs, then it fails.
- Given the R7 commit, when the AD-3 guard in `role-assertions.test.ts` and `npm run build` run, then both pass, and `grep -r MAX_ZIP_IMAGES src/app` finds only page.tsx, route.ts and the test.

## Implementation Notes

- R7: `MAX_ZIP_IMAGES` lives in `client-zip.ts` and is exported by the downloads index. `src/app` imports only the index (AD-3); the Licences page, a Server Component, passes the limit to `LicenceZipSelection` as `maxImages`, and `zipSelectionBlock(count, max)` takes it as an argument, so no client file imports a module.
- Review patches after loop 1: `zipSelectionBlock(3, 3)` / `(4, 3)` pin the argument; −95 latitude, −190 longitude and the exact bounds (90, −180) pin `Math.abs` and `<=`.
- Verified 2026-12-07, in a Compose project of its own (`crm-dam-dw21-test`, images tagged `dw21`), so the other worktree's `crm-dam-test` stack and the shared `:local` images were untouched:
  - Vitest: 92 files, 1442 tests passed (was 91 and 1422; +1 file, +20 tests).
  - Playwright `revoke.spec.ts`, `licence-history.spec.ts`, `checkout.spec.ts` (with the seeded-library project): 58 passed. CI runs the full e2e suite.
  - Guard removal, each on a copy of `src/` (the unchanged controls pass): without `endCurrentSession()`, with it moved above `login()`, and without `safeReturnTo`, a Login test fails; without the calendar check, without either null check, without either range check, without `Math.abs`, and with `<` for `<=`, a media test fails; without the try/catch in `discardDraft`, the discard test fails; `zipSelectionBlock` ignoring `max` fails its test. The Licences tab with `visible.has` alone, built as its own app image, fails the new e2e test on the checkbox (expected 0, got 1), while the older Restricted-image revoke test still passes against it — the gap DW-21 named.
- typecheck, lint and `npm run build` clean.

## Spec Change Log

- Loop 1 (Blind Hunter, confirmed): R7 as first specified imported `@/modules/downloads/zip-limit` from two non-test files under `src/app`, which the AD-3 guard in `role-assertions.test.ts:377-404` rejects (`src/proxy.ts`, the cited precedent, is outside `src/app`). Amended: Code Map and Commit 2 now keep the limit in `client-zip.ts`, exported by the index, and pass it from the Server Component page to the client component as a prop. Avoids: a failing guard test, or an AD-3 exception. Also folded in the review's test patches (Login wrong-password and anchored redirects, both longitude cases, the e2e positive control, the discard log `err` check without a hard-coded file count). KEEP: commit 1 and 3 as first derived (diff at `/private/tmp/claude-501/s/910813014866/scratchpad/dw21-loop0.diff`): the Login test's cookie and redirect mocks, the `failDelete` hoisted partial mock and `vi.spyOn(log, "error")` with restore in `finally`, `publishPaidImage` in the e2e test, the media tests' tags and file names, and the DW-24 edits.

## Review Triage Log

Loop 0 — Blind Hunter (9), Edge Case Hunter (5 + notes), Verification Gap (0 gaps, 1 other):

- high, bad_spec: R7 deep imports from `src/app` fail the AD-3 guard test (Blind Hunter). Verified at `role-assertions.test.ts:387-389`.
- low, patch (folded into loop 1): the "keep pg out of the client bundle" comment in `zip-selection.test.ts` does not apply to a test (Blind Hunter, Edge Case Hunter). Moot under the new design.
- low, deferred to finalize: DW-21/DW-24 marked done in the ledger before any test ran (Blind Hunter). The ledger edit is committed only after the Vitest and Playwright runs pass.
- false: the legacy spec-3-12 item should be edited (Blind Hunter, Verification Gap). The ledger rule keeps old entries unedited; DW-21's resolution names it, as DW-19's did for the spec-1-6 item.
- medium, patch (folded): longitude-only and longitude > 180 untested, so dropping those conditions fails nothing (Blind Hunter, Edge Case Hunter).
- low, rejected: hour overflow (`25:00:00`) untested. The day-overflow test already fails if the calendar check goes; testing each component separately adds cases for a mutation nobody is likely to make.
- medium, patch (folded): a wrong password must leave the earlier session alone; moving `endCurrentSession()` above `login()` would pass every test (Blind Hunter).
- low, rejected: a staff login landing on `/library` is untested. `landingPathFor` is not one of the two guards DW-21 names.
- false: `downloadable()` ownership "backwards" (Blind Hunter). Its comment already names it the Licences tab's rule, and the intent asks for this function.
- low, patch (folded): the e2e test has no positive control for the checkbox before the revoke (Blind Hunter).
- low, patch (folded): the discard log check does not tie `err` to the planted failure, and `toHaveLength(3)` hard-codes the derivative count (Blind Hunter, Edge Case Hunter).
- low, patch (folded): `toThrow("redirect:/overview")` matches a substring (Edge Case Hunter).
- low, rejected: destructuring `[file]` from an empty list gives a TypeError (Edge Case Hunter). It fails loudly; `upload()` always stores one version.
- low, rejected: `app-test` starting against `crm_dam_test` during a Vitest run would fail the new `queued` rows (Edge Case Hunter). Pre-existing for every `generating` row too; the README runs unit and e2e one after the other, and this branch's runs use their own Compose project.
- false: the confirmation page's hard-coded 200 (Edge Case Hunter note). It bounds licence queries (`page.tsx:27`), not the ZIP.

Loop 1 — Blind Hunter (10), Edge Case Hunter (3), Verification Gap (0 gaps, 1 other):

- low, patch: `zipSelectionBlock`'s new `max` is only ever called with 200, so a hard-coded 200 inside it would pass (Blind Hunter).
- low, rejected: `zip-selection.test.ts` imports the downloads index (pg, ExifTool) for one constant (Blind Hunter). Tests are not bundled, and the run passed.
- low, rejected: `clientZip` itself does not enforce the limit (Blind Hunter). Pre-existing: the route's zod schema is the boundary, pinned by `images-routes.test.ts:773-774`, and the constant's comment says so.
- low, rejected: the confirmation page's `slice(0, 200)` equals the limit only by chance (Blind Hunter). Pre-existing; it bounds licence queries, and lowering the limit would be its own reviewed change.
- medium, patch: no negative out-of-range or on-the-bound coordinate case, so dropping `Math.abs` or turning `<=` into `<` survives (Blind Hunter, Edge Case Hunter, Verification Gap).
- low, rejected: the failed-delete discard test does not check the `image.discard` entry (Blind Hunter). The entry commits in the transaction before any delete runs, and the first discard test checks it.
- false: no record of the guard-removal checks (Blind Hunter). Recorded in Implementation Notes at finalize.
- false: ledger and R7 cell not updated (Blind Hunter, Edge Case Hunter). The spec's Ledger step closes them in the `docs(plan)` commit after the test runs.
- carried false: `downloadable()` ownership and comment (Blind Hunter). As loop 0.
- low, rejected: the e2e test does not find the checkbox by name, and `context.close()` runs only on success (Blind Hunter). Same pattern as the other revoke tests; a wrong label would fail the a11y scans.
- low, rejected: the return-to tests check only the redirect, and a backslash case would add more (Blind Hunter). `safeReturnTo`'s own unit tests cover the backslash and scheme cases; DW-21 asks only that the action uses it.
- false: `max` could be NaN or below 2 (Edge Case Hunter). The only caller passes the constant; the prop is typed and required.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean (no stack needed).
- `npm run build` -- expected: success after commit 2.
- Vitest for the changed files plus `src/modules/role-assertions.test.ts`, and Playwright for `revoke.spec.ts` -- only after Marthe says go, in a separate Compose project; expected: pass, and each guard-removal check above fails.

**Ledger:** close DW-21 and DW-24 in `deferred-work.md` and fill R7's Decision cell in `docs/loop-pr-review.md` (a `docs(plan)` commit, as for DW-19), after the test runs pass.
