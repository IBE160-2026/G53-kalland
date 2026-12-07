---
title: 'Security hardening: S1, S2, S3 and S6 from the 12-07 security review'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
baseline_commit: '6822412b7e8f7e4e48eb0527f33d2f90b2d132a9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/security-review.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The 12-07 security review (`docs/security-review.md`) found four issues that D-133 decided to fix before the 12-10 freeze. S1: a request that waits for the client's advisory lock holds a pooled connection, so one contact sending parallel ZIPs exhausts the pool (max 10) and the app times out for every user. S2: `safeReturnTo` can return `//evil.com`. S3: no anti-framing headers, so staff actions can be clickjacked. S6: Compose publishes the app with known demo users on every network interface.

**Approach:** S1: take the client's lock with `pg_try_advisory_xact_lock`. When the lock is taken, answer "busy" at once instead of queueing while holding a connection. This applies to client copy, ZIP and checkout, because all three share the lock. S2: refuse a normalised result that starts with `//`. S3: send security headers on every response from `next.config.ts`. S6: publish the app port on `127.0.0.1` only.

## Boundaries & Constraints

**Always:** Keep AD-19's guarantee: one client's grants never run at the same time, and every download stays all-or-nothing. Busy is a typed module error (`Conflict` with its own message key), so routes answer 409 and actions show the message. All UI text goes in `messages/en.json`. Tests cover each fix. Update AD-19 in the architecture spine and the review's Decisions table so they match the code.

**Never:** Do not fix S4, S5 or the sharp note (accepted or still open in D-133). Do not move the copy builds out of the lock (DW-22 stays deferred). Do not add a retry loop on the server. Do not change the pool size. Do not touch `docs/process/`: the D-126 update goes through `/wrap-up`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Lock free | Contact downloads, zips or checks out; no other run for the client | Works as today | N/A |
| Copy/ZIP while the client's lock is held | Another copy, ZIP or checkout of the same client is running | 409 `{ error: "errors.downloadBusy" }`; nothing granted, no temp file left | Button shows "busy" text, not the generic failure |
| Checkout while the lock is held | Same | Action returns `{ error: "errors.checkoutBusy" }`; nothing granted, cart unchanged | Form shows the message |
| Parallel free download by two contacts of one client | Both at once | One 200, one busy; exactly one licence (S5) | N/A |
| Dot-segment returnTo | `/.//evil.com`, `/..//evil.com`, `/a/..//evil.com`, `/%2e//evil.com` | `null` | N/A |
| Any response | GET any page | `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff` | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/downloads/client-copy.ts:40-43` -- `lockClient`, used by copy and ZIP. Change it to try-lock and throw `Conflict("errors.downloadBusy")` when the lock is taken.
- `src/modules/licences/checkout.ts:26-28` -- `serialise`, the same lock key `hashtextextended(clientId::text, 0)`. Change it to try-lock and throw `Conflict("errors.checkoutBusy")`. `checkOutAction` already maps the error through `toFormState`.
- `src/modules/shared/errors.ts` -- `Conflict` (409) is reused as is.
- `src/app/(client)/find-images/client-download.ts` -- `ClientDownload.error` gets `"busy"` for a 409. `client-download-button.tsx` and `zip-download-button.tsx` map it to new keys `findImages.download.busy` and `zipBusy`.
- `messages/en.json` -- top-level `errors.downloadBusy`, `errors.checkoutBusy`, and `findImages.download.busy`/`zipBusy`.
- Tests that change behaviour: `src/app/api/images/images-routes.test.ts:524` (parallel free download, S5), and `src/modules/licences/licences.test.ts:426,438` (parallel checkouts). They now expect one success and one busy, still with exactly one licence.
- `src/modules/auth/return-to.ts:18` and `return-to.test.ts` -- S2.
- `next.config.ts` -- add `async headers()` for `/:path*`. The setup page's `metadata.referrer: "no-referrer"` (a meta tag) still overrides the header there.
- `docker-compose.yml:56` -- S6. The `e2e` service reaches `app-test` inside the Compose network, so tests are unaffected.
- `_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md:228` -- AD-19 bullet: "one at a time" becomes "never at the same time; a second one is refused as busy".

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/downloads/client-copy.ts`, `src/modules/licences/checkout.ts` -- try-lock, and throw `Conflict` with the busy key when `pg_try_advisory_xact_lock` returns false. Update the comments (AD-19, S1).
- [x] `messages/en.json`, `client-download.ts`, `client-download-button.tsx`, `zip-download-button.tsx` -- add the busy messages and the 409 → `"busy"` mapping.
- [x] Tests: the module/route tests listed in the Code Map; a new route test where the lock is held by an open transaction in the test → copy and ZIP answer 409 at once, checkout returns busy, and nothing is granted; `client-download.test.ts` maps 409 → busy.
- [x] `src/modules/auth/return-to.ts` + test -- refuse a result starting with `//`, and add the four inputs.
- [x] `next.config.ts` + a unit test that the headers apply to every path.
- [x] `docker-compose.yml` -- `"127.0.0.1:3000:3000"`, with a comment saying why.
- [x] `ARCHITECTURE-SPINE.md` AD-19 bullet; `docs/security-review.md` Decisions table: S1, S2, S3, S6 "Fixed on `fix/security-hardening`".

**Acceptance Criteria:**
- Given a contact's client lock is held, when 10 parallel copy/ZIP requests arrive, then each answers 409 without waiting for the lock, and the pool keeps free connections for other users.
- Given `docker compose up`, when another machine opens `http://<host-ip>:3000`, then it cannot connect, while `http://localhost:3000` still works.

## Design Notes

A busy answer is 409, not 429: the request conflicts with work in progress for the same client and is not rate-limited. Busy messages, as drafts: download "Another download or checkout for your organisation is in progress. Try again in a moment."; ZIP "Another download or checkout for your organisation is in progress, so no ZIP was made. Try again in a moment."; checkout "Another download or checkout for your organisation is in progress, so nothing was bought. Try again in a moment."

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- The README's unit test command (Compose `crm-dam-test`, `unit`) -- expected: all pass
- `docker compose config | grep -A3 ports` -- expected: `host_ip: 127.0.0.1`

## Implementation Notes

- S3: the header source is `/(.*)`, not `/:path*`. Next's strict matcher, the one its router uses for header rules, does not match `/` with `/:path*`; `src/next-config.test.ts` shows this.
- Checkout's `serialise` takes the try-lock in both of its transactions.
- New test helper `src/test/client-lock.ts` (`withClientLockHeld`). The parallel checkout tests open two pool connections first, so both checkouts reach the lock while the first is still running.
- Also added: e2e tests showing the busy text for a single download (`find-images.spec.ts`) and for a ZIP (`checkout.spec.ts`). The README test counts are updated (1456 Vitest in 93 files, 287 Playwright).
- Verified: typecheck and lint clean; unit tests 1456/1456 and e2e 287/287, run as Compose project `crm-dam-sechard` because `crm-dam-test` was in use by another worktree.
- After review pass 1 and the rebase onto `origin/main` b4fbf99: typecheck and lint clean; unit tests 1460/1460 (93 files) and e2e 288/288, Compose project `crm-dam-sechard`. README counts set from this run.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap). The branch was rebased onto `origin/main` b4fbf99 (PR #171) before patching; the review diff base is now b4fbf99.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Parallel checkout/download tests expect exactly one busy; timing-dependent | medium | If the first transaction commits before the second's try-lock, the second gets the old outcome; `openTwoConnections` only lowers the chance and the route test lacks it | patch: assert S5 only (≥1 success, rejections are busy, one licence) |
| 2 | `withClientLockHeld` leaks the connection if rollback throws | low | `release()` follows `rollback` in the same `finally` | patch |
| 3 | `errors.checkoutBusy`/`downloadBusy` never checked to exist in en.json | medium | Tests compare the key literal only; `errors.test.ts:26` lists the other keys | patch |
| 4 | epics.md:208, :793, epic-5-context.md:40, DW-22 still describe the waiting lock | low | Read at those lines; CLAUDE.md requires BMad docs to follow the plan | patch |
| 5 | No security-header check on a real response; config test uses Next internals | medium | `next-config.test.ts` imports `next/dist/.../path-match`; a plugin wrapper dropping `headers()` would pass it | patch: one Playwright test |
| 6 | README does not say the app is reachable from this machine only | low | One-sentence addition | patch |
| 7 | README test counts conflict with main (#171) | low | main says 1446/92; resolved in the rebase, counts set after the full run | patch (by me) |
| 8 | Checkout's second transaction can be refused busy, so NFR-7 messages are lost | low | Real but needs a race between two transactions; nothing is recorded and the next checkout recomputes the same messages; fix adds a branch | reject |
| 9 | 409 floods still take a pool connection briefly | low | Each refused request holds a connection for one query; a rate limit is S5/RG-1 territory, accepted in D-133 | reject |
| 10 | Lock key duplicated in downloads, licences and the test helper | low | Tests pin the key on both sides; a shared helper adds public surface across modules | reject |
| 11 | Client maps every 409 to busy without reading the body | low | Only `lockClient` throws `Conflict` on the copy/ZIP path; the comment states the mapping | reject |
| 12 | Busy text duplicated (`errors.downloadBusy` vs `findImages.download.busy`) | low | Route JSON bodies always carry an `errors.*` key; the buttons use their own namespace, as for notFound/failed | reject |
| 13 | No Retry-After / client retry; refusal cost not documented | low | D-133 chose refuse-not-queue; DW-22 update (#4) records the cost | reject |
| 14 | S4, S5 and the sharp note have no DW entries | low | Tracked in D-133 and the review's Decisions table | reject |
| 15 | Spec missing from the diff | false | The spec is committed with the fix; it was excluded from the review diff on purpose | reject |
| 16 | `login-attempts.ts` waits on an advisory lock too (S1 class) | low | Pre-existing; the lock covers only a delete, a count and an insert (no argon2), so it is held for milliseconds (Spec 2.7) | reject |
| 17 | Review doc names no commit | low | Cosmetic | reject |
| 18 | Download buttons map errors differently | low | Both work; no typed messages in this repo, so a typed map adds no check | reject |
| 19 | No browser test for a busy checkout | low | Covered by the action test, plus #3 for the text | reject |
