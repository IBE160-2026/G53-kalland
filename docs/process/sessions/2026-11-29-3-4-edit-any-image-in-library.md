# Session 2026-11-29: Story 3.4 – staff edit any image in the Library

- **Story/task:** S-3.4 (Epic 3)
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (19:53–20:34)
- **Transcript:** [transcripts/2026-11-29-db7b84fb.md](../transcripts/2026-11-29-db7b84fb.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/962-2026-11-29-20-35-26-3-4-edit-any-image-in-library.md](../../../.logs/marthekalland3/962-2026-11-29-20-35-26-3-4-edit-any-image-in-library.md)
- **Branch and PR:** `story/3.4-edit-any-image-in-library`, #77 (open)
- **Commits:**
  - `73043bb` feat(library): edit any image's metadata with explicit Save changes [S-3.4]
  - `95ce1c4` docs(story): story 3.4 spec, review triage, deferred work and sprint status [S-3.4]

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Keep the ~2,300-token spec whole instead of splitting off the view sections | Accepted (user chose "keep") | One PR for the whole story, as with 3.3 |
| `saveImageEdits` always sends the full access settings (first implementation) | Adjusted | Review found that a retry after a stale save overwrote another tab's visibility and price; access is now sent only when it changed |
| Save changes with no changes still writes | Adjusted | It bumped `version` and caused needless conflicts in other tabs; it now leaves edit mode without a write |
| `latestSuccessfulRun(imageId)` exempt from the role tests | Adjusted | It takes the Actor, calls `assertStaff` and is listed as staff-only, so the Story 2.4 guarantee holds |
| Hidden client chips count as a changed field | Adjusted | They now count only while Visibility is Restricted |
| Guard browser back/forward too (reviewer) | Rejected (low) | Not in the story; a `popstate` guard is more than a direct fix |
| Move "Changed" out of the input's accessible name (reviewer) | Rejected (low) | axe passes and the name stays clear; restructuring the labels is more than a direct fix |
| Split the README's one-line overview (reviewer) | Deferred | Older than this story; logged in `deferred-work.md` |

The user made no corrections of their own in this session. The choices above were Claude's and the reviewers'; the user approved the spec and the wrap-up proposal.

## Bugs found in AI-generated code
- **A retry after a stale save undid another tab's access change.** Found in review (Blind Hunter and Edge Case Hunter). `save()` always sent the full access settings. Fixed by making `access` optional and sending it only when changed; covered by a module test, an action test and the stale-tab e2e test (the other tab now also sets Public).
- **Save changes with nothing changed bumped `version`.** Found in review. Fixed by leaving edit mode without calling the action.
- **The change count included hidden client chips.** Found in review. Fixed in `changesOf`.
- **`latestSuccessfulRun` had no staff guard** and was exempted from the role-separation test. Found in review. Fixed with an Actor and `assertStaff`; it is now in `STAFF_ONLY`, with a test that a contact gets Forbidden.
- **Test gaps:** after the implementation, Claude's own audit found no test for a failing Save in the Unsaved-changes dialog and for Camera details with camera data; review found no e2e test of saving Library keywords, a valid position, or a click on the image's own tile. All were added.
- **Claude's own test edits failed twice.** A quoting error in `tests/e2e/png.ts` broke the build (seen in the test run), and the first camera-data fixture wrote the maker as XMP while `embedded.ts` reads only `EXIF:Make` (one failing e2e test). Fixed by writing an `eXIf` chunk, checked with ExifTool.

## Decisions
- [D-077](../decisions.md): Library Save changes is one `saveImageEdits` call; access is sent only when it changed.
- Follows D-033 (two save models) and D-016 (worktree per code session).
