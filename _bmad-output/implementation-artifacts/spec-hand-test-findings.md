---
title: 'Hand-test findings: F7 price limit, the Decision cells and the M1.3/M1.10 steps (D-137)'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
baseline_commit: '91fb3d4653e28ccd755eaddd7dbce7fe8a7cd5bd'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** D-137 lists F1, F3, F4, F5 and F7 from `docs/manual-test-plan.md` as fixes before the freeze, and asks for the Decision cells (F1–F8, R8) and two corrected test steps (M1.3, M1.10). The Findings table has no Decision column, R8's Decision cell in `docs/loop-pr-review.md` is empty, M1.3 cannot be seen with the 1.5 s mock delay, and M1.10 does not say the header search applies on Enter.

**Approach:** Make the F7 change, record each finding's decision and where it was fixed, and rewrite the two steps. The licence price error is the only code change.

**Decisions (Marthe, 2026-12-08):**
- F1, F3, F4 and F5 were already fixed on 12-05, after the test build `e316494`: F3 in PR #104, F1 and F5 in PR #105, and F4 in PR #108 (F2 in PR #107). They are recorded as fixed with their PRs and verified with their existing e2e tests. There is no code change for them and no hand re-check.
- F7 shows "1,000,000", as D-137 says. This reverses the Story 6.2 review patch that turned grouping off. The message and hint already say to use a point for decimals.

## Boundaries & Constraints

**Always:** Each Decision cell follows `loop-pr-review.md`'s form: "<Decision> (Marthe, <date>): <short reason or link>". It cites D-137 for the 12-08 decisions. The Decision cell records Marthe's choice, and "Issue / fix" records the PR or branch. The earlier notes in the tables stay as they are.

**Never:** No change to `docs/process/` (D-013). No re-fix of code that is already fixed. No change to other test steps or findings. No change to the sharp limit, DW-20 or DW-17/18 (their own branches, D-137).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Price refused | Settings → Licence, price `0` or `90,50` | "Enter a price above 0 and at most 1,000,000, with up to 2 decimals after a point." | Field marked invalid, focused |
| Text refused | Empty licence text | "… at most 20,000 characters." (unchanged) | As before |

</frozen-after-approval>

## Code Map

- `src/app/(staff)/settings/licence-settings-form.tsx:58` -- `format.number(max[field], { useGrouping: field !== "price" })`: the only F7 change; drop the option so both fields group.
- `tests/e2e/settings.spec.ts:175` -- asserts `max: "1000000"`; becomes `"1,000,000"`.
- `messages/en.json:862` -- `settings.licence.errors.price`, unchanged (the `{max}` value changes).
- `docs/manual-test-plan.md` -- M1.3 and M1.10 rows; Findings table (add a Decision column after Severity, fill "Issue / fix").
- `docs/loop-pr-review.md:39` -- R8 Decision cell. DW-13 was fixed in PR #149 (deferred-work.md: `status: done 2026-12-07`).
- `docker-compose.yml:22` -- `MOCK_DELAY_MS: ${MOCK_DELAY_MS:-1500}`; a shell variable overrides it. The mock reads it on each call, but the container's environment is fixed at start, so the app has to be restarted.
- `_bmad-output/implementation-artifacts/spec-6-2-staff-set-the-licence-price-and-text.md:141` -- earlier review note; record the reversal in this spec, not there.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/(staff)/settings/licence-settings-form.tsx` -- format both maxima with grouping -- F7.
- [x] `tests/e2e/settings.spec.ts` -- expect `max: "1,000,000"` -- F7 test.
- [x] `docs/manual-test-plan.md` -- M1.3: before M1.2, restart the app with a slower mock (`MOCK_DELAY_MS=8000 docker compose up -d app`, about 40 s for the batch); after the batch is Ready, restore it with `docker compose up -d app`. Restart only between batches, since a restart fails queued and generating images (D-131). Expected stays. M1.10: type in the header search and press Enter; the filters apply at once. The 12-05/12-07 notes stay.
- [x] `docs/manual-test-plan.md` -- Findings: Decision column. F1, F3, F4, F5, F7: "Fix (Marthe, 2026-12-08): D-137". F2: "Closed (Marthe, 2026-12-08): not seen on 12-07; D-137". F6: "Fix (Marthe, 2026-12-07): with R1". F8: "Accept for v1 (Marthe, 2026-12-08): …; D-137". Issue / fix: PR #105 (F1, F5), #107 (F2), #104 (F3), #108 (F4), #143 (F6), `fix/hand-test-findings` (F7).
- [x] `docs/loop-pr-review.md` -- R8: "Closed (Marthe, 2026-12-08): DW-13 fixed it in PR #149; D-137".

**Acceptance Criteria:**
- Given the Findings table, when it is read, then every finding F1–F8 has a Decision and every fixed finding names its PR or branch.
- Given M1.3 is followed as written, when Library opens during the batch, then at least one file is still Queued or Generating.

## Implementation Notes

- Generation runs inside each upload request (`uploads.ts:294`), and Upload sends files one at a time (`upload-queue.tsx:103`). With `MOCK_DELAY_MS=8000`, each new file takes about 8 s; the duplicate is never generated. The fixed "about 40 s" estimate was replaced by "about 8 s per file".
- Verification ran under Docker in its own Compose project: lint, typecheck, 1460/1460 Vitest and 288/288 Playwright (project dependencies pull in the whole suite, including `library.spec.ts` for F2).

## Review Triage Log

| # | Layer | Finding | Verdict | Route / evidence |
|---|-------|---------|---------|------------------|
| 1 | edge | Copying "1,000,000" from the error into the field is refused (commas are refused) | low | Rejected: the trade-off was presented and accepted in the frozen decision (F7 option A). |
| 2 | edge, blind | M1.3 opens with "Before M1.2" but sits after M1.2, so a tester going in order has already run the batch at 1.5 s | medium | Patch: move the slow-mock restart into a Part 1 note before the table; M1.3 points to it. |
| 3 | edge | "After the batch is Ready": the batch never is all Ready (`fail-` ends Failed, the duplicate is Not added) | low | Patch: "when no file is Queued or Generating". |
| 4 | edge | `docker compose up -d app` returns before the app is healthy | low | Patch: `--wait` (the app has a healthcheck, `docker-compose.yml:64`). |
| 5 | edge | The stack runs attached from `docker compose up --build`, so the restart needs a second terminal | low | Patch: say "in a second terminal in the repo folder". |
| 6 | edge | D-137 is not yet on `main` | low | Rejected: it is in the main folder's uncommitted `decisions.md` and reaches `main` with the next `/commit-logs`; flagged to the user. |
| 7 | edge, blind | "About 40 s" is not supported | low | Patch: generation is serial, about 8 s per new file; give the per-file time. |
| 8 | blind | F2's Decision says "not seen" while Issue / fix cites PR #107, which fixed it | low | Patch: the Decision says fixed in PR #107 and not seen on 12-07. |
| 9 | blind | F1, F3, F4 and F5 Decision cells dated 12-08 for fixes merged on 12-05 | false | The Decision date is when Marthe decided (D-137); the fix date is in Issue / fix ("12-05, after `e316494`"). The stale premise of D-137 is a `docs/process/` follow-up for `/wrap-up`, flagged to the user. |
| 10 | blind | F1's e2e test checks 360 px only; F1 was seen at 1440 px | low | Patch: the F1 cell cites the M1.4 check on 12-07 (the price wraps at 1568 px). The Verification line part is rejected (spec edit). |
| 11 | blind | M1.10's Expected still says "Results narrow at once", and the Steps carry an expected result | low | Patch: Expected says the search narrows on Enter and the filters at once; that clause leaves the Steps. |
| 12 | blind | The F7 reversal does not answer the Story 6.2 concern | low | Rejected: same as #1, the frozen decision accepts it; spec-6-2 is history and stays. |
| 13 | blind | F8's Issue / fix is empty although self-deactivation (R1) was fixed in PR #143 | low | Patch: name PR #143 for that part. |
| 14 | blind | R8's Decision has no closing period and an unlinked D-137; "(DW-13, still open)" is stale | low | Patch: period and link as R9 does. The stale text is an earlier note and stays by design. |
| 15 | verification-gap | No gaps: `settings.spec.ts:175` fails if grouping is turned off again | false | No defect claimed. |

## Verification

**Commands:**
- `npm run lint && npm run typecheck && npm test` -- expected: pass.
- `npx playwright test tests/e2e/settings.spec.ts tests/e2e/clients.spec.ts tests/e2e/upload.spec.ts tests/e2e/walls.spec.ts` -- expected: pass (F7, and the earlier F1/F3/F4/F5 regression tests).
