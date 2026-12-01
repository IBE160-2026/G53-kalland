# Session 2026-12-01: readme-fresh-clone

- **Story/task:** S-7.3 The README works from a fresh clone ([spec](../../../_bmad-output/implementation-artifacts/spec-7-3-the-readme-works-from-a-fresh-clone.md))
- **Prompts:** [prompts/2026-12-01.md](../prompts/2026-12-01.md) (17:38–18:26)
- **Transcript:** [transcripts/2026-12-01-a5984663.md](../transcripts/2026-12-01-a5984663.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/944-2026-12-01-18-29-06-7-3-readme-fresh-clone.md](../../../.logs/marthekalland3/944-2026-12-01-18-29-06-7-3-readme-fresh-clone.md)
- **Branch and PR:** `story/7.3-readme-fresh-clone`, #100 (open)
- **Commits:**
  - `8f39097` feat(auth): contacts land on My images; Overview removed (FR-38a fallback) [S-7.3]
  - `26ec1f9` docs(readme): fresh-clone check, walkthrough and v1 cut list [S-7.3]
  - `3412e3b` Logg: 7-3-readme-fresh-clone
  - `d8b8cf8` docs(readme): record the hand walk of SC-3 and SC-4 [S-7.3]
  - `Logg:` commit with the walk result

After `/wrap-up`, Marthe walked SC-3 and SC-4 by hand from the README in 5 min 13 s (the AC's manual check); the time is in the README.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Draw the cut line now: every unbuilt rank 1–22 is cut | Accepted | Marthe chose it over "planned ranks pending" and pausing 7.3 |
| Apply FR-38a's fallback (land on My images) in this story | Accepted | An examiner would otherwise land on an empty page |
| Also remove the Overview tab and page | Accepted (approved with the spec) | Once nobody lands there, an empty tab is dead UI |
| Claude runs the clone and tests; Marthe walks SC-3/4 | Accepted | Matches the AC ("Marthe follows the README") |
| Keep the full spec although it was over 1,600 tokens | Accepted | The README and the landing change are coupled |
| Run three review subagents | Accepted | Marthe chose them over prompts for other sessions |
| Review: 14 findings | 6 patched, 1 deferred, 7 rejected | Reasons are in the spec's triage log |
| Set a freeze date with the cut line | Rejected for now | Marthe has not decided the freeze date yet (D-094 leaves it open) |

Marthe did not answer the first question about using subagents at all; Claude worked inline until the review step, then asked again.

## Bugs found in AI-generated code
- The first README draft said the base images were "about 2 GB" without measuring them. Claude caught it before review and removed the figure.
- Review found that the new SC-3 walkthrough missed the mock provider's file-name hooks (`fail`, `slow`, sample file names) and said to expect a "Publish without all metadata?" dialog the mock never triggers. It also found that `docs/accessibility.md` still scanned the removed Overview page, and that the client wordmark's new target was untested. All were fixed in `26ec1f9`/`8f39097` before commit.
- The README's fresh-clone note did not say that the pinned Compose project name `crm-dam` reuses an old database. Found in review, fixed.

## Decisions
- [D-094](../decisions.md#d-094-the-cut-line-is-drawn-every-ranked-fr-is-cut-and-takes-its-fallback): the cut line is drawn; every ranked FR is cut and takes its fallback
- [D-095](../decisions.md#d-095-contacts-land-on-my-images-and-the-overview-page-is-removed): contacts land on My images, and the Overview page is removed
