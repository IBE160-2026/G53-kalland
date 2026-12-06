# Session 2026-12-06: land-auto-loop-stories

- **Story/task:** Land stories 6.1, 2.5, 5.8, 2.6 and 6.2 from `chore/auto-loop` on `main`, fully automated, one PR per story, without human review (D-114)
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (18:22–19:38)
- **Transcript:** [transcripts/2026-12-06-811727e6.md](../transcripts/2026-12-06-811727e6.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md](../../../.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md) (section 19:39)
- **Branch and PR:** `story/6.1-action-log` #128, `story/2.5-client-card` #129, `story/5.8-zip-download` #130, `story/2.6-staff-accounts` #131, `story/6.2-licence-settings` #132 (all merged by Claude with `finish.sh`, CI green on the first try)
- **Commits:**
  - `438b0ea` feat(activity): record every important action in an append-only action log [S-6.1] (#128)
  - `cfc1717` feat(clients): staff see everything about a client on one card [S-2.5] (#129)
  - `bb44bfc` docs(plan): story 5.8 spec with the selection decision (D-110), ready for a re-run [S-5.8] (#130)
  - `6936cff` feat(downloads): contacts download several images as one ZIP [S-5.8] (#130)
  - `a1bd51c` feat(accounts): staff manage staff accounts [S-2.6] (#131)
  - `3ae1e83` fix(test): leave the queued case out of the upload publish action test [S-2.6] (#131)
  - `1f73bf4` feat(licences): staff set the licence price and text [S-6.2] (#132)

## How it ran
Each story was cherry-picked from its loop commit onto a fresh worktree from `main`, then tested locally with the README test command, merged by `finish.sh`, and only then was the next one started.
- Migrations 0017–0019 applied unchanged, because main's 0016 snapshot (from 2.7, #127) is identical to the loop's.
- Every conflict was a text conflict in README, `deferred-work.md` or `epic-2-context.md`. None needed a product decision, so no story was skipped.
- The hardest part was the README. The loop built 5.8 after 2.6 and 6.2, so its README described features that main did not have yet. Each hunk was rebuilt by hand from main's text plus the story's own parts.
- The README test counts were set to the measured numbers on every PR: the loop's counts were off because main's 2.7 differs from the loop's.

| Story | PR | Local tests | Fixes made while landing |
|---|---|---|---|
| 6.1 | #128 | 1255 unit, 275 e2e | DW-3 (SC-12 listed draft discarding as not built); 3.12 and 6.3 marked done |
| 2.5 | #129 | 1263 unit, 276 e2e | – |
| 5.8 | #130 | 1288 unit, 279 e2e; one flaky unit failure, passed on a re-run | README reduced to the ZIP parts |
| 2.6 | #131 | 1320 unit, 281 e2e | Test fix for the `queued` race (below); rank order in the cut list |
| 6.2 | #132 | 1369 unit, 283 e2e; one flaky e2e failure, passed on a re-run | – |

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| The task prompt: land the stories one PR at a time with no human review, CI as the gate, recorded as "D-111" | Adjusted | D-111 to D-113 had already been written by the review session earlier the same day. Claude recorded the decision as D-114 and corrected the five PR descriptions. The merged commit messages still say D-111. |
| Leave the `queued` case out of `upload/actions.test.ts` instead of skipping 2.6 | Accepted (by Claude, within the "minimal fix" permission) | The same race is already handled the same way in `publish.test.ts` and `discard.test.ts`. The test fix is its own commit in #131. |
| Treat `library.spec.ts:412` and the first `queued` failure as flaky after one passing re-run | Accepted (by Claude) | Neither story touches that code. `library.spec.ts:412` was already a known flaky test in `issues.md`. |
| Do not touch the uncommitted `details` work in `../g53-kalland-auto-loop`; flag it instead | Accepted (by Claude) | Putting it in now needs a new migration, because 0017 is on `main`. That is Marthe's decision. |

No suggestion was rejected or corrected by Marthe in this session; she was not in the loop.

## Bugs found in AI-generated code
- **Race in an existing unit test:** `upload/actions.test.ts` › "refuses a draft that is still queued".
  - Found when it failed in 2 of 3 local unit runs (landing 5.8 and 2.6). Claude traced it to `failInterruptedGenerations`, which other test files run in parallel and which turns every queued image into failed. A failed draft may be published.
  - Fixed in `3ae1e83` (#131).
- **README drift from the loop:** the test counts were wrong on every story, and the cut list, "What v1 does" and SC-12 described stories that were not on `main` yet. Found in the conflicts and the local test runs; fixed in each PR.
- **Not fixed, by this session's scope:** the review findings the review session recorded for 5.8, 2.6 and 6.2, and D-112's `details` column. These stories are on `main` without them (open items in `issues.md`).
- **Process slips (Claude):**
  - An Edit on a file that had not been read failed, but the commit and test command chained after it still ran. Claude stopped the run and redid it.
  - In the 5.8 PR, Claude listed rank 17 before rank 14 in the cut list; fixed in #131.
  - The process conflict with D-111 to D-113 was only noticed after all five merges, when Claude checked the decision numbers before writing.

## Decisions
- [D-114](../decisions.md#d-114-the-loops-remaining-stories-land-on-main-without-human-review-ci-is-the-gate): The loop's remaining stories land on `main` without human review; CI is the gate (amends D-109 and D-113)
