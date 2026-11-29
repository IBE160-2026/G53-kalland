# Session 2026-11-29: Story 3.5 – Claude writes the metadata with prompt v3

- **Story/task:** S-3.5 (Epic 3); found issue #78
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (20:42–21:19)
- **Transcript:** [transcripts/2026-11-29-69d6887c.md](../transcripts/2026-11-29-69d6887c.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/961-2026-11-29-21-21-08-3-5-claude-prompt-v3.md](../../../.logs/marthekalland3/961-2026-11-29-21-21-08-3-5-claude-prompt-v3.md)
- **Branch and PR:** `story/3.5-claude-prompt-v3`, #79 (open)
- **Commits:**
  - `7b5f492` feat(ai): Claude provider with prompt v3 and provider contract tests [S-3.5]
  - `5f32b76` docs(story): story 3.5 spec, prompt v3 hand-run results, deferred work and sprint status [S-3.5]
  - `12497bd` Logg: 3-5-claude-prompt-v3

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Run prompt v3 through the app, not a runner script | Accepted (user chose) | Tests the real path; no extra code |
| Do the hand run in this session, keep the ~1,700-token spec whole | Accepted (user chose) | One PR closes Open Question 3 |
| `max_tokens` 4,000, copied from the pilot (implementation) | Adjusted to 16,000 | Review: thinking at `high`/`xhigh`/`max` could use it up and fail images |
| Create the SDK client outside the error mapping | Adjusted | Review: a constructor error would reach the logs as `cause` |
| Ignore `stop_details` on a refusal | Adjusted | Review: the record should say why, which matters for the people images |
| Hand-run procedure: "a database without earlier uploads" | Adjusted | Review: an empty database seeds the 22 sample photos through Claude |
| Fix the location-check bug in a separate branch; score 18 images | Accepted (user chose) | One branch per task; 11 and 12 are run after the fix (#78) |
| Prompt stays v3 after the hand run | Proposed by Claude, in the PR | Overruns (keywords, alt text) are Story 3.8's output checks; the user's scores are still to come |
| Record tokens on failed runs; keep `retry-after`; one export row per image (reviewers) | Rejected (low) | Rare, or nothing reads it yet; reasons in the spec's triage log |

The user made no corrections of their own to the code or the spec; they chose among the options above, approved the spec and the wrap-up proposal, asked Claude to start the app for the hand run, and approved resetting the dev database.

## Bugs found in AI-generated code
- **Review findings, fixed:** `createClient` ran outside the error mapping; `max_tokens` 4,000 was too low for higher efforts; a whitespace-only key still made a request; a refusal lost its `stop_details`. Test gaps: no test of a cut-off answer's raw text through `generate` into the record, of another stop reason, or of what the real registry sends. All found by the three review subagents and fixed with tests (38 contract tests).
- **Claude's own process mistake:** before the hand run, Claude said the dev database was "already seeded", judging only from the Docker volume, and started the app with `AI_PROVIDER=claude` without checking. The database was empty, so the first-start seed sent the 22 sample photos to Anthropic. All 22 calls were refused with 401 (the key was wrong at that point), so nothing was generated or billed. Found in the app log right after start; Claude stopped the app, and with the user's consent reset the dev database and seeded it with the mock before the run.
- **Pre-existing bug exposed by the hand run (Story 1.4 code):** the media location check matches tag names as substrings, so an ICC profile's `Chromaticity` tags match "city" and the upload is refused as unsafe (`11.jpg`, `12.jpg`). Found from the app log; logged as issue #78 and in `deferred-work.md` for a separate fix branch.
- **Unexplained test failure:** one full unit run failed 4 tests in one file right after a stack teardown; its log was not kept, and four runs before and after passed 722/722.

## Decisions
- [D-078](../decisions.md): Claude adapter on `@anthropic-ai/sdk` 1.14.0 with `max_tokens` 16,000; prompt stays v3 after the hand run.
- Follows D-017, D-021 (Claude API, Haiku 5.5 at medium) and D-016 (worktree per code session).
