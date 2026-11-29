---
title: 'Story 3.1: Staff follow a batch on the Upload page'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '56c9d81f8d0cf625e3d13cfe7229836172a12e32'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Upload (Story 1.4) is a single page-local list: staff cannot see or reopen batches, other staff's batches cannot be opened, the upload queue dies when staff leave the page, there is no progress, to-do or percentage, and a draft cannot be published from Upload (FR-8, FR-19a, UX-DR-26/28/30/31/33).

**Approach:** Give Upload its sidebar (batches + "To do in this batch"), a batch view (title, drop bar or drop zone, progress legend + meter, file rows with all status tags) and a first-cut selected-file panel with "Publish this image". Move the upload queue into a client provider in the staff layout, with per-file percentages and a leave warning.

## Boundaries & Constraints

**Always:** Reads and writes through `@/modules/images` only; routes stay thin (`requireStaff()` → zod → one module call). Every new module export is staff-only (`assertStaff`) and classified in `role-assertions.test.ts`. All strings in `messages/en.json`. File names, titles and AI text render as escaped React text. Publishing reuses `publishImage`, `PublishDialog`, `missingFields` and the `access.noClients` warning as-is. To-do counts and the progress legend come from one pure function, so they always match; Ready and "need alt text" are counted apart. Colour is never the only signal; the meter is `aria-hidden`.

**Never:** No schema migration. No polling or background worker (Story 3.11). No editable metadata fields or autosave (Story 3.3), no batch settings (3.7), no "Try again" (3.9), no reordering (3.6). Only the owner adds files to a batch (existing rule kept): another staff member's batch opens without the drop bar or drop zone.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Other staff's batch | Staff B opens `?batch=<A's batch>` | Rows, progress and to-do shown; Publish works; no drop bar | N/A |
| Unknown batch id | `?batch=<random uuid>` or not a uuid | Fresh page ("New batch") | N/A |
| Ready without alt text | draft, `ready`, `altText` null | Tag "Needs alt text"; counted in "need alt text", not "ready to publish" | N/A |
| Publish not ready | selected row still `queued`/`generating` | Publish disabled with `panel.notReady` reason | Module refuses with `errors.publishNotReady` |
| Publish twice | double click / already published | Published once, row shows Published | No error |
| Navigate away mid-upload | Library → back to Upload | Uploads kept going; rows show their % or final state | N/A |
| Close tab mid-upload | `beforeunload` while files are uploading | Browser asks first | N/A |

**Decisions (2026-11-29, user):** Batch name until Story 3.7 is derived, not stored: "Batch from 29 Nov, 10:31" (local time of `createdAt`); other staff's batches are prefixed with the owner's name ("Mats Olsen: Batch from …"). No migration; 3.7 keeps this as the fallback. The spec is kept whole at ~1,800 tokens (user chose "keep" over a split).

</frozen-after-approval>

## Code Map

- `src/modules/images/uploads.ts` -- `listBatchUploads` is owner-only and returns `UploadRow` without `status`/`altText`; `createUploadRows`/`completeUpload` keep the owner check. Add `status` and `hasAltText` to `UploadRow`, drop the owner filter (return `ownerId`/owner name/`createdAt` too), add `listBatches(actor)`.
- `src/modules/images/index.ts` -- public API; export the new function.
- `src/modules/images/library.ts` -- `getLibraryImage(actor, id)` gives `missingFields`, version, access; reuse for the selected-file panel.
- `src/modules/images/publish.ts` -- `publishImage`; reuse unchanged.
- `src/modules/role-assertions.test.ts` -- every export must be in one list; add `listBatches` to `STAFF_ONLY`.
- `src/app/(staff)/layout.tsx` -- mount the upload-queue provider inside `Shell`.
- `src/app/(staff)/upload/upload-workspace.tsx` -- holds the queue, `sendFile` (fetch, no progress), drop zone/bar and page drop. Queue moves to the provider; `sendFile` switches to `XMLHttpRequest` for `upload.onprogress`.
- `src/app/(staff)/upload/file-row.tsx` -- row first cut; add Queued/Generating/Published/Needs alt text, %, selection.
- `src/app/(staff)/upload/page.tsx`, `actions.ts` -- page reads `?batch` and `?image`; add `publishUploadAction` (same body as Library's, revalidates `/upload`).
- `src/app/(staff)/library/publish-dialog.tsx`, `details-panel.tsx` -- dialog and the S4 warning pattern to reuse; do not change the Library.
- `src/app/_components/shell/sidebar.tsx` -- `ContextSidebar` (client); `src/app/_components/status-tag.tsx` -- has `published`; add `needsAltText` (warning).
- `tests/e2e/upload.spec.ts` -- existing upload e2e; extend.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/uploads.ts`, `index.ts` -- `listBatches(actor)`: batches with ≥ 1 image, newest first, split into own/other, each with name parts (owner name, `createdAt`), file count and per-state counts; `listBatchUploads` opens any staff's batch and returns `status`, `hasAltText`, `ownerId`.
- [x] `src/app/(staff)/upload/batch-progress.ts` (+ `.test.ts`) -- pure: rows → counts (failed, need alt text, ready to publish, still processing, not added, published) and the sidebar's "what is left" line (Processing / n need you / n ready to publish / all published) and "when" (Today / Yesterday / d MMM).
- [x] `src/app/(staff)/upload/upload-queue.tsx` -- client provider: per-batch local rows, sequential XHR uploads with %, `beforeunload` while any file uploads, `router.refresh()` after each file finishes.
- [x] `src/app/(staff)/layout.tsx` -- wrap children in the provider.
- [x] `src/app/(staff)/upload/page.tsx`, `upload-workspace.tsx`, `file-row.tsx`, new `batch-sidebar.tsx`, `upload-details.tsx` -- sidebar (New batch, To do, Your batches, Other staff), title, drop bar/zone (owner only), legend + 6 px meter, rows merged from server rows + provider rows, select/deselect via `?image=`, panel with thumbnail, title, file name, status, visibility/price summary, S4 warning, Publish + `PublishDialog`.
- [x] `src/app/(staff)/upload/actions.ts` (+ test) -- `publishUploadAction`.
- [x] `messages/en.json`, `src/app/globals.css` -- new strings and styles (row tint + 3 px accent bar, meter, legend dots).
- [x] `src/modules/images/uploads.test.ts`, `role-assertions.test.ts`, `tests/e2e/upload.spec.ts` -- module tests for `listBatches`/`listBatchUploads`; e2e: batch in sidebar, other staff opens it, counts match legend, select → Publish → Published, empty batch shows drop zone.
- [x] `README.md` -- story 3.1 line and test counts.

**Acceptance Criteria:**
- Given batches exist, when staff open Upload, then "New batch" is at the top and "Your batches" / "Other staff" list name, muted "when, what is left" and file count, newest first.
- Given an open batch, then every row has a 52 px thumbnail, title or file name, meta line, message line and a text status tag, and the to-do counts equal the legend counts.
- Given files uploading, then the uploader sees a % per row and "Keep this page open…", and moving to Library and back keeps the uploads going.
- Given a ready or failed draft selected, when "Publish this image" is chosen, then FR-19a's rules apply (dialog when metadata is missing, S4 warning) and the row shows Published.

## Implementation Notes

- The queue provider runs each batch's additions in order; a fresh page ("New batch") has a "fresh run" whose first `startUpload` creates the batch, after which the page is replaced with `?batch=<id>` (only if that fresh page is still open). Leaving the fresh page ends the run, so the next fresh page starts another batch.
- The sidebar and the file list both call `useBatchRows`, so the to-do counts and the legend count the same merged rows with `countRows`; the batch list counts the stored states with `countStates`, which uses the same `kindOf`.
- Legend and to-do use the same six counts (failed, need alt text, ready to publish, still processing, not added, published); "still processing" covers Uploading, Queued and Generating. An archived image counts as published.
- A stored `uploading` row with no local upload is "connection lost" in the user's own batch (as before) and "Uploading" in another user's batch. Queued and Generating rows now show as they are, instead of as Failed after a reload.
- The batch list's "what is left" counts failed and need-alt-text drafts as "need you"; batch names and Today/Yesterday use Oslo time (Conventions: Time), computed on the server.
- Not done in this cut: no spinner on the Generating tag (text only); no AI failure reason on Failed rows (Story 3.2); to-do items are not clickable (Story 3.6).
- The e2e flows no longer click a "New batch" button: the fresh Upload page shows the drop zone at once, and "New batch" is a sidebar link. The test that another staff user's batch gives a fresh page was replaced by one where Per opens Ida's batch.
- Matrix audit (step 3): the row "Publish not ready" had no test of the disabled button and its reason (only the action's refusal). The test stack runs the mock with no delay and Vitest has no DOM, so the panel's decision moved into the pure `publishAction(image)` in `batch-progress.ts` (hidden / notReady / enabled), used by `upload-details.tsx` and tested for every status and processing state.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-29): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 | `sprint-status.yaml` `last_updated` goes from 18:10 back to 17:55 | low | True: the earlier value was written ahead of the clock (its commit is 17:38). The status sync at the end of the story rewrites it with the real time | rejected (low, rewritten anyway) |
| BH2 + VG-other | `whatIsLeft` adds `notAdded` to "need you", unlike the notes; untested | low | True: dead in its only caller (stored states never hold `notAdded`) and diverges from the implementation note | patch: drop the term, add a test |
| BH3 | "Has alt text" is defined three times (SQL, `isBlank`, inline `trim()` in `upload-workspace.tsx`) | low | True for the inline fallback: it can be read from `selected.missingFields`, the publish dialog's own source | patch: derive the fallback from `missingFields` |
| ECH1 | SQL `trim()` strips only spaces; JS `trim()` also strips tabs, newlines, NBSP | low | True, but needs alt text that is only tabs/newlines/NBSP, which neither the mock nor normal embedded metadata produce; an exact SQL match to JS `trim()` needs a Unicode whitespace class | rejected (low, unlikely, fix beyond a direct correction) |
| BH4 | The `% uploaded` text sits inside the file list's `aria-live="polite"` region, so every percentage step is announced | medium | True: `file-list` is `aria-live="polite"` and `FileRow` renders the percentage in its meta line | patch: keep the percentage out of the announcement |
| BH5 + ECH8 | `listBatches` has no limit and reruns on every refresh | low | True, but v1 has a handful of staff and batches; a grouped count over the images table is cheap at the NFR-4 scale | rejected (low) |
| BH6 | `router.refresh()` after each file also refreshes the Library or Clients page staff moved to | low | True; refresh keeps client state (edit mode, selection), so the only effect is an extra server render that shows the new images | rejected (low) |
| BH7 | Log out while files upload drops the queue silently; no prompt | medium | True: Log out is a Server Action form (`account-menu.tsx`), a client transition with no `beforeunload`; `/login` is outside the staff layout, so the provider unmounts. Epic AC: "leaving the app while files upload asks first". The spec's matrix covers only closing the tab, and how logout should ask is not settled | intent_gap → **defer** (user decision 2026-11-29: keep the code, defer the logout prompt) |
| BH8 | No e2e check of "Keep this page open…" | false | `tests/e2e/upload.spec.ts:130` and `:133` assert it shows while uploading and goes after | rejected |
| BH9 | Count-equality e2e skips "need alt text" and "still processing" | low | True, but both lists call `countRows` on the same `useBatchRows` rows, and `countRows` is unit-tested for every kind | rejected (low) |
| BH10 | "{percent} % uploaded" uses the Norwegian space before % in an English UI | low | True (NFR-8, English v1); a direct string fix | patch: "{percent}% uploaded" + test regex |
| BH11 | Batch naming, any-staff batch access and the removed button have no D-xxx | false | Not a code defect: decisions go to the main folder's `docs/process/decisions.md` via `/wrap-up` (D-013, D-016), never in the code PR. Any-staff access is the epic AC itself, not a change | rejected (handled by /wrap-up) |
| BH12 | Triage log empty while `in-review`; stray blank line in notes | false | The review was in progress; the blank line is removed in this pass | rejected |
| BH13 + ECH7 | Queue entries never pruned | low | True; a session holds at most a few hundred small objects | rejected (low) |
| BH14 | `countStates` tests sit under `describe("countRows")` | low | True; direct fix | patch: own `describe` |
| BH15 | README story paragraph keeps growing | false | Follows the README's established per-story convention (CLAUDE.md README section) | rejected |
| ECH2 | A rejected `add()` would stall the batch's addition chain | maybe-false | No reachable throw shown: `startUpload` failures are caught; same chain pattern as Story 1.4 | rejected (low if true) |
| ECH3 | `pump` lacks try/finally | false | `sendFile` never rejects (every XHR outcome resolves); `send()` after `open()` does not throw | rejected |
| ECH4 | No XHR timeout: a stalled PUT blocks the queue | low | True and pre-existing (Story 1.4's `fetch` had none) | defer |
| ECH5 | Owner's second tab shows an in-flight own upload as "connection lost" | low | True and pre-existing (Story 1.4's `fromStored` did the same) | defer |
| ECH6 | After the last byte, the row shows "100 % uploaded"/Uploading while the server generates inline | low | True on every upload (1.5 s mock, up to 30 s Claude); the row should say Generating | patch: `upload.onload` → generating |
| ECH9 | `?image=` on an archived/published image | false | `publishAction` hides Publish; the image must be in the batch's rows | rejected |
| ECH10 | Not every row has a message line | false | UX-DR-28's message line carries a message only when there is one | rejected |
| ECH11 | Page reads `@/modules/licences` and calls `getDb()` | false | Same as the Library page; the rule means image reads go through `images`; `getDb()` is passed as the handle, no query in `src/app` | rejected |
| VG1 | The % e2e regex also matches the initial "0 % uploaded" | — (pre-verified gap) | Filed evidence: entries start at `percent: 0` | patch, partly: Chromium sends no upload progress while Playwright holds the route (tried a 2000×2000 PNG), so the test asserts the Uploading tag and a % on `?batch=` and again after Library → back, before release; the non-zero % stays unverified in e2e |
| VG2 | An in-flight own upload is never checked on `?batch=` or after Library → back | — (pre-verified gap) | Filed evidence: the test releases before returning | patch: assert Uploading + % before `release()` |
| VG3 | The disabled Publish + reason is verified only in `publishAction` | — (pre-verified gap) | Filed disposition defer: the mock has no delay in tests | defer |

## Design Notes

Rows = server rows (truth after `router.refresh()`) overlaid by the provider's local rows for files sent from this browser, keyed by image id; rejected files exist only locally ("not added" is browser-local, like %). The workspace derives rows on each render instead of copying props into state, so a refresh after publish or upload shows at once.

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` (README) -- expected: all Vitest (incl. role-assertions) and Playwright tests pass.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
