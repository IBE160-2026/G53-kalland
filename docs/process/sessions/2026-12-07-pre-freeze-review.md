# Session 2026-12-07: pre-freeze-review

- **Story/task:** pre-freeze code review of `main` (epic 3 and 6 retro action); fix for Stories 4.8 and 5.7
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (17:59–18:20)
- **Transcript:** [transcripts/2026-12-07-e087fce2.md](../transcripts/2026-12-07-e087fce2.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/926-2026-12-07-18-22-21-pre-freeze-review.md](../../../.logs/marthekalland3/926-2026-12-07-18-22-21-pre-freeze-review.md)
- **Branch and PR:** `fix/overview-revoked-licences`, #158 (open)
- **Commits:**
  - `d48118d` fix(overview): mark revoked licences as removed by the agency [S-4.8]
  - `de71ac4` docs(review): pre-freeze code review, priority list and DW-19 to DW-21 [S-4.8]
  - `0e44121` Logg: pre-freeze-review

Review method and findings: [docs/pre-freeze-review.md](../../pre-freeze-review.md) (16 reviewer subagents over four groups, files as they stand on `1207d2d`; about 95 raw findings triaged to 1 must fix, 4 accepted-risk proposals, 3 later, 5 known items confirmed, about 30 rejected).

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Run the Acceptance Auditor against the stories' acceptance criteria in `epics.md` (16 subagents instead of 12) | Accepted (Marthe chose it) | Checks the code against the acceptance criteria, not only for defects |
| Triage into must fix (1), accepted risk (4 plus an R3 addition), later (3), about 30 rejected | Accepted | Each finding was checked against the code, with file:line and a failure scenario |
| Mark revoked rows as on the Licences tab, and keep counting every row | Accepted, not discussed further | Same rows and same mark on both pages; a one-line change if only active licences should count |
| Priority order: #78 first, then the decision session, the no-op rule, DW-19, DW-21, R7, DW-20 | Accepted ("record the list") | What an examiner can hit or grade comes first |

Many reviewer claims were rejected by Claude's own triage, not by Marthe. Examples: the blind layers' "no tests" (they saw source files only), and "location text reaches the AI" (Story 3.7's AC filters location fields only). The full list is in the review's Rejected section.

## Bugs found in AI-generated code
- **The client Overview showed revoked licences as active** (AI-generated Story 4.8 code). Found by this review's Verification Gap, Edge Case and Acceptance layers and confirmed by reading `overview/page.tsx:148-173`. Fixed with the "Removed by the agency" mark and an e2e step in `revoke.spec.ts`.
- **Claude's own first edit of the fix dropped the opening `<span className="overview-licence-meta">` tag.** Claude saw it when reading the file back, before any test ran, and corrected it in the next edit.

## Decisions
- [D-121](../decisions.md): the pre-freeze review of `main`, and the order of the remaining work before the freeze
