# Session 2026-11-30: 4-6 access-table proof

- **Story/task:** S-4.6 Every read rule of the access table is proven through real routes
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (14:57–15:19)
- **Transcript:** [transcripts/2026-11-30-aeeb6a5b.md](../transcripts/2026-11-30-aeeb6a5b.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/954-2026-11-30-15-24-22-4-6-access-table-proof.md](../../../.logs/marthekalland3/954-2026-11-30-15-24-22-4-6-access-table-proof.md)
- **Branch and PR:** `story/4.6-access-table-proof`, #88 (open)
- **Commits:**
  - `d277a67` test(access): prove every read rule of the access table through real routes [S-4.6]
  - `e86023f` docs(story): story 4.6 spec, review triage and sprint status [S-4.6]
  - `cf65074` Logg: 4-6-access-table-proof

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Story 4.6 next (recommended among 4.6–4.8) | Accepted | The user chose it |
| Spec of about 1,770 tokens, kept as one spec | Accepted ("Approve and continue") | A single goal |
| The spec said every surface redirects an inactive contact to `/login?reason=inactive` | Adjusted | The e2e run showed that the app deletes a refused session, so only the first request shows the inactive message. The user chose to amend the spec rather than change auth code |
| Look for the image id in every refused response | Adjusted | The redirect page repeats the request URL; the id is now checked only where the URL lacks it |
| The first S3 test licensed as seeded Jonas and showed the image to seeded Emil | Adjusted after review | It went against the spec's "never mutate a seeded contact"; now two factory contacts |
| A My images count test with `toContain` | Fixed after review | "6 images" also matches "16 images"; the check is now an anchored regex |
| 8 other review findings (leaks on the failure path, a guard in `publishImage`, a spec text mismatch, …) | Rejected | The reasons are in the spec's Review Triage Log |

## Bugs found in AI-generated code
- S1/S2 test expected `reason=inactive` on every request; found by the second e2e run (the app deletes a refused session). Fixed by checking the message on the first request only; the spec was amended by the user's decision.
- S1/S2 body check flagged the image id that the redirect page echoes from the request URL; found by the first e2e run; the id check now skips paths that contain it.
- The new My images count test used a substring match (`6 images` inside `16 images`); found by the Verification Gap reviewer; fixed with an anchored regex.
- S3 used seeded contacts (Jonas, Emil), against the spec's boundary; found by the Blind Hunter; now uses two factory clients with a control check before archiving.

## Decisions
None (the S1/S2 behaviour is a user decision recorded in the story spec).
