# Pre-freeze decisions

## 2026-12-07 kl. 20:11 — marthekalland3

### Task
Commit the process files from the #78 session (`/commit-logs`), then run item 2 of the D-121 pre-freeze order: a decision session (docs only) for every open Decision cell in `docs/pre-freeze-review.md` and `docs/loop-pr-review.md`, the Story 3.1 Log out gap, the action-log no-op rule and the epic 3 and 6 retro verdicts.

### Plan
- `/bmad-help` to orient: every v1 story done, #78 merged, D-121 sets the order.
- `/commit-logs` for the waiting process files.
- Three rounds of questions (accounts and security; locks and evidence; scope and verdicts), each with Claude's recommendation.
- Record: D-entries in the main folder; Decision cells, README, DW-22, retro overrides and sprint-status in a `docs/pre-freeze-decisions` worktree.

### Result
- `/commit-logs`: PR #161 merged (`ae41073`).
- Marthe chose the recommended option on all twelve items:
  - accept R2, A2, A3, A4 (D-124) and R3 + R3+ (D-125)
  - accept A1, R6 and R4, with R4 deferred as DW-22 (D-126)
  - accept R9, with SC-8 shown via psql (D-127)
  - **fix** the Log out gap (D-128)
  - one no-op rule, "a write that changes nothing records nothing", with a fix (D-129)
  - override the epic 3 and 6 verdicts to accepted with open items (D-130)
- `d044b50` docs(review): record the pre-freeze decisions D-124 to D-130 [S-3, S-6]. It changes the Decision cells in both review docs, adds a "Security limits of v1" note in the README and DW-22 in deferred-work.md, notes the override in both retros, and closes four retro actions in sprint-status.yaml while marking two as decided with a fix pending. PR #162 is open.
- D-124 to D-130 are in the main folder's `docs/process/decisions.md` (uncommitted until `/commit-logs`).
- Not tested beyond a YAML parse of sprint-status.yaml; docs only.

### Open items
- fix/ branch for D-129: no-op writes record nothing (setContactStatus, setClientStatus, AI settings, client and contact re-saves, updateDraftField, applyBatchSettings) plus the rule in the record() contract comment
- fix/ branch for D-128: Log out asks first while files upload, with an e2e test
- decide F7 and F8 in `docs/manual-test-plan.md`, and R7 and R8 Decision cells in `docs/loop-pr-review.md`
