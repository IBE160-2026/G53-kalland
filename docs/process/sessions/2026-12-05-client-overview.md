# Session 2026-12-05: Client overview

- **Story/task:** S-4.8 (FR-38a, Dashboard)
- **Prompts:** [prompts/2026-12-05.md](../prompts/2026-12-05.md) (15:52–16:15)
- **Transcript:** [transcripts/2026-12-05-c291b543.md](../transcripts/2026-12-05-c291b543.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/937-2026-12-05-16-34-50-client-overview.md](../../../.logs/marthekalland3/937-2026-12-05-16-34-50-client-overview.md)
- **Branch and PR:** `story/4.8-client-overview`, #118 (open)
- **Commits:**
  - `6c421ee` feat(overview): contacts land on their client's overview [S-4.8]
  - `175c15d` docs(plan): story 4.8 spec, sprint status and deferred work [S-4.8]
  - `642a716` Logg: client-overview

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Spec: three sections; sizes 24/12/5; heading "Welcome back, {name}" from the mockup; no thumbnails in licence rows; no activity section | Accepted | Marthe approved the spec as proposed ("approve and continue"), including keeping it as one spec at about 1,800 tokens |
| Implementation subagent: extras beyond the spec (Close details at ≤ 1240 px, a Licences count line) | Accepted | Same pattern as the walls; small |
| Three AI review layers: 18 findings | 7 patched, 2 deferred, 9 rejected | Triage log in the spec. Patches: README landing, Space test, one shared Space handler, exact returning-user test, accessibility note, `Promise.all`, stale comment |
| Reviewers: count an agency licence date as "visible since" | Rejected (raised with Marthe, no answer yet) | The frozen intent and AD-6 name exactly three dates |

## Bugs found in AI-generated code
- **README and accessibility doc left stale.** The implementation reverted the D-095 code and tests, but the README still said contacts land on My images, and a note in `docs/accessibility.md` that marked the old manual passes was deleted. Found by the Blind Hunter review; fixed by patch.
- **Untested keyboard path and duplicated handler.** The licence-title toggle's Space handler was a copy of `WallTile`'s, and no test pressed Space on it. Found by the Verification Gap review; fixed with a shared `pressOnSpace` and an e2e Space step.
- **Claude's own test was wrong.** In the matrix audit Claude added a "nothing new" unit test with a 30-day window; it failed because a public test image (public 10 days ago) is visible to every client. Found by the unit run; the test window was narrowed to 2 days (the code was right).
- **Unexplained e2e run.** One full e2e run reported 248 passed and 14 did not run; the failing test was not captured. The two runs after it passed 257/257. Listed as an open item.

## Decisions
- [D-105](../decisions.md#d-105-the-client-overview-comes-back-as-the-contact-landing-page): the client Overview comes back as the contact landing page; D-095 superseded.
