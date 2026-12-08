# Session 2026-12-08: security-hardening

- **Story/task:** security review S1, S2, S3, S6 (D-133); spec [spec-security-hardening-s1-s2-s3-s6.md](../../../_bmad-output/implementation-artifacts/spec-security-hardening-s1-s2-s3-s6.md); touches AD-19 (Stories 5.2, 5.6, 5.8), Story 1.2, Story 1.1
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (23:59), [prompts/2026-12-08.md](../prompts/2026-12-08.md) (00:11–00:33)
- **Transcript:** [transcripts/2026-12-08-cc86ddd5.md](../transcripts/2026-12-08-cc86ddd5.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/919-2026-12-08-00-34-13-security-hardening.md](../../../.logs/marthekalland3/919-2026-12-08-00-34-13-security-hardening.md)
- **Branch and PR:** `fix/security-hardening`, #172 (open)
- **Commits:**
  - `f29275b` fix(downloads): refuse a client copy, ZIP or checkout as busy instead of queueing for the client's lock (S1, D-133) [S-5.6]
  - `cbc2ff4` fix(auth): refuse a returnTo whose dot segments normalise to //host (S2, D-133) [S-1.2]
  - `41a0ee6` fix(config): send anti-framing and other security headers on every response (S3, D-133) [S-1.1]
  - `e6798a5` fix(compose): publish the app on 127.0.0.1 only (S6, D-133) [S-1.1]
  - `9b1ad70` docs(plan): security review, hardening spec, AD-19 and DW-22 for the busy lock, README test count (D-133) [S-5.6]
  - `f845353` Logg: security-hardening

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Include checkout in the S1 try-lock, although the review named only copy and ZIP | Accepted (Marthe approved the spec) | Checkout waits on the same lock; left queueing, it would still let one contact use up the pool (D-134) |
| Keep the four fixes in one spec (about 1,770 tokens, over the 1,600 guideline) instead of splitting | Accepted (Marthe approved the spec) | D-133 already puts all four on this branch, and S2, S3 and S6 are a few lines each |
| The spec's header source `/:path*` | Adjusted to `/(.*)` | The implementation's own test showed that Next's strict matcher does not match `/` with `/:path*` |
| Review pass (3 reviewers, 19 findings): 7 patches | Accepted | Timing-dependent parallel tests, a connection leak in a test helper, no en.json check for the busy keys, stale AD-19 wording in the plan docs and DW-22, no header check on a real response, the README note, README counts |
| Review pass: 12 other findings (for example a shared lock helper, `Retry-After`, the login-attempt lock, DW entries for S4 and S5) | Rejected | Each is logged in the spec's Review Triage Log with its reason: low impact, pre-existing, or already covered by D-133 |

Marthe made no corrections in this session: the spec was approved as proposed, and the wrap-up proposal was accepted with "ok".

## Bugs found in AI-generated code
- **The spec's header rule missed `/`.** Claude's spec said `source: "/:path*"`. The implementation subagent's new unit test (`src/next-config.test.ts`) showed that Next's strict matcher does not match `/` with it, so the root page would have had no anti-framing header. It was changed to `/(.*)`.
- **Timing-dependent parallel tests.** The first implementation made three parallel S5 tests (two checkouts, two downloads) expect exactly one success and one busy answer. If the first transaction commits before the second tries the lock, the second gets the old outcome and the test fails at random. Found by the review (blind and edge-case reviewers). They now assert what holds under any timing: one success, every refusal is busy, and exactly one licence. The busy path is proven deterministically with the lock held.
- **Connection leak in a test helper.** `withClientLockHeld` skipped `release()` if `rollback` threw. Found by review; the rollback and release now have their own `finally`.
- **Busy message keys not checked.** Nothing verified that `errors.checkoutBusy` and `errors.downloadBusy` exist in `messages/en.json`, so a typo would have shown the raw key. Found by the verification-gap reviewer; both were added to the existing key test in `errors.test.ts`.
- **Stale plan documents.** Only the architecture spine was updated at first; `epics.md`, `epic-5-context.md` and DW-22 still described the waiting lock. Found by review and updated.
- **A broken patch edit.** While patching, the subagent's first edit to `licences.test.ts` duplicated a block of the file. The subagent caught it, restored the file from git and reapplied only the intended change.

## Decisions
- [D-133](../decisions.md#d-133-security-review-before-the-freeze-fix-s1-s2-s3-and-s6-accept-s4-and-s5-for-v1) (implemented)
- [D-134](../decisions.md#d-134-the-client-lock-never-waits-a-second-copy-zip-or-checkout-of-one-client-is-refused-as-busy) (new)
