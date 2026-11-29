# 3-3-review-drafts-with-autosave

## 2026-11-29 kl. 19:46 — marthekalland3

### Oppgave
Build Story 3.3 with `/bmad-build`: staff check and correct a ready or failed draft right in the Upload Details panel. Each field saves as they type, and refused values get an inline message (FR-17 upload part, FR-16a, D-033).

### Plan
- `/bmad-build` with no argument found no active spec. The user chose 3.3, and the worktree `story/3.3-review-drafts-with-autosave` was created from this session (D-016).
- Spec: `_bmad-output/implementation-artifacts/spec-3-3-staff-review-drafts-with-autosave.md`. User decisions: one nullable `place_name` column now (migration 0010), and the ~2,100-token spec kept whole.
- A subagent implemented the spec. Then: matrix audit (two missing UI tests added), three parallel reviewers, triage, and patches by the same subagent.

### Resultat
- `3d988d3` feat(upload): check and correct drafts with autosave [S-3.3]
  - `images.updateDraftField` (one field, conditional on `version`, source `staff`), `validateDraftField`, `getDraftFields` in `src/modules/images/edit.ts`
  - `updateDraftFieldAction`
  - `draft-editor.tsx` and `keyword-chips.tsx`; Next image; the accordion at ≤ 1240 px
  - migration `0010_place-name`
  - the mock AI `slow` file-name hook (test-only)
- `5311266` docs(story): spec, review triage, deferred work, sprint status (3.3 → review)
- Verified: Vitest 664/664 (47 files) and Playwright 157/157 on a clean stack; lint and typecheck clean.
- Review: 22 findings → 10 fixes (12 findings), 1 deferred, 9 rejected (table in the spec).
- PR #76 open (not merged). Closes the open item "Story 3.3 spec must include filling in a failed draft's fields by hand".

### Åpne punkter
- Check story 3.3 by hand with `docker compose up`:
  - edit fields of a ready and a `fail-*.png` draft
  - try alt text over 250 characters, a date like 2026-02-30 and latitude 91
  - add and remove keywords, use Next image
  - narrow the window to ≤ 1240 px
- Client pages get all messages, staff strings included. Because of that, the client-access test checks latitude/longitude only as data keys (deferred-work.md).
- A save that fails while the panel closes is not shown, and no leave-page warning covers saves still pending (rejected as low in review).
