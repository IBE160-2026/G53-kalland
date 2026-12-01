# Session 2026-12-01: 7.1-accessibility

- **Story/task:** S-7.1 Accessibility pass and error messages ([spec](../../../_bmad-output/implementation-artifacts/spec-7-1-accessibility-pass-and-error-messages.md))
- **Prompts:** [prompts/2026-12-01.md](../prompts/2026-12-01.md) (11:41–12:57)
- **Transcript:** [transcripts/2026-12-01-8aa9f43d.md](../transcripts/2026-12-01-8aa9f43d.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/946-2026-12-01-12-59-39-7-1-accessibility.md](../../../.logs/marthekalland3/946-2026-12-01-12-59-39-7-1-accessibility.md)
- **Branch and PR:** `story/7.1-accessibility-and-errors`, #96 (open)
- **Commits:**
  - `b0cdb83` feat(a11y): error alerts, alt text on every image, full scan list and NFR-7 message checks [S-7.1]
  - `51272a4` fix(upload): a rejected upload no longer leaves its file in tmp/ [S-7.1]
  - `02ae458` docs(a11y): axe scan list, keyboard pass results and the NFR-5a exception [S-7.1]
  - `5de1644` docs(story): story 7.1 spec, Epic 7 context and sprint status [S-7.1]
  - `8b3bb92` Logg: 7-1-accessibility
  - `9049c13` fix(ai): widen the mock's slow-file window so a second tab sees Generating on busy CI [S-7.1] (follow-up session, transcript [2026-12-01-e4bcc890](../transcripts/2026-12-01-e4bcc890.md))

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| A choice of which backlog story to build next | Rejected the question at first; Marthe asked whether the skeleton was finished, then chose to finish the spine (7.1–7.3) first | The question was asked before the status was clear |
| Cut message 7 ("locked") with Story 3.13 | Accepted | No route can show it until 3.13 is built |
| Marthe does the keyboard pass inside this story | Adjusted: Marthe asked Claude to walk it through Claude in Chrome | Recorded as such in `docs/accessibility.md` and the spec |
| Keep the spec whole at about 1,750 tokens | Accepted | One story keeps one trace from plan to PR |
| Claude flagged a nested `<main>` in the error boundaries | Rejected by Claude's own check | The shell does not render `<main>` |
| 21 reviewer findings | 9 fixed, 12 rejected with reasons in the spec's Review Triage Log | — |
| `role="status"` on the unsaved count | Adjusted to `aria-live="polite"` | The extra status region broke 24 e2e tests |
| Fix the upload race by waiting for the stream's `close` | Rejected and replaced by opening the file first | The first fix broke 20 unit tests |
| Leave three walk findings open | Accepted as open items in `docs/accessibility.md` | Panel order needs a UX decision; the other two are low impact |

## Bugs found in AI-generated code
- **Contrast on the Clients sidebar** (earlier AI code): found by the new axe scan entries; fixed in `globals.css`.
- **No focus on the first invalid field, unannounced unsaved count, label cut without an ellipsis at narrow widths**: found by the keyboard pass (Claude in Chrome); fixed with `useFocusFirstError`, a live region and CSS.
- **Two status regions in the Details panel** (Claude's own walk fix): found by the full e2e run (24 failures, strict-mode violation); fixed by using `aria-live` instead of a second `role="status"`.
- **Rejected upload left its file in `tmp/`** (pre-existing, from S-1.4): found when `media.test.ts` failed once in a full run. Claude's first fix (wait for the stream's `close`) was wrong and failed 20 unit tests; replaced by opening the file handle before streaming. Two following full runs green.
- **Accidental state change during the walk**: Claude pressed "Publish this image" on a dev image; no dialog guards it. Set back to draft in the dev database at Marthe's request (no licences or client links).

- **Flaky e2e test on the first CI run** (pre-existing, from S-3.3): `upload.spec.ts:680` failed because the mock AI's extra wait for a "slow" file (4.5 s) was over before a second tab loaded on the busy runner. Found in a follow-up session when Marthe reported the failed PR; Claude raised `SLOW_EXTRA_MS` to 9 s. Full suite green locally (986 + 241) and in CI.

## Decisions
- [D-091](../decisions.md#d-091-nfr-7-message-7-locked-is-cut-with-story-313): NFR-7 message 7 ("locked") is cut with Story 3.13
- [D-092](../decisions.md#d-092-claude-walks-the-keyboard-pass-three-findings-left-open): Claude walks the keyboard pass; three findings left open
