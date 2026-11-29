# 3-4-edit-any-image-in-library

## 2026-11-29 kl. 20:35 — marthekalland3

### Oppgave
Build Story 3.4 with `/bmad-build`: staff edit any image's metadata in the Library with an explicit Edit → Save changes (no autosave), with changed-field markers and an Unsaved-changes dialog, and the panel shows the place, camera details and how the metadata was made (FR-17 library part, D-033).

### Plan
- `/bmad-build` with no argument found no active spec. The user chose 3.4, and the worktree `story/3.4-edit-any-image-in-library` was created from this session (D-016).
- Spec: `_bmad-output/implementation-artifacts/spec-3-4-staff-edit-any-image-in-the-library.md`. User decision: the ~2,300-token spec kept whole.
- A subagent implemented the spec. Then: matrix audit (two missing e2e checks added), three parallel reviewers, triage, and patches by the same subagent.

### Resultat
- `73043bb` feat(library): edit any image's metadata with explicit Save changes [S-3.4]
  - `images.saveImageEdits` (one transaction on `version`, metadata as `staff` patches, access only when changed) and the internal `applyAccess` in `publish.ts`
  - `ai.latestSuccessfulRun(actor, imageId)` for "How the metadata was made"
  - `saveImageEditsAction` replaces `saveAccessAction`
  - `details-panel.tsx`, new `metadata-fields.tsx` and `unsaved-dialog.tsx`; markers in `access-controls.tsx`; a flat `KeywordChips` variant; `CameraData` reused
  - `tests/e2e/png.ts` can write an EXIF Make (`eXIf` chunk) for the camera-details test
- `95ce1c4` docs(story): spec, review triage, deferred work, sprint status (3.4 → review)
- Verified: Vitest 684/684 (47 files) and Playwright 164/164 on a clean stack; lint and typecheck clean.
- Review: 22 triage rows → 8 patched (sent as 6 fixes), 1 deferred, 13 rejected (table in the spec).
- PR #77 open (not merged).

### Åpne punkter
- Check story 3.4 by hand with `docker compose up`:
  - edit a published image's title, alt text, keywords and position in the Library, save, and see it as Jonas
  - leave with changes via another tile and the Upload tab (Save / Discard / Keep editing), then reload with changes
- Browser back/forward drops unsaved Library edits without asking (rejected as low in review).
- The README overview is one ever-growing line; split it per story (deferred-work.md).
