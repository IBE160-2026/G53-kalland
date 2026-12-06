# Session 2026-12-06: story 6.3 code review

- **Story/task:** S-6.3 (FR-39), [spec](../../../_bmad-output/implementation-artifacts/spec-6-3-staff-choose-the-ai-provider-and-key-in-the-app.md)
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (06:58–07:17)
- **Transcript:** [transcripts/2026-12-06-fef97a05.md](../transcripts/2026-12-06-fef97a05.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/937-2026-12-05-20-40-37-ai-settings.md](../../../.logs/marthekalland3/937-2026-12-05-20-40-37-ai-settings.md) (section 2026-12-06)
- **Branch and PR:** `story/6.3-ai-settings`, #122 (open)
- **Commits:**
  - `cd5001a` test(ai): render the unreadable-key status and harden the settings guard test [S-6.3]
  - `e21d6bb` docs(plan): story 6.3 code review findings [S-6.3]

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| `/bmad-help`: run an extra `bmad-code-review` on PR #122 before merging, as the story handles API keys | Accepted | A second review on top of the build's own review, before the code freeze on 12-10 |
| Review the PR diff without `.logs/`, `_bmad-output/` and the generated 2218-line migration snapshot, with the 6.3 spec as the acceptance basis | Accepted | Keeps the reviewers on code; the spec gives the acceptance criteria |
| Triage of the four reviewers' findings: 3 patches, 1 deferred (already logged), 15 rejected with reasons | Accepted | Each finding was checked against the code; the rejections are listed in the spec's "Review Findings" |
| Apply all three patches without a walkthrough | Accepted | All three were small and unambiguous |
| Treat the one failed e2e test (`find-images` "filters apply at once") as the known flaky test, after a clean second run | Accepted | Already open in `issues.md`; the file is not touched by this change, and the rerun passed 259/259 |
| Commit as two commits (test code, spec) and push to PR #122 | Accepted | Code and plan artifacts kept apart; process files stay out (D-013) |

## Bugs found in AI-generated code
Found by the code review (four parallel reviewer subagents), fixed in `cd5001a` and checked with the full test suite:
- **Missing test:** the key-status lines on the Settings page (unreadable key, no key) were never rendered by any test. Swapping the order of the conditions would have shown "A saved key is used" for a key that cannot be decrypted. Fixed with an e2e test that damages the stored key's tag and checks the page.
- **Unsafe guard test:** the role-assertion test called `saveAiSettings` with `provider: "claude"` outside a transaction. If the staff check were ever removed, it would have switched the shared test tenant to Claude and failed parallel tests with `auth`. Fixed with an all-empty payload.
- **Accessibility:** a provider error did not move focus, because the radios had no `aria-invalid`. Fixed.

Tests after the fixes: typecheck and lint clean, 1151/1151 Vitest, 259/259 Playwright (second run).

## Decisions
None
