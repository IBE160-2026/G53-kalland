---
title: 'DW-16: the generating-draft e2e tests hold the mock instead of racing its delay'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
baseline_commit: '1185b7e24401f5f0d129c668dfee2d583b645311'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `upload.spec.ts:733` and `library.spec.ts:417` need an image that is still generating when a second tab opens. They rely on the mock waiting `SLOW_EXTRA_MS` (9 s) longer for a file name containing `slow`, so on a slow runner generation finishes first and the test fails with no code change (DW-16).

**Approach:** Replace the `slow` delay with a hold the test controls. A file name containing `hold-<token>` stays in generation until the mock generates a file whose name contains `release-<token>` (the test uploads one in a second batch), or until a safety cap runs out. The test then sees "Generating" for certain, and "Ready" right after it releases the file.

## Boundaries & Constraints

**Always:** The hold lives only in the mock provider (AD-22); the Claude provider, `generate()` and the generation pipeline are unchanged. The hold is capped at `HOLD_MAX_MS` = 30 s, below `LEASE_MS` (60 s), so a test that dies never leaves a lease to run out. A release that arrives before its hold lets the hold pass at once. Token matching is case-insensitive like `slow`/`fail`. `fail` still applies after a hold ends.

**Decision (2026-12-07, Marthe):** the third flaky test, `walls.spec.ts:99` (focus not on the tile after Space), is split off as DW-17; no cause was found by reading the code. This spec covers the two mock tests only, and DW-16 closes with it.

**Never:** No test-only HTTP route, no environment flag, no database access from the mock. No change to `MOCK_DELAY_MS` behaviour. Do not keep `slow` next to `hold` (no dead test hook).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Held, then released | `hold-ab12.png` generating; later `release-ab12.png` generated | held call answers right after the release call; release call answers with no extra wait | N/A |
| Release first | `release-ab12.png`, then `hold-ab12.png` | hold answers with no wait | N/A |
| Never released | `hold-ab12.png` alone | answers after `HOLD_MAX_MS` | N/A |
| Other token | `hold-ab12.png`, then `release-cd34.png` | `ab12` stays held | N/A |
| Held fail file | `hold-ab12-fail.png`, released | throws `unavailable` after the release | as today |
| Letter case | `HOLD-AB12.png` / `Release-ab12.png` | match | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/ai/providers/mock.ts` -- `createMockProvider`, `SLOW_EXTRA_MS` (line 13), the `slow` delay in `generate`. Replace with the hold: a per-provider map of token → waiting resolvers and a bounded set of tokens already released. Keep `received`, fixtures, `delayMs`, `fail` as they are.
- `src/modules/ai/providers/index.ts` -- builds the singleton `mockProvider`; no change expected (one module instance in app-test, both uploads go through the same upload action).
- `src/modules/images/generation.ts` -- `LEASE_MS` = 60 s; uploads (`uploads.ts:294`) await `generateMetadata` per file in their own request, so a release upload in another batch runs while the hold waits. Do not change.
- `src/modules/ai/ai.test.ts:137` -- the `slow` unit test (fake timers); replace with the hold tests.
- `tests/e2e/upload.spec.ts:733`, `tests/e2e/library.spec.ts:417` -- use `slow-*.png` and wait up to 15 s for "Ready"; switch to `hold-<token>`, release by uploading `release-<token>.png` in a new batch (another tab), then expect "Ready". `startBatch`, `png`, `makePng`, `fileRow` in `tests/e2e/helpers.ts` / the spec files are reused.
- `README.md:154` -- documents `slow` as "4.5 seconds longer" (already stale: the code says 9 s); rewrite for the hold.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/ai/providers/mock.ts` -- replace `SLOW_EXTRA_MS` with `HOLD_MAX_MS` and the hold/release by token; update the comments -- deterministic generating state
- [x] `src/modules/ai/ai.test.ts` -- replace the `slow` test with one test per I/O matrix row, fake timers for the cap -- prove the hook
- [x] `tests/e2e/upload.spec.ts`, `tests/e2e/library.spec.ts` -- hold and release a unique token per test instead of `slow` -- remove the race
- [x] `README.md` -- describe `hold-`/`release-` in the mock provider paragraph -- docs match the code
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- DW-16 status and resolution -- traceability

**Acceptance Criteria:**
- Given the e2e stack, when the two tests run, then neither depends on a timing window: "Generating" is held until the test releases it.
- Given the README test command, when it runs, then all unit and e2e tests pass.
- Given `grep -rn -i "slow" src tests README.md`, then no `slow` test hook or `SLOW_EXTRA_MS` remains.

## Implementation Notes

- Implemented in this session, not by a subagent (the user approved subagents for the review step only).
- A second race, not in the spec, turned up in the repeated runs: the Upload page shows Generating before the server has stored the file, so a second tab could load the batch while the row was still `uploading`. Both tests now reload the second tab until the row is Generating (triage #14). It fits the spec's intent (no timing window) and is probably part of the original CI failures.
- The first repeated run (on a stack already used by the full e2e run) failed at login in all 20 tries; on a fresh stack the login worked. Not investigated further: the README command always starts from `down -v`.

## Spec Change Log

## Review Triage Log

Pass 1 (blind hunter, edge-case hunter, verification gap; 2026-12-07).

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Edge: three hold tests assert `answered` one microtask too early | high | Reproduced: the first unit run failed those 3 tests (ai.test.ts:186/196/214) | patch (fixed before triage: flush with `advanceTimersByTimeAsync(0)`) |
| 2 | Edge (claim): the AC "all tests pass" fails on those tests | high | Same root cause as #1 | patch (same fix) |
| 3 | Blind + edge: `hold-`/`release-` match anywhere, so `threshold-2.png`, `household-…` hold for 30 s in dev and demo | medium | `HOLD` had no anchor; a staff upload with such a name would sit on Generating | patch: anchored to the start of the name, test added |
| 4 | Edge + blind: a release used by a hold stays remembered, so a later hold of the token passes at once; the list reuses `RECEIVED_LIMIT` | low | `release()` pushed every token; a retry of a held file would skip Generating | patch: remember a release only when nothing holds it, use it up once, own `EARLY_RELEASE_LIMIT`; test added |
| 5 | Blind: README warns about `hold-` only, not `release-`; token format not said | low | README line 57 and 154 | patch |
| 6 | Blind: "a hold never lasts longer than 30 s" ignores the mock delay first | low | `delayMs()` runs before the hold | patch: comment and README say "after the mock delay" |
| 7 | Blind: DW-17 asks for a trace but the config keeps none | low | playwright.config.ts has no `trace` | patch: DW-17 names the exact command with `--trace retain-on-failure` |
| 8 | Blind: spec-3-3 line 87 still describes `slow` / `SLOW_EXTRA_MS` | low | True, but spec-3-3 is the done record of Story 3.3; DW-16 records the change | reject (historical record) |
| 9 | Blind: the cited spec file is not in the repo | false | The spec is in this branch and goes into the same PR | reject |
| 10 | Blind: test pins 30_000 instead of comparing to `LEASE_MS` | low | Comparing needs a deep import from the images module, which no other file does | reject |
| 11 | Blind: no tests for a failing release file, a name with both prefixes, the 11th early release | low | Unlikely in use; fixes add tests only for internal tidy-up | reject |
| 12 | Blind: `releaseHold` leaves a Ready `release-…` draft per test and rebuilds the row locator | low | Tests that count images run first (seeded library project) or use unique words | reject |
| 13 | Verification gap: no gaps | — | Reviewer traced the unit tests and the e2e path | none |
| 14 | Own verification (`--repeat-each 10`, 5 workers): 4 of 20 failed in the second tab, which found the row not yet Generating (upload.spec.ts:745) or without a thumbnail (library.spec.ts:431) | high | The Upload page shows Generating once the bytes are sent (upload-queue.tsx:119), while the server row stays `uploading` until completeUpload has stored the file; the 9 s delay used to hide this window | patch: the second tab reloads until its server-rendered row is Generating (`expect(...).toPass()`); 30 of 30 passed after |

## Verification

**Commands:**
- `docker compose -p crm-dam-dw16 --profile test down -v && docker compose -p crm-dam-dw16 --profile test run --rm --build unit && docker compose -p crm-dam-dw16 --profile test run --rm --build e2e` -- expected: exits 0 (own project name, so no other stack is touched)
- `docker compose -p crm-dam-dw16 --profile test run --rm e2e npx playwright test tests/e2e/upload.spec.ts tests/e2e/library.spec.ts -g "generating" --repeat-each 10` -- expected: 20 passed
