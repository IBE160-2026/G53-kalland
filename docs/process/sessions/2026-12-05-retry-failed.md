# Session 2026-12-05: Retry failed images

- **Story/task:** S-3.9 (FR-16b)
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (14:58–15:17)
- **Transcript:** [transcripts/2026-12-05-350259db.md](../transcripts/2026-12-05-350259db.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/938-2026-12-05-15-19-32-retry-failed.md](../../../.logs/marthekalland3/938-2026-12-05-15-19-32-retry-failed.md)
- **Branch and PR:** `story/3.9-retry-failed`, #116 (open)
- **Commits:**
  - `733f6ab` feat(upload): staff retry failed images [S-3.9]
  - `44a4599` docs(plan): story 3.9 spec and sprint status [S-3.9]
  - `8b9ec54` Logg: retry-failed

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Generate the retried images inline in one request, not queue first and generate one at a time from the browser | Accepted | No second action, and no images left `queued` if the tab closes; with the mock it is instant |
| Send title, description and alt text to the AI only when their source is `embedded` | Accepted | A staff-written value is not embedded metadata |
| Any staff user may retry, as with draft edits | Accepted | Matches who may edit drafts |
| Keep the spec whole although it is above the 1,600-token target | Accepted | One goal across the module, the action and the UI |
| Review: 7 fixes (strict input union, refresh on conflict, stale row error, batch-scope test, source-filter test, contact test, e2e retry test) | Accepted | Each was checked in the code first |
| Review: cap the batch size, share one pending state between row and batch buttons, a "nothing to retry" message, an owner check | Rejected | They are covered by the spec's decisions or add new surface for rare cases; reasons are in the spec's triage log |

The user approved the spec and the wrap-up proposal without changes; no suggestion was corrected by the user in this session.

## Bugs found in AI-generated code
- **Batch retry from a malformed request:** `z.union` of plain objects let `{ imageId: "bad", batchId: <uuid> }` through as a whole-batch retry. Found by the Edge Case Hunter review; fixed with `z.strictObject` and a validation test.
- **Stale row message:** a refused retry's message stayed in component state and could hide a later failure reason. Found by the Blind Hunter, Edge Case Hunter and Verification Gap reviews; fixed by tying the message to the row state it was refused in.
- **No refresh after a refused retry:** the page told staff to reload over stale rows. Found by the Blind Hunter review; the action now refreshes `/upload` on Conflict.
- **Dead export:** `RetryTarget` was exported from `images` but imported nowhere. Found in my own diff check; made module-private.

## Decisions
- [D-103](../decisions.md): retry generates inline, and staff-written text is not sent as embedded metadata
