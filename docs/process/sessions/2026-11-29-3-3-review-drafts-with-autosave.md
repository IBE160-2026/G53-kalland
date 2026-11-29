# Session 2026-11-29: 3.3-review-drafts-with-autosave

- **Story/task:** Story 3.3 (Staff review drafts with autosave)
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (19:07–19:45)
- **Transcript:** [transcripts/2026-11-29-8a84574c.md](../transcripts/2026-11-29-8a84574c.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/963-2026-11-29-19-46-57-3-3-review-drafts-with-autosave.md](../../../.logs/marthekalland3/963-2026-11-29-19-46-57-3-3-review-drafts-with-autosave.md)
- **Branch and PR:** `story/3.3-review-drafts-with-autosave`, #76 (open)
- **Commits:**
  - `3d988d3` feat(upload): check and correct drafts with autosave [S-3.3]
  - `5311266` docs(story): story 3.3 spec, review triage, deferred work and sprint status [S-3.3]
  - plus the `Logg: 3-3-review-drafts-with-autosave` commit

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Build Story 3.3 next (next in sprint order) | Accepted (user's choice) | 3.3 follows 3.2 in `sprint-status.yaml` |
| Create the worktree from this session and keep working here | Accepted (user's choice) | D-016 needs a worktree for code; one session kept the context |
| Add one nullable `place_name` column now (migration 0010) instead of leaving place name to Story 3.10 | Accepted (user's choice) | The AC lists place name as editable; 3.10 is a bonus story and may be cut |
| Keep the ~2,100-token spec whole | Accepted (user's choice) | One user goal; splitting would leave the AC unmet |
| Weaken the client-access test from bare words to data keys for latitude/longitude | Accepted for now, root cause deferred | Every page gets every message; the proper fix (client pages get only their messages) is larger than this story |
| A `slow` file-name hook in the mock AI provider (test-only) | Accepted | E2E has no DB access, and the mock finishes at once; without it the read-only state could not be tested |
| 22 review findings | Adjusted: 12 fixed (10 fixes), 1 deferred, 9 rejected | See the spec's Review Triage Log; the fixed ones are listed under "Bugs" below |
| The build workflow's final step makes a local commit | Rejected | CLAUDE.md: commit only when the user asks (`/wrap-up`) |

The user did not reject or correct any suggestion in this session; every choice above was made from the options offered.

## Bugs found in AI-generated code
- **Missing UI tests for two matrix rows** ("Save fails", "Not ready"). Found by the matrix audit after implementation (every row of the spec's edge-case table checked against the tests). The implementation subagent then added a two-tab conflict e2e test and a generating-draft e2e test (via the `slow` mock hook).
- **Bugs found by the three parallel reviewers and fixed by the same subagent:**
  - Publish and Next image went on after a failed or refused save, so an old value could be published or a typed value lost.
  - The missing-metadata dialog decided from server props from before the pending saves.
  - A draft that turned ready while open kept showing its pre-AI fields.
  - A failed save could later overwrite a newer value of the same field.
  - A failed keyword add cleared the typed keyword.
  - "Next image" could target a duplicate row and leave a focus flag set.
  - Coordinates like ".5" were refused.
  - A unit test slept 4.5 s for real.
  - The page read the same image twice.
  - The heading dash was hard-coded instead of being in `messages/en.json`.
- New e2e tests cover Publish straight after typing and Next blocked by a refused value. Full suite after the fixes: Vitest 664/664 and Playwright 157/157.

## Decisions
- [D-076](../decisions.md): place name as one `images.place_name` column, added in Story 3.3; a `slow` mock hook for tests.
