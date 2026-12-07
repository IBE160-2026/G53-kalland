# Session 2026-12-07: final-cut-list

- **Story/task:** – (`/bmad-help`, `/grading-check`, then the grading check's actions 2 and 3)
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (08:20–08:49)
- **Transcript:** [transcripts/2026-12-07-51c2644c.md](../transcripts/2026-12-07-51c2644c.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/931-2026-12-07-08-48-58-final-cut-list.md](../../../.logs/marthekalland3/931-2026-12-07-08-48-58-final-cut-list.md)
- **Branch and PR:** `docs/final-cut-list`, #141 (open)
- **Commits:**
  - `be95b82` docs(plan): record the final cut list for v1 [D-117]
  - `b5feb24` docs(readme): add a screenshot and correct the SC bullets and test counts

Also written in this folder: [grading-checks/2026-12-07.md](../grading-checks/2026-12-07.md) (4.85 → A, up from 4.55; the README test command passed on `abccd8e` with 1387 Vitest and 284 Playwright tests). Its main risk is the 11 PRs merged without human review (#128–#132, #134–#138 on CI alone; D-114, D-116). That is action 1, which was not done in this session.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| `/bmad-help`: run `/grading-check` first, then the DW fixes, and record the final cut list at the freeze | Accepted | Marthe ran the grading check next |
| Grading check's three actions: (1) human review and hand test of the loop's work, (2) planning documents in line with the final cut list, (3) README fixes | Adjusted: Marthe chose 2 and 3 | Action 1 stays open (issues.md) |
| Record the final cut list now, three days before the freeze | Accepted | No more stories are planned; D-117 says a successor is needed if one is built |
| A new `cut` status in `sprint-status.yaml` | Rejected by Claude | Not a BMad status; the status view and bmad-loop would not know it. A comment on each cut line instead |
| Run `bmad-correct-course` for the PRD, as recommended by Claude in `/bmad-help` and in the PRD's own rule | Not done (Claude's call, stated to Marthe) | The scope did not change; the notes only record what was built |
| Take the screenshot from a separate, freshly seeded copy on port 3100, not the running app on port 3000 | Accepted | The running app was built on 12-06 before many merges and holds Marthe's own data |
| Claude retries the shell commands until the auto mode safety check answers | Adjusted | The check gave no verdict on most shell commands; after "try again" failed, Marthe ran the Playwright install and the screenshot script herself with `!` |
| Re-run the fresh-clone README check | Left for after the freeze | As the project plan says (12-11 to 12-15) |

## Bugs found in AI-generated code
No application code was changed. One mistake in an AI-written command: the first `sed` that marked the cut stories in `sprint-status.yaml` used `\|` alternation, which macOS `sed` does not support, so no story line was changed and nothing failed. It was caught from the `git diff --stat` line count and redone with `sed -E`; the YAML was then parsed with Ruby to confirm the statuses.

## Decisions
- [D-117](../decisions.md#d-117-the-final-cut-list-for-v1-is-recorded-before-the-freeze): the final cut list for v1 is recorded before the freeze
