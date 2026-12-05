# Session 2026-12-05: flaky stale-tab save test; README conflicts on PRs 107/108; merged PRs 107, 108, 109

- **Story/task:** S-3.4 (stale-tab save test); merging #107 (S-3.4), #108 (S-4.7), #109 (D-096)
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (10:24–11:32)
- **Transcript:** [transcripts/2026-12-05-6f77bdd5.md](../transcripts/2026-12-05-6f77bdd5.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/949-2026-11-30-20-11-44-fix-flaky-stale-tab-save.md](../../../.logs/marthekalland3/949-2026-11-30-20-11-44-fix-flaky-stale-tab-save.md) (section 2026-12-05)
- **Branch and PR:** `fix/flaky-stale-tab-save`, #110 (open). Also merged this session: #107, #108, #109
- **Commits:**
  - `8b978eb` Merge remote-tracking branch 'origin/main' into fix/library-failed-tag-published (README conflict resolved)
  - `dfbc79d` Merge remote-tracking branch 'origin/main' into fix/library-tile-scroll-1024 (README conflict resolved)
  - `c90c11c` Merge remote-tracking branch 'origin/main' into chore/remove-cut-placeholders
  - `69e3bc1` test(e2e): wait for focus to return before retrying a stale save [S-3.4]

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Resolve the README test-count conflicts by adding each side's delta from the merge base (1008/71/241 → 1012/72/244, then 245) | Accepted | Both sides only changed the counts; taking either side would have dropped the other's tests |
| Merge the PRs one at a time with `finish.sh`, re-checking each next PR against the new `main` | Accepted | Each merge could create a new conflict; #108 did |
| Treat #109's red CI as a flaky test, not a #109 bug, and re-run by merging `main` | Accepted | #109 only removes unused placeholders; the failing test is in the Library details panel; the re-run passed |
| Reproduce with `--repeat-each` and keep the error context before changing anything | Accepted | CI keeps no trace; the snapshot showed the real cause |
| Fix the test (wait for focus) instead of changing the panel's focus handling | Accepted | Only a script types inside the short refresh window; the focus return is intended behaviour |

## Bugs found in AI-generated code
- `library.spec.ts:272` (written with AI in S-3.4) raced the panel's focus return after a refused save: Latitude input sometimes landed in Place name, so the retry was refused. Found from #109's CI failure and reproduced locally (2/40, 2/30, 1/60); fixed in #110 by waiting for focus (60/60 pass). An earlier fix for the same test (2026-11-30, PR #92) addressed a different race.
- Claude's own slip: the first local run "with the fix" ran without it, because the edit was refused (file not read first). Caught from the tool result; the run was counted as a baseline and redone.

## Decisions
None
