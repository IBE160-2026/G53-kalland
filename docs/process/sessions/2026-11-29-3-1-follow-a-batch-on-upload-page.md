# Session 2026-11-29: 3-1-follow-a-batch-on-upload-page

- **Story/task:** Story 3.1: Staff follow a batch on the Upload page (FR-8, FR-19a)
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (17:44–18:27)
- **Transcript:** [transcripts/2026-11-29-3fa51d63.md](../transcripts/2026-11-29-3fa51d63.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/965-2026-11-29-18-28-28-3-1-follow-a-batch-on-upload-page.md](../../../.logs/marthekalland3/965-2026-11-29-18-28-28-3-1-follow-a-batch-on-upload-page.md)
- **Branch and PR:** `story/3.1-follow-a-batch-on-upload-page`, #74 (open)
- **Commits:**
  - `858ac1d` feat(upload): batch workspace with sidebar, progress, layout upload queue and publish [S-3.1]
  - `7c6bd8d` docs(story): story 3.1 spec, epic 3 context, review triage, deferred work and sprint status [S-3.1]
  - `fb1121b` Logg: 3-1-follow-a-batch-on-upload-page

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Ask which story to build next (3.1 recommended, 2.5 bonus or something else) | Adjusted: the user pointed to the build order | `epics.md` § Dependencies and build order puts the spine of Epics 2–5 next, so 3.1 follows 2.4 |
| Batch name until Story 3.7: derived "Batch from 29 Nov, 10:31" (A), a nullable `name` column now (B), or the first file name (C) | Accepted: A (user's choice) | No migration; 3.7 keeps it as the fallback |
| Keep the ~1,800-token spec whole instead of splitting off the queue provider | Accepted (user's choice) | Splitting would break AC 3 |
| Only the batch owner adds files; other staff open the batch without the drop bar | Accepted (spec approval) | Keeps Story 1.4's owner rule; the AC only asks that any batch can be opened |
| Step 3 found the "Publish not ready" matrix row untested; move the panel's decision into a pure, tested `publishAction` | Accepted | The test stack runs the mock with no delay, and Vitest has no DOM |
| Logging out during an upload: revert and replan with a browser confirm or a Designsystemet dialog, or defer | Adjusted: deferred (user's choice) | Log out is a Server Action, so `beforeunload` never fires; recorded in `deferred-work.md` |
| 29 review findings | Adjusted: 8 fixed, 4 deferred, 17 rejected | Fixed: the screen-reader announced every percentage step; "64 % uploaded" → "64% uploaded"; rows showed "100 %" while generating; "what is left" counted files that were never stored; a third "has alt text" definition; two weak e2e tests; one misplaced test. Every finding is in the spec's triage table. |
| Require a non-zero percentage in the e2e test | Adjusted: asserts Uploading and a percentage, before and after Library → back | Chromium sends no upload progress while Playwright holds the route |
| The build workflow's final step makes a local commit | Rejected | CLAUDE.md: commit only when the user asks (`/wrap-up`) |

## Bugs found in AI-generated code
- **Untested matrix row.** The implementing subagent left the "Publish not ready" matrix row (disabled button with its reason) without a test.
  - Found: my matrix audit in step 3.
  - Fixed: the decision moved into `publishAction` with unit tests.
- **Screen-reader noise.** The file list is an `aria-live` region, and the per-file percentage inside it made screen readers announce every percentage step.
  - Found: Blind Hunter review.
  - Fixed: the percentage meta line is `aria-hidden` while it shows a percentage.
- **"100 %" during generation.** A row showed "100 % uploaded" with the Uploading tag while the server generated metadata.
  - Found: Edge Case Hunter review.
  - Fixed: `upload.onload` moves the row to Generating.
- **Wrong "need you" count.** `whatIsLeft` counted files that were never stored as "need you".
  - Found: Blind Hunter and Verification Gap reviews.
  - Fixed: the term was removed, and a test was added.
- **Weak e2e checks.** The percentage regex matched "0 %", and no test checked a running upload after the URL changed or after Library → back.
  - Found: Verification Gap review.
  - Fixed: the test now checks both states before releasing the upload. A non-zero percentage can't be checked.
- **Logout drops the queue.** Logging out during an upload drops the queue without asking.
  - Found: Blind Hunter review.
  - Not fixed: deferred by the user.

## Decisions
- [D-074](../decisions.md#d-074-upload-batch-workspace-derived-batch-names-any-staff-opens-any-batch-the-upload-queue-in-the-staff-layout)
