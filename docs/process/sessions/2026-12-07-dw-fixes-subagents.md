# Session 2026-12-07: dw-fixes-subagents

- **Story/task:** deferred-work DW-1, DW-2 (S-6.1), DW-12 (S-5.6), DW-13 (S-5.8), DW-14 (S-7.1), DW-15 (S-6.3); DW-16 recorded
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (10:15–16:33)
- **Transcript:** [transcripts/2026-12-07-63777138.md](../transcripts/2026-12-07-63777138.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/929-2026-12-07-16-33-40-dw-fixes-subagents.md](../../../.logs/marthekalland3/929-2026-12-07-16-33-40-dw-fixes-subagents.md)
- **Branch and PR:** `fix/dw-14-field-describedby` #146, `fix/dw-15-ai-settings-saved-message` #147, `fix/dw-12-revoked-download-button` #148, `fix/dw-13-zip-trailing-dot` #149, `fix/dw-1-upload-rollback-test` #150, `fix/dw-2-activity-default-limit` #151, `docs/dw-16-flaky-e2e` #152 (all merged); process files #145 (merged)
- **Commits:**
  - `38ef25e` fix(a11y): let Field describe refused controls in six more forms [S-7.1]
  - `783d25f` fix(settings): hide the AI settings saved message once a choice or the key is edited after a save [S-6.3]
  - `bc648ea` fix(checkout): offer no Download on a revoked licence row of the confirmation [S-5.6]
  - `258c48e` fix(downloads): strip trailing dots and spaces from ZIP entry names before the device-name check and dedupe [S-5.8]
  - `72375a3` test(activity): roll back the image.upload entry when storing the files fails [S-6.1]
  - `84922f6` test(activity): assert listActions returns exactly the newest 50 entries by default [S-6.1]
  - `b9cf18c` docs(plan): record the flaky e2e tests as DW-16 [S-7.1]

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| `/bmad-help`: run `/commit-logs`, then fix the open DW items before the freeze, retrospectives optional | Accepted; Marthe asked for the fixes to be done "with sub agents" | Nothing left to build; the DW items were the remaining known defects |
| Six subagents in parallel, each with its own Compose project name | Adjusted: e2e re-run one branch at a time after the parallel runs failed | Claude's setup mistake: the stacks share image tags, so the parallel e2e results were unreliable (D-119) |
| DW-15 agent: keep "Key removed." visible after later edits | Accepted | The edit does not undo the removal, so the message stays true |
| DW-13 agent: keep names whose base is only dots/spaces (`.profile`, `..etcpasswd`) as they are | Accepted | Its first version turned them into `image.jpg` and broke the existing `../etc/passwd` test |
| DW-12 agent: reuse "Removed by the agency" and one shared `downloadable()` rule for the row button and the ZIP | Accepted | Same wording and rule as the Licences tab; the two cannot drift apart |
| DW-14 agent: move DW-4's `expectDescribedBy` helpers to `tests/e2e/helpers.ts` | Accepted | Six specs need them; no copies |
| DW-12 agent left the README test count at 1388 | Adjusted by Claude to 1391 before commit | The README must state the real count |
| One commit and PR per item, merge order 146→151 with README rebases | Accepted by Marthe ("continue") | Small PRs trace to one DW item each |
| Re-run #150's failed CI job (flaky `walls.spec.ts:99`, then `upload.spec.ts:733`) | Accepted; passed on attempt 3 with no change | #150 changes only a unit test file; `main` CI was green |
| Record the flaky tests as DW-16 | Accepted by Marthe ("yes, add DW-16") | Tracked instead of retried silently |

## Bugs found in AI-generated code
- **DW-13 agent's first version** turned `..etcpasswd` into `image.jpg`; found by the existing unit test, fixed by keeping names whose base is only dots/spaces.
- **Test setup by Claude:** parallel e2e stacks shared image tags; found by the DW-15 agent's repeated login failures before Settings; fixed by sequential runs (284/284 for DW-12, 13, 14, 15).
- **Pre-existing flaky e2e tests** (not from this session's code): `upload.spec.ts:733`, `library.spec.ts:417`, `walls.spec.ts:99`; recorded as DW-16, not fixed.
- The defects fixed in DW-12 to DW-15 came from earlier AI-built stories, found by the review layers in earlier sessions.

## Decisions
- [D-119](../decisions.md): open deferred-work items are fixed by one subagent per item, and e2e is verified one branch at a time
