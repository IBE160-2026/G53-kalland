---
title: 'An image no longer stays generating after a restart within its lease (DW-19)'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
route: 'oneshot'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `failInterruptedGenerations` (`src/modules/images/generation.ts:204`) runs only at app start and fails a `generating` image only when its 60 s lease has run out. A restart less than 60 s after a claim (for example `docker compose restart` during an upload) leaves the image `generating` until some later restart, and no edit, publish, retry or discard path accepts that state (DW-19, pre-freeze review L1).

**Approach:** The app runs as one process (no FR-15 worker), so every `generating` image found at startup was interrupted. Fail every `queued` and every `generating` image at startup as "interrupted", whatever its lease. Add a test that proves an image with a live lease is failed too.

</frozen-after-approval>

## Implementation Notes

- `generation.ts`: drop the lease condition from the WHERE; the function takes a `Tx` first argument (AD-20) so a test can run it in a rolled-back transaction. `instrumentation.ts` passes `getDb()`. Comments in both files and AD-12 in `ARCHITECTURE-SPINE.md` say "every `generating` image" instead of "with an expired lease".
- Test isolation: test files share one database and run in parallel, and many of them hold `generating` rows (publish, discard, edit, upload actions, activity) or have `generateMetadata` in flight. Run for real, the new rule would fail those rows. So `generation.test.ts` runs the function inside a transaction it rolls back (the licences.test.ts pattern), asserting through the transaction: a `queued` row, an expired lease and a live lease are failed; `ready`, `uploading` and `failed`/`timeout` controls stay as they were. Until the rollback, the UPDATE locks other files' `queued`/`generating` rows, so their writes wait a few milliseconds. `instrumentation.test.ts` mocks `failInterruptedGenerations` and checks that `register()` calls it with the db and the start time, so its `register()` calls change no other file's rows.
- The lease (`LEASE_MS`, `leaseUntil`) is still written at claim; its comment now says only the FR-15 worker would read it.
- This also resolves the legacy spec-1-6 deferred item ("Make the Vitest suite immune to `failInterruptedGenerations`…"); per the ledger rule, old entries are not edited, so DW-19's resolution names it.
- Follow-up (DW-24): with nothing failing other files' `queued` rows any more, the "`queued` … is left out" comments in `actions.test.ts`, `publish.test.ts` and `discard.test.ts` no longer hold; `queued` can return to those lists.
- Verified: typecheck and lint clean; Vitest 91 files, 1422 tests passed, run as a separate Compose project (`crm-dam-dw19-test`, own image tag) so the other worktree's `crm-dam-test` stack was not touched.
- Decision: AD-12's startup rule changes, so `/wrap-up` records a D-xxx in the main folder's `docs/process/decisions.md`.

## Review Triage Log

Blind Hunter, one pass (9 findings):

- medium, patched: the rolled-back test still row-locks other files' `queued`/`generating` rows until rollback. Real, but only for milliseconds; a deadlock needs another transaction that locks two such rows, and none was found. The test comment now says so. A separate sequential Vitest project would be more machinery than the risk calls for.
- low, patched: `LEASE_MS` comment described protection the startup no longer uses; it now says only the FR-15 worker would read the lease.
- low, patched at finalize: DW-19 still `open` in the ledger.
- low, patched in DW-19's resolution: the legacy spec-1-6 deferred item is the same problem; old entries are not edited.
- low, patched: instrumentation test name promised more than it checks; renamed, and `now` is bounded on both sides.
- low, patched: only one control row; `uploading` and `failed`/`timeout` controls added.
- low, rejected: a second app instance on the same database would fail live generations. AD-12 states the one-process rule and Compose runs one app container; the image stays retryable.
- false: no D-xxx yet. `/wrap-up` writes decisions in the main folder's `docs/process/` (D-013, D-016); noted above.
- low, partly patched: spec gaps. The one-shot template leaves out AC and Verification by design; the follow-up now names DW-24. `docs/pre-freeze-review.md`'s "Later" table has no status column; the ledger tracks DW-19.
