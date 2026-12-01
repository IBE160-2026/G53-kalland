# Session 2026-12-01: after-the-spine

- **Story/task:** – (status after the spine, grading check, `bmad-correct-course`)
- **Prompts:** [prompts/2026-12-01.md](../prompts/2026-12-01.md) (19:55–20:20, plus the wrap-up)
- **Transcript:** [transcripts/2026-12-01-662557a3.md](../transcripts/2026-12-01-662557a3.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/943-2026-12-01-20-20-33-after-the-spine.md](../../../.logs/marthekalland3/943-2026-12-01-20-20-33-after-the-spine.md)
- **Branch and PR:** `docs/correct-course-2026-12-01`, #101 (open)
- **Commits:**
  - `7dd2c15` docs(planning): sprint change proposal after the spine (D-096, D-097)
  - `7bbeb7e` docs(planning): bring PRD, epics, sprint status and project plan in line with D-096
  - `67d500f` Logg: after-the-spine

Also written in this folder: [grading-checks/2026-12-01.md](../grading-checks/2026-12-01.md) (the first grading check: 4.55, an A by 0.05).

**Measured pace.** Active session time from the prompt-log timestamps: the spine took ~28–32 h against ~99 h estimated. Epic 1 took ~7 h against ~45 h, and Epic 7 ~5.4 h against ~7.5 h. The table per epic is in the [Sprint Change Proposal](../../../_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-01.md).

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Freeze at the end of 2026-12-10 | Accepted | Leaves 12-11 to 12-15 for fixes, the README re-run and the reflection report (30 % of the final grade) |
| Build order: 3.7 → 3.8 → 3.9 → 5.6 → 5.7 → 4.8; 5.7 moved ahead of 4.8, cheap bonus stories first in the if-time list | Accepted | Revoke adds the S11–S14 access-rule tests; 4.8 re-adds a page D-095 just removed |
| Cut 2.6 Staff accounts and 6.2 Licence settings permanently | Adjusted | Marthe kept both as if-time |
| Thursday: hand tests, placeholder cleanup, README screenshot; Friday: build | Adjusted | Marthe set the days: hand tests and cleanup on Thursday, building Friday to Sunday; Mon–Wed is buffer |
| Run `bmad-correct-course` to bring the planning documents in line | Accepted | The grading check named it the main risk to criterion 1 |
| Record the project-plan deviation in `project-plan.md` and a D-entry | Accepted | Marthe asked for it to be mentioned: she built as far as possible and left re-planning until the pace was known |
| Batch review of the edit proposals | Accepted | Marthe's choice |
| Add issue #78 (location check) to Thursday | Accepted (in the plan) | Found open while checking the GitHub issues |

## Bugs found in AI-generated code
- **No code was written.** Two errors in Claude's own drafts were caught before they went in:
  - A sentence in the proposal said all three GitHub issues had been closed by PRs. When Claude checked with `gh issue list`, #78 turned out to be still open, so the sentence was corrected.
  - One anchor in `sprint-status.yaml` didn't match the file, so that edit was refused and redone against the real line.
- **CI on `main` after the #100 merge failed:** `a11y.spec.ts:265`, the axe `document-title` scan on Find images, with 1 failed and 228 passed. It's the same flaky pattern as `a11y.spec.ts:205` on PR #92. It isn't fixed here; it's an open item.

## Decisions
- [D-096](../decisions.md#d-096-the-cut-line-moves-to-after-rank-6-with-an-if-time-list-and-the-freeze-is-2026-12-10): the cut line after rank 6, the if-time list, and the freeze at the end of 2026-12-10.
- [D-097](../decisions.md#d-097-the-project-plans-calendar-was-not-followed-re-planning-waited-until-the-pace-was-known): the project plan's calendar was not followed.
- D-094's status was updated to say D-096 partly supersedes it.
