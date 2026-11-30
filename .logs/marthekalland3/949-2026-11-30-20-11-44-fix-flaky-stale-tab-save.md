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
