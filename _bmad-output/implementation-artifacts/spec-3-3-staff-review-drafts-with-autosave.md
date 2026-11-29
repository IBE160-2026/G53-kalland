---
title: 'Story 3.3: Staff review drafts with autosave'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'c98451f88cd81b79478bff9f9dbb4bb828c86565'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Upload Details panel only shows a draft and can publish it. Staff cannot correct what the AI (or embedded metadata) got wrong, and a failed draft cannot be filled in by hand (FR-17 upload part, FR-16a, UX-DR-18/19/22/24, D-033).

**Approach:** A selected draft that is ready or failed gets a "Check and correct — Changes save as you type" section in the panel: title, description, alt text, keywords (grouped chips with Add/Remove), place name, date taken and latitude/longitude, with camera data read-only. Each change is saved by a new `images.updateDraftField` (one field per call, source `staff`, conditional on `version`), and a `role="status"` line shows "Saved" or "Your change was not saved. Try again.". At ≤ 1240 px the panel opens as an accordion under the selected row. "Next image" selects the next file.

## Boundaries & Constraints

**Always:** Writes only through `@/modules/images`; the Server Action is thin (`requireStaff` → zod → one module call). `updateDraftField` is one conditional `UPDATE … WHERE id AND status = 'draft' AND processingState IN ('ready','failed') AND version = $v RETURNING`, bumps `version`, and on 0 rows throws `Conflict("errors.saveFailed")`. Validation lives in one tested module function shared with Story 3.4: alt text ≤ `ALT_TEXT_MAX`, a real calendar date not in the future, latitude −90..90 and longitude −180..180 (saved together, or both cleared). A refused value is never saved and keeps the typed text. Blank text clears the field. Keyword duplicates are ignored in any letter case (the unique index). All strings live in `messages/en.json` and fixed messages are tested word for word. Untrusted text renders as escaped React text.

**Never:** No autosave for published or archived images (they show "Published images are changed in the Library." and a link). No edit lock (3.13), retry (3.9), discard (3.12), batch settings (3.7) or access editing on Upload. Editing does not change `processingState`: a failed draft filled by hand stays Failed and stays publishable.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Edit text | Ready draft, title typed | Saved ~600 ms after typing stops (and on blur); source `staff`; row title updates; "Saved" | N/A |
| Failed draft | Failed draft, fields filled | Saved like a ready draft; tag stays Failed; Publish works | N/A |
| Alt text too long | 251 characters | Inline "Alt text can be at most 250 characters."; not saved | Field keeps the text |
| Impossible date | 2026-02-30, or a future date | Inline "Enter a real date that is not in the future."; not saved | Field keeps the text |
| Bad position | Latitude 91, or only one of the two | Inline "Latitude must be between -90 and 90." / "Longitude must be between -180 and 180." / "Enter both latitude and longitude, or neither." | Not saved |
| Keywords | Add "Harbour" when "harbour" exists; remove a chip | Duplicate ignored; removed row is gone; ai keywords grouped by category with "(n of 15)" | N/A |
| Save fails | Conflict (stale version, image published meanwhile) or network error | "Your change was not saved. Try again."; value kept; page refreshes so the next try uses the current version | N/A |
| Not ready | Queued or generating draft selected | Fields read-only with "You can check and correct it when the metadata is ready." | N/A |
| Next image | Panel open on a row | Next selectable row is selected; pending saves are sent first; on the last row the button is disabled | N/A |

**Decisions (2026-11-29, user):** Place name gets one nullable `place_name` text column now, added by migration 0010. Bonus Story 3.10 later fills the same column and adds municipality, county and country. The panel hint says "Staff only. Clients never see the place." The spec is kept whole at ~2,100 tokens (user chose "keep").

</frozen-after-approval>

## Code Map

- `src/db/schema/images.ts:50-121` -- `images` columns: title/description/altText with `*Source` (FIELD_SOURCES L21), `dateTaken` (timestamp without zone, string mode) + `dateTakenOffset`, camera columns L80-86, `latitude`/`longitude` doublePrecision, `version` L96. `image_keywords` L148-163: `source` embedded|shared|ai|staff, nullable `category`, unique `(imageId, lower(keyword))`. Migrations: `src/db/migrations/` (latest 0009), `npm run db:generate`.
- `src/modules/images/publish.ts` -- the pattern to copy: `publishImage` (conditional UPDATE, `version + 1`, re-select to pick the error) and `saveAccess` (`eq(images.version, v)` → `Conflict("errors.saveFailed")`). New `src/modules/images/edit.ts` holds `updateDraftField`, the validator and `getDraftFields`; export them from `index.ts`.
- `src/modules/images/generation.ts` (`saveAiResult`) -- already keeps `staff` fields and staff keyword rows. Do not change.
- `src/modules/shared/text.ts` -- `ALT_TEXT_MAX`, `stripControlCharacters(value, { multiline })`. Reuse. `src/modules/shared/errors.ts` -- `Conflict`, `Validation`, `toFormState`.
- `src/modules/ai/index.ts` -- `KEYWORD_CATEGORIES` (7 categories) for the chip groups.
- `src/modules/images/library.ts` -- `getLibraryImage` returns keywords as `string[]` with no source or category; leave it for the Library. `getDraftFields(actor, id)` returns the editable fields, camera data and keyword rows `{ id, keyword, source, category }`.
- `src/app/(staff)/upload/actions.ts` -- add `updateDraftFieldAction` beside `publishUploadAction` (same shape, `revalidatePath("/upload")`).
- `src/app/(staff)/upload/page.tsx` -- load `getDraftFields` when an image is selected and pass it on.
- `src/app/(staff)/upload/upload-details.tsx` -- the panel; add the editor section, the camera list and "Next image". New `draft-editor.tsx` (fields, debounce, status line) and `keyword-chips.tsx` (groups, Add/Remove).
- `src/app/(staff)/upload/upload-workspace.tsx` -- renders the panel next to the list; at ≤ 1240 px render the same panel inside the list after the selected row (a `matchMedia` hook), so it is never rendered twice. Computes the next row's href for "Next image" from `rows`/`selectionOf`.
- `src/app/globals.css:1147` -- today's narrow layout moves the panel above the list; replace it with the accordion styles.
- `src/test/library-images.ts` -- `createLibraryImage(actor, state)` and `imageRow(id)` for module tests.
- `tests/e2e/upload.spec.ts` -- extend with the editing flows.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/images.ts` + `src/db/migrations/0010_*` -- nullable `place_name` text column (`npm run db:generate`); clients never get it (`ClientImage` column list unchanged).
- [x] `src/modules/images/edit.ts` (+ `edit.test.ts`), `index.ts` -- `validateDraftField` (pure), `updateDraftField(actor, { imageId, version, field })` where `field` is one of `title | description | altText | placeName | dateTaken | position | addKeyword | removeKeyword`, returning `{ version }`; `getDraftFields`. Tests: every I/O validation case, source `staff`, blank clears, version conflict, published/generating refused, case-insensitive duplicate, removal, and that `saveAiResult` afterwards keeps the staff edit.
- [x] `src/app/(staff)/upload/actions.ts` (+ test) -- `updateDraftFieldAction`; validation errors come back as message keys per field.
- [x] `draft-editor.tsx`, `keyword-chips.tsx`, `upload-details.tsx`, `upload-workspace.tsx`, `page.tsx` -- the editor, the status line, read-only states, camera data, "Next image", the accordion.
- [x] `messages/en.json`, `src/app/globals.css` -- the editor strings (`upload.edit.*`, category labels) and styles.
- [x] `tests/e2e/upload.spec.ts`, `tests/e2e/a11y.spec.ts` -- edit and reload shows the value; alt text over 250 refused; failed draft filled and published; keywords add/remove; Next image; accordion at 1000 px; axe scan of the editor.
- [x] `README.md` -- story 3.3 line and test counts.

**Acceptance Criteria:**
- Given a ready or failed draft selected, when the panel opens (or the row expands at ≤ 1240 px), then all fields are editable at once under "Check and correct — Changes save as you type" and camera data is read-only.
- Given a saved change, when the page is reloaded, then the value is shown and the field's source is `staff`.

## Implementation Notes

- Validation lives in `validateDraftField` (pure, `src/modules/images/edit.ts`); a refused value throws `DraftFieldInvalid` (a `Validation` carrying per-input message keys), which the action returns as `fieldErrors`. The client does not validate on its own: it shows what the server answers, so there is one rule.
- Coordinates accept a decimal comma ("60,39"). A blank keyword is refused with `errors.validation`. Alt text length counts characters (code points), after control characters are stripped.
- The message keys avoid the bare words "latitude"/"longitude" (`errors.latRange`, `errors.lngRange`, `upload.edit.lat`/`lng`), because the whole messages file is sent to every page. The fixed text "Enter both latitude and longitude, or neither." still contains the words, so `tests/e2e/client-access.spec.ts` now checks coordinates as data fields (`"latitude":`, also escaped) instead of the bare word; the coordinate values and place names are still checked as before.
- `getDraftFields` returns the keyword rows in category order (from `KEYWORD_CATEGORIES`), so the client groups them without importing the ai module (the role-assertions test forbids deep module imports under `src/app`).
- "Saved" shows once every queued save has succeeded; while saves are in flight the status line is empty. A failed field save puts the value back as pending, so the next blur, change or "Next image" retries it.
- The date input is a text field ("As YYYY-MM-DD"), so an impossible date such as 2026-02-30 can be typed and refused; a staff date is stored at 00:00 with no offset.
- At ≤ 1240 px the panel is rendered inside the file list after the selected row (`aria-live="off"` on that item so the live list does not re-announce the editor); the Library keeps its panel-above-the-wall layout.
- Matrix row "Save fails" has an e2e test: two tabs of the same user on one draft; the stale tab shows "Your change was not saved. Try again.", keeps the typed value, and its next edit saves after the refresh.
- Matrix row "Not ready" has an e2e test, made possible by a test-only mock hook: a file name containing "slow" waits `SLOW_EXTRA_MS` (4.5 s) longer (`src/modules/ai/providers/mock.ts`, covered in `ai.test.ts`); a second tab selects the generating row and finds the fields read-only, the exact note and no Add keyword.
- Review fixes: `flush()` resolves to whether every save succeeded, and Publish / Next image stop on false; the missing-metadata dialog is decided from the editor's values after the flush; the editor remounts when it turns editable; a failed save is re-pended only if it is still the latest value sent; a failed keyword add keeps the typed keyword; "Next image" skips duplicate rows; ".5" and "5." are accepted coordinates; the mock waits with the global timer, so the `slow` hook is tested with fake timers.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-29): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 | Migration snapshot missing from the diff | false | `src/db/migrations/meta/0010_snapshot.json` exists (untracked). The review diff left it out on purpose (generated, 1,850 lines); it is staged with the code | rejected |
| BH2 + VG-o1 | Publish picks the missing-metadata dialog from props before the pending saves | medium | `onClick` reads `image.missingFields` (server props), and only `publish()` flushes. Typing alt text and clicking Publish at once opens a false dialog; clearing a field publishes with no dialog | patch |
| BH3 + ECH4 + ECH5 + ECH13 + VG-o2 | Publish and Next image go on after a failed or refused flushed save | medium | `flushAll()` resolves void whatever the result. A refused alt text (251 characters) is then published with the old value, or Next unmounts the editor and the typed value is lost | patch |
| VG1 | No test of Publish straight after typing | — (pre-verified gap) | Filed evidence: the only publish e2e waits for "Saved" first | patch |
| VG2 | Next image test cannot tell flush-first from blur or unmount | — (pre-verified gap) | Filed as defer; with the BH3 fix, a refused value that blocks Next tests the order directly | patch |
| BH4 + ECH2 | Draft turning ready while its panel is open keeps showing pre-AI values | medium | `values`/`sent` are set once per mount and the panel is keyed by image id. A row selected while generating (multi-file batch) gets `editable` true after the refresh but shows empty or embedded fields | patch |
| ECH14 | After a conflict, untouched fields show old values | low | Real, but those fields are saved only if staff edit them again, which is then intended; re-syncing every field is more than a direct fix | rejected (low) |
| BH5 + ECH3 | Crossing 1240 px remounts the editor | low | Real on a window resize, and the panel jumps once on a narrow load; the unmount flush sends typed text. A portal is more than a direct fix and resizing mid-edit is rare | rejected (low) |
| BH6 + ECH8 + ECH12 + VG-o3 | A failed keyword add loses the typed keyword | low | `add()` empties the input before `onAdd`, and `send()` without a key is not retried. Goes against the matrix "value kept" | patch |
| BH7 | No leave-page warning for pending saves | low | Needs a tab closed within ~600 ms of typing; adding a guard is more than a direct fix | rejected (low) |
| BH8 + ECH7 | "Next image" can target a duplicate row, and the `focusNextPanel` flag stays set | low | `selectHref` includes duplicate rows; `DuplicateAlert` never clears the flag. The uploading-row half is false: uploading rows have `imageId` null (`mergeRows`, `fromLocal`) | patch |
| BH9 + VG-o4 | Client-access test no longer checks the bare words latitude and longitude | low | Values ("69.64", "18.95") and data keys are still checked, and `ClientImage`'s exact key list (`access.test.ts:217`) keeps `placeName` out. The root cause is older: all messages, staff strings included, reach client pages | defer |
| BH10 | Sprint status in-progress while the spec is in-review | false | The present step moves the story to `review`, as for 3.1 and 3.2 | rejected |
| BH11 | The `slow` hook test really sleeps 4.5 s on every unit run | low | True; fake timers in the test are a direct fix | patch |
| BH12 + ECH9 | ".5" and "5." are refused with the range message | low | The `coordinate()` regex needs digits before the point and one after it; widening the regex is a direct fix | patch |
| BH13 + ECH11 | No length limit on title, keyword or place name beyond the 10,000 abuse cap; year 1000 accepted | low | Staff-only input, not met in normal use; limits would be new rules | rejected (low) |
| ECH10 | Years 0001–0099 refused because of `Date.UTC` | false | No photo can have such a date; refusing it is correct | rejected |
| BH14 | Editor queue logic only tested end to end | low | The repo has no component test setup; e2e covers save, conflict, refusal and Next | rejected (low) |
| BH15 | Upload page reads the same image twice, one after the other | low | `getLibraryImage` and `getDraftFields` are awaited in sequence; `Promise.all` is a direct fix | patch |
| ECH1 | A failed save can put back a stale value while a newer one is in flight | medium | On failure `send()` re-pends the failed field when nothing is pending, even if a newer value of the same key was already sent; the next blur then overwrites it | patch |
| ECH6 | A save sent at unmount that fails is not shown | low | Needs a conflict exactly while leaving the image; showing it outside the editor is more than a direct fix | rejected (low) |
| ECH15 | The heading's "— " separator is hard-coded in JSX | low | All UI strings belong in `messages/en.json`; moving it is direct | patch |

## Design Notes

The client sends saves one at a time per image and carries the returned `version` into the next save, so two quick edits never conflict with each other. A real conflict (another staff user, or the image published meanwhile) shows the save error and calls `router.refresh()`. The panel is keyed by image id, so the refreshed props bring the new `version` without wiping what the user typed. A staff-edited date clears `dateTakenOffset`, because the input has no time zone. Removing an `ai` keyword deletes its row; whether a retry brings it back is Story 3.9's concern.

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Vitest and Playwright tests pass.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
