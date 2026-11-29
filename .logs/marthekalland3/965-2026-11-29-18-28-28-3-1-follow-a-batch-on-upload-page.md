# 3.1 Follow a batch on the Upload page

## 2026-11-29 kl. 18:28 — marthekalland3

### Oppgave
The user ran `/bmad-build` without naming a target. The user then pointed to the build order instead of choosing from the suggested options. The order in `epics.md` § Dependencies and build order puts the Epic 3 spine next after 2.4, so the next story was 3.1: Upload as a batch workspace (FR-8, FR-19a, UX-DR-26/28/30/31/33).

### Plan
- Made the worktree `story/3.1-follow-a-batch-on-upload-page` with `start.sh`; a subagent compiled `epic-3-context.md`.
- `/bmad-build`: spec [spec-3-1-staff-follow-a-batch-on-the-upload-page.md](../../_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md).
  - The user chose option A for the batch name: derived "Batch from 29 Nov, 10:31" until Story 3.7, with no migration.
  - The user kept the ~1,800-token spec whole.
- Implemented by a fresh subagent from the spec. My matrix audit found the "Publish not ready" row untested, so I moved that decision into the pure function `publishAction` and tested it there.
- Reviewed by three parallel reviewers: blind, edge case and verification gap. The triage is in the spec.

### Resultat
- Upload is now a batch workspace:
  - **Sidebar:** New batch, To do in this batch, Your batches and Other staff.
  - **Batch view:** a title named from the start time in Oslo time, the drop zone or drop bar (owner only), a progress legend and meter, and file rows with every status tag.
  - **Counting:** one pure function (`src/app/(staff)/upload/batch-progress.ts`) counts the to-do list, the legend and the batch list.
- `images.listBatches` is new; `listBatchUploads` now opens any staff user's batch. Only the owner adds files.
- `UploadQueueProvider` lives in the staff layout:
  - uploads use XHR, with a percentage per row;
  - a row shows Generating once its last byte is sent;
  - closing the tab mid-upload asks first;
  - the percentage is not announced to screen readers.
- Selecting a stored row opens the Upload Details panel. "Publish this image" (`publishUploadAction`) uses the Library's dialog and S4 warning.
- Review: 29 findings; 8 fixed, 4 deferred, 17 rejected.
  - The user chose to defer the logout prompt during uploads instead of reverting and replanning. Log out is a Server Action, so `beforeunload` never fires.
  - The e2e test can't require a non-zero percentage: Chromium sends no upload progress while Playwright holds the route.
- Verified in Docker on a clean test stack:
  - lint and typecheck are clean;
  - Vitest 608/608 (46 files);
  - Playwright 142/142.
- Commits:
  - `858ac1d` feat(upload): batch workspace with sidebar, progress, layout upload queue and publish [S-3.1]
  - `7c6bd8d` docs(story): story 3.1 spec, epic 3 context, review triage, deferred work and sprint status [S-3.1]
- PR #74 (open). Decision D-074.

### Åpne punkter
- Check story 3.1 by hand with `docker compose up`:
  - upload a batch as Ida and watch the percentage;
  - go to Library mid-upload and come back;
  - open Ida's batch as Per and publish a file from it.
- Logging out during an upload drops the queue without asking (deferred-work.md; Story 3.11 or a shell change).
- An upload PUT has no timeout, and a second tab shows an own running upload as "connection lost" (deferred-work.md, both pre-existing).
- No browser test checks that the disabled Publish button shows its "still being processed" reason (deferred-work.md).
