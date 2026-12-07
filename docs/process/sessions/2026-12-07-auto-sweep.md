# Session 2026-12-07: auto-sweep

- **Story/task:** Review findings from the loop stories 5.8, 2.6 and 6.2 (D-114), the README cut table, and the open deferred-work entries, fixed by an unattended `bmad-loop sweep` (D-116). Started with `/bmad-help`.
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (19:45–23:16) and [prompts/2026-12-07.md](../prompts/2026-12-07.md) (07:52)
- **Transcript:** [transcripts/2026-12-06-f576e227.md](../transcripts/2026-12-06-f576e227.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/932-2026-12-07-07-52-50-auto-sweep.md](../../../.logs/marthekalland3/932-2026-12-07-07-52-50-auto-sweep.md)
- **Branch and PR:** `chore/auto-sweep` (the sweep's base, never merged); `fix/checkout-zip-visible-images` #134, `fix/licence-zip-selection` #135, `fix/zip-entry-names` #136, `fix/settings-error-describedby` #137, `fix/licence-settings-saved` #138, `docs/readme-discard-built` #139, all merged
- **Commits:**
  - `0807138` docs(plan): add the loop stories' review findings to the deferred-work ledger
  - `047ae44` docs(plan): close DW-9, the 2.6 review already settled it
  - `f40a998` fix(checkout): the confirmation ZIP offers only images the client can see [DW-8] (#134)
  - `696b47a` fix(licences): the ZIP selection counts restored ticks and stops at 200 images [DW-6, DW-7] (#135)
  - `6546097` fix(downloads): ZIP entry names are NFC-normalised and safe on Windows [DW-5] (#136)
  - `74b34d4` fix(settings): a refused field keeps its hint in aria-describedby [DW-4] (#137)
  - `531ba9e` fix(settings): "Licence settings saved." hides after a later edit [DW-10] (#138)
  - `6d07382` docs(readme): list discarding drafts as built [DW-11] (#139)
  - Only on `chore/auto-sweep`: `cba041d` loop setup (from e57385b), `3119714` older ledger entries moved aside, `c043ebc` `user_skill_level` in `_bmad/config.toml`

## How it ran
- `/bmad-help` found every committed and if-time story done. Claude recommended fixing the loop stories' review findings next, and Marthe asked for that to run automatically.
- Marthe chose the scope (the step-1 items plus the open DW entries, not the older ledger entries), dropped the `details` column (D-115) and kept CI as the only gate (D-114).
- Sweep run `e4c6` stopped in its first bundle before changing code; it is archived. Run `b5cb` triaged 7 bundles, ran the first 5 (the limit is `max_bundles = 5`), and finished with 0 escalated. One bundle stalled once and passed on retry. About 4.7 M weighted tokens.
- Each bundle was cherry-picked onto a fresh `fix/` branch from `main`, its commit message reworded to the project's format, and merged by `finish.sh` on green CI (about 11 min each). It was not re-run locally, because the sweep was using the same Docker test project.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Fix the loop stories' review findings next (`/bmad-help`) | Accepted, run automatically at Marthe's request | The real bug (5.8 checkout ZIP) was on `main` |
| Scope: step-1 items plus the open DW entries | Accepted by Marthe | The older entries are bigger and riskier this close to the freeze |
| Drop the `details` column | Accepted by Marthe, D-115 | No v1 reader, and a new migration this close to the freeze |
| Land with a human review of each PR | Rejected by Marthe: CI only, as D-114 | Her choice for the experiment |
| Move the 51 older entries aside in a branch-only commit (Claude, after the dry run showed the sweep would convert them) | Accepted (by Claude, within the chosen scope) | The sweep cannot skip the conversion; without the move, every older entry would have been open |
| DW-9 as written by Claude: hide Deactivate for the last active staff user, refuse self-deactivation, no log entry for an unchanged status | Corrected: the sweep's triage found the first part already built and the rest rejected on purpose in the 2.6 review; Marthe kept the 2.6 decision and DW-9 was closed | Claude wrote the entry from an `issues.md` note without checking the 2.6 spec |
| Sweep's DW-2 bundle ("tighten the limit assertion") in run `b5cb`, though run `e4c6`'s triage had blocked it on Story 6.4 | Not run: over the 5-bundle limit | Still open |
| DW-11 (one README row) by hand instead of a second sweep | Accepted (by Claude) | Not worth a sweep session |

## Bugs found in AI-generated code
- **Checkout ZIP always failed (5.8, loop-built):** found in the review session after the loop run, fixed in #134 with unit tests for `zipSelection`.
- **Licences ZIP selection (5.8):** restored ticks were not counted and no 200-image cap, fixed in #135.
- **ZIP file names (5.8):** no NFC normalisation, Windows-reserved names kept, fixed in #136.
- **Stale "Licence settings saved." (6.2)**, fixed in #138, and **error replacing the field hint for screen readers (6.2)**, fixed in #137.
- **New, from the sweep's own review (not fixed):** DW-12 to DW-15 in `deferred-work.md`.
- **Process slips (Claude):**
  - DW-9 was written without checking the 2.6 spec; it contradicted a decision Marthe had approved (see the table).
  - The first sweep started without checking that `_bmad/config.toml` had `user_skill_level`. The line was left out of #127 in the earlier landing session, and the loop needs it.
  - The restart failed because the first run's archive folder made the worktree look not clean.

## Decisions
- [D-115](../decisions.md#d-115-the-action-log-gets-no-details-column-in-v1-supersedes-d-112): The action log gets no `details` column in v1 (supersedes D-112)
- [D-116](../decisions.md#d-116-the-loop-stories-review-findings-are-fixed-by-an-unattended-bmad-loop-sweep): The loop stories' review findings are fixed by an unattended `bmad-loop sweep`
