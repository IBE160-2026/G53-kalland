---
title: 'Story 7.3: The README works from a fresh clone'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'bda7068fb29e80ef1650a8cd29917c93450769ed'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The README cannot yet carry the examiner from a fresh clone through the whole flow. "The app" is a stale story-by-story changelog that stops at Story 4.1 and still says "under construction". Nothing walks through SC-3 or SC-4 step by step. Nothing lists which ranked FRs were cut or which SCs shrank with them. Two variables (`WORKER_CONCURRENCY`, `APP_ENCRYPTION_KEY`) and two folders (`src/worker/`, `data/places/`) are described as if they are used, but no code reads them. Nobody has checked the start and test commands on a fresh clone.

**Approach:** Bring the README in line with what v1 actually is: a short description of the app by face, a walkthrough for SC-3 and SC-4, a cut list with each fallback and shrunken SC, and truthful notes on the unused variables and folders. Then clone the repo fresh, run the README's start and test commands word for word, time them, and record the result.

## Boundaries & Constraints

**Always:** Every statement in the README matches the code on the branch. Commands are copied from the README as written, never adjusted for the run. Measured times are the ones actually observed, with date and machine. The README checklist from Story 7.3 AC 2 is covered in full: what the app does and for whom, prerequisites with versions, start and test commands, every environment variable, seeded users and passwords, sample images and credits, how to run the tests, folder overview, link to `docs/process/`, and the cut list with shrunken SCs.

**Decisions (Marthe, 2026-12-01):**
- The cut line is drawn now. Every unbuilt rank (1–22) is cut and takes its PRD fallback; FR-43 (stretch) is not built. The README lists them all with the SCs that shrank. The cut and the freeze get a D-entry at `/wrap-up` (process files, not this diff).
- FR-38a's fallback is applied: contacts land on My images. The Overview page, its tab and its strings are removed (Claude's call: once nobody lands there, an empty tab is dead UI), and `/overview` answers Not found like any unknown path.
- Claude does the fresh clone, start and test runs and times them. Marthe walks SC-3 and SC-4 in the browser from the README and gives her time, which the README records.

**Never:** No feature work beyond the FR-38a fallback. No other code change except comments in `.env.example` that mark the unused variables. No secrets, and no image files added to the repo. Process files (`docs/process/`) are not touched here.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Fresh start | fresh clone, no `.env`, `docker compose up --build` | app healthy with 6 users and 22 sample images; time recorded | a step that fails or differs from the README is fixed in the README (or reported if it needs code) |
| Fresh tests | README test command on the fresh clone | exit 0 | a failure is reported with its output and not hidden |
| SC-3 upload | examiner uploads one of the repo's sample photos | refused as already in the library | the walkthrough says to use your own JPEG/PNG and names this case |

</frozen-after-approval>

## Code Map

- `README.md:11-15` -- "The app": replace the changelog with what it does and for whom, plus a short feature list for staff and for contacts. Link specs and `sprint-status.yaml` for the history instead of retelling it.
- `README.md:17-30` -- prerequisites and start: keep them. Add a "Walk through it" section after Start: SC-3 (Ida uploads your own JPEG/PNG → mock metadata → publish Public/Paid → Jonas finds it → License this image → checkout → Ida sees it in Licences) and SC-4 (Jonas searches by keyword, downloads an own image such as A3, buys a paid one such as A2).
- `README.md:38` -- test summary "At story 7.2 …": update the counts from the fresh run.
- `README.md:96-112` -- env table: mark `WORKER_CONCURRENCY` (FR-15, rank 10) and `APP_ENCRYPTION_KEY` (FR-39, rank 14) as read by no code in v1. Compose passes them through (`docker-compose.yml:21,23`).
- `.env.example` -- same note on those two variables.
- `README.md:120-127` -- "Lands on" column → `/my-images` for contacts.
- Landing: `src/modules/auth/actor.ts:20` (`landingPathFor`) and `src/app/_components/shell/nav.ts:45` (`landingPath.client`) → `/my-images`. Remove the Overview tab (`nav.ts:18`, and `"overview"` from the `Tab` labelKey union), `src/app/(client)/overview/`, and `messages/en.json` `nav.overview` (L37) and the `overview` block (L351-354).
- Tests that expect `/overview`: `src/modules/auth/auth.test.ts:62`, `setup-links.test.ts:112`, `src/app/setup/[token]/actions.test.ts:47-69`, `guards.test.ts:79-80` and `return-to.test.ts:7` (use `/my-images`); e2e `helpers.ts:15,103`, `auth.spec.ts:66,86`, `shell.spec.ts:115-116`, `clients.spec.ts:274-315`, `licence-history.spec.ts:64`, `walls.spec.ts:161`; drop the Overview row in `a11y.spec.ts:235` and `role-separation.spec.ts:95` (it lists client pages found from the code). Add one check that `/overview` is Not found for a contact.
- `README.md:161-178` -- folder overview: `src/worker/` and `data/places/` hold only `.gitkeep`; say they are empty in v1 and name the cut FR for each.
- New README section "What v1 does not include": the rank table from `_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/prd.md:68-95` (rank, FR, fallback), the shrunken SCs (SC-3 checks out one image, not a cart; SC-4 buys without a cart; SC-8, SC-10 and SC-14 drop; and any other SC whose FR is cut), the cut NFR-7 message 7 (D-091), and FR-43 stretch.
- `_bmad-output/implementation-artifacts/sprint-status.yaml:126` -- 7-2 still says `review` though PR #98 is merged; set it to `done` with this story's status changes.

## Tasks & Acceptance

**Execution:**
- [x] `README.md` -- rewrite "The app"; add "Walk through it" (SC-3, SC-4); add "What v1 does not include"; fix the env notes, folder overview and test counts.
- [x] `.env.example` -- mark the two unused variables.
- [x] Landing fallback -- the files above; unit and e2e tests updated; `/overview` Not found.
- [x] Fresh-clone run: `git clone` the pushed branch into the scratchpad. With the main app stopped (port 3000), run `docker compose up --build` from the README and time it to healthy. Check 6 users and 22 images. Run the README test command and record exit code and counts. Take it down with `-v`.
- [x] `README.md` -- record the fresh-clone run: date, machine, time to healthy (first build included), and that the test command passed.
- [x] `sprint-status.yaml` -- 7-2 `done`; 7-3 per workflow.

**Acceptance Criteria:**
- Given the README, when it is checked against Story 7.3 AC 2, then every listed item is present and true of the code.
- Given a fresh clone with no `.env` and no key, when the README's start command runs, then the app is healthy with the seed data within about 20 minutes, and the measured time is in the README.
- Given the README's test command on that clone, when it runs, then it exits 0.
- Given a contact logs in or sets a password, when they land, then they are on My images, the client nav has no Overview tab, and `/overview` is Not found.
- Given the walkthrough, when SC-3 and SC-4 are followed as written, then each step names a real button, page or user that exists in the app.

## Implementation Notes

- Implemented directly in the main session (no subagent permission was given). Worktree `story/7.3-readme-fresh-clone` (D-016); the spec moved there from the main folder.
- The fresh-clone run used a local clone of `main` at the baseline with this branch's working diff applied, not a clone of the pushed branch: step 3 allows no push, and committing waits for Marthe's ok at `/wrap-up`. The content is the same.
- `docker-compose.yml` pins `name: crm-dam`, so on this machine a fresh clone would reuse the existing `crm-dam` database volume. The start ran with `COMPOSE_PROJECT_NAME=crm-dam-fresh` in the environment (it outranks `name:`), so the README command ran word for word on new volumes. The test command already names its own project (`-p crm-dam-test`) and starts with `down -v`.
- Docker's layer cache on this machine is warm, so a cold first build was timed separately with `docker compose build --no-cache --pull` before the README's `up --build`.
- Cut-list facts checked in code rather than copied from the PRD: FR-10b's fallback (a plain warning) was never built, so the README says a same-name file uploads with no warning; FR-18's fallback is not "last save wins", since Story 3.4 refuses a save from an older version; uploads default to Internal only and free (`batches` defaults in `src/db/schema/images.ts`).
- `src/config.test.ts` still lists `WORKER_CONCURRENCY` and `APP_ENCRYPTION_KEY`; it only checks that `.env.example` names every variable, so they stay, marked unused.
- Marthe walked SC-3 and SC-4 by hand from the README on 2026-12-01, on the branch's app started on fresh volumes (`COMPOSE_PROJECT_NAME=crm-dam-walk`): 5 min 13 s for both walks, recorded in the README.
- `npx tsc` in a new worktree needs `npx next typegen` first (Next's generated `PageProps` types); not a README issue, since the README runs everything in Docker.

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|---|
| 1 | verif-gap, blind | The client wordmark's target (`landingPath.client`) is untested; the landing path is written in `nav.ts` and `actor.ts` | medium | Pre-verified: `shell.spec.ts` checks only position and visibility; a stale value would 404. Patched with an `href` assertion. Sharing one source would make `nav.ts` (used by client components) import module code, against its own comment | patch |
| 2 | blind | Marthe's walkthrough time is not in the README, but the tasks are ticked | low | True until she walks it: the manual check is still open and is asked for at presentation. The README is updated with her time then | reject |
| 3 | blind | The spec says `in-review` while sprint-status says `in-progress` | false | Each status follows the workflow step; sprint-status moves at presentation | reject |
| 4 | blind, edge | The pinned `name: crm-dam` reuses an old database and skips the seed; the fresh-clone note does not say the run used its own project | medium | `docker-compose.yml` pins the name; the seed runs only on an empty database. README now says to run `down -v` first, and names the project used | patch |
| 5 | blind, edge | The fresh-clone check was a local clone plus the diff, not the pushed branch | low | Same content (the clone carries no ignored files); recorded in Implementation Notes. Fixing it would mean editing the spec or pushing before review | reject |
| 6 | blind, edge | `docs/accessibility.md` still scans and walks Overview | medium | Lines 22 and 48 did. Patched: Overview dropped from the scan list, UJ-3 starts at My images, and a note keeps the dated pass rows as they were | patch |
| 7 | blind | Planning docs (`epics.md` UX-DR-7/38, Story 4.8, PRD) and sprint-status still describe the cut stories as backlog; rank 22 (7.4) is `backlog` though the README calls it cut | medium | True. The PRD prescribes `bmad-correct-course` for PRD changes and a D-entry per cut. That is a planning workflow, not a patch to this diff, and the D-entry is due at `/wrap-up` | defer |
| 8 | blind | Test counts were not re-measured | false | The fresh run reported 1008 Vitest and 241 Playwright tests, which is what the README says | reject |
| 9 | blind | The shell test lost the Overview empty-state and no-toggle checks | low | Those checked the removed page. The h1 and wordmark checks cover the landing; My images is tested elsewhere | reject |
| 10 | blind | The `/overview` 404 is tested only for a contact | low | The route no longer exists, so every role gets the framework's Not found. More tests add nothing | reject |
| 11 | blind, edge | SC-3 walk: mock hooks (`fail`, `slow`), several files with the same placeholder title, a seed file name giving fixture metadata, and the dead "Publish without all metadata?" branch | medium | Checked in `providers/mock.ts` and `mock-fixtures.ts`. README now says one file, names the pitfalls, and drops the dialog line (the mock fills every field) | patch |
| 12 | edge | Walking SC-4 twice: A2 is already owned, so there is no License button | low | Direct correction: README says the walks change the data and how to start over | patch |
| 13 | blind | `WORKER_CONCURRENCY` and `APP_ENCRYPTION_KEY` are still dead configuration | low | The frozen decision keeps them, marked unused; `src/config.test.ts` pins `.env.example`'s keys. Removing them touches config beyond this story | reject |
| 14 | blind | The `nav.ts` comment "Tabs for later surfaces are added with their stories" is stale | low | Direct correction: sentence deleted | patch |

## Verification

**Commands:**
- `docker compose up --build` in the fresh clone -- expected: `app` healthy; `/api/health` returns `{"status":"ok"}`.
- The README test command in the fresh clone -- expected: exit 0.
- A script that checks every relative link in `README.md` (`docs/accessibility.md`, `SOURCES.md`, decisions anchors) -- expected: all targets exist.

**Manual checks:**
- Marthe walks SC-3 and SC-4 as written in the browser and gives her time.
