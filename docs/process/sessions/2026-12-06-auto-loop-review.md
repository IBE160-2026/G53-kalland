# Session 2026-12-06: auto-loop-review

- **Story/task:** Review of `chore/auto-loop` (D-109): stories 2.7, 6.1, 2.5, 2.6, 6.2, 5.8; then S-4.4 (test fix) and S-2.7 to `main`
- **Prompts:** [prompts/2026-12-06.md](../prompts/2026-12-06.md) (15:52–18:24)
- **Transcript:** [transcripts/2026-12-06-bf7ca6f5.md](../transcripts/2026-12-06-bf7ca6f5.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md](../../../.logs/marthekalland3/934-2026-12-06-15-50-25-auto-loop-run.md) (section 18:25)
- **Branch and PR:** reviewed `chore/auto-loop` (local, no PR, by D-109); `fix/find-images-filter-hydration`, #126 (merged); `story/2.7-login-delay`, #127 (merged). The `details` change is uncommitted on `chore/auto-loop`, for the 6.1 PR.
- **Commits:**
  - `d2c2260` fix(e2e): retry the Free filter tick until Find images has hydrated [S-4.4]
  - `6f21b60` feat(auth): refuse logins after 10 failures for one email in 15 minutes [S-2.7]

## How the review ran
- bmad-code-review on `e57385b..chore/auto-loop` (7,048 diff lines without migration snapshots, lockfile and spec texts): Blind Hunter, Edge Case Hunter and Verification Gap on the whole diff, and one Acceptance Auditor per story on its own commit, with Marthe's focus points (`client-images.ts`, `sessions.ts`, the find-images fix and `config.toml` in 2.7, D-108 vs 6.1, migrations 0016–0019). The reviewers hit the account's usage limit mid-run and were resumed afterwards.
- README test command on the branch: 1369 Vitest (89 files), 283 Playwright, all passed.
- Manual tests in Chrome on the branch, started as its own Compose project (`crm-dam-review`, port 3001, fresh database) so the running app was not touched: 2.7 (10 × "Incorrect", 11th refused), 2.5 (Fjordkaffe card), 2.6 (add staff user, duplicate email refused, deactivate Per, last-active refusal for Ida, reactivate), 6.2 (`90,50` refused, 120 saved, Jonas sees 120 USD, old licences keep 90), 6.1 (entries read from `action_log`), 5.8 (selection button state; ZIP route called with `fetch`, not saved as a file: 3 entries, 404 for an unknown id). All passed.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| (bmad-loop) 6.1 logs `image.discard`, against D-108 | Accepted, D-111 | The spec and FR-42a name a discard as an important action; the entry holds no image data |
| Add `details jsonb` to migration 0017 before it reaches `main` | Accepted, D-112 | The log is append-only; adding it later loses the details of every entry until then |
| Take the stories to `main` one PR each, in build order, with each story's fixes | Accepted, D-113 | Migrations and code depend on build order; story PRs keep traceability |
| Open each PR as soon as it is ready instead of waiting for `/wrap-up` | Accepted | Later story PRs' CI needs the test fix on `main`; `/wrap-up` handles one branch |
| (bmad-loop, 2.7) Mix the find-images test fix and a `config.toml` line into the 2.7 commit | Adjusted: the test fix as its own PR #126, `config.toml` and the regenerated `epic-2-context.md` left out of #127 | Out of the story's scope; `config.toml` was loop tooling with no record |
| (bmad-loop, 2.7) Leave a counted failure after a non-credential error (spec residual risk) | Rejected: fixed in #127 with a test | A database blip used up one of a correct user's 10 attempts |
| Add a deferred-work entry for the real-user side of the hydration race | Accepted, in #126 | The PR description promised it; the test fix hides the race rather than fixing it |
| (Edge Case Hunter) Windows-safe ZIP names, cleanup of `login_attempts`, licence-settings stale save, ZIP lock duration | Deferred | Real but not needed before the 12-10 freeze |

Marthe did not reject or correct any of Claude's suggestions in this session.

## Bugs found in AI-generated code
- **Login delay (2.7):** an error after the attempt was reserved (lookup, argon2, session transaction) counted as a failed login. Found by the Blind Hunter and the Edge Case Hunter; the loop's spec had accepted it. Fixed in #127: the attempt is released for any error that is not a wrong password, with a test.
- **Action log (6.1):** entries did not say what changed (deactivate or reactivate, prices, revoke reason, ZIP or single). Found by the Blind Hunter, confirmed in the review database. Fixed on `chore/auto-loop` (D-112), uncommitted, for the 6.1 PR; README test command passed.
- **ZIP on the checkout confirmation (5.8):** it includes active licences whose image the client can no longer see, so the whole ZIP fails with Not found. Found by three reviewers; open, to fix in the 5.8 PR.
- **Staff users (2.6):** a staff user can deactivate themselves with one click and is logged out at once; the Deactivate button shows on the last active staff user (seen by hand: the server refuses it); an unchanged status writes a second log entry. Open, to fix in the 2.6 PR.
- **Licence settings (6.2):** "Licence settings saved." stays after later edits (seen by hand); two staff saving at once overwrite each other. The first is open for the 6.2 PR, the second is deferred.
- **Process:** D-108 was contradicted by 6.1 without a decision, and the README still says draft discarding is not built (D-111, 6.1 PR).

## Other notes
- Claude's slips in this session: the first 2.7 browser check ran twice (its output was blocked but the script still ran), so the second run was done with a new email; the 2.7 proposal said 14 files, the commit had 12.
- The test run rebuilt the shared `crm-dam-app:local` image from the loop branch; a plain `docker compose up` in the main folder would start the loop's code, so use `--build`.

## Decisions
- [D-111](../decisions.md#d-111-a-discarded-draft-leaves-an-entry-in-the-action-log-amends-d-108) (amends D-108)
- [D-112](../decisions.md#d-112-action-log-entries-keep-what-changed-in-a-details-column)
- [D-113](../decisions.md#d-113-the-loops-stories-reach-main-one-pr-at-a-time-in-build-order-after-a-human-review)
