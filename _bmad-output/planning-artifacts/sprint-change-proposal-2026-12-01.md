---
title: "Sprint Change Proposal: after the spine"
status: approved
approved: 2026-12-01 (Marthe)
created: 2026-12-01
mode: batch
scope: moderate
---

# Sprint Change Proposal: after the spine (2026-12-01)

## 1. Issue summary

**Trigger.** The PRD's checkpoint on 2026-11-30 was to draw the cut line and set the freeze date (D-029, PRD Open Questions 1 and 2). Neither happened at the checkpoint. On 2026-12-01, during Story 7.3, D-094 cut all 22 ranked FRs so the README would describe v1 exactly, and left the freeze date open. The same evening the spine was finished (PR #100) and a review of the actual hours showed that the cut was drawn too low.

**Category.** A planned decision point that was missed, plus new information: the build went about three times faster than estimated.

**Evidence.**

| Epic | Estimate (`epics.md`, 2026-11-23) | Actual (active session time, from the prompt logs) |
|---|---|---|
| 1 Thin slice | ~45 h | ~7 h |
| 2 Clients and contacts | ~8.5 h | ~1.6 h |
| 3 Upload and review | ~14 h | ~3.7 h |
| 4 Finding images | ~13.5 h | ~5.8 h |
| 5 Licensing and downloads | ~10.5 h | ~4.3 h |
| 7 Ready for the examiner | ~7.5 h | ~5.4 h |
| **Spine** | **~99 h** | **~28–32 h** |

Actuals are prompt time ranges per session log, with overlapping parallel sessions counted once per day. They leave out Marthe's work outside Claude sessions (hand checks, reading, sourcing images), so they are a lower bound. Epic 7 came closest to its estimate: measuring and running real things takes wall-clock time, so stories with a worker, locks or a geocoder would not shrink as much.

**The project plan was not followed after planning.** `project-plan.md` (last changed 2026-10-28) planned v1 to run by 2026-12-05 (D-019) and a build of 45–65 h across weeks 46–48. In practice planning ran to 2026-11-23 (D-026 moved the target to the 2026-12-15 deadline), and the spine was built in five intense days (11-23, 11-25, 11-29, 11-30, 12-01). Marthe chose to build as far as possible first and to re-plan once the real pace was known, rather than re-plan on estimates that had already been wrong once. `project-plan.md` was never updated after D-026. The grading check of 2026-12-01 (`docs/process/grading-checks/2026-12-01.md`) names the planning documents being out of step with the app as the main risk to criterion 1.

## 2. Impact analysis

**Epics.** No epic is redefined, removed or added.

- Epic 2: 2.5 and 2.6 become "if time"; 2.7 becomes "if time".
- Epic 3: 3.7, 3.8, 3.9 are committed; 3.12 is "if time"; 3.10, 3.11, 3.13, 3.14, 3.15 stay cut.
- Epic 4: 4.8 is committed and has to bring back the Overview page that D-095 removed.
- Epic 5: 5.6 and 5.7 are committed; 5.8 is "if time" and depends on 5.6.
- Epic 6: 6.1 and 6.2 are "if time"; 6.3, 6.4, 6.5 stay cut.
- Epic 7: 7.3 is done (PR #100 merged); 7.4 stays cut.

**Artifacts.**

| Artifact | Conflict | Change |
|---|---|---|
| PRD (2026-11-18) | Open Questions 1 and 2 still say "revisit at the checkpoint"; Release Stages has no outcome | Add the checkpoint outcome; close OQ-1 and OQ-2. The ranking table stays as written: it is the plan we measure against |
| `epics.md` | Build order and hours table describe the plan before the checkpoint | New build order after the spine; an "Actual" column |
| `sprint-status.yaml` | 7-3 says `review`; the cut stories say `backlog` with no hint that they are cut | 7-3 → done; the build-order comment lists the committed, if-time and cut stories |
| `project-plan.md` | Old calendar and 2026-12-05 target | A "What actually happened" section and the plan from 2026-12-01 to the deadline |
| Architecture, UX | None. The placeholders for 3.10, 3.11 and 6.3 (`src/worker/`, `src/modules/places/`, `data/places/`, `WORKER_CONCURRENCY`, `APP_ENCRYPTION_KEY`) are code; they are removed in Thursday's `chore/` branch | None here |
| README | The cut list reflects D-094 | Each story that ships removes its row and its SC note (rule already in D-094); the cleanup branch drops the unused env vars |
| `decisions.md` | D-094 cut all ranks; no freeze date | D-096 and D-097 below; D-094's status notes the partial reversal |

**Technical impact.** None beyond the stories themselves. Story 4.8 brings back `/overview` and changes the contact landing route again (login, setup link, client wordmark), so the tests changed in 7.3 for D-095 change back.

## 3. Recommended approach

**Direct adjustment** (Option 1). Effort low, risk low.

- **Rollback** (Option 2) is not viable: nothing built is in the way.
- **MVP review** (Option 3) is not needed: the MVP (the spine) is done. This change adds scope back on top of it.

**Calendar.**

| Date | Work |
|---|---|
| Wed 12-02 | No project work |
| Thu 12-03 | One recorded hand-test pass (the open "check story X by hand" items); `chore/` cleanup of placeholders for permanently cut features; README screenshot; rebuild `crm-dam-app:local` from `main`; fix issue #78 (the location check refuses images whose ICC profile has Chromaticity tags), a spine bug |
| Fri 12-04 | Build: 3.7 → 3.8 → 3.9 → 5.6 |
| Sat 12-05 | Build: 5.7 → 4.8, then the if-time list |
| Sun 12-06 | Build: the if-time list |
| Mon 12-07 – Thu 12-10 | No build days planned; buffer. **Code freeze at the end of Thursday 2026-12-10** |
| Fri 12-11 – Tue 12-15 | Fixes only, a second fresh-clone README run, the final `/grading-check`, a retrospective, the reflection report. Deadline 2026-12-15 |

**Committed** (ranks 1–6, ~13.5 h estimated, roughly 5–7 h at the measured pace): 3.7 FR-9 Batch settings → 3.8 FR-14 Output checks → 3.9 FR-16b Retry → 5.6 FR-31 Cart → 5.7 FR-25 Revoke → 4.8 FR-38a Dashboard.

- 5.7 moves ahead of 4.8: revoke brings the S11–S14 access-rule tests, which the course and CLAUDE.md weigh most heavily.
- 4.8 moves down: it re-adds a page that D-095 just removed and adds the least to grading.

**If time, in this order** (~11 h estimated): 3.12 FR-20 Discard drafts (1 h) → 2.7 NFR-2b Login delay (1 h) → 6.1 FR-42a Action log (2.5 h) → 2.5 FR-7 Client card (2 h) → 5.8 FR-37 ZIP (1.5 h, after 5.6) → 2.6 FR-3 Staff accounts (1.5 h) → 6.2 FR-40 Licence settings (1.5 h).

- The two cheapest go first, so each build day ends with something shipped.
- 2.6 and 6.2 are kept at Marthe's choice (2026-12-01).

**Cut for v1, with their fallbacks:** 3.10 FR-13 Place names, 3.11 FR-15 Background processing, 3.13 FR-18 Edit locks, 3.14 FR-10b Matching filenames, 3.15 FR-19b Publishing a batch, 6.3 FR-39 AI settings, 6.4 FR-42b Action log view, 6.5 FR-38b Activity list, 7.4 NFR-5b WCAG 2.2 AA, FR-43 (stretch).

- Too risky this late (worker, locks, an unresolved offline geocoder, encrypted key storage), or of little value without a story that is itself only "if time".

**Rule at the freeze.** A story counts as built only if its PR is merged by the end of 2026-12-10. Anything not merged keeps its fallback. The final cut list is recorded in a D-entry and in the README the same day. If 6.1 is not built, `src/modules/activity/` is removed with the rest.

**Risk.** The measured ratio may not hold for 5.6 and 5.7, which touch checkout and the access table. This is why ranks 1–6 are committed and everything else is optional, and why the build days end four days before the freeze.

## 4. Detailed change proposals

### 4.1 PRD (`prds/prd-g53-kalland-2026-11-18/prd.md`)

**Front matter.** `updated: 2026-11-23` → `updated: 2026-12-01`.

**Release Stages: a new paragraph after the "Checkpoint, 2026-11-30" bullet list.**

NEW:
> **Checkpoint outcome (recorded 2026-12-01).** The checkpoint was not held on 2026-11-30; the spine ran end to end on 2026-12-01 (PR #100), after about 30 hours of active build time against the ~99 h estimate in `epics.md`. D-094 first cut every rank; D-096 then drew the line after rank 6: ranks 1–6 are built before the freeze, ranks 7–22 are cut except an "if time" list (FR-20, NFR-2b, FR-42a, FR-7, FR-37, FR-3, FR-40), and the freeze is the end of 2026-12-10. The [Sprint Change Proposal of 2026-12-01](../../sprint-change-proposal-2026-12-01.md) has the order and the calendar. The README lists what v1 does not include.

**Open Questions 1 and 2.**

OLD:
> 1. **Where the cut line falls.** … Owner: Marthe; revisit at the checkpoint.
> 2. **Freeze date.** … Set at the 2026-11-30 checkpoint, from the hours left. Owner: Marthe; revisit at the checkpoint.

NEW:
> 1. **Where the cut line falls.** Resolved 2026-12-01 (D-096): after rank 6, with an "if time" list. The final line is the set of stories merged by the freeze.
> 2. **Freeze date.** Resolved 2026-12-01 (D-096): the end of 2026-12-10. After it, only fixes, the README test and the reflection report.

### 4.2 Epics (`epics.md`)

**"Dependencies and build order": a new paragraph after the existing one.**

NEW:
> **After the spine (2026-12-01, D-096).** The spine is done. Committed, in this order: 3.7 → 3.8 → 3.9 → 5.6 → 5.7 → 4.8. 5.7 moves ahead of 4.8 for its access-rule tests (S11–S14), and 4.8 re-adds the Overview page removed by D-095. If time, in this order: 3.12 → 2.7 → 6.1 → 2.5 → 5.8 (after 5.6) → 2.6 → 6.2. Cut for v1: 3.10, 3.11, 3.13, 3.14, 3.15, 6.3, 6.4, 6.5, 7.4 and FR-43. Code freeze at the end of 2026-12-10; a story not merged by then keeps its fallback.

**"Hours and cut candidates": a new paragraph and an "Actual" column.**

NEW paragraph below the table:
> **Actuals (measured 2026-12-01).** Active session time from the prompt logs, a lower bound: Epic 1 ~7 h, Epic 2 ~1.6 h, Epic 3 ~3.7 h, Epic 4 ~5.8 h, Epic 5 ~4.3 h, Epic 7 ~5.4 h; the spine ~28–32 h against ~99 h. None of the three spine cut candidates was cut. See the [Sprint Change Proposal](sprint-change-proposal-2026-12-01.md).

**Story 4.8: a note under "Traces to".**

NEW:
> **Note (2026-12-01):** D-095 removed the Overview page and made My images the landing page. This story brings back `/overview`, its tab and its strings, moves the landing (login, setup link, client wordmark) back to Overview, and reverts the tests and `docs/accessibility.md` entries that 7.3 changed for D-095.

### 4.3 `sprint-status.yaml`

- `7-3-the-readme-works-from-a-fresh-clone: review` → `done`.
- `last_updated` stays 2026-12-01.
- The BUILD ORDER comment block gets a new section:

```yaml
# AFTER THE SPINE (D-096, 2026-12-01) — this replaces items 3 and 4 above:
#   Committed:  3.7 3.8 3.9 5.6 5.7 4.8
#   If time:    3.12 2.7 6.1 2.5 5.8 2.6 6.2
#   Cut for v1: 3.10 3.11 3.13 3.14 3.15 6.3 6.4 6.5 7.4 (they stay 'backlog'; there is no cut status)
# Code freeze: end of 2026-12-10. A story not merged by then keeps its PRD fallback.
```

### 4.4 `project-plan.md`

- Front matter: `status: draft` → `status: superseded`; `updated: 2026-12-01`.
- A note at the top: "Phase 1 and the preparation work were followed; the calendar and the build estimates were not. See 'What actually happened' at the end."
- A new section at the end:

> ## What actually happened (written 2026-12-01)
>
> - **Planning** took until 2026-11-23, not week 45: the PRD was rewritten twice after the teacher's feedback, then UX, architecture, epics and sprint planning followed. D-026 replaced the own 2026-12-05 target with the deadline 2026-12-15 and about 130 hours from 2026-11-18. This plan was not updated then.
> - **Stories → GitHub issues** (Phase 1, step 6) was not done. Stories trace through branch names, `[S-x.y]` in commits, and the story spec linked from each PR, and GitHub issues were used only for problems found along the way (#4, #7, and #78, the location check, still open).
> - **The build** ran on five days (11-23, 11-25, 11-29, 11-30, 12-01), as many hours as possible, with up to three parallel sessions in worktrees (D-016). Marthe chose to build as far as she could first, and re-plan once the real pace was known, rather than re-plan on estimates that had already slipped once.
> - **The pace:** the spine took about 30 hours of active session time against ~99 h estimated (`epics.md`), within the 45–65 h this plan gave the build.
> - **The checkpoint** on 2026-11-30 was not held as a separate step; the cut line and the freeze date were set on 2026-12-01 instead (D-094, D-096).
>
> ## Plan from 2026-12-01 to the deadline
>
> (the calendar table from section 3 of the Sprint Change Proposal)

### 4.5 `docs/process/decisions.md` (process files, written in the main folder)

**D-094 status:** `Accepted` → `Accepted; the cut line partly superseded by D-096`.

**D-096: The cut line moves to after rank 6, with an if-time list, and the freeze is 2026-12-10**

- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** D-094 cut all ranks 1–22 and left the freeze date open. After the spine was merged (PR #100), the actual hours were measured: about 30 hours of active session time against ~99 h estimated. Marthe has Thursday for hand tests and cleanup and Friday to Sunday (12-04 to 12-06) for building.
- **Alternatives:**
  - (a) keep D-094, so nothing more is built;
  - (b) build ranks in strict PRD order until the freeze;
  - (c) commit ranks 1–6 in an adjusted order, keep a short if-time list, and cut the risky ranks.
- **Decision:** (c).
  - Committed: 3.7 → 3.8 → 3.9 → 5.6 → 5.7 → 4.8.
  - If time: 3.12 → 2.7 → 6.1 → 2.5 → 5.8 → 2.6 → 6.2.
  - Cut for v1: 3.10, 3.11, 3.13, 3.14, 3.15, 6.3, 6.4, 6.5, 7.4, FR-43.
  - Code freeze at the end of 2026-12-10.
- **Rationale:**
  - The measured pace leaves room.
  - 5.7 moves ahead of 4.8 because revoke adds access-rule tests (S11–S14), and 4.8 re-adds a page D-095 just removed.
  - The cheapest if-time stories go first.
  - Worker, locks, geocoder and encrypted keys are too risky this late.
  - Marthe chose the freeze date and kept 2.6 and 6.2 as if-time; Claude proposed the order.
- **Consequences:**
  - Each story that ships updates the README's cut list.
  - At the freeze, the final cut list is recorded in a D-entry.
  - The placeholders for the stories that are cut for v1 are removed on 12-03.
  - PRD, `epics.md`, `sprint-status.yaml` and `project-plan.md` are updated through this proposal.
- **Trace:** [Sprint Change Proposal](../../_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-01.md), branch `docs/correct-course-2026-12-01`, session log.

**D-097: The project plan's calendar was not followed; re-planning waited until the pace was known**

- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:**
  - `project-plan.md` (2026-10-28) planned v1 by 2026-12-05 and the build in weeks 46–48. It was not updated when D-026 moved the target to 2026-12-15.
  - Planning ran to 2026-11-23, and the spine was built in five days.
  - The 2026-11-30 checkpoint was not held as its own step.
- **Alternatives:**
  - (a) re-plan at every slip;
  - (b) build as far as possible and re-plan once actual hours exist.
- **Decision:** (b), as it was done in practice, and recorded now. `project-plan.md` is marked superseded and gets a "What actually happened" section and the plan to the deadline.
- **Rationale:** Marthe's choice. The estimates had already slipped once, and a re-plan on those estimates would have been as unreliable as the first. Measured hours give a real basis for the cut line.
- **Consequences:**
  - The deviation is part of the reflection report's material.
  - From now on, the calendar in the Sprint Change Proposal is the plan.
  - Stories were not turned into GitHub issues; traceability goes through branches, `[S-x.y]` tags and story specs.
- **Trace:** as D-096.

## 5. Implementation handoff

**Scope: moderate.** The backlog is reorganised; there is no fundamental re-plan.

| Who | What | When |
|---|---|---|
| Claude (this session) | Apply 4.1–4.4 on `docs/correct-course-2026-12-01`; 4.5 in the main folder's `docs/process/` | 2026-12-01, after approval |
| Marthe | Approve this proposal; `/wrap-up` opens the PR; `finish.sh` merges it; `/commit-logs` for the decisions and logs | 2026-12-01 |
| Marthe + Claude | Hand-test pass; `chore/` cleanup; README screenshot | 2026-12-03 |
| Claude (`bmad-build`) + Marthe | Committed stories, then if-time | 2026-12-04 – 12-06 |
| Marthe | Freeze; final cut D-entry; fresh-clone run; `/grading-check`; reflection report | 2026-12-10 – 12-15 |

**Success criteria.**

- The PRD, epics, `sprint-status.yaml`, `project-plan.md` and the README agree on what v1 contains at every merge.
- The committed stories are merged by 2026-12-06.
- Nothing merges after 2026-12-10 except fixes.
- The final grading check finds no planning document out of step with the app.
