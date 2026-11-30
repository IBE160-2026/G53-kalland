# Session 2026-11-30: 5-2-client-copy-no-location

- **Story/task:** Story 5.2 (Contacts download client copies with no location data)
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (17:56–18:30)
- **Transcript:** [transcripts/2026-11-30-fd0b1b71.md](../transcripts/2026-11-30-fd0b1b71.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/951-2026-11-30-18-34-09-5-2-client-copy-no-location.md](../../../.logs/marthekalland3/951-2026-11-30-18-34-09-5-2-client-copy-no-location.md)
- **Branch and PR:** `story/5.2-client-copy-no-location`, #91 (open)
- **Commits:**
  - `ae838fb` feat(download): client copy with no location data [S-5.2]
  - `89ec63f` docs(story): story 5.2 spec, review triage, deferred work and sprint status [S-5.2]
  - `1744410` Logg: 5-2-client-copy-no-location

Story 5.2 was built with `bmad-build` in its own worktree. The user chose 5.2 and allowed subagents for the whole run. Claude checked for parallel 5.2 work first (the 5.1 session's lesson). Subagents did the code investigation, the implementation and the review. The review used three reviewers: a blind hunter, an edge-case hunter and a verification-gap reviewer. Claude read the diff itself and ran the full test suite twice in a separate Compose project: once after the implementation and once after the review patches.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Build 5.2 next, in its own worktree, after checking for parallel work | Accepted | No 5.2 branch or PR existed |
| Seed licences for the three location files so a contact downloads them through the real route | Accepted (D-087) | The SC-6 test needs own images; nothing else depended on them being unowned |
| Keep the spec whole at ~1,800 tokens (guideline 1,600) | Accepted | One goal; the check and the download it guards belong together |
| Download via fetch + save, with an inline error | Accepted | A form POST would show raw JSON on failure |
| Implementer moved the access check from `images` to `downloads` (AD-3 import cycle) | Accepted (D-086) | The spec's Code Map would have created a cycle |
| Review: 25 findings → 7 patched, 17 rejected, 1 deferred | Accepted | Evidence per finding in the spec's Review Triage Log |
| Keep the original file name on client copies | Open for the user | A name like `tromso-harbour-gps.jpg` can reveal a place |

## Bugs found in AI-generated code
- **Login page saved as a file.** After an expired session, `requireContact` redirects to /login. The panel's fetch followed the redirect, got 200 HTML and saved it as a file named "image", with no error. This broke the acceptance criterion "no file is saved". The edge-case hunter found it. Fixed with `redirect: "manual"`, and a 200 that is not an image now counts as a failure. Unit tests were added for both.
- **Garbled copied IIM text.** A "©" or "ø" copied from a Latin-1 IIM original came out garbled once the agency write labelled the block UTF-8. The implementer's own whitelist test caught it before review. Fixed by marking the emptied IIM block UTF-8 before the copy-back.
- **Missing tests:** no client-copy test for a cancelled download (the temp file must be deleted), and no test of the panel's 404 message. Found by the verification-gap reviewer and the blind hunter, and added.
- **Smaller fixes from the review:**
  - The object URL was revoked right after the click; it is now revoked after 60 s.
  - `images/staff-copy.ts` held the client source too, so it is renamed `copy-source.ts`.
  - The e2e leak pattern duplicated the checker's patterns; the checker's patterns are now exported and imported.
- **Checked and rejected:** a PNG text chunk holding coordinates under a neutral key would survive the strip. Claude tested it with ExifTool, and `-all=` removes PNG text chunks.

## Decisions
- [D-086](../decisions.md): Client copies are rebuilt from a whitelist and checked fail-closed; the access check sits in `downloads`.
- [D-087](../decisions.md): The seed's three location files are licensed to Fjordkaffe as free downloads.
