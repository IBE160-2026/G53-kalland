# Session 2026-11-30: 4.7-image-walls-adapt

- **Story/task:** Story 4.7 — Image walls adapt to the screen and the viewer
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (15:45–16:18)
- **Transcript:** [transcripts/2026-11-30-77aa7c23.md](../transcripts/2026-11-30-77aa7c23.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/953-2026-11-30-16-19-47-4-7-image-walls-adapt.md](../../../.logs/marthekalland3/953-2026-11-30-16-19-47-4-7-image-walls-adapt.md)
- **Branch and PR:** `story/4.7-image-walls-adapt`, #89 (open)
- **Commits:**
  - `776c05c` feat(walls): inline details, captions switch and compact walls [S-4.7]
  - `96b3c71` docs(story): story 4.7 spec, review triage and sprint status [S-4.7]
  - `876dcee` Logg: 4-7-image-walls-adapt

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Keep the spec (about 1,750 tokens) whole instead of splitting off the captions switch | Accepted | One goal; both parts change the same `Wall` and toolbar |
| Implement inline, use reviewer subagents for the review | Accepted | The user chose it |
| Tiles as links with `role="button"` instead of real buttons | Accepted (D-084) | The Library's unsaved-changes guard works on link clicks |
| Expanded tile sized by CSS `flex-basis: 100%` | Fixed after e2e | The tile's inline `flexBasis` style overrode it; the expanded tile now has no inline basis |
| Expanded image stretched across the row | Adjusted | It keeps its own ratio at the height cap, so it is now centred |
| 4 review findings (tile-again unsaved test, held Space repeating, hidden image in the off-page fallback, an extra DB round trip) | Patched | Real and small |
| 2 review findings (paging at narrow width, staff captions wiring) | Deferred to `deferred-work.md` | Need fixtures that do not exist yet |
| 13 other review findings | Rejected | Reasons in the spec's Review Triage Log. One is open for the user: crossing 1240 px mid-edit remounts the Library panel and drops unsaved edits without the dialog (Upload has done the same since 3.3) |

The user made no corrections in this session; they approved the spec unsplit, chose inline implementation with reviewer subagents, and approved the wrap-up proposal as written.

## Bugs found in AI-generated code
- **Expanded tile not full width:** the inline `flexBasis` style on each tile overrode the CSS `flex-basis: 100%`. Found by the first e2e run (`walls.spec.ts`, tile width 549 of 688 px); fixed by leaving the inline style out on the expanded tile.
- **Details lost after paging at ≤ 1240 px:** pagination keeps the selection, so on another page no tile rendered the details. Found in my own diff review before the reviewers ran; fixed with a fallback above the tiles (`selectedOnPage`).
- **Hidden image in that fallback:** the CSS that hides the panel's loupe also hit the fallback. Found by the Blind Hunter review; fixed by limiting the rule to `li.wall-details`.
- **Held Space toggled the details repeatedly:** found by the review; fixed by ignoring `event.repeat`.
- Test-side fixes in runs 1–3: a loose `name: "Download"` locator matched own tiles, an assertion on an optional heading, `uncheck()` on a switch that reverts at once, and a height check that measured the caption too.

## Decisions
- [D-084](../decisions.md): wall tiles stay links with toggle-button semantics.
