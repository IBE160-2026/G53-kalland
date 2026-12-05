# Session 2026-12-05: manual-test-plan

- **Story/task:** hand-test pass after the spine (D-096); stories 1.3–5.5
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (08:23–08:53)
- **Transcript:** [transcripts/2026-12-05-bdcc51aa.md](../transcripts/2026-12-05-bdcc51aa.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/942-2026-12-05-08-54-29-manual-test-plan.md](../../../.logs/marthekalland3/942-2026-12-05-08-54-29-manual-test-plan.md)
- **Branch and PR:** `docs/manual-test-plan`, #103 (open)
- **Commits:** `619ca31` docs(testing): manual test plan and results of the 2026-12-05 pass

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Marthe runs the plan herself and Claude records the results | Adjusted: Claude ran the checks in Chrome | Marthe asked; the plan records Claude as the tester, and Claude advised Marthe to walk the README herself |
| Download five files to check metadata | Accepted after Marthe's ok | Needed for M1.16, M2.4 and M2.5 |
| Fix F3/F5 next in this session | Adjusted: fixes go to a separate chat with parallel subagents | Marthe's choice; Claude wrote the handoff prompt |
| Expected results written from the logs (M2.8 "refused", M4.6 "A1 and A5") | Corrected during the run | The app showed "No access", and A4's download also recorded a free licence, which follows the rule |

## Bugs found in AI-generated code
Found by the manual pass (Claude in Chrome, exiftool, DOM measurements), listed in [docs/manual-test-plan.md](../../manual-test-plan.md); none fixed in this session:
- F3 (medium): Add client, after a refused save the account manager select resets to empty, so the next save is refused. Likely React 19's automatic form reset with a controlled select.
- F5 (medium): Upload at 360 px scrolls sideways because a long keyword chip does not wrap.
- F1, F2, F4 (low): duplicate-card price overflow; a published image keeps the "Failed" tag; at 1024 px the selected tile ends up off-screen.

Claude also reported a false bug during the run (the org number "reverting"); it was its own clicks landing beside the field, and it retracted it in the session.

## Decisions
None (D-096 planned this pass; the parallel-subagent way of working gets its D-entry in the session that uses it).
