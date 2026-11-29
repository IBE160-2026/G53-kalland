# 3-6-files-that-need-you-first

## 2026-11-29 kl. 22:07 — marthekalland3

### Task
Build the next story in the sprint plan, Story 3.6 "Files that need you come first". On the Upload page, files that need the user (failed, missing alt text, not added, still processing) come first. Ready and published files fold into one group row. Each to-do item in the sidebar moves its files to the top.

### Plan
- `/bmad-build`: there was no active spec, and the next backlog story was 3.6. Worktree `../g53-kalland-3.6-files-that-need-you-first` on `story/3.6-files-that-need-you-first`. At the user's request the work continued in the same session (absolute paths) instead of a new session in the worktree.
- Spec: [spec-3-6-files-that-need-you-come-first.md](../../_bmad-output/implementation-artifacts/spec-3-6-files-that-need-you-come-first.md). It is about 2,000 tokens; the user chose to keep it whole, and approved it and continued.
- A subagent implemented it. The edge-case table audit found 4 rows without tests, which were added. Then three review layers ran (Blind Hunter, Edge Case Hunter, Verification Gap), and the patches were applied.

### Result
- New: `src/app/(staff)/upload/file-order.ts` (pure order, frozen order, group) with `file-order.test.ts`, and `upload-view.tsx` (the chosen to-do item, shared by the sidebar and the file list).
- Changed: `upload-workspace.tsx` (list head, frozen order with idle detection, group row with Show/Hide, focus and scrolling after a choice), `batch-sidebar.tsx` (to-do items are `<button aria-pressed>`), `file-row.tsx`, `page.tsx`, `batch-progress.ts`, `messages/en.json`, `globals.css`, `tests/e2e/upload.spec.ts`, `README.md` (test counts).
- Review: 21 findings → 7 patched, 2 deferred (`deferred-work.md`), 12 rejected; every verdict is in the spec's Review Triage Log. Patched: an auto-clear moving rows under a busy user; new rows inserted mid-section; a hidden row that needs the user / "0 published"; the head text when nothing needs the user; the `last_updated` format; plus 3 missing tests.
- Verified: lint and typecheck clean; 739 Vitest and 170 Playwright tests pass in a separate test stack (`crm-dam-test-36v`).
- Commits `d577dde` (feat) and `a57724e` (docs/story), PR #81. Sprint status: `3-6-…: review`. Closes the issues.md item "build … the Epic 3 spine 3.1–3.6".

### Open items
- Check story 3.6 by hand with `docker compose up`: a batch with failed + ready + rejected files; Show/Hide; choose a to-do item and Back; narrow layout (≤ 1240 px, sidebar drawer); Hide while "ready to publish" is chosen.
- No browser test that a row uploaded from this browser keeps its place while the user is busy (`withQueueKeys`) (deferred-work.md).
- Check with a screen reader whether Show on the group announces every row in the `aria-live` list (deferred-work.md).
