# Session 2026-12-05: ai-settings

- **Story/task:** S-6.3 (FR-39), staff choose the AI provider and key in the app
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (20:11–20:39)
- **Transcript:** [transcripts/2026-12-05-88a35b41.md](../transcripts/2026-12-05-88a35b41.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/937-2026-12-05-20-40-37-ai-settings.md](../../../.logs/marthekalland3/937-2026-12-05-20-40-37-ai-settings.md)
- **Branch and PR:** `story/6.3-ai-settings`, #122 (open)
- **Commits:**
  - `711a561` feat(ai): staff choose the AI provider and key in Settings [S-6.3]
  - `ae35f4e` docs(plan): story 6.3 spec, epic 6 context and sprint status [S-6.3]
  - `df5c4a9` Logg: ai-settings
  - `260886e` Logg: ai-settings (content rewritten in English)

Worked with `/bmad-build story 6.3`. A subagent compiled the epic 6 context. Claude wrote the spec and Marthe approved it after answering three questions. A fresh subagent implemented it from the spec alone. Claude read the full diff and checked every task and edge-case row. Three reviewers ran in parallel, then the findings were triaged and patched. Claude ran the README's full test command after the patches.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Ship a fixed local-only `APP_ENCRYPTION_KEY` in Compose (vs. no default) | Accepted | An examiner can save a key with no `.env` edit. Documented as "replace for real use" |
| Model as a select list (vs. free text) | Accepted | A typo can't make every image fail |
| Keep the spec whole although it is above the 1600-token guideline | Accepted | One goal. Splitting would ship half a feature |
| Saved key must be 8–500 printable ASCII characters (8-char minimum added by the implementing agent beyond the spec; review tightened `\S` to ASCII) | Accepted | The last 4 characters shown never come close to the whole key, and a non-ASCII key would fail at the HTTP header |
| Three-layer review: 19 findings, 7 patched, 1 deferred, 11 rejected with evidence (triage log in the spec) | Accepted | Rejected: the committed default key (a human decision), and hypothetical or unreachable cases |
| Leave the README test-count paragraph unchanged (the implementing agent flagged it as out of date) | Adjusted | Marthe asked for it to be updated in the same PR: 1151 Vitest tests in 78 files, 258 Playwright tests |

## Bugs found in AI-generated code
Found by the three-reviewer pass (blind, edge case, verification gap) and fixed before the PR. The full test suite passed both before and after the patches.
- `docker-compose.yml` used `${APP_ENCRYPTION_KEY:-…}`, so an empty value in `.env` still loaded the built-in key and the documented "no key can be saved" state could not be reached. Changed to `${…-…}`.
- The settings form cleared the key field before the server answered, so a refused key was lost. While a new save or remove was pending, it still showed the previous "Saved". Fixed: the field is cleared only after a successful save, and no status shows while pending.
- The key regex `\S+` accepted non-ASCII characters, which would fail when the HTTP header is built. Restricted to printable ASCII, with a test.
- The Server Action had a zod parse that could never fail (dead code). Removed.
- Redacting the bare log field `key` was too broad, and no test covered the new `apiKey` redaction. `key` was dropped and a test added.
- Verification gaps: no test drove the model and effort controls or checked that a saved choice persists. Added an e2e reload test and action field-error tests.
- Claude reflowed an overlong comment in `generate.ts`.
- Process slip by Claude: the teacher's log was first written in Norwegian. Its content was rewritten in English in a second `Logg:` commit (D-008).

## Decisions
- [D-107](../decisions.md#d-107-ai-settings-override-the-environment-field-by-field-saved-key-rules): AI settings override the environment field by field; saved key rules
- Builds on [D-100](../decisions.md#d-100-story-63-ai-settings-in-the-app-moves-from-cut-to-the-top-of-the-if-time-list)
