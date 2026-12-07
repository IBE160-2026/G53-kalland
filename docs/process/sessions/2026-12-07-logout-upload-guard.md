# Session 2026-12-07: Log out asks first while files upload (D-128)

- **Story/task:** Story 3.1 AC 3, D-128 (epic-3 retro S3)
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (21:45–22:32)
- **Transcript:** [transcripts/2026-12-07-d62a72c9.md](../transcripts/2026-12-07-d62a72c9.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/922-2026-12-07-22-40-25-logout-upload-guard.md](../../../.logs/marthekalland3/922-2026-12-07-22-40-25-logout-upload-guard.md)
- **Branch and PR:** `fix/logout-upload-guard`, #166 (open)
- **Commits:**
  - `9d46ee9` fix(upload): Log out asks first while files upload [S-3.1]
  - `85ea4e9` docs(spec): D-128 spec and two deferred test gaps [S-3.1]
  - `25d088b` Logg: logout-upload-guard

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| An app dialog in the Unsaved-changes style instead of the browser's `confirm()` | Accepted | It matches the app's other confirm dialogs, works with keyboard and screen readers, and its text lives in en.json |
| "Stay on this page" as the primary button, "Log out anyway" as secondary | Accepted | Stay is the safe choice |
| Pass 1: a dialog only, with the upload queue unchanged (the spec said "no change to the queue") | Adjusted | Review showed the file being sent was still stored and the waiting files were still sent after logout, while the dialog said "not added". Marthe chose Claude's recommendation to cancel the uploads on "Log out anyway" |
| Close the dialog as Stay when the count reaches 0 | Accepted | The dialog had shown "0 files have not finished…" |
| Review pass 2 fixes: `aria-describedby`, the last non-zero count, an e2e step with a generating file | Accepted | The text was not announced to screen readers, "0" flashed as the dialog closed, and the edge-case table had an untested row |
| Reviewer suggestions: a pending state on "Log out anyway", a separate leave-guard context instead of importing from `(staff)`, re-render optimisation, an axe scan of the dialog, recovery if logout fails | Rejected | Low severity or unlikely, and each fix adds code. Reasons are in the spec's triage log |

Marthe did not reject or correct any of Claude's suggestions in this session; at each choice she picked the recommended option.

## Bugs found in AI-generated code
- **"Log out anyway" did not do what the dialog said** (pass 1). The file being sent was still stored, and the waiting files were sent and refused after logout. Found by the Blind Hunter and Edge Case Hunter reviews. Fixed with `cancelUploads()` after Marthe's decision; the e2e test now logs in again on the same page and checks that no file request follows and both files show "Not added". A version that only aborts the current file fails the test.
- **"0 files have not finished uploading"** when the uploads ended while the dialog was open (pass 1, all three reviewers), then a brief "0" flash while it closed (pass 2, Edge Case Hunter). Fixed: the dialog closes as Stay, and its text keeps the last non-zero count.
- **The dialog's warning was not announced to screen readers** (pass 2, Blind Hunter): focus went to Stay and the dialog had no description. Fixed with `aria-describedby`; the e2e test checks the accessible description.
- **Untested matrix row** (pass 2): Log out while a file is sent and still generating. Added as an e2e step.

## Decisions
- [D-128](../decisions.md#d-128-log-out-asks-first-while-files-upload-story-31-gap) (implemented)
- [D-132](../decisions.md) (new): the app dialog, and "Log out anyway" cancels the uploads
