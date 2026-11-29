---
title: 'Story 3.4: Staff edit any image in the Library'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '7a3c5a3c609679a25f9f6dd4093d4e55d798f57b'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In the Library, Edit only changes visibility, clients and price. Staff cannot correct the metadata of a published (or any) image, and the panel does not show the place, camera data or how the metadata was made (FR-17 library part, NFR-6/7, AD-10, D-033, UX-DR-20/21/23/24/25/50).

**Approach:** Library Edit turns every FR-17 field (title, description, alt text, keywords, place name, date taken, latitude/longitude) into inputs next to the existing access controls, with changed-field markers and "Unsaved changes (n fields)". Save changes sends everything in one call to a new `images.saveImageEdits` (one transaction, loaded `version`, metadata as `staff` patches, access as today). Leaving edit mode with changes opens an Unsaved-changes dialog; reload/close triggers the browser's leave-page prompt. View mode adds Place, Camera details and "How the metadata was made".

## Boundaries & Constraints

**Always:** Writes only through `@/modules/images`; the Server Action is thin (`requireStaff` → zod → one module call). Validation reuses `validateDraftField` for each sent field; all field errors come back at once (`DraftFieldInvalid`) and nothing is saved. `saveImageEdits` is one transaction: one conditional `UPDATE … WHERE id AND version = $v` (metadata fields additionally require `processingState IN ('ready','failed')`), bumps `version`, applies access (same rules as `saveAccess`, shared code, not copied), keyword adds (source `staff`, case-insensitive duplicate ignored) and removals; 0 rows → `Conflict("errors.saveFailed")`. Any status (draft, published, archived). Only changed metadata fields are sent. All strings in `messages/en.json`; fixed messages tested word for word; untrusted text rendered as escaped React text. Clients never get place name or coordinates.

**Never:** No autosave in the Library. No edit lock (3.13), no full image page (4.3), no file download (Epic 5 — values are in the DB, which is what Epic 5 will write). Upload autosave (`updateDraftField`, `draft-editor.tsx`) is not changed. Editing never changes `status` or `processingState`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Edit + save | Published image, title and alt text changed | One call; both fields saved with source `staff`; view mode, "Changes saved", focus on Edit; client Find images shows the new title | N/A |
| Change back | Field edited then restored | Marker gone; count drops; 0 → "No changes yet" | N/A |
| Invalid values | Alt text 251 chars + latitude 91 | Both messages under their fields; nothing saved; edit mode kept | Values kept |
| Conflict | Stale version (other tab saved) | "Your change was not saved. Try again."; edit mode and values kept; page refreshes so a retry uses the new version | N/A |
| Not ready | Generating image, Edit | Access controls editable; metadata inputs read-only with "You can check and correct it when the metadata is ready." | N/A |
| Leave with changes | Click another tile, a page link, or a main tab | Dialog "You have unsaved changes" / "Your edits to **{title}** are not saved yet. Save them before you go on, or discard them." → Save changes (save, then go) / Discard (go) / Keep editing or Escape (stay, focus last edited field) | Save fails → stay in edit mode with the error |
| Reload | Changes, then reload or close tab | Browser leave-page prompt (`beforeunload`) | N/A |
| Cancel | Changes, Cancel | Dropped without asking; view mode; focus on Edit | N/A |
| View details | Image with place name and a successful AI run | Place with "Staff only. Clients never see the place."; "How the metadata was made": provider and prompt version of the latest successful run; Camera details read-only | Absent sections are left out |

**Decisions (2026-11-29, user):** The spec is kept whole at ~2,300 tokens (user chose "keep").

</frozen-after-approval>

## Code Map

- `src/modules/images/edit.ts` -- `validateDraftField`, `columnsOf`, `DraftFieldInvalid`, `getDraftFields` (fields, camera data, keyword rows with id/source/category). Add `saveImageEdits` here; export from `index.ts`.
- `src/modules/images/publish.ts:71` -- `saveAccess`: extract its body into an internal `applyAccess(tx, imageId, input)` used by both `saveAccess` (kept: seed `src/db/seed/seed.ts:133`, tests) and `saveImageEdits`; the version check moves to the caller's UPDATE.
- `src/modules/ai/generate.ts:25` -- `record` writes `metadata_generations` (provider, promptVersion, outcome). Add `latestSuccessfulRun(imageId)` → `{ provider, promptVersion } | null` in the ai module, export from `index.ts`.
- `src/app/(staff)/library/actions.ts` -- replace `saveAccessAction` with `saveImageEditsAction` (returns `{ ok: true, version } | { ok: false, error?, fieldErrors? }`, like `updateDraftFieldAction` in `src/app/(staff)/upload/actions.ts`). Move its tests in `actions.test.ts`.
- `src/app/(staff)/library/page.tsx` -- `Promise.all` of `getLibraryImage`, `getDraftFields`, `latestSuccessfulRun` when an image is selected; pass to the panel.
- `src/app/(staff)/library/details-panel.tsx` -- current view/edit/save/cancel logic for access; extend with metadata state, markers, count, dialog, leave guard, new view sections. Split the metadata inputs into a new `metadata-fields.tsx` and the dialog into `unsaved-dialog.tsx` (pattern: `publish-dialog.tsx`).
- `src/app/(staff)/library/access-controls.tsx` -- add the changed marker to Visibility, Clients and Price.
- `src/app/(staff)/upload/keyword-chips.tsx` -- reuse; add a `grouped` prop (Library: one flat list, no "(n of 15)", UX-DR-24). `onAdd` resolves true at once in the Library (local state; new rows get a temporary id).
- `src/app/(staff)/upload/upload-details.tsx:233` -- `CameraData`: export and reuse in the Library view.
- `src/app/_components/wall/wall.tsx`, `src/app/_components/shell/main-nav.tsx` -- plain `NextLink`s; the leave guard intercepts anchor clicks in the capture phase, so no change here.
- `src/test/library-images.ts` -- `createLibraryImage`, `imageRow` for module tests. `tests/e2e/library.spec.ts` -- extend.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/ai/*` -- `latestSuccessfulRun` + test.
- [x] `src/modules/images/publish.ts`, `edit.ts` (+ `edit.test.ts`), `index.ts` -- `applyAccess` extraction; `saveImageEdits(actor, { imageId, version, access, fields, keywords: { added, removed } })` returning `{ version }`. Tests: every matrix error case, all errors at once, source `staff`, only sent fields change, published/archived editable, metadata refused while generating but access saved alone, version conflict, keyword duplicate/removal, access rules unchanged (existing `saveAccess` tests still pass), staff Actor required.
- [x] `src/app/(staff)/library/actions.ts` (+ test) -- `saveImageEditsAction`; `saveAccessAction` removed.
- [x] `details-panel.tsx`, `metadata-fields.tsx`, `unsaved-dialog.tsx`, `access-controls.tsx`, `keyword-chips.tsx`, `upload-details.tsx`, `page.tsx` -- edit mode, markers, count, save/cancel/focus, dialog, guard, view sections.
- [x] `messages/en.json`, `src/app/globals.css` -- `library.panel.*`/`library.unsaved.*` strings; marker styles (3 px warning bar + "Changed").
- [x] `tests/e2e/library.spec.ts`, `tests/e2e/a11y.spec.ts` -- edit/save published image and see it on the client side; markers and count; refused values; conflict with two tabs; dialog Save/Discard/Keep editing via tile and main tab; Cancel; view sections; axe scan of edit mode and dialog.
- [x] `README.md` -- story 3.4 line and test counts.

**Acceptance Criteria:**
- Given an image in the Library panel, when Edit is chosen, then all FR-17 fields and the access controls are inputs, focus is on Title (on Visibility when metadata is read-only), and camera data is read-only.
- Given a saved edit, when the page is reloaded, then the value shows and its source is `staff`.

## Implementation Notes

- `applyAccess(tx, imageId, access)` (internal to `publish.ts`) holds the access rules; `saveAccess` (seed, tests) and `saveImageEdits` each run their own conditional `version` UPDATE first, then call it. As a result, a stale version together with an inactive client now gives Conflict instead of Validation; nothing is written either way.
- The leave guard skips modified clicks, other targets, downloads, the selected tile (`aria-current="true"`) and links to the current URL. Browser back/forward are not guarded (see triage).
- Keywords added in the panel get temporary ids `new-<n>` from a counter (`crypto.randomUUID` is missing in the e2e browser's non-secure context). Edit-mode labels reuse `upload.edit.*`.
- e2e camera data: `tests/e2e/png.ts` `makePng({ make })` writes an `eXIf` chunk with EXIF Make, because `src/modules/media/embedded.ts` reads `EXIF:Make` only (an XMP `tiff:Make` is ignored).
- Added after the step-03 audit: e2e coverage for the dialog's Save changes with a refused value (stays, message shown) and for the Camera details section with camera data.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-29): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 + ECH1 | A retry after a stale save overwrites another tab's visibility/price | medium | `save()` always sends the full `access` from `edit.value`; after `router.refresh()` only `image.version` is new, so a metadata-only retry writes the old visibility and price back | patch |
| ECH2 + BH2 | Escape while the dialog's save is pending still navigates | low | `onClose` is live while `saving`; `then()` calls `go(href)` after the user chose to stay. Needs Escape inside a sub-second save window; a fix adds a cancel guard | rejected (low) |
| ECH3 | A link clicked during a footer save opens the dialog mid-save | low | Real, but needs a click within the save round trip; a fix adds a guard | rejected (low) |
| ECH4 + BH3 + ECH-claim2 | Browser back/forward is not guarded | low | True; the story lists tile, inline close and tab switch plus reload/close, all covered. A `popstate` guard in the App Router is more than a direct fix; the README names exactly what is guarded | rejected (low) |
| ECH5 | A refused new keyword's message stays after its chip is removed | low | Only a blank-after-stripping keyword is refused, and `KeywordChips` drops blank input before `onAdd`; not reachable in normal use | rejected (low) |
| ECH6 | A whitespace-only change counts and flips the source to `staff` | low | True, and the same as Upload; staff did change the text | rejected (low) |
| ECH7 | Edit started while generating keeps the pre-AI baseline after a refresh | low | The Library does not poll; only a failed save refreshes, and untouched fields are never sent | rejected (low) |
| ECH8 | Two entries with the same field name: the later one wins | low | Only a hand-made request by staff can send it; the panel never does | rejected (low) |
| ECH-claim1 | Cancel drops changes without the dialog | false | The story says Cancel drops changes without asking | rejected |
| BH4 | Save changes with no changes bumps `version` | low | True: Save is enabled at "No changes yet" and the UPDATE always runs, so other tabs (Upload autosave too) can get a needless conflict. Leaving edit mode without a write is a direct fix | patch |
| BH5 | Hidden client changes count in "Unsaved changes (n fields)" | low | `changesOf` compares `clients` even when Visibility is no longer Restricted and the chips are hidden, so the count is one too high and the leave dialog can open for nothing. Direct fix | patch |
| BH6 | `latestSuccessfulRun` has no Actor and is exempt from the role tests | medium | The exemption weakens the Story 2.4 guarantee: a future contact caller would not fail the tests. Taking `actor` + `assertStaff` and moving it to `STAFF_ONLY` is direct | patch |
| BH7 | Tests hard-code "v3"; env leaks | low | The env part is false: `ai.test.ts:51-56` restores the variables in `afterEach`. `ai.test.ts` already imports `PROMPT_VERSION`, so using it is direct; the e2e asserts what the page shows | patch (ai.test only) |
| BH8 | "Changed" becomes part of each input's accessible name | low | True ("Title Changed"); axe passes and the name stays clear. Restructuring the label is more than a direct fix | rejected (low) |
| BH9 | An inactive client gets only the generic validation message | low | Same behavior as before this story (`saveAccess` since 1.6); not caused by 3.4 | rejected (low, pre-existing) |
| BH10 + VG1 | Library keyword add/remove is never saved through the UI | — (pre-verified gap) | Filed evidence: the only Library keyword e2e cancels | patch |
| VG2 | A valid position is never saved through the Library UI | — (pre-verified gap) | Filed evidence: only refused coordinates are tested | patch |
| VG3 | Clicking the image's own tile while editing is not tested | — (pre-verified gap) | Filed as defer; one extra click in the existing leave test is direct | patch |
| BH11 | View mode reads metadata from two sources | low | Both reads come in one request; they differ only in a race. The duplicated keyword list names no failing caller | rejected (low) |
| BH12 | The Library imports components from the Upload route | low | The spec's Code Map chose this reuse; no caller breaks | rejected (low) |
| BH13 | `saveAccess` is dead code | false | `src/db/seed/seed.ts:133` calls it on every first start | rejected |
| BH14 | The README overview is one ever-growing line | low | Real for maintainers, but older than this story | defer |

## Design Notes

Count rule: each of title, description, alt text, keywords (any add/remove), place name, date taken, position (latitude and longitude as one fieldset), visibility, clients and price counts as one field. The guard is one capture-phase `click` listener on `document` for same-origin `<a>` elements while there are changes: it prevents the navigation, opens the dialog and, on Save (success) or Discard, calls `router.push(href)`. `beforeunload` is registered only while there are changes.

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Vitest and Playwright tests pass.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
