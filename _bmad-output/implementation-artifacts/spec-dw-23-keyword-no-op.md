---
title: 'A Library save that changes no keyword row records nothing (DW-23, D-129)'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `saveImageEdits` bumps `version` before it writes the keyword diff. A Library save whose only change is a keyword the image already has (in any letter case), or the removal of a keyword row the image no longer has, therefore bumps `version` and records an `image.metadata_edit` entry although nothing changed. D-129 says a write that changes nothing writes nothing and records nothing (DW-23).

**Approach:** Use the pattern `updateDraftField` already uses. Lock the image row on the same editable condition as today (`SELECT … FOR UPDATE`; Conflict when it fails), write the keyword removals and additions, and look at the rows they affected. Bump `version`, apply access and record only when fields or access were sent or a keyword row was inserted or deleted. Otherwise return the locked version. A real change behaves exactly as before. Remove the "Known gap" sentence from the `record()` comment, update the `saveImageEdits` comment, and prove the no-op cases with tests.

</frozen-after-approval>

## Implementation Notes

- `src/modules/images/edit.ts` -- `saveImageEdits` now locks the row with `SELECT … FOR UPDATE` on the same condition as before (id, loaded `version`, and ready/failed processing when metadata is sent), so every refusal is unchanged. The keyword removals and additions run next, with `.returning()`. The UPDATE, `applyAccess` and the entries follow only when fields or access were sent or a keyword row changed. `applyAccess` now runs after the keyword writes instead of before them. Both run in the same transaction on the locked row, so the result is the same.
- The DELETE still runs before the INSERT, so removing `harbour` and adding `Harbour` in one save is a real change under the case-insensitive unique index. A test pins this.
- An empty save (no fields, no access, no keywords) used to bump `version` with no entry. Now it writes nothing. The panel never sends one, because it cancels when nothing differs.
- `src/modules/activity/record.ts` -- dropped the "Known gap" sentence. Added that `saveImageEdits` and `saveAccess` do not compare fields or access with the stored values, because their callers send only changes.
- `src/modules/activity/activity.test.ts` -- 4 new tests: the no-op (a duplicate in another case, an unknown id, another image's row), the refusal while processing with no keyword written, a letter-case change, and a removal with access next to a keyword no-op. New helper `keywordRows`.
- README Vitest count: 1446 in 92 files. It said 1422 in 91 before this branch, already stale on `main` by 20 tests and 1 file.

## Review Triage Log

Pass 1: Blind Hunter.

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | The `record()` comment now claims a rule without exception | low | `saveImageEdits` with unchanged fields or access, and `saveAccess`, still bump and record; only callers keep them changed-only | patch (comment caveat) |
| 2 | The processing-refusal test sends a duplicate, so it cannot show that the keyword writes were skipped | medium | With `harbour` already present, the insert is a no-op either way | patch (new keyword plus a removal, rows and xmin asserted) |
| 3 | No test with another image's keyword id | low | The no-op decision now depends on the scoped DELETE's `returning` | patch |
| 4 | No test for a letter-case change in one save | medium | Depends on DELETE before INSERT under the unique index | patch |
| 5 | `if (!saved)` after the lock is unreachable | false | It narrows `saved` for TypeScript and guards the UPDATE's own condition. `updateDraftField` keeps the same check | reject |
| 6 | The spec is incomplete and still `in-progress` | low | On the oneshot route the spec holds only Intent and Notes; Notes are now filled in and the status is set at the end | patch |
| 7 | The ledger names only the duplicate-add path | low | The fix also covers removed rows the image does not have | patch (resolution line) |
| 8 | The panel accepts a duplicate chip, which vanishes after Save | low | `details-panel.tsx` `addKeyword` does not compare existing chips. This was there before this change | defer (DW-25) |
| 9 | The no-op test does not check the keyword rows | medium | `xmin` on `images` proves only half of "writes nothing" | patch |

