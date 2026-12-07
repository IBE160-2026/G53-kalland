# Session 2026-12-07: Location check chromaticity (#78)

- **Story/task:** issue #78 (pre-existing since Story 1.4); hand run for Story 3.5
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (18:49–19:06)
- **Transcript:** [transcripts/2026-12-07-cb11336a.md](../transcripts/2026-12-07-cb11336a.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/925-2026-12-07-19-07-30-location-check-chromaticity.md](../../../.logs/marthekalland3/925-2026-12-07-19-07-30-location-check-chromaticity.md)
- **Branch and PR:** `fix/78-icc-chromaticity`, #160 (open)
- **Commits:**
  - `7129a0d` fix(media): match the location checklist on whole words of tag names [S-1.4]
  - `384e127` docs(research): prompt v3 results for pilot images 11 and 12 [S-3.5]
  - `6995d8c` Logg: location-check-chromaticity

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Whole-word matching of the checklist, as issue #78 proposed | Accepted | Removes the substring false positives and keeps the same checklist words |
| First matcher kept capital runs whole | Adjusted | The review subagent found that `GPSDOP` and `GPSHPositioningError` no longer matched; `gps` now also matches as a word prefix, with tests |
| Reviewer: test the client-copy path and the preview too | Accepted | Client copies keep `ICC_Profile`, so they hit the same bug |
| Reviewer: an extra upload-level test in `uploads.test.ts` | Rejected | Staging only calls `findLocationTags` on the two derived files, and both are now tested |
| Reviewer: update `docs/pre-freeze-review.md` | Rejected | It is a dated review snapshot |
| Reviewer: a guard in the test helper against a P3 profile that already has `chrm` | Rejected | The test asserts the `chrm` tags are present either way |
| `bmad-build`'s final step: commit the change | Rejected (by Claude) | CLAUDE.md: no commits until the user asks; committed through `/wrap-up` after Marthe's ok |

Marthe rejected or corrected nothing in this session. She asked Claude to do the hand run of pilot images 11 and 12, shared the image folder with `/add-dir` when the browser upload was refused, and approved the wrap-up proposal unchanged.

## Bugs found in AI-generated code
- **`GPSDOP` and `GPSHPositioningError` no longer matched the checklist.** Claude's first word splitter kept a run of capitals as one word ("gpsdop"). Found by the Blind Hunter review subagent; fixed with the `gps` prefix rule and covered by the positive test list.
- **Dev stack rebuilt without migrations (process, not code).** For the hand run Claude rebuilt only the app container (`docker compose up --no-deps app`), which skipped the `migrate` service; the dev database was 5 migrations behind, so the first login failed (`relation "login_attempts" does not exist` in the app log). Fixed by running `docker compose run --rm migrate` and restarting the app.

## Decisions
- [D-123](../decisions.md#d-123-the-location-checklist-matches-whole-words-of-tag-names): the location checklist matches whole words of tag names
