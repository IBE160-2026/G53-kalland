# Session 2026-12-05: revoke-licence

- **Story/task:** S-5.7 Staff revoke a licence (bonus, rank 6)
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (15:51–20:04)
- **Transcript:** [transcripts/2026-12-05-47a5dc74.md](../transcripts/2026-12-05-47a5dc74.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/937-2026-12-05-20-05-01-revoke-licence.md](../../../.logs/marthekalland3/937-2026-12-05-20-05-01-revoke-licence.md)
- **Branch and PR:** `story/5.7-revoke-licence`, #119 (open)
- **Commits:**
  - `c544f2a` feat(licences): staff revoke licences with a reason; log and history show revoked rows [S-5.7]
  - `3d85474` docs(plan): story 5.7 spec, sprint status and deferred work [S-5.7]
  - `8eaa6e4` Logg: revoke-licence

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Keep the spec whole (about 2,100 tokens) instead of splitting it | Accepted | One goal; splitting the module from the UI would leave neither part usable on its own |
| Revoke in the shared Details panel menu (image page and Library panel), one dialog with ticked licences | Accepted | Matches the UX prototype; covers both "one client" and "all holders" |
| Pass the formatted price label from the server to the dialog (a deviation from the spec) | Accepted | The dialog runs in the browser and can't import the licences module's price helper |
| Review fixes: a test that unticks one licence, the note for an archived public image, Escape while a revoke is running, a code comment | Accepted | Real gaps the reviewers found and I verified |
| Ten other review findings (e.g. no credit flag for staff grants, an exported helper without a role check) | Rejected | Reasons in the spec's Review Triage Log |
| A test of the dialog after a conflict; story 5.6's stale status | Deferred | Needs two staff sessions; 5.6 is a different story (`deferred-work.md`) |

The user approved the spec and the wrap-up proposal without changes; no suggestion was corrected by the user in this session.

## Bugs found in AI-generated code
Found by the three review layers on the implementation subagent's code, verified against the code, and fixed before the PR:
- The Revoke dialog told staff that an archived public image "stays available" to the clients, but archived images are hidden from clients without a licence (S3). Fixed by choosing the note from status and visibility; covered in `revoke-dialog.test.ts`.
- Escape closed the dialog while a revoke was still running, so a refused request was never shown. Fixed by ignoring close while pending.
- Not a bug but a test gap: unticking a licence was never exercised, so a bug that revoked every listed licence would have passed. Added an e2e test with two holders.

## Decisions
- [D-106](../decisions.md#d-106-revoke-from-the-shared-details-panel-credit-flag-for-any-paid-licence)
