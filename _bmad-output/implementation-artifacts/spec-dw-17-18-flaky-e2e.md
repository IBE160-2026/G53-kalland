---
title: 'DW-17 and DW-18: the two remaining flaky e2e tests, time-boxed to one hour (D-137)'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
baseline_commit: '91fb3d4653e28ccd755eaddd7dbce7fe8a7cd5bd'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Two e2e tests fail now and then with no code change. DW-17: `walls.spec.ts` "at 1024 px a contact's tile opens with Enter and closes with Space on the same tile" found focus off the tile once in CI. DW-18: `checkout.spec.ts` "…ticked ones from the Licences tab" found "Download 0 selected as ZIP" after Back, with both boxes ticked. D-137 gives them one hour with repeated runs and traces: fix the cause, or keep them open as accepted flakes.

**Approach:** Both causes were found in the time box (see Design Notes). DW-17 is a test bug: pin the tile by its image id, the way `firstTile` already does. DW-18 is an app race between the mount-time read and Chromium's form restore.

**Decision (2026-12-08, Marthe, on Claude's recommendation):** DW-18 is fixed with `autoComplete="off"` on the Licences tab's ZIP checkboxes, so the browser never restores them. After Back, the boxes and the count are both empty, every time. DW-7's "count the restored ticks" behaviour is dropped, and the e2e test asserts the empty state. Rejected: re-reading the form for a short time after mount (still timing-based), and keeping DW-18 as an accepted flake.

## Boundaries & Constraints

**Always:** Every fix is backed by repeated runs with `--trace retain-on-failure` in an isolated Compose project (`-p crm-dam-flaky`). Each DW entry gets a status and a resolution. The full README test command passes.

**Never:** No retries, longer timeouts or `waitForTimeout` to hide a race. No change to the ZIP route, the selection rules (`zip-selection.ts`) or the wall's focus effect. Nothing outside the two tests, the one component and the docs.

</frozen-after-approval>

## Code Map

- `tests/e2e/walls.spec.ts:103` -- `const second = tiles(page).nth(1)`: positional, so it is resolved again after the close. Find images sorts newest first (`client-images.ts:145`), and parallel tests publish **Public** images (`helpers.ts:189`), so one published while the details are open shifts the tile, and `nth(1)` then names a different tile. Pin it with `wall(page).locator('[data-image-id="…"]')`, as `firstTile` (line 22) does.
- `src/app/(client)/licence-history/page.tsx:63` -- the `<Checkbox name="image">` in each row: add `autoComplete="off"`.
- `src/app/(client)/licence-history/licence-zip-selection.tsx` -- **keep** `useEffect(update, [])`: it also counts ticks a user makes before hydration, which fire no change event React sees. Rewrite its comment (pre-hydration ticks, no longer restored ticks) and say in the header comment that a back/forward cache restore keeps the DOM and React state together, so it needs nothing.
- `tests/e2e/checkout.spec.ts:302-310` -- the Back part of the test: expect both boxes unticked and "Download 0 selected as ZIP" disabled, and assert `autocomplete="off"` on the boxes, since the unticked check alone can pass before a late restore.
- `docs/manual-test-plan.md` M7.17 -- Expected: after Back the ticks and the count agree (both empty after a reload; both kept if the browser served the page from its back/forward cache). Result marks the Back step for a new check.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- DW-17 and DW-18 entries; DW-7 gets a line saying DW-18 superseded its restored-tick behaviour.

## Tasks & Acceptance

**Execution:**
- [x] `tests/e2e/walls.spec.ts` -- pin `second` by image id -- removes the DW-17 race
- [x] `src/app/(client)/licence-history/page.tsx` -- `autoComplete="off"` on the ZIP checkbox -- no browser restore, no race
- [x] `src/app/(client)/licence-history/licence-zip-selection.tsx` -- keep the mount read with a corrected comment; note bfcache in the header -- pre-hydration ticks still counted
- [x] `tests/e2e/checkout.spec.ts` -- after Back, expect unticked boxes, a disabled "Download 0 selected as ZIP" and `autocomplete="off"` -- the new behaviour, caught deterministically
- [x] `docs/manual-test-plan.md` -- M7.17 Expected and Result -- the hand test matches the behaviour
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- status and resolution for DW-17 and DW-18, DW-7 superseded note -- traceability

**Acceptance Criteria:**
- Given the isolated test stack, when each test runs 30 times with traces, then no run fails.
- Given the README test command, when it runs, then all unit and e2e tests pass.

## Implementation Notes

- Implemented in this session, not by a subagent: four small edits.
- A first verification run used stale images (a run cut short before its `--build` finished), so it ran the **old** tests with both specs in parallel: the walls test failed 9 of 30, all at the positional `second` (aria-expanded or focus on another tile), and checkout 2 of 30. This is the DW-17 cause reproduced: the checkout test publishes Public images that Jonas sees.
- After rebuilding: both tests together, `--repeat-each 30`, 60 of 60 passed. The README test command (as project `crm-dam-flaky`, since another worktree's `crm-dam-test` stack was running): 1460 Vitest and 288 Playwright tests passed. ESLint clean on the changed files.
- `docs/manual-test-plan.md` M7.17 described the restored ticks; its Expected cell now says the boxes are unticked after Back, and its Notes say the Back step needs a new check.
- Re-derived after review pass 1 (bad_spec #1): the mount read is kept, the patches #2–#6 and #8 applied. Rebuilt images: both tests together ×30, 60 of 60 passed; the README test command as `crm-dam-flaky`: 1460 Vitest and 288 Playwright tests passed; `tsc` and ESLint clean.
- Review pass 2: patches #13–#15, #19, #20 applied; #12 and #21 deferred to deferred-work.md. The probe was rerun with the fix on a fresh stack (the stack the full suite had used failed every login, as in DW-16): no restore in 20 of 20 runs.

## Spec Change Log

- 2026-12-08, review pass 1. Trigger: the edge-case and verification-gap reviewers found that the removed mount read also counted ticks made before hydration (finding #1). Amended: the Code Map and tasks keep `useEffect(update, [])` with a corrected comment, assert `autocomplete="off"` in the e2e test, and update M7.17 and DW-7. Known-bad state avoided: ticked boxes next to a lower count after an early tick on a slow load. KEEP: `autoComplete="off"` on the page's checkbox; the walls test pinned by image id; the checkout test's unticked-after-Back assertions; the DW-17 and DW-18 resolutions.

## Review Triage Log

Pass 1 (blind hunter, edge-case hunter, verification gap; 2026-12-08).

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Edge + VG: removing the mount read drops ticks made before hydration; the "every tick comes with a change event" comment is false | medium | A native tick before `hydrateRoot` attaches listeners changes the DOM but no React `onChange` runs; the removed `useEffect(update, [])` was the only read that caught it | bad_spec: the Code Map called the read dead |
| 2 | VG (gap) + blind: the e2e test can pass without `autocomplete="off"`, because `not.toBeChecked()` may read before a late restore | medium | Filed evidence: the restore lands 2–10 ms after `pageshow`; nothing asserts the attribute | patch: assert the attribute |
| 3 | Edge + blind: M7.17's new Expected ignores a back/forward cache restore, where ticks and count are both kept | low | Chromium in Playwright reloaded on Back (DCL and load fired in every probe run); a desktop browser may serve the page from bfcache, which keeps DOM and React state | patch: Expected states the invariant (ticks and count agree) |
| 4 | Blind + VG: M7.17 still says Pass for a changed expectation | low | Result cell "Pass", Notes describe the old behaviour | patch: Result marks the Back step for a new check |
| 5 | Blind: comments say "never restored" / "every tick" with no word on bfcache | low | `page.tsx` and component header comment | patch (with #1) |
| 6 | Blind: DW-7's entry still describes the removed behaviour | low | deferred-work.md DW-7 "Fix by reading the form once on mount … done" | patch: superseded line |
| 7 | Blind: no D-xxx records dropping restored ticks | medium | CLAUDE.md: behaviour/scope choices need a decision | process: written by /wrap-up in the main folder's decisions.md |
| 8 | Blind: the walls comment says the new image "comes first"; the hazard is that it shifts the tile | low | walls.spec.ts comment | patch |
| 9 | Blind: pinning logic duplicated from `firstTile` | low | two lines; a generalised helper changes other call sites | reject: low, fix adds a helper |
| 10 | Blind: other positional locators reused across actions, e.g. `overview.spec.ts:64` `ownTiles(page).first()` | maybe-false | Pre-existing; depends on whether parallel tests change Jonas's "Your newest images" | defer |
| 11 | Edge: `getAttribute` may return null, giving `[data-image-id="null"]` | false | `WallTile` always renders `data-image-id`, and no details are open at that point, so every `tiles()` match is a tile | reject |

Pass 2 (blind hunter, edge-case hunter, verification gap; 2026-12-08), on the re-derived diff.

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 12 | VG (gap) + blind: no test exercises the kept mount read (pre-hydration ticks) | medium | Filed evidence: the Back step no longer reaches it; no component test (Vitest has no DOM) | defer: a deterministic test needs script interception |
| 13 | Blind: nothing shows `autocomplete="off"` stops the restore; the attribute only proves it is in the DOM | medium | Probe rerun with the fix, 1.5 s after Back: 0 of 20 restores (20 of 20 before) | patch: evidence recorded in DW-18; page.tsx comment notes it is browser behaviour |
| 14 | Blind: the attribute is asserted on one box only | low | checkout.spec.ts checked `first` only | patch: both boxes |
| 15 | Blind: the Back assertions assume a reload, not a bfcache restore | low | Probe: `pageshow.persisted` false in all 20 runs | patch: comment names the assumption |
| 16 | Blind: no D-xxx for the behaviour change | medium | carried: same as #7 | process: /wrap-up |
| 17 | Blind: the spec is untracked and `in-review` | false | It is staged by path with the code at /wrap-up; the status is set by this workflow's last step | reject |
| 18 | Blind: the M7.17 re-check is not tracked | low | Result "Pass (Back step: check again after DW-18)" with no open item | process: session log open items at /wrap-up |
| 19 | Blind: page.tsx comment says the count "could not see" a restore; it missed only late ones | low | DW-7's mount read caught restores that landed before it | patch: wording |
| 20 | Blind: DW-18 location misses the fix; the deferred entry misses overview.spec.ts:109 | low | ledger text | patch |
| 21 | Edge: the pinned tile may be a parallel Public image that gets archived mid-test | low | access-rules.spec.ts:112-126 publishes Public, then archives after a checkout; the window is a few seconds | defer: pre-existing hazard, not caused by pinning |
| 22 | Edge: the frozen intent says "empty, every time", but a bfcache restore keeps the ticks | false | The fix is to edit this build's spec; the code comment and M7.17 already state the bfcache case | reject |

## Design Notes

Evidence (2026-12-08, isolated stack `crm-dam-flaky`, Playwright 1.65 Chromium):
- DW-18: 1 of 30 repeats failed. The failure snapshot shows both checkboxes `[checked]` and the button "Download 0 selected as ZIP" [disabled]. A probe (an init script that polls on `setTimeout(0)`) timed the restore in 20 runs: the ticks appeared 2–10 ms after `pageshow` in 15 runs and before `load` in 5. Neither `load` nor `pageshow` is a safe signal.
- DW-17: 40 of 40 repeats passed in isolation, where nothing else publishes. The CI failure needs another worker publishing a Public image during the test. The file's own comment on `firstTile` names this hazard.

## Verification

**Commands:**
- `docker compose -p crm-dam-flaky --profile test run --rm -v <dir>:/e2e/test-results e2e npx playwright test <spec> -g "<test>" --no-deps --repeat-each 30 --trace retain-on-failure` -- expected: 30 passed
- README test command -- expected: all pass
