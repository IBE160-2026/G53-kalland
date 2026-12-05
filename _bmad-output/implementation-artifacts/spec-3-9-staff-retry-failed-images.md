---
title: 'Story 3.9: Staff retry failed images'
type: 'feature'
created: '2026-12-05'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '76fe8629d0fb4ea3eb7249aa33fc17af22060207'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** When generation fails (timeout, busy service, invalid output, app restart), staff can only fill in the fields by hand. There is no way to ask the AI again, neither for one image nor for every failed image in a batch (FR-16b, AD-8, AD-10, AD-12, SC-7, UX-DR-28, UX-DR-30).

**Approach:** One write function in `images` moves failed drafts back to `queued` with one conditional UPDATE, then runs the existing `generateMetadata` on each image it moved, one after another. A Server Action calls it for one image ("Try again" on the failed row) or for the whole batch ("Try the 3 failed again" in the to-do list). `saveAiResult` already keeps fields with source `staff`.

## Boundaries & Constraints

**Always:** Retry moves only rows with `status = 'draft' AND processingState = 'failed' AND aiEnabled = true`. It sets `failureReason = null` and bumps `version`, so an editor that is open on the old version cannot save over the new result. Images the UPDATE did not return are never generated, so a double submit or two staff pressing at once generate each image once. A batch retry selects its images on the server by `batchId`. It never trusts a list of ids from the client. Any staff user may retry, as with draft edits. The write function takes the `Actor` and asserts staff. The route stays thin: `requireStaff()` → zod → one module call → `revalidatePath("/upload")`. Single retry of an image that is not a failed draft throws `Conflict` (refused, nothing changes). A batch retry with no failed drafts left returns 0 and refreshes the page. The generation input labels as embedded only the title, description and alt text whose source is `embedded`. A staff-written value is not sent as "embedded metadata". All new strings go in `messages/en.json`. Buttons use plain verbs and counts with nouns: "Try again", "Try the {n} failed again" (with a plural form for one).

**Never:** No schema change or migration. No worker or background job: generation stays inline in the request (AD-12, v1). No change to `saveAiResult`, the ai module, the prompt or the mock. No retry from the Library or the Details panel. No retry of published, archived, ready or still-processing images.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| One failed draft | "Try again" on its row; mock succeeds | `queued` → generated → `ready`, `failureReason` null | N/A |
| Fails again | retry of a file whose name contains `fail` | `failed` again with the new reason; embedded fields unchanged | NFR-7 failure message on the row, as today |
| Not retryable | single retry of a published, ready or generating image | nothing changes | `Conflict` → "Someone changed this at the same time. Reload the page and try again." |
| Batch | batch with 3 failed drafts, 1 ready, 1 published | the 3 are retried; ready and published rows untouched (same `version`, same fields) | N/A |
| Staff-edited title (SC-7) | failed draft with `titleSource = staff`; retry succeeds | title kept with source `staff`; description, alt text and AI keywords replaced; staff keyword rows kept | N/A |
| Double submit | two retries of the same image at once | generated once (one AI run recorded) | second call: `Conflict` |
| Contact | a contact calls the action | refused by `requireStaff()` | forbidden |

</frozen-after-approval>

## Code Map

- `src/modules/images/generation.ts` -- `generateMetadata` (claim `queued` → generating → save/markFailed, never throws), `buildMetadataText` (filter Title/Description/Alt text to `*Source === 'embedded'`), `saveAiResult` (keepStaff; unchanged). Add `retryFailedImages` here.
- `src/modules/images/index.ts` -- export the new function.
- `src/modules/images/edit.ts:142-170` -- the conditional-UPDATE + `version` bump + `Conflict("errors.saveFailed")` pattern to copy. Edits are allowed only while `processingState` is ready/failed, so edits during a retry are refused already.
- `src/modules/auth` -- `assertStaff`, `Actor`. `src/modules/shared/errors` -- `Conflict`, `toFormState`.
- `src/app/(staff)/upload/actions.ts` -- add `retryFailedAction({ imageId } | { batchId })` following `publishUploadAction`; returns `FormState`.
- `src/app/(staff)/upload/file-row.tsx` -- a failed stored row gets a secondary small "Try again" button beside the row link, as `file-row-extra` sits beside it for duplicates (links and buttons never nest). It is pending/disabled while the action runs. An error shows on the row's message line.
- `src/app/(staff)/upload/batch-sidebar.tsx` -- under the `failed` to-do item, a secondary button "Try the {n} failed again" (only with an open batch, `counts.failed > 0`), pending while it runs, and the error shown under it.
- `src/app/(staff)/upload/batch-progress.ts` -- `kindOf`, `rowMessage`; no change expected.
- `messages/en.json` (`upload` ~line 290-330; `errors.conflict` line 643) -- new keys `upload.retry.one`, `upload.retry.batch` (ICU plural), `upload.retry.pending`.
- `src/app/globals.css` (`.file-row-extra` line 540, `.todo-*` line 662-753) -- spacing for the two buttons only.
- Tests: `src/modules/images/generation.test.ts` (helpers `upload`, `imageRow`, `keywordsOf`, `runsOf`, `claimedRow`; mock fails on `fail` in the filename) and `src/app/(staff)/upload/actions.test.ts` (logged-in Ida, mocked `next/cache`, `createLibraryImage`).

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/generation.ts`, `src/modules/images/index.ts` -- `retryFailedImages(actor, { imageId } | { batchId }): Promise<number>`: one UPDATE … RETURNING to `queued`, then `generateMetadata` on each returned id in turn; single target with 0 rows → `Conflict("errors.conflict")`. Filter staff-sourced text out of `buildMetadataText`.
- [x] `src/modules/images/generation.test.ts` -- every matrix row at module level, including the staff-title row, the untouched rows in a batch, and the double submit (`Promise.all` of two retries → one new run).
- [x] `src/app/(staff)/upload/actions.ts`, `actions.test.ts` -- `retryFailedAction`, with zod (`z.uuid()`) and tests: invalid input → `errors.validation`, refused image → the conflict key, success revalidates `/upload`, a contact is refused.
- [x] `src/app/(staff)/upload/file-row.tsx`, `batch-sidebar.tsx`, `messages/en.json`, `src/app/globals.css` -- the two buttons with pending state and the error message.

**Acceptance Criteria:**
- Given `npm run lint`, `npm run typecheck` and `npm test`, when they run, then all pass.
- Given a batch uploaded with `MOCK_FAIL=true` and the app restarted without it, when staff press "Try the {n} failed again", then the rows end as Ready and the to-do list no longer shows failed files.

## Implementation Notes

- `src/modules/role-assertions.test.ts` lists every exported module write function, so `retryFailedImages` was added to its staff-only list (outside the Code Map; the test failed without it).
- `RetryTarget` stays a module-private type: nothing outside `generation.ts` uses it.
- A refused retry's message is kept with the row state it was refused in, and the action refreshes `/upload` on Conflict. So after a real conflict the row usually shows its new state straight away, instead of the message.
- The batch label for one file reads "Try the failed file again"; the pending label reads "Trying again – up to 30 seconds per image".
- The e2e test (`tests/e2e/upload.spec.ts`, Story 3.9) proves the buttons render and the row ends Failed again with the mock. It cannot prove on its own that the server ran a second generation; `generation.test.ts` covers that.

## Spec Change Log

## Review Triage Log

Review pass 1 (Blind Hunter BH, Edge Case Hunter EC, Verification Gap VG).

| Finding | Verdict | Evidence | Route |
|---|---|---|---|
| EC1: `{ imageId: "bad", batchId: <uuid> }` passes the non-strict union as a batch retry | low | `z.object` strips unknown keys, so the second member matches; direct fix `z.strictObject` | patch |
| BH3: a refused retry does not refresh `/upload` | low | `retryFailedAction` returns before `revalidatePath` on Conflict; `saveBatchSettingsAction` already revalidates on Conflict | patch |
| BH2 / EC5 / VG other: `retryError` in `file-row.tsx` is never cleared and can replace a later failure reason | low | State survives the row changing kind; fix ties the error to the row state it belongs to | patch |
| BH6: no test that a batch retry leaves other batches alone | low | The batch test uses one batch; test-only addition | patch |
| VG1 / BH7: `buildMetadataText` filter tested for Title only | low | `TAGS` has no description/alt text; a wrong source column would pass; test-only addition | patch |
| VG2 / BH8: neither retry button is exercised by any test | low | No component tests; `tests/e2e/upload.spec.ts` never presses a retry button; one e2e test added | patch |
| BH9: contact test asserts an assumed `version: 1` | low | Direct fix: compare with the row read before | patch |
| BH1 / EC2: inline batch retry can take n × 30 s and leave images queued if the request dies | low | The spec's Design Notes accept this for v1 and name `failInterruptedGenerations` as the recovery; a cap would change the spec | reject |
| EC3: images waiting their turn have no lease, so a restart marks them interrupted | false | `failInterruptedGenerations` runs only at app start, when the request doing the retry has already died; there is one app instance in v1 | reject |
| BH4 / EC4: a row "Try again" pressed during a batch retry gives the conflict message | low | Real but rare. With the Conflict refresh patched, the rows then show their true state; a shared pending state across the sidebar and the list adds new surface | reject |
| BH5 / BH14 / EC9: a batch retry with nothing left (or an unknown batch id) gives no message | low | The spec says return 0 and refresh; the UI only offers the button for an open batch with failed rows | reject |
| BH10: "Try the # failed again" has no noun | false | That is the UX wording verbatim (EXPERIENCE.md line 72: "Try the 3 failed again") | reject |
| BH11: success not announced, focus lost while disabled | low | The file list is already a live region (file-row.tsx comment); `loading` + `disabled` is the house pattern (client forms, details panel, batch settings) | reject |
| BH12: `.todo-retry` margin copies the to-do layout as numbers | low | Cosmetic; no other caller | reject |
| BH13: spec sections empty, sprint status still in-progress | false | Filled in by later workflow steps and `/wrap-up` | reject |
| EC6 / EC7: a rejected action promise inside the transition is not caught | low | Same as every other `startTransition` caller (e.g. `upload-details.tsx`); the staff error boundary shows the NFR-7 page error | reject |
| EC8: `RetryBatch` unmounts when the failed count reaches 0 before its error shows | low | Counts change only after a refresh, which comes only with success or Conflict, so an error and a zero count do not meet in practice | reject |
| EC10: no owner check, so any staff can retry another's batch | false | The spec says any staff may retry, as with draft edits | reject |

## Design Notes

Generation stays inline: the action waits until each retried image is saved or failed, then refreshes `/upload`. With the mock this is instant. With Claude, a batch of n failed images can take up to n × 30 s, and the button says so with its pending label. A two-step design (queue, then generate per image from the browser) would show each row move. But it adds a second action and can leave images `queued` if the tab closes, so it is left out. If the request dies mid-batch, the images still `queued` become `failed`/`interrupted` at the next app start (`failInterruptedGenerations`), the same as for uploads.

## Verification

**Commands:**
- `npm test` -- expected: all pass, including the new tests
- `npm run lint && npm run typecheck` -- expected: clean
