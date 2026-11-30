# 4-2-archive-restore-and-access

## 2026-11-30 kl. 08:27 — marthekalland3

### Task
`/bmad-build` with no active spec. The user chose Story 4.2, "Staff archive and restore images, and change access after publishing". Staff archive instead of delete, restore later, and see that changing visibility or price on a licensed image leaves sold licences unaffected. The user allowed subagents for the whole workflow run.

### Plan
- Worktree `../g53-kalland-4.2-archive-restore-and-access` on `story/4.2-archive-restore-and-access` (`start.sh`). Work continued in this session with absolute paths, as the user chose.
- The cached `epic-4-context.md` was valid. The 4.1 spec served as continuity.
- Spec: [spec-4-2-staff-archive-and-restore-images-and-change-access-after-publishing.md](../../_bmad-output/implementation-artifacts/spec-4-2-staff-archive-and-restore-images-and-change-access-after-publishing.md), about 1,900 tokens, with no open questions. The user kept it whole and approved it.
- A subagent implemented the spec. Claude checked the diff and the I/O matrix and reran the suites. Three review layers ran, and the same subagent applied 4 patches.

### Result
- **Commits:** `ee81602` feat(library): staff archive and restore images, and the licence consequence line [S-4.2] and `40436f0` docs(story): spec, review triage, deferred work, sprint status [S-4.2]. PR #84 is open.
- **Module:**
  - `archiveImage` (`src/modules/images/publish.ts`) now also archives drafts whose processing is ready or failed. Other drafts get `errors.archiveNotReady`.
  - New `restoreImage` returns an image to published if `publishedAt` is set, else to draft.
  - New `activeLicenceCount` in `src/modules/licences/count.ts`.
- **UI:**
  - The Details panel has a "More actions" menu in view mode with Archive or Restore, and no confirm dialog. The status line says "Image archived" or "Image restored", and focus returns to the menu.
  - In edit mode, the consequence line shows under the changed Visibility/clients or Price group when the image has active licences.
- **Claude's own fixes during verification:**
  - A render test for n = 2 licences (the I/O matrix row was only covered with n = 1).
  - The new `archive-access.test.ts` was flaky in 1 of 4 runs, because offset paging skipped rows while other tests archived images. It now reads the list three times.
- **Review:** 17 findings: 4 fixed, 1 deferred, 12 rejected. The log is in the spec. The fixes:
  - consequence line when only the client list changes
  - Edit disabled while an action runs
  - `archiveNotReady` only for unfinished drafts
  - e2e test for the stale-panel conflict
- **e2e incident:** three e2e runs after the patches failed at the first login. An unchanged `main` checkout passed 174/174. After `docker compose -p crm-dam-test --profile test down` and a rebuild, this branch passed 177/177 twice. Probable cause: the shared `crm-dam-app:local` image across worktrees (not verified).
- **Tests:** tsc and lint are clean. 813 Vitest tests and 177 Playwright tests pass.

### Open items
- Check story 4.2 by hand with `docker compose up` as Ida: archive and restore from the menu, the Archived status filter, and the consequence lines on a licensed image in edit mode.
- On the Upload page, a draft archived without ever being published counts as "Published" in its batch (`batch-progress.ts` maps `archived` → `published`). The user has not decided yet.
- The Library panel closes when archive, restore or an edit leaves the image outside the active filters (deferred-work.md).
- e2e runs can fail at the first login when a stale `crm-dam-app:local` image is used; `down` plus `--build` fixed it. Watch for it, and consider a per-worktree image tag.
