# Session 2026-11-29: Story 3.2 – problem files are explained

- **Story/task:** S-3.2 (Problem files are explained: identical files and AI failures)
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (18:37–19:00)
- **Transcript:** [transcripts/2026-11-29-dc284e4d.md](../transcripts/2026-11-29-dc284e4d.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/964-2026-11-29-19-01-59-3-2-problem-files-explained.md](../../../.logs/marthekalland3/964-2026-11-29-19-01-59-3-2-problem-files-explained.md)
- **Branch and PR:** `story/3.2-problem-files-explained`, #75 (open)
- **Commits:**
  - `c60e8a5` feat(upload): explain identical files and AI failures [S-3.2]
  - `6be5092` docs(story): story 3.2 spec, review triage, deferred work and sprint status [S-3.2]
  - `1324f56` Logg: 3-2-problem-files-explained

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Build Story 3.2 next (next in sprint order) | Accepted (user's choice) | 3.2 follows 3.1 in `sprint-status.yaml` |
| Leave "fields can be filled in by hand" to Story 3.3 instead of a minimal editor now | Accepted (user's choice) | Field editing is 3.3; a separate editor would duplicate its autosave and validation |
| Seven plain failure reasons, word for word | Accepted as written (user's choice) | User-visible text, tested word for word |
| Keep the ~1,900-token spec whole | Accepted (user's choice) | The duplicate and failure messages share the row and message code |
| Select a duplicate row with a browser-local `?duplicate=<key>` | Accepted (spec approval) | "Not added" is browser-local (AD-11); keeps one URL-based selection model |
| 22 review findings | Adjusted: 4 fixed, 1 deferred, 17 rejected | Fixed: licence price loaded on every render; paid price on the card untested; row keys could collide after a reload; no axe scan of the new panel. Deferred: a failed twin lookup. Every finding is in the spec's triage table. |
| E2E helper recipe: `makePng({ title })` twice gives the same bytes | Adjusted by the implementing agent | `makePng` uses random pixels; `publishPaidImage` got an optional `buffer` argument |
| The build workflow's final step makes a local commit | Rejected | CLAUDE.md: commit only when the user asks (`/wrap-up`) |

## Bugs found in AI-generated code
- **Stale `?duplicate=` key after a reload** (Edge Case Hunter review). Queue row keys restarted at `file-0` on every mount, so a stale URL key could open the panel for a newer duplicate. Fixed with a per-mount key prefix.
- **Extra database query on every Upload render** (Blind Hunter review). The licence type was loaded on every refresh, not only when a panel needed the price. Fixed by loading it only when an image or a duplicate is selected.
- **Wrong recipe in my own fix instruction.** I told the implementing agent to upload `makePng({ title })` again to make a duplicate. The agent found that `makePng` uses random pixels, so it passed the same bytes to the helper instead. The test would otherwise have tested nothing.
- **Comment broken mid-sentence** in `uploads.ts` after the implementation. I found it while reading the diff and fixed it.

## Decisions
- [D-075](../decisions.md): Story 3.2 scope and wording. Failed drafts are hand-filled in 3.3, the plain failure reasons, duplicate selection as a browser-local key.
