# Session 2026-12-06: discard-draft

- **Story/task:** Story 3.12 – Staff discard a draft that was never published (bonus, rank 12)
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (07:08–09:21)
- **Transcript:** [transcripts/2026-12-06-e71f1be4.md](../transcripts/2026-12-06-e71f1be4.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/935-2026-12-06-09-24-07-discard-draft.md](../../../.logs/marthekalland3/935-2026-12-06-09-24-07-discard-draft.md)
- **Branch and PR:** `story/3.12-discard-draft`, #124 (open)
- **Commits:**
  - `41be7b7` feat(library): staff discard a draft that was never published [S-3.12]
  - `86c8a91` docs(plan): story 3.12 spec, sprint status and deferred work [S-3.12]
  - `32b2669` Logg: discard-draft

Worked with `bmad-build`: a spec approved by the user ("approve and continue"), implementation by a subagent, then three parallel reviewers (Blind Hunter, Edge Case Hunter, Verification Gap). The spec, with its review triage log, is [spec-3-12-staff-discard-a-draft-that-was-never-published.md](../../_bmad-output/implementation-artifacts/spec-3-12-staff-discard-a-draft-that-was-never-published.md).

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Put Discard in the Library Details panel's More actions menu only, not on the Upload page | Accepted | It follows the UX direction mockup ("More actions: archive, discard draft") and sits beside Archive |
| Do not discard archived images, even ones never published; staff restore first | Accepted | It keeps the rule to "a draft", as in the story's acceptance criteria |
| Delete the database rows first, then the files, and log file errors instead of throwing | Accepted | The architecture says media deletes the files after the image; orphan files are harmless, a row with no file is not |
| Keep the spec whole although it is a little above the 1,600-token target | Accepted | One goal across the module, the action and the UI |
| Review: 4 fixes (a second discard of an already discarded draft goes back to the Library; Escape ignored while pending; a stale-panel conflict e2e test; `uploading` in the menu test) | Accepted | Each was checked in the code first |
| Review: a possible "Not found" flash on the full page; a file-deletion-failure test; a test that page 2 is kept | Deferred | Unverified, or it needs test helpers that do not exist yet; listed in `deferred-work.md` |
| Review: an audit log line for discards, a row lock before reading file versions, refreshing on a not-ready refusal, and 7 more | Rejected | Reasons in the triage log. For example, no other staff action writes an audit log |

The user approved the spec and the wrap-up proposal without changes.

## Bugs found in AI-generated code
- **Stale panel after a second discard:** when the draft had already been discarded in another tab, the panel stayed on the deleted image with an error and still offered Discard. Found by all three reviewers; fixed by treating `errors.notFound` like success and going back to the Library.
- **Escape while pending:** Escape closed the dialog and moved focus while the delete still ran, then the page navigated away. Found by two reviewers; fixed by ignoring Escape while pending, as the Revoke dialog already does.
- **Process slip (mine):** I gave the Verification Gap reviewer a wrong path to its instructions, so its first run stopped without reviewing. I sent the correct path and it ran.

## Decisions
- [D-108](../decisions.md#d-108-discard-draft-is-offered-only-in-the-library-menu-and-is-a-hard-delete): Discard draft is offered only in the Library menu and is a hard delete
