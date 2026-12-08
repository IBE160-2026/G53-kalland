# Session 2026-12-08: hand-test-findings

- **Story/task:** D-137 fix list: F1, F3, F4, F5, F7, the Decision cells (F1–F8, R8), and test steps M1.3 and M1.10 (F7 is Story 6.2)
- **Prompts:** [prompts/2026-12-08.md](../prompts/2026-12-08.md) (05:58–06:17)
- **Transcript:** [transcripts/2026-12-08-58c9bb20.md](../transcripts/2026-12-08-58c9bb20.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/917-2026-12-08-06-19-06-hand-test-findings.md](../../../.logs/marthekalland3/917-2026-12-08-06-19-06-hand-test-findings.md)
- **Branch and PR:** `fix/hand-test-findings`, #178 (open)
- **Commits:**
  - `a6460e2` fix(settings): show the licence price limit as 1,000,000 [S-6.2]
  - `b725681` docs(test-plan): record decisions for F1–F8 and R8, fix steps M1.3 and M1.10
  - `ba2a35c` Logg: hand-test-findings

Run with `/bmad-build`: spec [spec-hand-test-findings](../../_bmad-output/implementation-artifacts/spec-hand-test-findings.md). Marthe allowed subagents for the run. One subagent implemented the spec, and three reviewed it (blind, edge-case, verification gap). Verification: lint, typecheck, Vitest 1460/1460 and Playwright 288/288, in a separate Compose project.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Record F1/F3/F4/F5 as already fixed (#104, #105, #108) instead of re-fixing them, verified by their e2e tests (option A, not a hand re-check) | Accepted | They were fixed on 12-05 after the test build; the plan's "Issue / fix" column was never filled in, so D-137 treated them as open |
| Show "1,000,000" for F7 even though the Story 6.2 review turned grouping off on purpose | Accepted | It matches "20,000"; the message and hint already say to use a point for decimals |
| Use subagents for implementation and review | Accepted | Marthe allowed them for the whole run |
| Put the slow-mock restart inside M1.3 ("Before M1.2"), with "about 40 s" for the batch | Adjusted after review | A tester going in order would already have run M1.2. Generation is serial inside each upload, about 8 s per new file. The restart needs `--wait` and a second terminal, and the batch is never all "Ready" |
| Review: say "no commas" in the price error, or point spec 6.2 at the reversal | Rejected | Marthe had already accepted the trade-off; spec 6.2 is history |
| Review: the Decision cells are misdated (12-08 for fixes from 12-05) | Rejected | The Decision date is when Marthe decided; the fix date is in "Issue / fix" |

## Bugs found in AI-generated code
- The M1.3 test step Claude wrote (spec and implementation) put the setup after the step it had to precede, gave a wrong time estimate and an unreachable "batch is Ready" condition. The edge-case and blind review layers found it. The setup moved into a Part 1 note before the table.
- The first Decision cells said F2 was only "not seen", although PR #107 fixed it. F8's "Issue / fix" left out that PR #143 fixed its self-deactivation part. The blind review layer found both, and the cells were corrected.

## Decisions
- [D-139](../decisions.md#d-139-f1-f3-f4-and-f5-were-already-fixed-d-137s-fix-list-is-corrected-and-f7-shows-1000000): F1/F3/F4/F5 were already fixed; D-137's fix list is corrected; F7 shows "1,000,000"
- D-137 (the fix list this session carried out)
