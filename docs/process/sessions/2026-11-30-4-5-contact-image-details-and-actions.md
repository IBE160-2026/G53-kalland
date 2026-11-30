# Session 2026-11-30: 4.5 contact image details and actions

- **Story/task:** Story 4.5 – Contacts see the right details and actions for each image
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (13:23–14:17)
- **Transcript:** [transcripts/2026-11-30-8a4dc795.md](../transcripts/2026-11-30-8a4dc795.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/955-2026-11-30-14-18-11-4-5-contact-image-details-and-actions.md](../../../.logs/marthekalland3/955-2026-11-30-14-18-11-4-5-contact-image-details-and-actions.md)
- **Branch and PR:** `story/4.5-contact-image-details-and-actions`, #87 (open)
- **Commits:**
  - `75d915f` feat(client): image details and actions per access row, and the alt chain [S-4.5]
  - `20ea8cf` test(e2e): check the client status line, not the bare word Active [S-4.5]
  - `7acd722` docs(story): story 4.5 spec, review triage and sprint status [S-4.5]
  - `9f792a8` Logg: 4-5-contact-image-details-and-actions

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Client image page = the existing `?image=` deep link, not a new route | Accepted (user) | UX lists the full image page as staff only; no new route to test (D-084) |
| Disabled Download with "Downloads open soon." until Epic 5 | Accepted (user) | The layout is final; Epic 5 only wires it up (D-084) |
| Keep the spec whole although it is ~2,000 tokens | Accepted (user) | One goal; 4.4 was the same size |
| A test-side retry for the find-images filter test failure | Rejected (by Claude, reverted) | It did not help and its cause was not proven |
| Review: 20 findings | 6 patched, 14 rejected with evidence | See the spec's Review Triage Log |

## Bugs found in AI-generated code
- **The free-image terms dialog was inside a `<p>`** (`client-details-panel.tsx`): a `<dialog>` with block content is invalid inside a paragraph. Found by the Edge Case Hunter and Blind Hunter review; fixed by using a `<div>`.
- **A test bug in `clients.spec.ts` (from Story 2.1), not code from this session:** the check after "Set active" matched the bare word "Active", which the contact row's tag also shows. It passed on `main` only when the first poll came before the client tag updated. Found when the e2e suite reached it; fixed by checking the status line "Active. Its contacts can log in.".
- **E2e flakiness, cause not found:** `find-images.spec.ts` "filters apply at once" failed 3 full runs in a row, then passed in the next 4. It passes alone, and the server logged no errors. A Library stale-tab save test failed once. Recorded in the spec's Implementation Notes and as an open item.

## Decisions
- [D-084](../decisions.md#d-084-the-client-image-page-is-the-panels-deep-link-download-waits-for-epic-5)
