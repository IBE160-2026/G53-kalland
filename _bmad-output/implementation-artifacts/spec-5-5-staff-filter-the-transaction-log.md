---
title: "Story 5.5: Staff filter the transaction log"
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '8996d3cb42b8248707bb9c38c34df901318d53a1'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The staff Licences tab lists every licence on one unfiltered page with no source column, so staff cannot answer billing questions such as "what did this client pay for last month" (FR-41, SC-5, AD-18, UX-DR-42, UX-DR-47).

**Approach:** Add filters for client, a date range and "Paid only" above the table, kept in the URL (`?client=&from=&to=&paid=1&page=`), page the table at 50 per page with a table pager, and add a Source column. Rows still come only from the facts stored with each licence.

## Boundaries & Constraints

**Always:**
- Filters AND together. Client: one client id (select lists all clients by name, inactive ones marked as on the Library). Date range: the licence's `createdAt` as an Europe/Oslo calendar day, both ends inclusive, either end optional. Paid only: `priceMinor > 0`.
- Each filter change applies at once (no Apply button), replaces the URL and goes back to page 1. Paging keeps every filter. Bad URL values are dropped, never an error; a page past the end shows the last page.
- From after To: the date range is not applied and the To field shows "The start date is after the end date, so the date range is not applied. Change one of the dates."
- "Clear filters" (link to `/licences`) shows beside the filters whenever a filter is set. A filtered empty result shows "No licences match these filters." with a Clear filters action; the unfiltered empty state stays as it is.
- Columns in order: Client, Contact, Image, Licence, Price, Source, Date (the Price cell stays the 5th). Source labels: Purchase, Free download, Given by the agency.
- Pager below the table: Designsystemet pagination with "Showing {from}–{to} of {total}"; only when there is more than one page the page links show, the text always shows.
- Staff role asserted in the module; WCAG 2.1 AA; works at 360 px; strings in `messages/en.json`.

**Never:** No licence-type filter (one type in v1), no sort toggle, no summary totals, no revoked columns (5.7), no change to the client `/licence-history` page (its paging stays deferred), no migration or new index, no writes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| SC-5 | one licence by checkout, one by free download, same client | both carry every FR-23 fact, both in the client's history and in this log; Paid only shows only the checkout | N/A |
| Client filter | `?client=<A>` | only A's licences | unknown/invalid id → filter dropped |
| Date range | licence at 23:30 UTC on 31 Jan (= 1 Feb Oslo) | matches `from=to=2025-02-01`, not `to=2025-01-31` | bad date → dropped |
| Inverted range | `from` > `to` | date range ignored, message on To | N/A |
| Paging | 51 matching licences | page 1 has 50, page 2 has 1, "Showing 51–51 of 51"; page links keep filters | `?page=99` → last page |
| Filtered empty | filters match nothing | "No licences match these filters." + Clear filters | N/A |
| Contact | contact calls the module / opens `/licences` | `Forbidden` / existing 403 | role assertion |

</frozen-after-approval>

## Code Map

- `src/modules/licences/log.ts` -- `listLicences(actor, query)` → `{ rows, total, page, pageCount }`; add `source` to `LicenceLogRow`. One `where` from the filters, a `count(*)` with the same `where`, then `limit 50 offset`. Oslo day: `(licences.created_at at time zone 'Europe/Oslo')::date >= from::date`. Keep the join, order (`desc(createdAt), desc(id)`) and `displayTitle`.
- `src/modules/licences/log-filters.ts` (new) -- `LicenceLogFilters`, `parseLicenceLogQuery(params)` and `licenceLogPageParam`, modelled on `src/modules/images/library-filters.ts:31-72` (`one`, `calendarDay`, `.catch`); `paid` is `"1"` or absent. `rangeInverted` flag when both dates set and from > to. Page window like `pageWindow` in `src/modules/images/library.ts:12` with size 50 (do not change the images module). Export from `index.ts`.
- `src/app/(staff)/licences/page.tsx` -- read `searchParams` (`PageProps<"/licences">`), clients from `listClientsForStaff` (sorted with `localeCompare(..., "nb")`, inactive via a label like `library/page.tsx:83`), render filters, table, pager and both empty states (pattern: `library/page.tsx:103-116`).
- `src/app/(staff)/licences/licence-filters.tsx` (new, client) -- form with Designsystemet `Select`, two `Input type="date"`, `Switch` (see `src/app/_components/wall/captions-switch.tsx`), Clear filters link; apply on change with `router.replace` + `useOptimistic`/`useTransition` and the full-year guard, as `library/filters.tsx:27-55`. `role="search"`, `aria-label`. Inverted-range message through `Field` validation text.
- `src/app/(staff)/licences/licences-href.ts` (new) -- `licencesHref(filters, page?)`, like `library/library-href.ts:15`.
- `src/app/_components/table/table-pagination.tsx` (new) -- table pager, built from `WallPagination` (`src/app/_components/wall/wall.tsx:125`, `usePagination`, `NextLink`) plus the "Showing" text; takes `hrefFor(page)`. Do not touch the wall.
- `src/app/globals.css` (near `.licence-table`, line 1325) -- `.licence-filters` row (wrap, gap, stack at ≤ 560 px; switch not stretched), wrap the staff table in `.licence-table-scroll`.
- `messages/en.json` -- `licences`: `source`, `sources.{purchase,free_download,staff_grant}`, `filter.*` (label, client, allClients, inactiveClient, from, to, paidOnly, rangeInverted), `clearFilters`, `noMatch`, `showing`; pager labels may reuse `wall` keys.
- `src/modules/role-assertions.test.ts:88` -- update the `listLicences` call.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/licences/log-filters.ts`, `log.ts`, `index.ts` -- parser, filtered and paged `listLicences`, `source` field.
- [x] `src/modules/licences/log-filters.test.ts` (new), `licences.test.ts` -- parser cases (bad values dropped, inverted range, repeated params); module tests for every matrix row (Oslo midnight boundary by setting `createdAt` on this test's own licences; 51-licence paging with a filter on a fresh client); SC-5 test using `checkOut` + `grantFreeLicence` and `listClientLicences`. Update existing `listLicences` tests and `role-assertions.test.ts`.
- [x] `src/app/_components/table/table-pagination.tsx`, `src/app/(staff)/licences/*`, `globals.css`, `messages/en.json` -- UI.
- [x] `tests/e2e/checkout.spec.ts:132` (headers now include Source), new `tests/e2e/licence-log.spec.ts` -- a fresh client with one paid and one free licence: client filter shows both, Paid only shows one, URL holds the filters and survives reload, Clear filters returns to `/licences`, a filter with no match shows the empty state; `a11y.spec.ts:200` scan the filtered page too.

**Acceptance Criteria:**
- Given staff on Licences, when they pick a client, a date range or Paid only, then the table shows only matching licences, 50 per page, and the filters stay in the URL and across page links.
- Given any row, when it renders, then it shows client, contact (or "None"), title at the time, licence type, price ex VAT with currency (or "Free"), source and date.

## Implementation Notes

- `TablePagination` is a client component (it uses `usePagination`), so a function prop cannot come from the server page. A small client wrapper, `src/app/(staff)/licences/licences-pagination.tsx`, builds `hrefFor` from the filters with `licencesHref`; it also passes the "Showing" text from the `licences` namespace. The page size is passed from the server page so client files import only types from `@/modules/licences`.
- "Unknown client id → filter dropped": the parser drops a malformed id; the page also drops a well-formed id that is not in the client list. `listLicences` itself returns no rows for an unknown client id.
- `hasLicenceLogFilters` and `licenceLogPageWindow` added in `log-filters.ts`; the two new exported functions are classified in `role-assertions.test.ts` as pure.
- Also updated the column comment in `tests/e2e/free-download.spec.ts` (Price is still the 5th cell); a11y scans both a filtered page (Paid only + inverted range) and the filtered empty state.

- **Review patches (pass 1):** the date range compares `created_at` with the Oslo day bounds turned into instants (`>= from::timestamp at time zone 'Europe/Oslo'`, `< (to + 1)…`), so `licences_created_at_idx` stays usable; new render test `src/app/(staff)/licences/licences-pagination.test.ts` (page 2 of 2, 51 rows: "Showing 51–51 of 51", page-1 and Previous links keep `client=…&paid=1`).
- The implementation subagent ran its patch tests in the same Compose project as the orchestrator's running e2e (`crm-dam-test-55`) and removed it, breaking that run; the orchestrator discarded it and re-ran everything as `crm-dam-test-55v`.
- **Final verification (orchestrator):** lint and typecheck clean; Vitest 966/966; Playwright 227/227 (Compose project `crm-dam-test-55v`).

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | VG: multi-page pager ("Showing" range, filter-keeping links) never rendered in a test | medium (VG pre-verified) | Only one-page e2e and `licencesHref` unit test | patch: render test of `LicencesPagination` |
| 2 | BH: date filter casts every row to an Oslo date, so the `created_at` index is unusable | low | `licenceLogCondition` wrapped `created_at`; fix is a direct rewrite of two conditions | patch: compare `created_at` with instant bounds |
| 3 | VG: partial-year guard in the date inputs untested | low (VG pre-verified) | Playwright `fill` sets full dates; hard to drive | defer |
| 4 | VG: "(inactive)" client label untested | low (VG pre-verified) | Same gap on the Library page | defer (with Library) |
| 5 | BH/EC: count and rows run as two statements; a grant between them can skew total | low | Needs a grant in the millisecond window; fix adds a transaction | reject |
| 6 | BH: no tenant scoping | false | Architecture: seeded single tenant, no scoping code in v1 (NFR-9); the old query had none either | reject |
| 7 | BH/VG: filter rule duplicated in `licence-filters.tsx` | low | Client file imports only types from the module barrel (it pulls in the DB); sharing means a deep import across the module boundary (AD-3) | reject |
| 8 | BH: UI rejects years 0001–0999 that the parser accepts | low | Not a real licence date; same guard as the Library | reject |
| 9 | BH: no-match `role="status"` inserted with content; row-count changes not announced | low | Same pattern as the Library, passes the axe scans | defer (both pages) |
| 10 | BH: `TablePagination` reads `wall` strings; duplicates `WallPagination` | low | Spec allows reusing the `wall` keys; one caller | reject |
| 11 | BH: URL keeps dropped values (`page=99`, unknown client) | low | Spec says dropped and last page shown, not redirected | reject |
| 12 | BH: `/licences` hard-coded three times; `"nb"` sort locale | low | Same as the Library page; client names are Norwegian | reject |
| 13 | BH: "without filters" test only asserts `total >= n` | low | Ordering and the 50 limit are proven on known rows in the filtered tests | reject |
| 14 | BH: no spec or sprint status in the diff | false | Both are on the branch; the reviewed diff excludes `_bmad-output` | reject |
| 15 | BH: exemption list misses the new constants and schema | false | The check classifies only exported functions (`role-assertions.test.ts:267`) | reject |
| 16 | EC: clearing one segment of a date drops the filter and blanks the input | maybe-false | Same controlled-input pattern as the Library; would need a manual browser check; at most low | reject |
| 17 | EC: held-back partial year leaves input and table out of step; silent revert if `router.replace` fails | low | Transient while typing; Next navigation errors go to the error boundary | reject |
| 18 | EC: `?page=0x10` / `1e2` read as numbers | low | Still clamped to a real page; harmless | reject |
| 19 | EC: two clients with the same name are indistinguishable in the select | low | Same as the Library client filter | reject |
| 20 | EC: client and contact names are live joins, not stored facts | low | Same verdict as 5.4 #8: the licence stores the ids (FR-23); the log already joined them | reject |
| 21 | EC: inverted range shows unfiltered rows | false | The frozen intent requires exactly this, with the message on To | reject |

## Design Notes

**Inline filters, not the sidebar.** The prototype (`mockups/prototype/screens/admin.js:792-860`) puts the Licences filters in a row above the table; the Library's sidebar belongs to the wall layout.

**Date of the licence, in Oslo.** Staff think in local days; a UTC cast would move licences granted after 23:00 to the wrong day.

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: clean
- `npm test` -- expected: all pass, including the new parser and `listLicences` cases
- `npm run test:e2e` -- expected: all pass, including `licence-log.spec.ts`, checkout and a11y
