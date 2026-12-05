# fix-flaky-stale-tab-save

## 2026-11-30 kl. 20:11 — marthekalland3

### Task
The user asked to fix the failing CI on PR #92 (story 5.3), then commit, push, merge and wrap up.

### Plan
- Compare the failing CI run with the passing one on the same PR.
- Re-run the failed jobs once; since one test failed again, find its cause and fix it.
- Run typecheck, lint and the full Docker test suite before committing.

### Result
- The failing run (on `e49c226`, which only adds `.logs/` files) differed from a passing run on `1417f67` only by log files. So the e2e tests were flaky, not broken by story 5.3. Run 1 failed `a11y.spec.ts:205` (axe `document-title`) and `library.spec.ts:220` (stale-tab save). The re-run failed `library.spec.ts:220` again and `walls.spec.ts:70` (Enter/Space on a tile).
- Cause of the stale-tab flake: after a refused save, `details-panel.tsx` called `router.refresh()` outside the transition, and the **Save changes** button's `loading` prop only sets `aria-busy`. So Save was clickable before the current version arrived, and a fast retry sent the stale version again.
- Fix in `src/app/(staff)/library/details-panel.tsx`: `startTransition(() => router.refresh())` and `disabled={pending}` on Save changes. Commit `eee9ca8` `fix(library): keep Save changes disabled until a refused save has reloaded [S-3.4]`, pushed to PR #92.
- Verified: typecheck and lint pass; the Docker suite passes, 923 Vitest and 219 Playwright tests.
- Closes the stale-tab part of the 4.5 flakiness item in `issues.md`.

### Open items
- Flaky e2e `a11y.spec.ts:205` (axe `document-title` on Upload with a file row) failed once in CI on PR #92.
- Flaky e2e `walls.spec.ts:70` (contact tile opens with Enter, closes with Space at 1024 px) failed once in CI on PR #92.
- Archive/Restore in `details-panel.tsx` (`changeStatus`) also calls `router.refresh()` on a Conflict outside the transition; same pattern, not changed.
- The find-images "filters apply at once" flake from story 4.5 is still unexplained.

## 2026-12-05 kl. 11:44 — marthekalland3

### Task
The user asked to fix the merge conflict on PR #107, then to check the other open PRs for conflicts and merge them if possible. After #109's CI showed the stale-tab save test failing again, the user asked for a fix branch for it, and then a wrap-up.

### Plan
- Merge `origin/main` into each PR branch in its worktree, resolve conflicts, push, and merge with `.claude/scripts/finish.sh` one PR at a time.
- For the flaky test: reproduce it locally with `--repeat-each` on the `crm-dam-test` stack, keep the error context, find the cause, then fix it in the test.

### Result
- PR #107 (`fix/library-failed-tag-published`) and #108 (`fix/library-tile-scroll-1024`): the only conflict was the README test-count sentence. Resolved by adding both sides' deltas from the merge base (merge commits `8b978eb`: 1012 Vitest / 72 files / 244 Playwright; `dfbc79d`: 245 Playwright). #109 (`chore/remove-cut-placeholders`) merged without conflicts. All three are merged, worktrees removed, local branches deleted.
- #109's first CI run failed `library.spec.ts:272` (stale-tab save retry); the run after merging `main` passed. The cause was not #109's change.
- Reproduced locally: 2/40, 2/30 and 1/60 failures. The failure snapshot showed Place name `Bergen60.39` and Latitude empty: after the refused save, the panel reloads the version and then moves focus back to Place name (`focusTarget = "lastEdited"`), and the test was already typing Latitude. The retry was refused for an invalid position. This is a different race from the one fixed on 2026-11-30 (Save enabled too early).
- Fix (test only): `await expect(panel.getByLabel("Place name")).toBeFocused()` before filling Latitude. 60/60 passed after the fix. Commit `69e3bc1` `test(e2e): wait for focus to return before retrying a stale save [S-3.4]`, PR #110 (open).
- One local re-run without a stack reset failed all 40 runs at login (`Incorrect email or password` after many Ida logins); resetting the stack fixed it. Not a product bug.

### Open items
Ingen.
