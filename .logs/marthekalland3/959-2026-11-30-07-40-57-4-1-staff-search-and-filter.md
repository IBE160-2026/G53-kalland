# 4-1-staff-search-and-filter

## 2026-11-30 kl. 07:40 — marthekalland3

### Task
`/bmad-build` with no active spec. The user chose Story 4.1, "Staff search and filter the library", so staff can find one image among thousands with the header search and the Library's Filters sidebar. The user allowed subagents for the whole workflow run.

### Plan
- Worktree `../g53-kalland-4.1-staff-search-and-filter` on `story/4.1-staff-search-and-filter` (`start.sh`). Work continued in the same session, using absolute paths.
- A subagent compiled `epic-4-context.md`, and another investigated the code.
- Spec: [spec-4-1-staff-search-and-filter-the-library.md](../../_bmad-output/implementation-artifacts/spec-4-1-staff-search-and-filter-the-library.md), about 3,000 tokens. The user kept it whole and answered two questions:
  - The Processing filter uses chips with no counts.
  - A new header search keeps the active filters.
- A subagent implemented the spec. Claude checked the diff and reran the suites. Three review layers ran (Blind Hunter, Edge Case Hunter, Verification Gap), and the subagent applied 10 patches.

### Result
- **Commits:** `8708f70` feat(library): staff search and filter the Library [S-4.1] and `ac842c5` docs(story): spec, epic 4 context, triage, deferred work, sprint status [S-4.1]. PR #83 is open.
- **Search:** `buildSearchCondition(terms, fields)` in `src/modules/images/search.ts` uses ILIKE substring matching. Every term must match, over title, description, keywords and place name. Filters are parsed and turned into SQL in `library-filters.ts`, and `listLibrary(actor, { page, q, filters })` uses one condition for the count and the page.
- **UI:**
  - `filters.tsx`: the sidebar, with chips, a client select and a date range.
  - `library-href.ts`: every link keeps the search and filters.
  - Removable chips, the no-match state with "Clear filters", and the header search prefilled and carrying the filters.
- **Scale script:** `scripts/generate-scale-data.ts` (`npm run scale`): 500 images and 10 clients in `crm_dam_scale`. The worst search took 19 ms, so ILIKE stays (D-079).
- **Review:** 21 findings: 10 fixed, 1 deferred, 10 rejected. The log is in the spec. The fixes:
  - unsaved edits were lost on a filter change
  - a NUL byte in `q` gave a 500
  - the S4 Visibility filter disagreed with the tile
  - the date inputs reloaded on partial years
  - the chip showed the raw `q`
  - results had no live region
- **Claude's own fix:** `LIBRARY_FILTER_PARAMS` moved to the shell's `nav.ts`. In the images module it put drizzle in the browser bundle, and a deep import broke `role-assertions.test.ts`.
- **Tests:** in Docker, tsc and lint are clean. 790 Vitest tests and 174 Playwright tests pass.
- **Open items closed:** the wall pagination with more than 48 images is now covered by e2e, closing the 1.8 item.

### Open items
- Check story 4.1 by hand with `docker compose up` as Ida: search "drone city winter", tick filters, remove chips, page 2, then edit in the panel and tick a filter (the Unsaved dialog).
- The unfiltered empty Library branch is still untested; 4.1 covered only the no-match half (deferred-work.md).
- Review the additions Claude made beyond the spec: the "Search: …" chip, chips above the no-match state, and the search box prefilled on Find images.
