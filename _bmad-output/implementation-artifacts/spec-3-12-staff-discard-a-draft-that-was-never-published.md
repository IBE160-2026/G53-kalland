---
title: 'Story 3.12: Staff discard a draft that was never published'
type: 'feature'
created: '2026-12-06'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '6908abbf471a1bb1fc6534a7c3cb97df720837a9'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A draft that should never have been uploaded can only be archived. It stays in the database, and its file hash keeps blocking a later re-upload of the same file (FR-20, AD-8, Conventions: Deletes, SC-12, UX-DR-46).

**Approach:** One write function in `images` deletes a never-published draft in one conditional `DELETE … RETURNING`. The foreign keys already cascade to `file_versions`, `image_keywords`, `image_clients` and `metadata_generations`. Then media deletes the stored files. In the Library Details panel (panel and full-page variants), the more-actions menu gets "Discard draft", which opens a danger confirm dialog. After a confirmed discard, the page goes back to the Library with no image selected.

## Boundaries & Constraints

**Always:** Only rows with `status = 'draft' AND publishedAt IS NULL AND processingState IN ('ready','failed')` are deleted. When nothing is deleted, the function reads the row to explain why: missing → `NotFound`; a draft still uploading or generating → `Validation("errors.discardNotReady")`; anything else (published, archived, ever published) → `Conflict`. The database delete commits first. Then media deletes the original and the derived folder for each file version. A file-deletion error is logged and never thrown, because the image is already gone. The write function takes the `Actor` and asserts staff, and it is added to `src/modules/role-assertions.test.ts`. The route stays thin: `requireStaff()` → zod → one module call → `revalidatePath("/library", "layout")` (also on Conflict, so the panel shows the current state). The menu shows "Discard draft" only for a draft with `publishedAt` null that is ready or failed. The dialog follows UX-DR-46: a heading, one paragraph naming the image title, "Discard draft" as the primary danger button first, then "Go back", and Escape means Go back. All strings go in `messages/en.json`. Any staff user may discard, as with archive.

**Never:** No schema change or migration. No soft delete. No discard of archived images (staff restore one first). No Discard on the Upload page, and no batch discard. No change to the upload pipeline or duplicate check, apart from the hash being free once its row is gone.

**Decisions:** The placement follows the UX direction mockup (`direction-02-split-inspector.html`: "More actions: archive, discard draft") and the existing Archive/Restore menu. An empty batch row is left in place: batches are not deleted.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ready draft | uploaded draft with keywords, a client list and a generation record | image, file_versions, keywords, image_clients and generation rows gone; original and derived files gone | N/A |
| Failed draft | `processingState = failed` | deleted as above | N/A |
| Re-upload (SC-12) | the same bytes uploaded after the discard | accepted as a new image, not rejected as identical | N/A |
| Published | published image | nothing changes | `Conflict` |
| Ever published | archived image with `publishedAt` set | nothing changes | `Conflict` |
| Processing | draft `queued` or `generating` | nothing changes | `Validation` → "This image is still being processed. Discard it when it is ready." |
| Double submit | two discards at once | one deletes | second: `NotFound` |
| Contact | a contact calls the function or action | nothing changes | `Forbidden` / refused by `requireStaff()` |

</frozen-after-approval>

## Code Map

- `src/modules/images/publish.ts` -- `archiveImage` (line 53): copy its shape (conditional write, then a read that explains a 0-row result). Add `discardDraft(actor, imageId)` here and export it from `src/modules/images/index.ts`.
- `src/db/schema/images.ts`, `src/db/schema/ai.ts` -- the cascades already exist (file_versions, image_keywords, image_clients, metadata_generations, cart_items). Do not change them.
- `src/modules/media/files.ts` -- `finalKeys` (line 19) and `discardUploadFiles` (line 65). Add `deleteStoredFiles(fileVersionId)`: delete the original and `clearPrefix("derived/<id>")`. Export it from `src/modules/media/index.ts`.
- `src/modules/images/uploads.ts:173` -- `deleteUpload` shows the log-and-continue cleanup pattern (`log.error`).
- `src/app/(staff)/library/actions.ts:63` -- `archiveImageAction`, the model for `discardDraftAction`.
- `src/app/(staff)/library/details-panel.tsx` -- the more-actions `Dropdown` (line ~440), `changeStatus`, `openRevoke`/`closeRevoke` focus handling, and the `moreActionsLabel` keys. Add a `closeHref` prop and a `DiscardDialog`; on success, `router.replace(closeHref)`.
- `src/app/(staff)/library/publish-dialog.tsx` -- the confirm-dialog shape to copy into `discard-dialog.tsx`. `revoke-dialog.tsx:116` shows `data-color="danger"` on the confirm button.
- `src/app/(staff)/library/page.tsx:140`, `[imageId]/page.tsx:45` -- pass `closeHref`: `libraryHref(query, { page })` with no image.
- `messages/en.json` -- `library.panel` (~line 119) and `errors` (~line 727).
- Tests: `src/modules/images/publish.test.ts` (`createLibraryImage`, `errorOf`, `loginAs`), the `upload` helper in `generation.test.ts:77` (real files plus `useTempFileStore`/`listFiles` from `src/test/images.ts`), `src/app/(staff)/library/actions.test.ts`, and `tests/e2e/library.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/media/files.ts`, `index.ts` -- `deleteStoredFiles`.
- [x] `src/modules/images/publish.ts`, `index.ts` -- `discardDraft`, following the Always rules.
- [x] `src/modules/images/discard.test.ts` -- every matrix row at module level, including that the files are gone from the temp store and the re-upload is accepted. `src/modules/role-assertions.test.ts` -- add `discardDraft`.
- [x] `src/app/(staff)/library/actions.ts`, `actions.test.ts` -- `discardDraftAction`: invalid input → `errors.validation`; success revalidates; refused → the conflict key; a contact is refused.
- [x] `src/app/(staff)/library/discard-dialog.tsx`, `details-panel.tsx`, `page.tsx`, `[imageId]/page.tsx`, `messages/en.json` -- the menu item, the dialog, the pending state, the error on the status line, and the redirect after success. Add more-actions labels that name discard.
- [x] `tests/e2e/library.spec.ts` -- discard a draft through the menu and the dialog. It is gone from the Library.

**Acceptance Criteria:**
- Given `npm run lint`, `npm run typecheck` and `npm test`, when they run, then all pass.
- Given a ready draft open in the Library, when staff choose More actions → Discard draft → Discard draft, then the Library shows no Details panel and the image is not on the wall; with "Go back" or Escape, nothing changes and focus returns to the more-actions button.
- Given a published or archived image, when its more-actions menu opens, then it has no "Discard draft".

## Implementation Notes

- A refused discard closes the dialog and shows its message in the panel's existing error alert, as Archive does. The task said "status line"; the alert is where the panel already puts action errors.
- `media.deleteStoredFiles` is listed as exempt in `src/modules/role-assertions.test.ts` (outside the Code Map). The classification test requires every new module export to be listed.
- `queued` is not tested at module level: other test files run `failInterruptedGenerations` in parallel, which turns queued images into failed. `uploading` and `generating` take the same code path and are tested. The UI test covers `queued` for the menu.
- "More actions: archive, discard draft, revoke licences" exists only so the label is always right; a never-published draft has no licences.
- The unit and e2e suites ran as their own Compose project (`crm-dam-test-312`), so they did not touch the `crm-dam-test` stack another worktree had running.

## Spec Change Log

## Review Triage Log

Review pass 1 (Blind Hunter BH, Edge Case Hunter EC, Verification Gap VG).

| Finding | Verdict | Evidence | Route |
|---|---|---|---|
| BH1 / EC1 / VG other: a discard that gets `NotFound` (already discarded in another tab) leaves the stale panel open with Discard still offered | low | `discard()` refreshes only on `errors.conflict`; the double-discard test proves the second call gets `NotFound`. Direct fix: treat `errors.notFound` as gone and `router.replace(closeHref)` | patch |
| BH4 / EC3: Escape while the discard is pending closes the dialog and moves focus, then the page navigates anyway | low | `discard-dialog.tsx` passes `onClose={onCancel}` unguarded; `revoke-dialog.tsx:65-70` already ignores Escape while pending, so copy that | patch |
| BH6 / VG1: the refused-discard branch in the panel is not exercised by any test | low | No e2e test covers it; archive has one (`library.spec.ts:628`). Test-only addition modelled on it | patch |
| BH5: the panel unit test's negative list leaves out `uploading` | low | `UNFINISHED` has three states and the test lists two; test-only addition. The edit-mode part is covered by the existing e2e test (`library.spec.ts:623-625`: no more-actions menu in edit mode) | patch |
| EC4: a full-page discard may flash Not found before `router.replace` | maybe-false | `revalidatePath` re-renders `/library/<id>`, which calls `notFound()`; whether the router paints that before the replace in the same transition needs a visual check in a browser. If true it is medium | defer |
| VG3 / BH7: the "log, never throw" path for a file-deletion failure is untested | low | Real gap, but it needs a way to make the file store fail, which the test helpers lack; VG filed it as defer | defer |
| VG2: the `page` param in `closeHref` is never checked | low | Real gap; it needs more than one Library page of fixtures. The wiring copies `openHref`'s, which is tested | defer |
| EC2: a `discardNotReady` refusal does not refresh, so the stale panel still offers Discard | low | Same behaviour as archive's `archiveNotReady`; it needs a retry started in another tab during the dialog, and the message tells staff to wait. Fix adds a branch | reject |
| EC5: a row that reaches ready/failed between the delete and the re-read is reported as Conflict | low | Needs generation to finish within milliseconds of the click; the conflict message ("Reload the page and try again") is correct advice | reject |
| BH2: file version ids are read without a row lock, so a file version added between the two statements would be orphaned | low | A file version is inserted only while the image is `uploading`, which the delete excludes, and the menu is shown only for ready/failed images; the fix adds a locking read | reject |
| BH3: a permanent delete leaves no log of who did it | false | No staff action in the app writes an audit log line (archive, publish and revoke do not; `log.info` is used only for system jobs), and the spec asks for none | reject |
| BH8: stored files are deleted one file version at a time | low | A draft has exactly one file version in v1; cosmetic | reject |
| BH9: `closeHref` is built differently on the two pages, so `page=1` could be added | false | `[imageId]/page.tsx` sets `page` only when `search.page` is present, the same as the Library; the e2e test asserts `/library?q=<word>` with no page | reject |
| BH10: "its file" is singular, and the discard-plus-revoke label is for a state that cannot happen | false | v1 has one file version per image; a never-published draft cannot be licensed, so the label is harmless | reject |
| BH11: the spec and sprint status are not in the diff; no README note | false | Planning files are committed with the code by explicit path at wrap-up; the README describes how to run the app, not each staff action | reject |
| EC6: the spec claims every matrix row is tested at module level, but `queued` is skipped | false | The matrix row is "queued or generating"; `generating` covers it on the same code path, and the reason is in Implementation Notes | reject |
| EC7: the Tasks say "status line", the code uses the panel's error alert | low | The fix is to edit this build's spec; Implementation Notes already record it | reject |

## Design Notes

The order is DB first, then files, as the architecture says ("only FR-20 deletes an image, after which media deletes its files"). If file deletion fails, orphan files are left, which is harmless. The other order could leave a row with no file. Collect the file version ids inside the same transaction as the delete, before the cascade removes them.

## Verification

**Commands:**
- `npm test` -- expected: all pass, including the new tests
- `npm run lint && npm run typecheck` -- expected: clean
- `npm run test:e2e -- library` -- expected: pass (stop the running `crm-dam` app first; it shares the Compose project)
