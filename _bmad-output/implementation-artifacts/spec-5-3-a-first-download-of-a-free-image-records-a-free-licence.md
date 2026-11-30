---
title: "Story 5.3: A first download of a free image records a free licence"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '81b04d97e2584a51ce15cb0b082cde1ec938a5b9'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A free public image (A1) shows a disabled Download ("Downloads open soon."), and a free own image with no licence (A4) downloads without anything recorded, so the client has no lasting right to it (FR-23 free licence, FR-24 S15, AD-18, AD-19, SC-1 S5).

**Approach:** The existing client-copy POST serves every image with `canDownload` (A1 + own). One transaction takes the client's advisory lock, re-reads the image through `getClientImage(…, tx)`, builds and checks the client copy, and, for a free image, grants a 0 USD `free_download` licence through `grantLicence` (idempotent). Then it commits and streams. The panel enables Download for A1 and refreshes after success, so the tick appears.

## Boundaries & Constraints

**Always:**
- Order: lock → access re-check → build + leak check → grant → commit → stream. A failed build, check or grant records nothing and serves nothing. The temp file is deleted on any failure after the build.
- Free licence: the current licence type (as the seed does), `priceMinor` 0, its currency, its current text version, source `free_download`. Granted only when `image.price === "free"`. A paid own image (purchase) never gets a second licence, and a repeat download of a licensed image creates none (`created: false` is fine, never an error).
- S5: one client's free first downloads and checkouts share the `pg_advisory_xact_lock(hashtextextended(clientId::text, 0))` that `checkOut` uses, plus the partial unique index → exactly one active licence.
- S15: after the grant, the image stays own when staff unlist the client or make it paid (the existing `licensed()` rule; prove it, add no new code).
- `canDownload` false (A2, A5) or not visible / unknown → 404 `NotFound`, never 403. Origin check and headers unchanged.
- Panel: A1 gets the real Download (same button as own rows) above the existing note "Downloading accepts the licence terms. Read the terms". An A4 image with no licence yet shows the same note. After a successful download the page refreshes (router refresh), so A1 shows "Your image" and the tick. Remove the "soon" placeholder and its string.
- Staff Licences shows a 0 price as "Free" (deferred-work entry from 5.2), using the existing `findImages.free`-style string in the staff namespace.

**Never:**
- No GET that writes, no new table or migration, no action-log entry, no cart, no change to `checkOut`'s behaviour, no client Licences tab (5.4).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| A1 first download | public free, no licence | 200 file; one licence, source `free_download`, 0, current text id, title at the time | N/A |
| A4 first download | restricted free, listed, no licence | 200; one `free_download` licence | N/A |
| Repeat | licence exists (free or purchase) | 200; licence count unchanged | N/A |
| Paid own (A3) | purchase licence | 200; no new licence | N/A |
| S5 parallel | two contacts of one client, same A1, at once | both 200; exactly one active licence | lock + unique index |
| S15 | after free grant: unlist the client / set paid | still own, still 200 | N/A |
| Build/leak fails | forced checker hit on A1 | 500 plain message; no licence; temp file gone | `toErrorResponse` |
| Not downloadable | A2, A5, A7, A9, A13, bad uuid | 404; no licence | NotFound |

</frozen-after-approval>

## Code Map

- `src/modules/downloads/client-copy.ts` -- `clientCopy(actor, imageId)`: becomes the transaction (`getDb().transaction`), lock SQL copied from `licences/checkout.ts:24`, `getClientImage(actor, id, tx)`, null or `!canDownload` → `NotFound`, build, then `grantFreeLicence` when free. On a throw after the build, `copy.cleanup()` then rethrow. Returns the copy only after commit.
- `src/modules/images/copy-source.ts:60` `getClientCopySource(actor, { id, own })` -- change the decision field to `canDownload` (A1 is not own). Keep the `AgencyFields`-only return.
- `src/modules/licences/grant.ts` -- add `grantFreeLicence(tx, actor, imageId)`: `currentLicenceType(tx)` (null → plain Error, as in the seed), then `grantLicence` with `free_download`, 0, `type.currency`. Export it from `licences/index.ts`. `src/db/seed/seed.ts:100-106` may reuse it for free seed licences.
- `src/modules/role-assertions.test.ts:106` -- classify `grantFreeLicence` in `CONTACT_ONLY.licences`.
- `src/app/api/images/[id]/client-copy/route.ts` -- unchanged except the comment.
- `src/app/(client)/find-images/client-details-panel.tsx:125-150` -- free kind → `ClientDownloadButton`; terms note also for own-without-licence. To know that, extend `PanelLicence` own with `held: boolean` (built in `src/app/(client)/client-browse.tsx:47-58`).
- `src/app/(client)/find-images/client-download-button.tsx` -- on success, `useRouter().refresh()`. `client-download.ts` unchanged.
- `messages/en.json:406` -- drop `download.soon`; add the staff "Free" label if the namespace lacks one.
- `src/app/(staff)/licences/page.tsx:42` -- 0 → "Free".
- Tests: `src/modules/licences/licences.test.ts:168,258` (S5 parallel patterns), `src/modules/downloads` tests next to the 5.2 ones (find the client-copy test via `grep -rl clientCopy src`), `src/app/api/images/images-routes.test.ts` (client-copy route block), `tests/e2e/client-access.spec.ts:135-138`. That matrix runs on the shared seed and must NOT post client-copy for A1 (it would grant and break later tests): assert A1 with a fresh image. `tests/e2e/helpers.ts` `publishImage` + `createClientWithContact` give a free public image and a fresh client; `checkout.spec.ts` is the pattern.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/licences/grant.ts`, `index.ts` (+ test) -- `grantFreeLicence`; role list.
- [x] `src/modules/images/copy-source.ts`, `src/modules/downloads/client-copy.ts` (+ tests, real DB) -- one transaction as above; every matrix row, including S5 with `Promise.all`, S15, and the forced-leak case leaving no licence.
- [x] `src/app/api/images/[id]/client-copy/route.ts` route tests -- A1 200 + licence, A2 404.
- [x] `client-browse.tsx`, `client-details-panel.tsx`, `client-download-button.tsx`, `messages/en.json` (+ component test) -- A1 Download, terms note for A4 without a licence, refresh.
- [x] `src/app/(staff)/licences/page.tsx` -- "Free" for 0.
- [x] `tests/e2e/client-access.spec.ts` (matrix: skip the POST for A1) + a new `tests/e2e/free-download.spec.ts` -- a fresh client downloads a fresh free public image from the panel: the file saves, the panel turns into "Your image" with the tick, staff Licences shows the row as Free / free download; a second download adds no row.

**Acceptance Criteria:**
- Given an A1 image's panel, when the contact presses Download, then the file saves and the panel shows "Your image" with the tick without a manual reload.
- Given a free download whose copy fails, when the contact presses Download, then the panel shows the plain error and the client has no licence.

## Implementation Notes

- Implemented in this session directly from the spec (no implementation subagent).
- **Role first.** `clientCopy` asserts the contact role before the transaction: the lock key is `actor.clientId`, which a staff actor lacks, so the role-assertion test caught the lock query failing before `Forbidden`.
- **Cleanup outside the transaction.** The copy is deleted in a catch around `getDb().transaction`, so a failed grant or a failed commit both remove it.
- **`getClientCopySource` decides on `canDownload`** (was `own`), since A1 is downloadable but not own.
- **Panel.** `PanelLicence` own gained `grantsOnDownload` (true for A4 with no licence, which now also gets the current licence text). The terms link shows once, in the note, for any download that records a licence. The 4.5 placeholder, its `download.soon` string and its CSS (`.download-hint`, the disabled-button rule) are gone.
- **Seed** grants its free licences through `grantFreeLicence`.
- **S5 test at module level.** The route test's mocked cookie jar holds one session at a time, so two parallel route calls could both run as the same contact; the parallel test calls `downloads.clientCopy` with two actors of one client instead.
- **E2e on the shared seed.** The access matrix no longer POSTs a client copy for rows whose download would grant (A1, A4, A7), and expects the terms note on exactly those rows. The 5.2 test "Emil gets Not found for the seed location files" was deleted: those files are public and free, so Emil may now download them, and its POST recorded a licence for Nordlys in the shared seed. `find-images.spec.ts` checks A4's note instead of downloading it. The new `free-download.spec.ts` uses a fresh client and image.
- README: one sentence on free first downloads in the access section.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | VG/BH: the e2e "Free" check on staff Licences always passes (the title and client name contain "Free") | medium (VG pre-verified) | `toContainText("Free")` on the whole row; a "0 USD" cell would pass | patch: assert the Price cell |
| 2 | VG/BH: no test covers cleanup when the grant or commit fails after the build | medium (VG pre-verified) | The leak tests fail inside `buildClientCopy`, before `copy` is set | patch: route test with a planted grant failure |
| 3 | VG: the leak test's name suggests grant rollback | low | It fails before any grant | patch: rename |
| 4 | BH: `grantFreeLicence`'s comment says the caller holds the client lock; the seed does not | low | `seed.ts` calls it under the seed lock only, single-threaded | patch: comment names both callers |
| 5 | BH: import order in `licences.test.ts` | low | `grantFreeLicence` placed between `currentLicenceText` and `currentLicenceType` | patch |
| 6 | BH/EC: the client lock and transaction wrap every download, paid own and repeat ones too, and hold a connection during the build | low | Real, but the frozen intent chose one transaction for every download, and Design Notes accept it for a handful of contacts | reject |
| 7 | BH/EC: `getClientCopySource` reads outside `tx`, so the file's fields and the licence's title can come from different snapshots | low | Needs a staff edit within the few hundred ms of a first download; the fix adds a `tx` parameter to the images API | reject |
| 8 | BH: the S5 test would pass without the advisory lock | low | True: the partial unique index alone guarantees one licence, and the test proves the matrix outcome. Proving the lock needs timing-based tests | reject |
| 9 | BH/EC: the deleted Emil test leaves no e2e location check for a granting first download | low | The free path builds the same `buildClientCopy`, which checks for location on every copy (fail closed). Route tests check the tags, and the SC-6 seed-file e2e for Jonas remains | reject |
| 10 | BH/EC: staff Licences decides "Free" by amount, not source | false | A licence at 0 is free whatever its source; the client panel uses the same rule (`client-browse.tsx:53`) | reject |
| 11 | BH: `refreshAfter` has no unit test | low | Success is covered by `free-download.spec.ts`; the failure path returns before the refresh | reject |
| 12 | BH: no decision entry; spec and sprint status not in the diff | false | The reviewed diff excluded `_bmad-output` on purpose; both are committed with the story. Decisions are written by `/wrap-up` | reject |
| 13 | BH: the panel header comment does not mention A4's card switching after the refresh | false | The comment says the page reloads "so the panel shows the new licence and the tick" | reject |
| 14 | BH: the A4 route test asserts fewer fields than A1 | low | Same code path; A1 asserts every field | reject |
| 15 | EC: the licence is committed even if the stream to the browser then fails | low | AD-19 orders build, grant, then stream; re-downloading is free and unlimited | reject |
| 16 | EC: `copy.cleanup()` throwing replaces the original error | false | `FileStore.delete` is `rm(…, { force: true })`, which does not throw for a missing file | reject |
| 17 | EC: no licence type gives a 500 on every free download | low | The seed always creates it; checkout fails the same way | reject |
| 18 | EC: a notFound with `refreshAfter` leaves a stale panel | low | The message tells the contact to reload; adds a branch | reject |
| 19 | EC: "0 USD" claim versus the type's currency | false | The frozen intent says "its currency" | reject |
| 20 | EC: staff Licences shows no source column | false | The frozen intent asks only for "Free"; the source column belongs to 5.5's transaction log | reject |
| 21 | EC: not every access row is exercised for grant behaviour | false | Every row of the frozen matrix has a passing test (step-03 audit) | reject |

## Design Notes

The copy is built inside the transaction so the grant happens only for a copy that passed (AD-19: build, then grant, then stream). This holds a DB connection and the client lock for the ExifTool run (a few hundred ms). That is acceptable for a handful of contacts, and it is also what serialises S5. Paid own downloads take the same path for one code path; their grant step is skipped.

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: clean
- `npm test` -- expected: all pass, including the new downloads, licences, route and role-assertion cases
- `npm run test:e2e` -- expected: all pass, including free-download.spec.ts and the unchanged access matrix
