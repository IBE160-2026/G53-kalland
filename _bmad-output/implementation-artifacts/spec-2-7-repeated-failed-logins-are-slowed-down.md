---
title: 'Story 2.7: Repeated failed logins are slowed down'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_revision: 'c76cf8de4564f8bc99dd8551cec5ff6e226be16b'
review_loop_iteration: 1
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Login accepts unlimited password guesses, so a password can be guessed quickly (NFR-2b, FR-5, RG-1 requires a delay before rollout). The `login_attempts` table named in AD-3 does not exist yet.

**Approach:** The auth module records each failed login per normalised email in a new standalone `login_attempts` table. Before checking a password, `login` counts that email's failures in the last 15 minutes; at 10 or more it refuses with a `Locked` error and a plain "wait a few minutes" message, whatever the password. A successful login deletes that email's failures.

## Boundaries & Constraints

**Always:**
- The ACs in `epics.md` § Story 2.7 are the contract: 10 failures for one email within 15 minutes → every further attempt is refused, with any password, until the window has passed; unknown emails behave identically; a successful login before the limit clears the count.
- Sliding window: an attempt at time `now` is refused when the email has ≥ 10 recorded failures with `now - 15 min < attempted_at <= now`. Refused (locked) attempts are not recorded, so the lock lifts 15 minutes after the oldest of those failures.
- The lock check runs before the user lookup and argon2 work, and treats known and unknown emails the same, so neither the message nor the timing tells which accounts exist.
- A failure is every `login.incorrect` outcome (unknown email, user without a password, wrong password). A correct password for an inactive account is not a failure and does not clear the count.
- Keys are the normalised email (`normaliseEmail`). Time comes from `login`'s existing `now` parameter (controlled clock in tests).
- `login_attempts` is owned by auth, has no foreign keys (AD-3), and is added through `npm run db:generate` as a committed forward-only migration. Rows for an email older than the window may be deleted when a new failure for it is recorded.
- New message `login.tooMany`: "Too many failed logins. Wait a few minutes and try again." in `messages/en.json`, tested word for word. Thrown as `new Locked("login.tooMany")`; the Login action already maps module errors to the form message.

**Never:** No change to the fixed `login.incorrect`/`login.inactive` texts or their order of checks. No per-IP limiting, no CAPTCHA, no account lock stored on `users`, no new dependencies. No staff UI to see or clear attempts. Setting a password via a setup link does not need to clear attempts.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Under the limit | 9 failures in 15 min, then correct password | logged in; failures for the email deleted | No error expected |
| At the limit | 10 failures in 15 min, 11th with correct password | refused, no session | `Locked("login.tooMany")` |
| Window passed | 10 failures at t0…t0+9 s, attempt at t0+15 min+10 s with correct password | logged in | No error expected |
| Still inside | same 10 failures, attempt at t0+14 min 59 s | refused | `Locked("login.tooMany")` |
| Unknown email | 10 failures for `nobody@…`, 11th attempt | refused the same way | `Locked("login.tooMany")` |
| Other email | email A locked; email B logs in | B unaffected | No error expected |
| Case / spaces | failures as `A@X.no`, attempt as ` a@x.no ` | counted as the same email | `Locked` at the limit |
| Inactive account | correct password, inactive user | `Forbidden("login.inactive")`; count unchanged | as today |

</intent-contract>

## Code Map

- `src/modules/auth/sessions.ts` `login(email, password, now)` -- first reserve an attempt (refuse with `Locked` if none is free), then look up the user and verify. On `login.incorrect` keep the reserved row (it is the failure record). On `login.inactive` delete the reserved row by id (not a failure). On success delete all the email's rows inside the same `db.transaction` as `startSession`, so a session never commits without the clear.
- `src/modules/auth/login-attempts.ts` (new) -- `LOGIN_ATTEMPT_LIMIT = 10`, `LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000`; `reserveLoginAttempt(email, now): Promise<string | null>` (one transaction: `select pg_advisory_xact_lock(hashtext(<normalised email>))`, delete the email's rows with `attempted_at <= now - window`, count rows with `now - window < attempted_at <= now`, return `null` at ≥ limit, else insert a row stamped `now` and return its id); `releaseLoginAttempt(id)`; `clearLoginAttempts(tx, email)`. Internal to auth (not exported from `index.ts`, so `src/modules/role-assertions.test.ts` is unaffected).
- `src/db/schema/auth.ts` -- add `loginAttempts` table: `id uuid` pk default `uuidv7()`, `email text not null`, `attempted_at timestamptz not null`, index on `(email, attempted_at)`, no foreign keys. Pattern: `sessions`/`setupLinks` in the same file.
- `src/db/migrations/0016_login-attempts.sql` + `meta/` -- generated by `npm run db:generate` (needs `npm ci`).
- `src/modules/shared/errors.ts` `Locked` (423) -- reuse; `toFormState` maps it to its message key.
- `src/modules/shared/email.ts` `normaliseEmail` -- reuse, in the code and in test helpers (never re-implement trim/lower-case).
- `src/app/login/actions.ts` -- unchanged; already returns `toFormState(error)` for module errors.
- `messages/en.json` `login` block -- add `tooMany`.
- `src/modules/auth/auth.test.ts` -- existing login tests; pattern for `t0`/`later()` controlled clock, `createTestContact`, `FACTORY_PASSWORD`, and the `verifyPassword` pass-through spy. Each new test uses its own factory contact or a unique unknown email, so counts do not leak between parallel test files.
- `README.md` -- test-count paragraph ("At story 6.3 there are …"), the "What v1 does" list, and the rank-21 row of "What v1 does not include" (now built).

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/auth.ts` -- add `loginAttempts` -- storage for failures (AD-3).
- [x] `src/db/migrations/` -- run `npm ci && npm run db:generate` -- committed migration.
- [x] `src/modules/auth/login-attempts.ts` -- reserve/release/clear with the window rule and the advisory lock.
- [x] `src/modules/auth/sessions.ts` -- wire them into `login` as in the Code Map.
- [x] `messages/en.json` -- `login.tooMany`.
- [x] `src/modules/auth/login-attempts.test.ts` (new) -- every I/O matrix row through `login` with a controlled clock; word-for-word message; a locked attempt does no argon2 work and adds no row; the sliding-window edge (at exactly `t0 + 15 min` one more guess is allowed, then locked again); a concurrency test: 15 parallel wrong-password `login` calls for a fresh email at the same `now` give exactly 10 `login.incorrect`, 5 `login.tooMany` and 10 rows.
- [x] `tests/e2e/auth.spec.ts` -- one e2e test: a fresh unknown email fails 10 times through the Login form, the 11th shows the `login.tooMany` text and no cookie is set.
- [x] `README.md` -- mention the login delay, mark rank 21 built, update the test counts from a real run.

**Acceptance Criteria:**
- Given 10 failed logins for one email within 15 minutes, when the Login form is submitted an 11th time, then the page shows "Too many failed logins. Wait a few minutes and try again." and no session cookie is set.
- Given many simultaneous login requests for one email, when they all fail, then at most 10 of them reach the password check within the window.
- Given the full unit and e2e suites, when they run on a freshly seeded database, then no existing test is refused by the delay.

## Spec Change Log

### 2026-12-06 — review pass 1 (bad_spec)
- **Trigger:** Edge Case Hunter: `isLoginLocked` and `recordFailedLogin` were separate steps, so a parallel burst of N requests got N guesses, not 10 (the limit is bypassed, not "a few extra"). Blind Hunter / Edge Case Hunter: the success-path clear ran after the session transaction committed.
- **Amended:** Code Map, Tasks, Acceptance Criteria and Design Notes now require an atomic reserve-then-verify under a per-email advisory lock, release of the reserved row for an inactive account, the clear inside the session transaction, a concurrency test, and `normaliseEmail` in test helpers. Verification uses its own Compose project name.
- **Known-bad state avoided:** check-then-record race that lets a parallel burst exceed the limit; a committed session whose clear failed.
- **KEEP:** the `login_attempts` table and index shape, migration name, `login.tooMany` text, `Locked` error, lock check before user lookup and argon2, unknown emails treated identically, locked attempts not recorded, the 12 behaviour tests of the first attempt (matrix rows, window edges, no argon2 when locked, user without password counts, old rows pruned), the e2e test that waits for each POST response, and the README edits (feature line, rank 21 moved out of the not-built table into the built sentence, counts from a real run).

### 2026-12-06 — human review of `chore/auto-loop` (story PR)
- **Trigger:** Marthe's review of the loop branch (D-109). An error after the reservation (the user lookup, argon2, the session transaction) left the reserved row as a failure, so a database blip used up one of a correct user's 10 attempts; this was a residual risk below.
- **Amendment:** `login` releases the reserved attempt for any error that is not a wrong password (`Validation`), the inactive account included. If the release itself fails, the login's own error is thrown and the release error is logged. New test: an attempt that fails with another error is not counted.
- **Left out of the story PR:** the `tests/e2e/find-images.spec.ts` repair (merged first as its own PR, #126), the `_bmad/config.toml` change (loop tooling, not this story) and the regenerated `epic-2-context.md`.

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 27 findings — high 0, medium 1, low 19, false 7, maybe-false 0
- findings:
  - `[low]` `[reject]` BH: Design Notes wrongly claim the sliding window stops an attacker extending a lock forever — true (one guess per ~90 s keeps an email locked), but inherent to per-email refusal that the intent asks for; fix is editing this spec (the amended Design Notes now state it).
  - `[low]` `[reject]` BH: a setup link does not clear a lock — the lock lifts by itself within 15 min, and under sustained guessing clearing would not help; adds new behaviour across modules.
  - `[low]` `[reject]` BH: `login_attempts` rows for emails never retried are never pruned — growth needs a sustained spray of distinct emails; a global prune breaks parallel test files that use different clocks, so the fix is a cleanup job, not a direct correction.
  - `[low]` `[reject]` BH: lockouts are not logged — no requirement asks for it; adding logging is new behaviour.
  - `[low]` `[bad_spec]` BH: `clearFailedLogins` runs after the session transaction commits, so a failed clear leaves a session without a cookie — amended: the clear runs inside the `startSession` transaction.
  - `[false]` `[reject]` BH: README counts unverifiable — I re-ran the suites: 1213 Vitest tests in 83 files and 275 Playwright tests, matching the README.
  - `[false]` `[reject]` BH: sprint-status.yaml not updated — the orchestrator owns it; the run intent forbids writing it.
  - `[low]` `[reject]` BH: epic-2-context.md rewritten beyond the story — regenerated as step-01 requires when planning docs are newer; the planning docs stay the source for the dropped cross-references.
  - `[false]` `[reject]` BH: no test covers "no existing test is refused" — the full unit and e2e suites ran and passed with the delay active.
  - `[low]` `[bad_spec]` BH: test helper re-implements email normalisation — amended: the Code Map requires `normaliseEmail` in test helpers.
  - `[false]` `[reject]` BH: second `failTimes` round runs the clock backwards; final login unchecked — all rows are ≤ `now` and inside the window, so the asserted rule holds; not throwing is the check.
  - `[low]` `[reject]` BH: no test for a correct password of an inactive client's contact — same `isActive` branch as the inactive user, which is tested.
  - `[low]` `[reject]` BH: future-dated failures untested — only reachable through mixed test clocks; the `<= now` bound is in the query.
  - `[low]` `[reject]` BH: Rollout Gate document not updated — the README records that RG-1's login delay is built; planning docs are not changed by a build run.
  - `[false]` `[reject]` BH: spec status in-review / no D-xxx — status was mid-review by design; decisions are written by `/wrap-up` (as in story 2.4).
  - `[medium]` `[bad_spec]` EC: check and record are separate, so a parallel burst gets far more than 10 guesses — confirmed by reading `login`: N concurrent requests all pass `isLoginLocked` before any insert. Amended: atomic reserve-then-verify under a per-email advisory lock, plus a concurrency test.
  - `[low]` `[bad_spec]` EC: clear after commit (same root cause as the BH row above) — amended as above.
  - `[low]` `[reject]` EC: a DB error in `recordFailedLogin` shows the generic message — with the database failing, login fails regardless; adds try/catch.
  - `[low]` `[reject]` EC: unbounded growth for sprayed emails — same as the BH row; rejected for the same reason.
  - `[low]` `[reject]` EC: a user reactivated within 15 min after being hammered stays locked — lifts by itself within 15 min; rare staff flow.
  - `[false]` `[reject]` IA: refusal instead of a slowdown — the AC says the attempt "is refused with a plain message".
  - `[low]` `[reject]` IA: sliding window vs a fixed 15-minute lockout — both satisfy the AC; "10 failed logins within 15 minutes" reads directly as a sliding count.
  - `[low]` `[reject]` IA: keyed by email, not account; an email change resets the count — the AC says "for one email".
  - `[low]` `[reject]` IA: window, clearing and known-email cases tested only at the module, not the form — the form calls the same `login`; the e2e test covers the form surface.
  - `[low]` `[reject]` IA: equal timing for known/unknown emails not measured — a locked request skips the lookup and argon2 for every email alike.
  - `[false]` `[reject]` IA: no evidence for "no existing test is refused" — the full suites ran and passed.
  - `[low]` `[reject]` IA: epic-2-context.md churn — same as the BH row.

### 2026-12-06 — Review pass
- verdicts: 27 findings — high 0, medium 0, low 20, false 7, maybe-false 0
- findings:
  - `[false]` `[reject]` BH: a hard lockout instead of a slowdown, with no D-xxx — carried: the AC says the attempt "is refused with a plain message"; decisions are written by `/wrap-up`.
  - `[low]` `[reject]` BH: anyone can keep an email locked indefinitely — carried: inherent to the per-email refusal the intent asks for; now stated in Design Notes and listed as a residual risk.
  - `[low]` `[patch]` BH: README says attempts are refused "until the 15 minutes have passed", which misstates the sliding window — fixed: the line now says until the oldest of those 10 failures is 15 minutes old.
  - `[false]` `[reject]` BH: the 1214 test count has no recorded run — the final verification run reported 1214 Vitest tests in 83 files and 275 Playwright tests, matching the README.
  - `[low]` `[reject]` BH: rejected follow-ups are not in `deferred` — triage rules defer only pre-existing or unverified issues; rejected lows are recorded in this log with reasons.
  - `[low]` `[reject]` BH: an infrastructure error after the reservation counts as a failure — needs a DB failure mid-login and adds at most one count; the fix adds a try/catch branch.
  - `[low]` `[reject]` BH: in-flight reservations count for parallel requests of the same email — only with ~10 simultaneous attempts for one email; the fix needs a pending-row state.
  - `[low]` `[patch]` BH: `pg_advisory_xact_lock(hashtext(key))` shares the single-bigint key space with the seed, licence-type and checkout locks — fixed: two-argument form with the class constant `LOGIN_ATTEMPT_LOCK_CLASS`, a separate key space.
  - `[low]` `[reject]` BH: epic-2-context.md churn — carried: regenerated as step-01 requires.
  - `[low]` `[reject]` BH: missing tests (failed session transaction, inactive client, known account in e2e) — carried for the last two; the transactional clear is a structural guarantee of `db.transaction`.
  - `[low]` `[reject]` BH: lockouts are not logged — carried: no requirement asks for it.
  - `[low]` `[patch]` BH: the e2e test asserts all cookies are empty, broader than "no session cookie" — fixed: it checks that `crm_dam_session` is absent.
  - `[low]` `[reject]` EC: waiters that take the lock out of `now` order do not count rows stamped after their own `now`, so a burst can slightly exceed 10 — requests' `now` values differ by milliseconds and the pool queue is FIFO, so the effect is a few extra guesses at most; the fix would drop the `<= now` bound that the intent contract fixes. Listed as a residual risk.
  - `[low]` `[reject]` EC: clock skew between app instances — v1 runs one app container.
  - `[low]` `[reject]` EC: an error after the reservation counts as a failure — same as the BH row; rejected for the same reason.
  - `[low]` `[reject]` EC: a DB error in `releaseLoginAttempt` replaces the inactive message — with the database failing, login fails regardless; adds error handling.
  - `[low]` `[reject]` EC: in-flight correct-password reservations transiently cause `login.tooMany` — same as the BH row.
  - `[low]` `[reject]` EC: a success deletes concurrent wrong guesses' rows — this is AC3 ("a successful login clears the count"); an attacker would need the user to log in at the same moment.
  - `[low]` `[reject]` EC: the concurrency test uses one `now` for all calls — tied to the out-of-order row above, which was rejected.
  - `[low]` `[reject]` EC (claim): the AC "at most 10 reach the password check" can be exceeded with differing `now` values — same root cause as the out-of-order row; residual risk.
  - `[false]` `[reject]` IA: refusal instead of a slowdown — carried.
  - `[low]` `[reject]` IA: keyed by email, not account — carried.
  - `[low]` `[reject]` IA: sliding window vs a fixed lockout — carried.
  - `[low]` `[reject]` IA: known account, expiry and clear-on-success not exercised through the form — carried.
  - `[low]` `[reject]` IA: equal timing not measured — carried.
  - `[false]` `[reject]` IA: the spec adds ACs beyond epics.md — they make the AC's limit hold under concurrency and protect existing tests; no deviation from the contract.
  - `[false]` `[reject]` IA: the operator clause — no AC needs a human outside the repo, so `done` (not `awaiting-operator`) is right.

### 2026-12-06 — Review pass
- verdicts: 32 findings — high 0, medium 0, low 23, false 9, maybe-false 0
- findings:
  - `[low]` `[reject]` BH: an unrelated `tests/e2e/find-images.spec.ts` change is mixed into the story — the orchestrator's verify run failed on that Story 4.4 test (a hydration race that reproduced 2 times in 10), and this story cannot pass verification without it; the change and its reason are recorded in the Auto Run Result.
  - `[low]` `[patch]` BH: `toPass()` has no timeout, so a real regression fails only at the test timeout — fixed: `toPass({ timeout: 15_000 })`.
  - `[low]` `[reject]` BH: `setChecked(false)` on a retry can undo a click that worked but navigated slowly — each try still ends with one checking click, so a slow try is only re-applied; the inner wait is 2 s, and the replace takes milliseconds (30 of 30 repeats passed).
  - `[false]` `[reject]` BH: status `in-review` and `review_loop_iteration: 1` are stale — status is mid-review by design; the counter counts bad_spec loopbacks, and there was one.
  - `[false]` `[reject]` BH: the Spec Change Log lacks pass 2's patches — the change log records spec amendments; patches are recorded in the triage log.
  - `[low]` `[reject]` BH: the Code Map names the one-key `pg_advisory_xact_lock(hashtext(...))`, but the code uses the two-key form — the fix is editing this build's spec; the code and the triage log of pass 2 agree.
  - `[false]` `[reject]` BH: the `LOGIN_ATTEMPT_LOCK_CLASS` comment gives a wrong reason — the comment says the two-key lock is a key space apart from the one-key locks, which is what PostgreSQL does; the class tells it apart from other two-key locks.
  - `[low]` `[reject]` BH: residual risks (out-of-order burst vs AC 2) not recorded — carried; they are listed under Residual risks below.
  - `[false]` `[reject]` BH: no D-xxx for the trade-offs; RG-1 not marked — carried: decisions are written by `/wrap-up`; the README records RG-1's delay as built.
  - `[low]` `[reject]` BH: no documented way to unlock a legitimate user — carried (setup link row): the lock lifts by itself within 15 minutes; a staff unlock is excluded by the intent.
  - `[false]` `[reject]` BH: the message understates the wait — the text is fixed word for word by the intent contract.
  - `[low]` `[reject]` BH: `login_attempts` grows for never-retried emails and keeps them in plain text — carried: the fix is a cleanup job, not a direct correction.
  - `[low]` `[reject]` BH: an error after the reservation (including a failed session transaction) counts as a failure — carried: needs a DB failure mid-login; the fix adds a try/catch branch.
  - `[low]` `[reject]` BH: regenerated epic-2-context.md dropped scenario IDs and details — carried: regenerated as step-01 requires; the planning docs stay the source.
  - `[low]` `[reject]` BH: test gaps (out-of-order `now`, failed session transaction, inactive at the limit, known account in e2e) — carried.
  - `[low]` `[reject]` EC: waiters on the advisory lock hold pool connections and can drain the pool — the lock is held for a few milliseconds per request; a flood of parallel logins exhausts the pool with or without the lock; the fix (try-lock and retry) adds branches.
  - `[low]` `[reject]` EC: waiters with an earlier `now` that get the lock late can exceed 10 — carried: residual risk.
  - `[low]` `[reject]` EC: a clock stepping backwards hides "future" rows — carried (clock skew row): the `<= now` bound is fixed by the intent contract.
  - `[low]` `[reject]` EC: lookup/argon2 throwing after the reservation counts as a failure — carried.
  - `[low]` `[reject]` EC: a failed `startSession` keeps a correct-password row — carried (same root as the row above).
  - `[low]` `[reject]` EC: `releaseLoginAttempt` throwing replaces the inactive message — carried.
  - `[low]` `[reject]` EC: a success clears concurrent wrong guesses' rows — carried: AC 3 says success clears the count.
  - `[low]` `[patch]` EC: `toPass()` with no timeout in find-images — same root as the BH row; fixed there.
  - `[low]` `[reject]` EC: scenario IDs dropped from epic-2-context.md — carried.
  - `[low]` `[reject]` EC (claim): AC 2 holds only when requests share one `now` — carried: residual risk.
  - `[low]` `[reject]` EC (claim): the reserved row is kept on any non-validation error — carried.
  - `[false]` `[reject]` IA: slowdown, per-account and fixed-lockout readings not implemented — carried: the intent fixes refusal, per email and the sliding window.
  - `[low]` `[reject]` IA: in-flight reservations count for parallel requests, and success clears them — carried.
  - `[low]` `[reject]` IA: most matrix rows and equal timing are tested only at the module surface — carried: the form calls the same `login`; the e2e test covers the form surface.
  - `[low]` `[reject]` IA: the find-images change is outside the intent — same as the first BH row.
  - `[false]` `[reject]` IA: README counts unverifiable — this session's runs reported 1214 Vitest tests in 83 files and 275 Playwright tests, matching the README.
  - `[false]` `[reject]` IA: no proof the migration came from `npm run db:generate` — re-running it reports "No schema changes, nothing to migrate".

## Design Notes

Reserving the attempt row before the password check, under `pg_advisory_xact_lock` on the normalised email, makes "count, then record" one atomic step: parallel requests for one email queue on the lock, so at most 10 reach argon2 per window. The reserved row is the failure record when the password is wrong; it is deleted for an inactive account (not a failure) and cleared with all others on success. Locked attempts add no row, so the rule stays exactly "10 failures in 15 minutes"; the lock lifts 15 minutes after the oldest failure in the window. A sliding window lets an attacker who keeps guessing keep one email locked; that is inherent to a per-email refusal and accepted by NFR-2b. Checking first means a locked request does no argon2 work for any email, so known and unknown emails stay indistinguishable.

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: no errors
- `docker compose -p crm-dam-test-s27 --profile test down -v && docker compose -p crm-dam-test-s27 --profile test run --rm --build unit && docker compose -p crm-dam-test-s27 --profile test run --rm --build e2e && docker compose -p crm-dam-test-s27 --profile test down -v` -- expected: all pass (own project name, because a parallel worktree may be running the README's `crm-dam-test` stack)

## Auto Run Result

Status: done

**Summary:** Logins are delayed after repeated failures (NFR-2b, FR-5, RG-1). Before any user lookup or argon2 work, `login` reserves an attempt row for the normalised email under a per-email advisory lock. With 10 failures already in the last 15 minutes (sliding window) it refuses with `Locked("login.tooMany")`: "Too many failed logins. Wait a few minutes and try again." A wrong password keeps the row as the failure, a correct password for an inactive account releases it, and a successful login clears all the email's rows in the session transaction. Unknown emails are treated the same way.

**Repair session (verification feedback 1):** The orchestrator's verify run failed on one e2e test, not on this story's code: `tests/e2e/find-images.spec.ts` › "filters apply at once…" (Story 4.4). The header search is a plain GET form, so pressing Enter loads a whole new page. The test ticked the Free filter before React had hydrated, so only the native checkbox changed and the URL never got `&price=free`. It failed 2 times in 10 repeats before the fix. The fix is test-only: the tick retries until the filter applies, each try starting unchecked, bounded at 15 s. It passed 30 of 30 repeats after the fix. No app code was changed in this session.

**Files changed:**
- `src/db/schema/auth.ts`: new standalone `login_attempts` table (email, attempted_at, index).
- `src/db/migrations/0016_login-attempts.sql`, `meta/0016_snapshot.json`, `meta/_journal.json`: generated migration.
- `src/modules/auth/login-attempts.ts`: reserve/release/clear, limit and window constants, advisory-lock class.
- `src/modules/auth/sessions.ts`: `login` wired to the delay.
- `messages/en.json`: `login.tooMany`.
- `src/modules/auth/login-attempts.test.ts`: 14 tests (matrix rows, window edges, no argon2 when locked, concurrency).
- `tests/e2e/auth.spec.ts`: Login-form test, where the 11th attempt shows the delay message and no session cookie is set.
- `tests/e2e/find-images.spec.ts` (repair): retry the Free filter tick until React has hydrated after the full-page search.
- `README.md`: feature line, rank 21 marked built, test counts.
- `_bmad-output/implementation-artifacts/epic-2-context.md`: regenerated (planning docs were newer).

**Review findings:** 3 passes, 86 findings logged.
- Pass 1: a spec amendment for the check/record race.
- Pass 2: 3 low patches.
- Pass 3 (repair): 1 low patch (a `toPass` timeout).
- Deferred: none.
- Every rejected finding and its reason is in the Review Triage Log.

**Follow-up review recommended:** false. Patched entries this pass: high 0, medium 0, low 1.

**Verification:**
- `npm run lint` and `npm run typecheck`: clean.
- The orchestrator's exact verify command (Compose project `crm-dam-test`): passed with 1214 Vitest tests in 83 files and 275 Playwright tests.
- After the patch, the spec's command (project `crm-dam-test-s27`): passed with the same counts.
- `npm run db:generate`: reports no schema drift.

**Residual risks:**
- Someone who keeps guessing can keep one email locked. There is no staff unlock, and a setup link does not clear the count.
- Rows for emails that are never retried are not pruned.
- Requests whose `now` values differ by milliseconds and take the lock out of order can let a burst slightly exceed 10 guesses (AC 2).
- ~~An infrastructure error after the reservation counts as one failure.~~ Fixed in the human review (Spec Change Log, 2026-12-06).
- Other e2e tests that act right after a full-page header search may have the same hydration race. Only the one that failed was fixed.
- No D-xxx entry or session log was written; `/wrap-up` does that.
