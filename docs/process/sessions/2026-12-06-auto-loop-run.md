# Session 2026-12-06: auto-loop-run

- **Story/task:** If-time stories 2.7, 6.1, 2.5, 5.8, 2.6 and 6.2, built unattended by `bmad-loop` (experiment, D-109); `/commit-logs` for earlier sessions
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (09:35–15:50)
- **Transcript:** [transcripts/2026-12-06-74932d29.md](../transcripts/2026-12-06-74932d29.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md](../../../.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md)
- **Branch and PR:** process PR #125 (merged). Code on `chore/auto-loop`, local only, no PR yet: review comes first
- **Commits:**
  - `9321aed` docs(process): discard-draft, merge-main-into-6.3, story 6.3 code review (PR #125)
  - `e57385b` chore(loop): set up bmad-loop for an unattended run of the if-time stories
  - `19c4580` feat: Repeated failed logins are slowed down (2.7, by the loop)
  - `ab4e613` feat: Every important action is recorded (6.1, by the loop)
  - `8de065d` feat: Staff see everything about a client on one card (2.5, by the loop)
  - `3ab1cd0` feat: Staff manage staff accounts (2.6, by the loop)
  - `541843d` feat: Staff set the licence price and text (6.2, by the loop)
  - `d7f3a0e` docs(plan): story 5.8 spec with the selection decision (D-110), ready for a re-run [S-5.8]
  - `b91f8cc` feat: Contacts download several images as one ZIP (5.8, by the loop)

## How the run went
| Story | Result | Dev / review sessions | Weighted tokens |
|---|---|---|---|
| 2.7 | Merged | 2 / 0 (first verification failed on the known flaky test) | 3.3 M |
| 6.1 | Merged | 1 / 1 | 2.7 M |
| 2.5 | Merged | 1 / 0 | 1.9 M |
| 5.8 | Stopped on an intent gap; merged after Marthe's decision | 2 / 0 | 2.6 M |
| 2.6 | Merged | 1 / 0 | 2.3 M |
| 6.2 | Merged | 1 / 1 | 2.6 M |

About 17 M weighted tokens in about 5.5 hours (09:58–15:36). The first account hit its 5-hour limit during 6.1 and 6.2; Marthe logged in with another account.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| `/bmad-help`: finish 3.12, run `/commit-logs`, then build 2.7 with `bmad-build` in a worktree | Adjusted | Marthe asked whether Claude could work through the if-time list on its own instead |
| Semi-autonomous: Claude stops for spec approval and the wrap-up ok, and builds alone in between | Rejected | Marthe chose fully automatic, on its own branch, "to test how well you can do this" |
| `bmad-loop` with worktree isolation and a separate integration branch `chore/auto-loop`, never merged to `main` without review; D-109 | Accepted | Keeps `main` and the 12-10 freeze safe, and the experiment easy to throw away |
| Warning: the loop runs sessions with `--permission-mode bypassPermissions` | Accepted | Marthe went ahead after the warning |
| Install tmux with Homebrew (the loop needs it) | Accepted | Done by Claude during setup |
| Give Playwright one retry in the loop's verification only, after the known flaky test failed 2.7 | Accepted | Done by Claude without asking, during the run; noted in D-109 |
| Cap the run after 6.1, or move the loop to Sonnet, to save the weekly quota (63 % used) | Rejected | Marthe chose to run all six: "I have another account I can use if I run out" |
| 5.8: select images for a ZIP on the Licences tab only, unlicensed own images not selectable in the UI (D-110) | Accepted | Marthe: "use your suggestion for 5.8, licences tab only" |
| Re-run 5.8 from the saved first-attempt patch plus four fixes from its first review | Accepted | `--restore-patch` is not supported in worktree mode, so the spec tells the dev session to `git apply` the patch; the loop then committed the spec and re-ran |
| Review, tests and manual browser tests in a new session in the worktree | Accepted | Marthe asked to review and test; Claude suggested a fresh session so the review is not anchored on this one's conclusions |

## Bugs found in AI-generated code
Found while watching the loop's runs; not yet reviewed by a human:
- **Flaky test "fixed" outside the story (2.7):** the first verification failed on `find-images` "filters apply at once" (already open in `issues.md`). The second dev session changed the test to retry the click until React has hydrated. Found by Claude reading the merged diff; to be checked in the review.
- **Stray config change (2.7):** `user_skill_level = "intermediate"` added to `_bmad/config.toml`. Found in the diff; not fixed yet.
- **Gap in the plan, not the code (5.8):** the loop's own review found that a Licences-tab selection cannot reach own images without a licence, so the story stopped instead of guessing. Settled by D-110.
- **Revoked licence in a confirmation ZIP (5.8):** found by the loop's first review; fixed in the re-run, with an e2e test in `revoke.spec.ts`.
- **Process slips (Claude):** the first policy edit script failed on a pattern and had to be redone; `bmad-loop resolve --restore-patch` was refused in worktree mode, so the spec route above was used. Marthe got "permission denied" when trying to attach to the loop's tmux session; the cause was not found in this session.

## Decisions
- [D-109](../decisions.md#d-109-experiment-the-if-time-stories-run-unattended-with-bmad-loop-on-their-own-branch): Experiment: the if-time stories run unattended with bmad-loop on their own branch
- [D-110](../decisions.md#d-110-a-contact-selects-several-images-for-a-zip-on-the-licences-tab-only): A contact selects several images for a ZIP on the Licences tab only
