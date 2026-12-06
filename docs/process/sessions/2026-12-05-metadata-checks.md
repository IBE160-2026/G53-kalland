# Session 2026-12-05: metadata-checks

- **Story/task:** S-3.8 Generated metadata is checked before it is saved
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (14:26–14:45)
- **Transcript:** [transcripts/2026-12-05-4cbeaaf2.md](../transcripts/2026-12-05-4cbeaaf2.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/939-2026-12-05-14-47-13-metadata-checks.md](../../../.logs/marthekalland3/939-2026-12-05-14-47-13-metadata-checks.md)
- **Branch and PR:** `story/3.8-metadata-checks`, #115 (open)
- **Commits:**
  - `5da1f90` feat(ai): shared output checks on generated metadata [S-3.8]
  - `cba15bd` docs(plan): story 3.8 spec and sprint status [S-3.8]
  - `33372da` Logg: metadata-checks

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Run the checks in the `ai` module inside `generate()`, not in `saveAiResult` | Accepted | AD-21 asks for shared checks on every provider; a rejection becomes an ordinary recorded `invalid_output` run |
| Proper nouns decided by evidence in the same output's title and description | Accepted (user's choice of two options) | Works without a dictionary; the alternative (only `place` keywords keep case) kept "Beach" capitalised and lower-cased brands |
| Keep the spec whole although it is above the 1,600-token target | Accepted | One goal; the keyword and alt-text checks share one function and one call site |
| Two seed fixtures lost "Tromsø" under the rule: name Tromsø mid-sentence in their descriptions | Accepted (user's choice of three options) | Keeps the rule as decided, and the seed library still shows "Tromsø" |
| Review: 5 fixes (an unused export, NFC and whitespace in keywords, a misleading test name, a weak assertion, a long comment) | Accepted | Each was checked in the code first |
| Review: Title Case titles, all-caps common words, abbreviations, alt text as evidence, a longer cut-character list | Rejected | They either follow the frozen decision or are unlikely with prompt v3; reasons are in the spec's triage log |

## Bugs found in AI-generated code
- **"Tromsø" lower-cased in the seed library:** the implementation subagent's own check found that the new rule would store "tromsø" for two seed images, against the acceptance criterion that seed output stays the same. Fixed by naming Tromsø mid-sentence in the two mock descriptions (user's choice), plus a test that every seed fixture passes the checks unchanged.
- **Review findings, all fixed before the PR:**
  - `MAX_AI_KEYWORDS` was re-exported but never imported, which is dead code (found by the Verification Gap reviewer).
  - Keywords that differ only in Unicode form (NFD/NFC) or inner spacing escaped the duplicate check (found by the Blind Hunter and Edge Case Hunter reviewers).
  - A test name contradicted its assertion.

## Decisions
- [D-102](../decisions.md): generated keywords, with proper nouns decided by evidence in the same output.
