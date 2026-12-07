---
title: 'A write that changes nothing records nothing in the action log (D-129)'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
route: 'dispatch'
baseline_commit: 'ae41073ea9eb25389ea2191fd6c24bdd73d6e456'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Write functions disagree on whether a save that changes nothing is an action (epic-6 retro P1). `setStaffStatus`, the licence settings and `removeAiKey` write and record nothing for a no-op. Client and contact status changes, identical re-saves of clients, contacts, staff users and AI settings, a duplicate keyword add or an empty keyword remove on a draft, and a batch apply over unchanged drafts still write (bump `version`) and record an entry. D-129 chose one rule: a write that changes nothing writes nothing and records nothing.

**Approach:** Write the rule once in the contract comment of `record()`. Make each function above detect its no-op, then skip the update, the `version` bump and the entry, following the `setStaffStatus` and `saveLicenceSettings` pattern. Prove each case with a test.

## Boundaries & Constraints

**Always:**
- A no-op still validates input first and still refuses what it refused before: an unknown id gives `NotFound`, a stale `version` or a draft that is not editable gives `Conflict("errors.saveFailed")`, and invalid input gives `Validation`/`DraftFieldInvalid`.
- A real change behaves exactly as today: same write, same entry, same label.
- "Changed" compares the normalised values the function would write (after trim, `normaliseEmail`, `normaliseOrgNumber`, `"" → null`).
- Functions keep their signatures and return shapes. A no-op returns what a caller needs to carry on: `updateDraftField` returns the unchanged current version, and `saveAiSettings` returns `{ keySaved: false }`.

**Never:**
- No schema change or migration, and no new action type.
- No change to `saveImageEdits` or `saveAccess` (see Design Notes). No change to the batch row save in `saveBatchRow`, which is not logged.
- Do not touch the UI.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Status unchanged | `setClientStatus`/`setContactStatus` to the current status | no write, no entry | unknown id → `NotFound` |
| Status changed | to the other status | as today: one entry | — |
| Identical re-save | `updateClient`/`updateContact`/`updateStaffUser` with values that normalise to the stored ones | no write, no entry | invalid → `Validation`; unknown → `NotFound` |
| AI settings re-save | same provider/model/effort, empty key; also no row and all choices `""` | no write (`updatedAt` unchanged), no entry, `{ keySaved: false }` | invalid → `Validation` |
| AI key entered | any non-empty key | writes and records, as today | — |
| Duplicate keyword | `updateDraftField` adds a keyword the draft has in any letter case | no bump, no entry, returns the current version | stale version / not editable → `Conflict` |
| Empty remove | remove a keyword id the draft does not have | same as the duplicate keyword | same |
| Batch apply | drafts whose visibility, price tier, client set and shared keywords already equal the settings | not bumped, no entry; `applied` counts only the changed drafts | — |

</frozen-after-approval>

## Code Map

- `src/modules/activity/record.ts` -- `record()` contract comment: add the no-op rule.
- `src/modules/accounts/staff.ts:131-152` -- `setStaffStatus`: the pattern to copy (`ne(users.status, status)`, then an existence check for `NotFound`). `updateStaffUser` (~:80) records every re-save.
- `src/modules/accounts/clients.ts` -- `updateClient` and `setClientStatus` record every call. `checkClientInput` returns the normalised values to compare.
- `src/modules/accounts/contacts.ts` -- `updateContact` and `setContactStatus`, the same.
- `src/modules/ai/settings.ts` -- `saveAiSettings` upserts and records every save. `readRow()` gives the current row. `removeAiKey` already follows the rule.
- `src/modules/licences/settings.ts` -- `saveLicenceSettings`: a reference for the rule; leave it unchanged.
- `src/modules/images/edit.ts:148-180` -- `updateDraftField`: the conditional UPDATE bumps `version` before the keyword insert/delete. The insert uses `onConflictDoNothing` (case-insensitive unique), so a duplicate inserts 0 rows.
- `src/modules/images/batch-settings.ts:171-205` -- `applyBatchSettings`: bumps every draft, calls `applyAccess`, replaces the `shared` keywords and records per draft.
- `src/modules/images/publish.ts` -- `applyAccess`; reuse it as is for the changed drafts.
- `src/modules/activity/activity.test.ts` -- the action-log tests (helpers `onlyEntry`, `entriesFor`); the no-op tests go here.
- `src/modules/images/edit.test.ts`, `batch-settings.test.ts`, `src/modules/ai/settings.test.ts` -- check for assertions on version bumps or counts that the change breaks.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/activity/record.ts` -- add to the contract comment: a write that changes nothing writes nothing and calls `record()` not at all (D-129) -- one written rule.
- [x] `src/modules/accounts/clients.ts` -- `setClientStatus`: add `ne(status)` and an existence check. `updateClient`: compare with the current row and skip when equal. Update the comments.
- [x] `src/modules/accounts/contacts.ts` -- the same for `setContactStatus` and `updateContact`.
- [x] `src/modules/accounts/staff.ts` -- the same for `updateStaffUser`.
- [x] `src/modules/ai/settings.ts` -- `saveAiSettings`: with no key entered and choices equal to the saved row (or no row and all choices empty), return without writing.
- [x] `src/modules/images/edit.ts` -- `updateDraftField` for keyword patches: do the insert/delete first and look at the affected rows. With 0 rows, check that the image is an editable draft at `input.version` (else `Conflict`) and return that version. Otherwise bump and record as today.
- [x] `src/modules/images/batch-settings.ts` -- `applyBatchSettings`: per draft, compare visibility, price tier, client set and shared keywords with the settings. Bump, apply and record only the drafts that differ. Update the comment.
- [x] `src/modules/activity/activity.test.ts` -- one test per Matrix row: no entry, and `version`/`updatedAt` unchanged where relevant. Plus a test that a mixed batch apply records only the changed drafts.

**Acceptance Criteria:**
- Given any function in the Matrix, when it is called with values that change nothing, then `action_log` gains no row and the subject row is not updated.
- Given the same functions, when they are called with a real change, then the existing tests still pass unchanged.
- Given `src/modules/role-assertions.test.ts`, when the suite runs, then no new exported function is unclassified.

## Implementation Notes

- `updateDraftField` (keyword patches) checks first that the image is an editable draft at `input.version`, locking the row (`SELECT … FOR UPDATE`), and then does the insert/delete. The task said insert first and check only on 0 rows, but an insert for an unknown image id fails on the foreign key instead of giving `Conflict`. Checking first keeps the old refusal for every case and returns the version that stays.
- `updateClient`, `updateContact`, `updateStaffUser` and `saveAiSettings` read the current row with `FOR UPDATE` in their transaction and compare it with the normalised values. Contacts and staff users share `samePerson` in `contacts.ts` (not exported from the module's index, so `role-assertions.test.ts` is unaffected).
- `applyBatchSettings` selects the batch's drafts with `FOR UPDATE` (in id order) and, per draft, compares visibility, price tier, the client set and the `shared` keyword rows with what the apply would leave: the settings' keywords minus those the draft already has from another source in any letter case, since the apply skips those. Only a differing draft is bumped, applied and recorded.
- The AI settings no-op tests are in `src/modules/ai/settings.test.ts`, not `activity.test.ts`: the settings row is per tenant, and that file runs under a tenant of its own so a saved row never reaches other files' generations (as the header of `activity.test.ts` already says).
- No-op tests check the row's `xmin`, which every UPDATE changes even with the same values, as proof that nothing was written.
- The deferred Library-save gap is DW-23 in `deferred-work.md`.

## Spec Change Log

## Review Triage Log

Pass 1: Blind Hunter, Edge Case Hunter, Verification Gap.

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | blind | The review diff leaves out the spec file | false | The spec is the claims file, given only to the edge-case layer on purpose; it is not code under review. | reject |
| 2 | blind | DW-23 suggests insert-first, the approach the Implementation Notes reject | low | DW-23 text says "inserting the keywords first"; an insert for an unknown id fails on the foreign key. Text correction. | patch |
| 3 | blind | No DW entry for the batch row's version bump on a no-op apply | false (out of scope) | The frozen Never excludes `saveBatchRow`; batch saves are not logged. | reject |
| 4 | blind | The `record()` comment states the rule with no known exception | low | `saveImageEdits` keeps a no-op path (DW-23). One clause fixes it. | patch |
| 5 | blind | `updateDraftField` header still says "one conditional UPDATE" | low | Keyword patches now lock with a SELECT and may return before any UPDATE. | patch |
| 6 | blind | `saveAiSettings` comment says "every choice the environment default"; the code compares empty choices | low | The code compares against `null`; an explicit choice equal to the env default still writes. | patch |
| 7 | blind | `updateClient` no-op breaks silently if a field is added to `checkClientInput` but not the select | false | `current[key]` with a key missing from the select's type fails `npm run typecheck`. | reject |
| 8 | blind + verification-gap | `draftMatches` branches untested: a client-only change, a restricted re-apply with clients and keywords, a settings keyword the draft has from another source | medium | Pre-verified (verification-gap): removing the client-set check fails no test; a client-only apply would then keep the old restricted list. | patch |
| 9 | blind | Removing another image's keyword id is not tested | low | The delete is scoped by `imageId` (pre-existing behaviour); unlikely in use, only a test. | reject |
| 10 | blind | `applyBatchSettings` makes 2×N queries while holding the draft locks | low | One extra query per draft versus before; batch sizes are small and the fix adds grouping code. | reject |
| 11 | edge-case | `removeKeyword` with a non-UUID id gives a raw 22P02 | false | `updateDraftFieldAction` validates `keywordId: z.uuid()` (`upload/actions.ts:107`); the behaviour is unchanged from before. | reject |
| 12 | edge-case | A skipped non-public draft keeps a stale `visibleToAllSince` | false | Every writer (`uploads.ts:146`, `applyAccess`) sets it null for a non-public image, so a non-public draft never holds one. | reject |
| 13 | verification-gap | No test changes exactly one AI choice over a saved row | medium | Pre-verified: dropping one comparison fails no test; a single-choice change would then not save. | patch |
| 14 | verification-gap | No test checks the version bump and entry of a real keyword removal | medium | Pre-verified: a removal short-circuited as a no-op passes every test. | patch |

## Design Notes

- `saveImageEdits` and `saveAccess` stay out of scope. The Library panel sends only changed fields and access, and `saveAccess` serves only the seed and the tests. The one remaining no-op path is a Library save whose only change is a duplicate keyword. Add it to `deferred-work.md` as a low-severity DW entry, so the gap is written down and not hidden.
- An entered AI key counts as a change, even when it equals the saved one: comparing would mean decrypting it, and typing a key is a deliberate act.
- A batch apply's changed draft that is still `uploading` gets its entry as today. It is a real change, and if the upload is later rejected, the entry stays, as a discard's does (D-111).

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean.
- Vitest in the Compose test stack (the command in README "Tests") -- expected: all pass, including the new no-op tests. Update the README test count.
