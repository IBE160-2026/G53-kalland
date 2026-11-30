# Session 2026-11-30: story-4.1

- **Story/task:** Story 4.1, "Staff search and filter the library"
- **Prompts:** [prompts/2026-11-30.md](../prompts/2026-11-30.md) (06:50–07:39)
- **Transcript:** [transcripts/2026-11-30-a5d1894b.md](../transcripts/2026-11-30-a5d1894b.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/959-2026-11-30-07-40-57-4-1-staff-search-and-filter.md](../../../.logs/marthekalland3/959-2026-11-30-07-40-57-4-1-staff-search-and-filter.md)
- **Branch and PR:** `story/4.1-staff-search-and-filter`, #83 (open)
- **Commits:**
  - `8708f70` feat(library): staff search and filter the Library [S-4.1]
  - `ac842c5` docs(story): story 4.1 spec, epic 4 context, review triage, deferred work and sprint status [S-4.1]
  - `381528a` Logg: 4-1-staff-search-and-filter

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Story 4.1 as the next story, since the rest of Epic 3 is planned or bonus work | Accepted | It is the next core (spine) story |
| Keep the full spec although it was ~3,000 tokens, over the 1,600 guideline | Accepted | One story and one goal; most of the length is the Code Map |
| Processing filter as checkbox chips with no counts (the mockup shows counts) | Accepted | Same pattern as the other filters, and no extra query |
| A new header search keeps the active filters | Accepted | The search narrows the current view; Clear filters resets everything |
| ILIKE substring search, with full-text only if the scale check missed 1 s | Accepted after measuring | 19 ms worst case at 500 images (D-079) |
| Additions beyond the spec: a "Search: …" chip, chips above the no-match state, the search box prefilled on Find images too | Kept by Claude; not yet reviewed by the user | Small, and they let staff undo one search or filter |
| 21 review findings from three reviewers | 10 fixed, 1 deferred, 10 rejected with reasons | Each finding was checked against the code; the verdicts are in the spec's triage log |
| The implementing subagent moved the filter-param list into the images module | Adjusted by Claude: moved to the shell's `nav.ts` | In the module it pulled drizzle into the browser bundle; a direct deep import broke the module-boundary test |
| The workflow's own local commit step | Skipped | CLAUDE.md: commit only through `/wrap-up` after the user's ok |

## Bugs found in AI-generated code
- Ticking a filter while editing in the Details panel threw away unsaved edits without the dialog. The panel's guard only saw link clicks, and the sidebar uses `router.replace`. Found by the Edge Case Hunter, which confirmed the implementing subagent's own risk note. Fixed with a cancellable leave event, plus a new e2e test.
- `?q=%00…` made the Library answer 500, because Postgres rejects a NUL byte. Found by the Edge Case Hunter. `parseTerms` now strips the NUL character, with a unit test.
- The Visibility filter listed a Restricted image with no clients under Restricted, while its tile said "Internal only" (S4). Found by the Edge Case Hunter. The filter condition now follows S4, with a unit test.
- Typing a year digit by digit reloaded the results for each partial year. Found by the Edge Case Hunter and the Blind Hunter. Partial years are now ignored.
- The search chip, box and links used the raw `q`, not the words searched, and `q` had no length limit. Found by the Edge Case Hunter and the Blind Hunter. `q` is now normalised to the parsed terms.
- Filter results were not announced to screen readers (WCAG 4.1.3). Found by the Blind Hunter. The count and the no-match text are now `role="status"`.
- When Claude moved the shared constant out of the images module, the first version imported a module's internal file from `src/app`. Found by `role-assertions.test.ts` in the full run. Moved to the shell's `nav.ts`.
- The tests did not cover a filter change while `page` or `image` was set, or removing the search chip. Found by Verification Gap. e2e steps and `library-href.test.ts` were added.

## Decisions
- [D-079](../decisions.md): Library search uses ILIKE substring matching, measured at 500 images
