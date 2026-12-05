# Session 2026-12-05: manual-test-fixes

- **Story/task:** fixes from the 2026-12-05 manual test pass: F3 (S-2.1), F5 + F1 (S-3.3/S-3.2), F2 (S-3.4), F4 (S-4.7), flaky axe scan (S-7.1), placeholder cleanup (D-096)
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (09:02–10:10; most entries in this range are subagent hand-backs, not Marthe's prompts)
- **Transcript:** [transcripts/2026-12-05-10ca76ca.md](../transcripts/2026-12-05-10ca76ca.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/941-2026-12-05-10-13-37-manual-test-fixes.md](../../../.logs/marthekalland3/941-2026-12-05-10-13-37-manual-test-fixes.md)
- **Branches and PRs (all open):** `fix/client-form-select-reset` #104, `fix/upload-chip-overflow-360` #105, `fix/flaky-axe-document-title` #106, `fix/library-failed-tag-published` #107, `fix/library-tile-scroll-1024` #108, `chore/remove-cut-placeholders` #109
- **Commits:**
  - `cb53fe9` fix(clients): keep the chosen account manager after a refused save [S-2.1]
  - `8790da4` fix(upload): wrap long keyword chips and the duplicate card at 360 px [S-3.3]
  - `2d0bdbe` test(e2e): wait for the page title before every axe scan [S-7.1]
  - `8da8927` fix(library): drop the Failed tag once a failed image has been published [S-3.4]
  - `63460a9` fix(wall): keep a selected tile in view when the inline layout moves it [S-4.7]
  - `5f913c1` chore(cleanup): remove placeholders for features cut in v1 [D-096]

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| F3: `defaultValue` keyed to the state, or re-sync from the returned state (in the handoff prompt) | Adjusted: submit from `onSubmit` like `checkout-form.tsx` | Same pattern as the existing form, no extra state |
| F3: fix the contact form the same way | Rejected | A new test showed its text fields keep their values |
| F5: truncate long chips with an ellipsis and `title` | Rejected for Designsystemet's `data-wrap="wrap"` | Shows the whole keyword without hovering |
| F1: let only the price line wrap | Adjusted: the card wraps too | The test still measured 367 px with only the price fixed |
| F1: make `.price` wrap everywhere | Rejected | Wall tiles rely on it staying on one line |
| F2: set `processingState = ready` on publish | Rejected | Not a transition in AD-8, and it erases the failure (D-098) |
| F2: hide Failed once published, keyed on `publishedAt` | Accepted; Marthe asked for a D-entry and kept the Failed filter as is | D-098 |
| F4: scroll once after the layout change | Adjusted: a second scroll when the preview loads | The test showed the tile 73–93 % visible after one scroll |
| Axe: `toHaveTitle(/.+/)` | Adjusted: the exact expected title per page | Also catches a wrong title |
| Chore: tag the commit `[D-096]` (no story covers it) | Accepted by Marthe | – |
| Fold F1 into the F5 branch, F2 and F4 on their own branches | Accepted | F1 is overflow in the same Upload CSS |
| Trust each agent's own full-suite run | Rejected by Claude after the axe agent found shared image tags; every branch was rerun one at a time | D-099 |

## Bugs found in AI-generated code
- The five findings F1–F5 from the manual pass (all in AI-written code), fixed as above; each fix has a test that failed before it (F2: a unit test plus an e2e test).
- The flaky axe scan: the test scanned before Next.js had streamed the `<title>`; reproduced locally and confirmed in CI run 46719681570.
- In the process: the handoff prompt's per-worktree Compose project names did not isolate the test stacks, because `docker-compose.yml` hard-codes the image tags. Found by the axe agent; worked around with override files and a sequential rerun (D-099).

## Decisions
- [D-098](../decisions.md#d-098-a-published-image-no-longer-shows-the-failed-tag-in-the-library)
- [D-099](../decisions.md#d-099-independent-fixes-run-as-parallel-subagents-from-one-chat-each-in-its-own-worktree)
