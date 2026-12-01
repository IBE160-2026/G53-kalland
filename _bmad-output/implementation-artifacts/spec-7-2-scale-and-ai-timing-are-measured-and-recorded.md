---
title: 'Story 7.2: Scale and AI timing are measured and recorded'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '7b2a440c1d864c51ffc9c5f139e6f2ae0af59ffa'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** NFR-4 is not yet proven. The scale script (Story 4.1) times only staff Library search, never the client search, and its numbers are not in the README; the Claude provider's time per image and per batch of 100 has never been measured in the app, only in the October pilot.

**Approach:** Extend the scale script so it also times a fixed set of client searches through `listClientImages`, run it, and record median and worst times with the machine in the README. Add a repeatable AI-timing script that reads `metadata_generations` for one batch and prints the median, slowest and total batch time; run it once with a real key and record the numbers in the README next to the pilot's (median 5.9 s, max 8.9 s).

## Boundaries & Constraints

**Always:** The scale data lives only in the separate `crm_dam_scale` database, never the app's or the test database. Both searches go through the real module functions (`listLibrary`, `listClientImages`), so `buildSearchCondition` is exercised for both faces. The scale script still exits non-zero if any worst time is ≥ 1 s. Numbers in the README are the ones the scripts actually printed, with date, machine (model, CPU, RAM, Docker) and, for AI, model and effort. No API key, image of a real person or generated data set is committed.

**Decisions (Marthe, 2026-12-01):**
- The timing script makes the batch itself: it uploads the JPEG/PNG files of a folder (the first 100 by name) as Ida, one at a time through `createUploadRows` + `completeUpload` (the Upload page's serial path), into its own database `crm_dam_ai_timing` (dropped and made again each run), then reports. The folder is mounted read-only into the container.
- ~~The images are a local folder of Marthe's own photos, never committed.~~ Changed by Marthe (2026-12-01): Claude collects 100 free photos from the web instead. Wikimedia Commons refused anonymous API requests (HTTP 429), so they come from Openverse: 10 each for harbour, coffee, mountain, city street, bicycle, forest, beach, winter snow, boat and architecture, licence CC0 or public domain mark only, JPEG, about 1024 px wide (Flickr's large size). They live in a scratch folder with a `SOURCES.csv` (title, creator, licence, source page) and are never committed.
- Claude runs the real batch in a session with the key from `.env`, and records the printed numbers.

**Never:** No change to search, generation or upload code to make the numbers look better in this story; a target missed is recorded as missed, with the reason. No key in logs, prompts, commits or the README. No test that calls the real Claude API.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Scale run | `npm run scale` in the app container | staff and client tables, each row: search, q, total, median ms, worst ms; exit 0 | exit 1 and say which search was ≥ 1 s |
| Client search with no hits | client q `zzzz-no-such-word` | total 0, timed like any other | – |
| AI timing, normal | a batch made with `AI_PROVIDER=claude` | images, successes, failures by category, median and slowest latency, batch wall time; flags any latency > 30 s, median ≥ 10 s or batch > 15 min | – |
| AI timing, wrong input | no folder given, folder missing, or no JPEG/PNG in it | plain message saying what is missing | exit 1 |
| AI timing, file rejected | a corrupt or identical file in the folder | counted as rejected with its reason, not timed; the rest carry on | – |

</frozen-after-approval>

## Code Map

- `scripts/generate-scale-data.ts:22-56` -- `registerHooks` loader that lets plain Node run `src/` code; move it to `scripts/app-loader.ts` so both scripts share it.
- `scripts/generate-scale-data.ts:84-95,195-214` -- `SEARCHES` and the timing loop; add a `CLIENT_SEARCHES` set and a second table. Data generation (L131-186) stays as is.
- `src/modules/access/client-images.ts:114` -- `listClientImages(actor, { page, q, filters })`; actor is `{ userId, role: "contact", clientId }` (`src/modules/auth/actor.ts:4`). Use Jonas (`fixtureUsers.jonas`, Fjordkaffe AS). Filters: `NO_CLIENT_FILTERS`, `{ price, from, to, own }` (`client-filters.ts:14`).
- `src/modules/licences` -- `grantFreeLicence(tx, contact, imageId)`; grant ~20 free visible images to Fjordkaffe so the `own` filter has hits.
- `src/db/schema/ai.ts` -- `metadata_generations`: `provider`, `model`, `outcome`, `error_category`, `latency_ms`, `created_at`, `image_id`; `images.batch_id`, `images.created_at` give the batch start.
- `src/modules/images/uploads.ts:240` -- `completeUpload` runs `generateMetadata` inline; `upload-queue.tsx:105` sends one file at a time, so a batch is serial and `WORKER_CONCURRENCY` is not used. Batch wall time = first image `created_at` → last generation `created_at`.
- `src/db/seed/seed.ts:117-145` -- `chunksOf` + `completeUpload` as Ida; the pattern for option 1(a).
- `README.md:42-48` -- "Scale check" section; add results and an "AI timing" subsection. `package.json` -- `scale` script; add `ai-timing`.
- Pilot numbers: `_bmad-output/planning-artifacts/research/pilot-haiku-metadata-2026-10-28/results.md` (run `141457`).

## Tasks & Acceptance

**Execution:**
- [x] `scripts/app-loader.ts` -- the shared loader hooks, imported first by both scripts.
- [x] `scripts/generate-scale-data.ts` -- client licences for `own`; `CLIENT_SEARCHES` (one term, partial word, three terms, no match, price filter, own filter, date range, last page) timed through `listClientImages` as Jonas; staff and client tables; header comment updated.
- [x] `scripts/measure-ai-timing.ts` + `package.json` `ai-timing` -- takes a folder (and optional count, default 100); uploads as described in the Decisions into `crm_dam_ai_timing`; prints median/slowest/batch time, failures by category and target flags; exit 1 on a missing or empty folder. With the mock (`MOCK_DELAY_MS`) it runs without a key.
- [x] Unit test for the pure parts (median, summary and target flags) in `scripts/` or a `src/` helper, run by Vitest.
- [x] `README.md` -- scale command, both tables' results, machine and date; AI timing command; note that a batch is serial.
- [x] `README.md` -- AI timing results next to the pilot's, model/effort, image set, date.

**Acceptance Criteria:**
- Given the scale command, when it runs, then it prints both staff and client searches with median and worst ms, every worst < 1 s, and the README shows those numbers with the machine.
- Given a Claude batch of 100, when the timing command runs, then the README records median per image, slowest image, batch time, failures and the pilot's numbers side by side, and says plainly if a target was missed.

## Implementation Notes

- Implemented directly in the main session (no implementation subagent).
- `readInput` (folder and count) lives in `scripts/timing.ts` next to the summary maths, so Vitest covers the wrong-input row of the matrix; `vitest.config.ts` now also includes `scripts/**/*.test.ts`. Vitest's global setup needs the test database, so the tests run in the Compose `unit` service, as before.
- The timing script reads files with `createReadStream` (an async iterable of chunks), so it needs no copy of the seed's `chunksOf`.
- Batch time is measured by the script itself (`performance.now()` around the serial upload loop), not from database timestamps; per-image times come from `metadata_generations.latency_ms`, failed runs included.
- The batch target scales with the batch size (15 min per 100 files, 9 s a file), so a smaller trial run is judged fairly.
- The scale rows of the matrix are checked by running the script (2026-12-01, output in the README); a Vitest test of the full run would need the 500-image database. The AI rows were also run by hand with the mock: 6 sample images (one mock failure, counted as `unavailable`), and a folder with a duplicate and a non-image (`rejected (duplicate)`, `rejected (notImage)`), plus the wrong-input messages, each exit 1.
- Review fixes (see the triage log): the batch limit counts only files that reached the provider; a batch with no metadata is a miss; the script exits 1 on a miss; one full unit run failed once in `archive-access.test.ts` (untouched code) and passed in isolation and in two more full runs, so it is deferred as a flaky test.
- Real Claude run (2026-12-01): the first full run failed every image with 401 `authentication_error` (the old key, nothing billed); Marthe made a new key, which was in the main folder's `.env` but not the worktree's copy, so Claude copied that one line across without printing it. A 1-image check passed, then the 100-image run: median 3.1 s, slowest 7.7 s, batch 6 min 14 s, 0 failed, 0 rejected; every target met. One downloaded photo (`054-forest.jpg`) had been refused with `unsafePreview` and was replaced before the run.
- Finding, not changed (Never: no tuning in this story): `WORKER_CONCURRENCY` is documented in the README and `.env.example` as "images generated at once by the worker", but no code reads it; generation runs inline in `completeUpload`, one upload at a time.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|---|
| 1 | verif-gap | The script's wiring from `metadata_generations` rows to the summary is not run by any test | medium | Pre-verified: no test imports `measure-ai-timing.ts`; only the manual mock runs check it | defer |
| 2 | verif-gap, blind, edge | Files rejected on upload raise the batch limit (9 s each) | medium | `images: images.length` counted rejected rows; limit now from `runs.length`, with a test | patch |
| 3 | edge | A batch where every image fails prints "Every NFR-4 AI target is met" | medium | `missed` checked only times; a wrong key fails fast. Now "no image got metadata" is a miss, with a test | patch |
| 4 | blind | `ai-timing` exits 0 when a target is missed, unlike the scale check | low | Direct correction: exit 1 when `missed` is not empty; README says so | patch |
| 5 | blind | Leaving out `-e AI_PROVIDER=claude` does not mean the mock if `.env` says `claude` | low | Compose passes `${AI_PROVIDER:-mock}` from `.env`; README now says `-e AI_PROVIDER=mock` | patch |
| 6 | blind | Printed effort is the raw env value, the provider normalises it | low | `effortOf` is private in `claude.ts`; exporting it adds public surface for a typo case | reject |
| 7 | blind | Median is provider time, not the user's wait | false | NFR-4 is about AI metadata time; the README names it "provider time" and the batch time covers the full wait | reject |
| 8 | blind | Code Map and Implementation Notes disagree on how batch time is measured; stale "option 1(a)" | low | Fix is an edit to this spec | reject |
| 9 | blind | Spec status ahead of the work (Claude run not done) | low | Fix is an edit to this spec; the open task is named and shown at presentation | reject |
| 10 | blind | `WORKER_CONCURRENCY` documented but unused | medium | Pre-existing: no code reads it (`grep`), it predates this story | defer |
| 11 | blind | Batch-size scaling of the 15-minute target is not a `D-xxx` decision | low | Recorded in the code comment, README and Implementation Notes; a decision entry belongs to /wrap-up's process files, not this code diff | reject |
| 12 | blind, edge | "No file reached the provider" message ends "rejected on upload: ." when nothing was rejected | low | Direct correction: a message for each case | patch |
| 13 | blind | README does not say why the client table has fewer rows | low | Direct correction: one sentence | patch |
| 14 | blind | README says "Hits", the script prints "total" | low | Direct correction: README column is "Total" | patch |
| 15 | blind | Scale record leaves out Node and PostgreSQL versions | low | Direct correction: added | patch |
| 16 | blind, edge | Locale sort and `Number()` coercion (`1e2`, `" 5 "`) | low | Direct correction: code-point sort and `/^\d+$/`, with tests | patch |
| 17 | blind | README test summary leaves out the input tests | low | Direct correction | patch |
| 18 | edge | One unreadable file or non-rejection error aborts the batch | low | Unlikely on a read-only mounted folder; the fix adds a branch that hides real errors | reject |
| 19 | edge | Temp file folder left behind if an import throws before `try` | low | Direct correction: the `try/finally` now opens right after `mkdtemp` | patch |
| 20 | edge | Missing Jonas gives a TypeError, not the message | low | Direct correction: `jonas?.clientId` | patch |
| 21 | edge | Symlinked photos are skipped | low | Unlikely in a mounted folder; following links adds a branch | reject |

## Verification

**Commands:**
- `npx tsc --noEmit && npx eslint .` -- expected: clean.
- `docker compose run --rm --build app npm run scale` -- expected: exit 0, both tables.
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all pass.

**Manual checks:**
- The Claude batch run, once, with a key; its printed numbers match the README.
