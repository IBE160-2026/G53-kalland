# Session 2026-11-30: fix-flaky-stale-tab-save

- **Story/task:** CI failure on PR #92 (story 5.3); the fix belongs to S-3.4 (Library editing)
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (19:57–20:11)
- **Transcript:** [transcripts/2026-11-30-e9d32ce3.md](../transcripts/2026-11-30-e9d32ce3.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/949-2026-11-30-20-11-44-fix-flaky-stale-tab-save.md](../../../.logs/marthekalland3/949-2026-11-30-20-11-44-fix-flaky-stale-tab-save.md)
- **Branch and PR:** `story/5.3-free-licence`, #92 (open at wrap-up; merged by the user's request right after)
- **Commits:**
  - `eee9ca8` fix(library): keep Save changes disabled until a refused save has reloaded [S-3.4]
  - `63cd582` Logg: fix-flaky-stale-tab-save

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Re-run the failed jobs (flaky tests) | Accepted, then went further | The stale-tab test failed again, so it needed a fix |
| Fix the race in `details-panel.tsx` (refresh in a transition, disable Save while pending) | Accepted | Fixes the cause, not the test; the same race could hit a user who clicks fast |
| Leave the one-off `a11y` and `walls` flakes for now | Accepted | Each failed once; logged as open items |
| Commit, push, then `/wrap-up` before the merge (the user asked for merge, then wrap-up) | Adjusted order | The `Logg:` commit and the PR description update then land in PR #92 before it merges |

## Bugs found in AI-generated code
- **Library stale-version retry race (story 3.4 code).** Found through CI: `library.spec.ts:220` failed in two CI runs on PR #92 and earlier once on story 4.5 (cause not found then). Comparing the failing run with a passing one on the same PR showed only `.logs/` files differed, so the failure was flaky. Reading `details-panel.tsx` showed that after a refused save `router.refresh()` ran outside the transition, and the design-system `Button`'s `loading` only sets `aria-busy`. So Save changes was clickable before the current version had loaded, and a quick retry was refused again. Fixed in `eee9ca8` (refresh inside `startTransition`, `disabled={pending}` on Save changes). Verified with the full Docker suite: 923 Vitest and 219 Playwright tests pass.

## Decisions
None
