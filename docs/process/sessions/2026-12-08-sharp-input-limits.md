# Session 2026-12-08: sharp-input-limits

- **Story/task:** D-137 (the security review's note on decoded image size), no story
- **Prompts:** [prompts/2026-12-08.md](../prompts/2026-12-08.md) (05:59–06:26)
- **Transcript:** [transcripts/2026-12-08-92a0ba83.md](../transcripts/2026-12-08-92a0ba83.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/916-2026-12-08-06-28-24-sharp-input-limits.md](../../../.logs/marthekalland3/916-2026-12-08-06-28-24-sharp-input-limits.md)
- **Branch and PR:** `fix/sharp-input-limits`, #179 (open)
- **Commits:**
  - `4e03975` fix(media): limit sharp decodes to 100 MP with a fixed concurrency and a clear upload message [D-137]
  - `920d280` docs(plan): 100 MP limit in FR-8, NFR-7, AD-16 and the security review, with its spec [D-137]
  - `3263926` Logg: sharp-input-limits

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| A header pre-check with its own reason `tooManyPixels` (422) and its own message, rather than relying on sharp's error | Accepted | sharp's `metadata()` already applies the limit (probed in the deps image), so without the pre-check a large file is refused as "damaged" |
| `sharp.concurrency(1)` | Accepted | It matches the Docker default, so the Story 7.2 timings still hold, and it pins the value on every platform |
| Keep the drop zone text "up to 50 MB each" | Accepted | Common cameras are well below 100 MP |
| Run the three bmad-build review subagents | Accepted (Marthe chose it when asked) | The workflow's review step |
| Review: the concurrency test and the AI-input backstop could not fail | Adjusted (fixed) | A module reload test and a `/pixel limit/` test, proven by mutation |
| Review: map old 100–268 MP originals to a clear AI failure reason | Rejected | No such data exists in v1, and the fix would add a branch |
| Review: UX docs disagree with FR-8 | Rejected | The drop zone text is kept on purpose |
| bmad-build's step to commit at the end | Not followed | CLAUDE.md: commit only after `/wrap-up`'s ok |

Marthe approved the spec as written and corrected nothing in this session.

## Bugs found in AI-generated code
- `sharp.ts` used `sharp.Sharp` and `sharp.Metadata` as namespace types, and `tsc` failed. Found by the typecheck in Docker; fixed with named type imports.
- Two tests could not fail. The concurrency test passed even without `sharp.concurrency(1)`, because sharp's own default is 1 in the Docker image. Nothing tested the pixel limit on the AI-input decode. Found by the verification-gap and blind-hunter reviewers. Fixed by reloading the module after setting another value, and by a `makeAiInput` test that expects sharp's pixel-limit error. A mutation check showed both now fail without their fix.
- A bulk replace in the spec left two task boxes unticked. Found by the blind hunter; fixed.

## Decisions
- [D-137](../decisions.md) (implemented here; no new decision)
