---
title: 'Staff see everything about a client on one card'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_revision: 'f22265a9c3b98fb133f59084b91c9a19b1a386b7'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** The staff client page (`/clients/<id>`) shows the client's details and contacts, but not the images the client can see or the licences it holds, so staff answering a client's question must search the Library and the Licences tab separately (Story 2.5, FR-7, SC-12 client card part).

**Approach:** Add two sections to the existing client page: "Visible images" (count plus thumbnails, computed with the access module's one `visibleTo(clientId)` condition) and "Licences" (every licence of the client, newest first, revoked ones marked). Each comes from a new staff-only read function in its owning module.

## Boundaries & Constraints

**Always:**
- Visible images use `visibleTo(clientId)` from `src/modules/access/visibility.ts` unchanged, so the card's count equals `listClientImages(contact, { page: 1 }).total` for any contact of that client.
- New module functions call `assertStaff(actor)` first and are listed in `STAFF_ONLY` in `src/modules/role-assertions.test.ts`.
- The page keeps `requireStaff()` first; a contact requesting `/clients/<id>` gets 403 and no data (already enforced; verify, don't re-implement).
- Licence rows come from the facts stored with the licence (title at the time, price, source, date), exactly like the staff Licences tab; revoked rows show "Revoked" with who, when, why, and "Credit flagged" when set.
- All new UI strings live in `messages/en.json` under `clients`; glossary terms: client, contact, licence.
- Each image links to its staff full page `/library/<imageId>`; thumbnails via `/api/images/<id>/thumbnail` with a never-empty alt (`altFor`).

**Never:**
- No new tables, migrations, or writes; no `activity.record` (read-only story).
- No second copy of the visibility rule (no hand-written SQL or JS re-deriving "visible").
- No change to the client's own pages, the staff Licences tab's behaviour, or contact/detail sections already on the card.
- No pagination UI on the card.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Seeded Fjordkaffe | staff opens Fjordkaffe AS | 2 contacts, "16 images visible", every licence of Fjordkaffe (8 on a fresh seed) | none |
| Many visible images | > 48 visible | count shows the full total; newest 48 thumbnails; a line "Showing the newest 48 of N." | none |
| No visible images | fresh client, library has none visible to it | count 0 and the empty-state sentence | none |
| No licences | client never licensed anything | empty-state sentence in the Licences section | none |
| Revoked licence | a licence of the client revoked | row stays, status Revoked + who/when/why (+ Credit flagged) | none |
| Archived/internal licensed image | licensed image later archived | still counted visible (own, by `visibleTo`) | none |
| Contact actor | module function called with a contact `Actor` | throws `Forbidden` | page returns 403 via guard |

</intent-contract>

## Code Map

- `src/app/(staff)/clients/[id]/page.tsx` -- the client card; already renders details (incl. staff notes, account manager) and contacts with status + "New setup link" (`ContactRow`). Add the two sections after Contacts.
- `src/modules/access/visibility.ts` -- `visibleTo(clientId)`, `ownedBy(clientId)`: the single rule (AD-6). Read-only.
- `src/modules/access/client-images.ts` -- contact-only list functions; pattern for count + rows (`count()` then select with same `where`, ordered `desc(images.createdAt), desc(images.id)`), `latestVersion` helper for width/height. Add the staff function here.
- `src/modules/access/index.ts` -- export the new function.
- `src/modules/licences/log.ts` -- `listLicences` (staff log with joins incl. `revoker` alias) and `LicenceLogRow`. Extract its select/joins into a shared helper and add the per-client staff function returning `LicenceLogRow[]` (all rows, newest first).
- `src/modules/licences/index.ts` -- export it.
- `src/app/(staff)/licences/page.tsx` -- staff Licences table markup (Status cell with `Tag`s, `statusRevokedBy`), the model for the card's licence table; messages under `licences.*` may be reused.
- `src/modules/images/display.ts` -- `displayTitle`, `altFor` (exported from `@/modules/images`).
- `src/modules/role-assertions.test.ts` -- every module export must be classified; add both functions to `STAFF_ONLY`.
- `src/modules/access/access.test.ts` -- builds the access table with fresh clients (`ROWS`, `contacts.listed/other`, `createLibraryImage`); add staff-function tests here.
- `src/modules/licences/licences.test.ts` -- licence tests incl. revoke; add the per-client staff list test here.
- `tests/e2e/client-access.spec.ts` -- runs in the "seeded library" project with exact counts; has `expectedCount(client)`, `TITLES`, `visibleTo`; add the Fjordkaffe card test here.
- `tests/e2e/db.ts` -- direct DB helpers for e2e; add a licence-count helper by client name.
- `src/app/globals.css` -- `.client-section`, `.licence-table*`, `.licence-status*` exist; add a small thumbnail grid style.
- `README.md` -- test counts paragraph ("At story 6.1 there are 1254 Vitest tests ... and 275 Playwright tests") and the Clients feature description; update counts and mention the card.

## Tasks & Acceptance

**Execution:**
- `src/modules/access/client-images.ts` -- add `listVisibleImagesForStaff(actor, clientId, limit = LIBRARY_PAGE_SIZE): Promise<{ total: number; items: { id; title; alt; width; height; own }[] }>`: `assertStaff`, invalid UUID → `{ total: 0, items: [] }`, `where = visibleTo(clientId)`, newest first -- one rule for staff and client counts.
- `src/modules/access/index.ts` -- export it (update header comment if needed).
- `src/modules/licences/log.ts` -- extract the shared select/joins used by `listLicences`; add `listClientLicencesForStaff(actor, clientId): Promise<LicenceLogRow[]>` (`assertStaff`, invalid UUID → `[]`, `eq(licences.clientId, clientId)`, newest first, unpaged) -- same facts as the log.
- `src/modules/licences/index.ts` -- export it.
- `src/app/(staff)/clients/[id]/page.tsx` -- add "Visible images" section (heading with count, thumbnail grid of links to `/library/<id>`, "Yours" marker for own images, "Showing the newest 48 of N." when truncated, empty state) and "Licences" section (table: Image, Contact, Licence type, Price, Source, Date, Status; "Free" for 0; empty state) -- the card AC.
- `messages/en.json` -- new `clients.images.*` and `clients.licences.*` strings.
- `src/app/globals.css` -- thumbnail grid for the card, wraps on narrow screens.
- `src/modules/access/access.test.ts` -- staff function: for both fresh clients, ids equal the `listClientImages` ids and total equals its total; limit truncates items but not total; contact actor → `Forbidden`.
- `src/modules/licences/licences.test.ts` -- per-client list returns only that client's licences, newest first, revoked row carries `revokedAt`/`revokedByName`/`revokeReason`.
- `src/modules/role-assertions.test.ts` -- add both to `STAFF_ONLY` (access and licences).
- `tests/e2e/db.ts` -- `countClientLicences(clientName)`.
- `tests/e2e/client-access.spec.ts` -- Ida opens Fjordkaffe AS: card shows Jonas Fjell and Kari Vik, the visible count equals `expectedCount("fjordkaffe")` and every expected visible title is present and no hidden one; licence row count equals `countClientLicences("Fjordkaffe AS")`; as Jonas, `GET /clients/<fjordkaffeId>` is 403 without the staff note.
- `README.md` -- update test counts and describe the client card.

**Acceptance Criteria:**
- Given a staff user selects a client in the Clients sidebar, when the client card opens, then it shows details incl. staff notes and account manager, contacts with status and setup-link actions, the images visible to it, and its licence history with revoked licences marked.
- Given the seed data, when staff open Fjordkaffe AS's card, then it shows its 2 contacts, exactly the images Fjordkaffe can see (same count as Jonas's Find images total), and all its licences.
- Given a contact, when they request a client card's address, then they get 403 and no data.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 28 findings — high 0, medium 4, low 12, false 12, maybe-false 0
- findings:
  - `[medium]` `[patch]` (blind) Licence Status cell duplicated between the card and the Licences tab, so a change to revoked display would reach one page only — extracted `src/app/(staff)/licences/licence-status.tsx` (`LicenceStatus`), used by both pages; output unchanged (revoke.spec + licence-log.spec pass).
  - `[false]` `[reject]` (blind) Thumbnail alt is read together with the visible title, so alt should be empty — the project rule NFR-5a (`altFor` in `src/modules/images/display.ts`) says no image is presented as decorative and alt is never empty; alt text normally differs from the title.
  - `[low]` `[patch]` (blind) "Yours" is the client's point of view on a staff page — label changed to "Client's own" (`clients.images.own`, CSS comment).
  - `[low]` `[reject]` (blind) Images past the newest 48 cannot be listed from the card (Library has no "visible to client X" filter) — the count stays exact and each image's own page shows its access; in the app's everyday use (seed 16/12 visible) the cap is never reached, and the fix (pagination) is more than a direct correction and contradicts the intent-contract's "no pagination UI". Recorded under residual risks.
  - `[low]` `[reject]` (blind) Count and rows read in two statements, so a publish in between can make them disagree — sub-millisecond window on a read-only snapshot page; fixing needs a transaction or window query (added complexity) for a negligible effect.
  - `[low]` `[reject]` (blind) The 48 cap is hard-coded in the e2e test and a comment rather than `LIBRARY_PAGE_SIZE` — the e2e container cannot import `@/modules/images` (pulls drizzle/db); with 16 visible images the `Math.min` never bites; a constant change would only affect seeds above 48.
  - `[false]` `[reject]` (blind) E2E compares the card count with the fixture's `expectedCount`, not Jonas's Find images total — `tests/e2e/client-access.spec.ts:194-196` already asserts Jonas's Find images shows `expectedCount("fjordkaffe")` in the same file, so the equality holds transitively in the same run.
  - `[medium]` `[patch]` (blind) The page's revoked marking and own tag are untested at the page level — grouped with the verification-gap findings: revoke.spec now checks the card row shows Revoked, Credit flagged and who/when/why; the Fjordkaffe card test checks "Client's own" exactly on own images.
  - `[false]` `[reject]` (blind) Revoked detail renders "By  on …: " when revoker or reason is null — the `licences` check constraint (`src/db/schema/licences.ts:89`) makes revoked_by and revoke_reason non-null whenever revoked_at is set, and users have no delete path (FK restrict).
  - `[low]` `[reject]` (blind) Licences section has no count and is unbounded — the AC asks for all licences; a client's licence history is short in everyday use; a cap plus link is more than a direct correction.
  - `[low]` `[patch]` (blind) `StaffVisibleImage.height` and its subquery are unused — removed from the type and the query.
  - `[low]` `[patch]` (blind) Count line "No images visible" duplicates the empty state — the count line renders only when total > 0; the `=0` plural branch is dropped.
  - `[false]` `[reject]` (blind) Process records missing (sprint-status, spec not in diff, no decision for FR-7) — sprint-status.yaml is owned by the orchestrator and must not be written; the spec is withheld from reviewers by design; FR-7 is a ranked if-time bonus story built under the auto-loop (D-109), not a scope change, and process files never go in code changes (D-013).
  - `[low]` `[reject]` (blind) Licence titles on the card do not link to their images — not asked by the AC; needs a new `imageId` field on `LicenceLogRow` (more than a direct correction); the staff Licences tab does not link either.
  - `[false]` `[reject]` (edge) `limit` 0/negative/NaN makes Postgres throw — the only caller uses the default `LIBRARY_PAGE_SIZE`; no path passes another value.
  - `[false]` `[reject]` (edge) A well-formed unknown client id returns public images — the only caller, the card page, resolves the id through `loadClient` first, which answers Not found for an unknown id.
  - `[low]` `[reject]` (edge) Count/rows race — same as the blind finding above; negligible, fix adds complexity.
  - `[low]` `[reject]` (edge) Unbounded licence list — same as the blind finding above.
  - `[false]` `[reject]` (edge) Null revokedByName/revokeReason renders blanks — refuted by the check constraint at `src/db/schema/licences.ts:89`.
  - `[false]` `[reject]` (edge) Width set but no thumbnail file shows a broken image — same render condition as the Library wall (`WallTile` checks `width !== null`); derived files are written with the file version, and visible images are published or own.
  - `[false]` `[reject]` (edge) E2E licence count can race a parallel worker — in the "seeded library" project only client-access.spec records Fjordkaffe licences (free downloads), and its tests run serially before the card test; my-images.spec and seed.spec do not download.
  - `[medium]` `[patch]` (verification-gap) Revoked marking on the card never rendered under test — added the card assertions to `tests/e2e/revoke.spec.ts` (Revoked, Credit flagged, By Ida on …: reason); passes.
  - `[low]` `[patch]` (verification-gap) Own-image tag and truncation line not checked in a rendered test — own tag now asserted per row in the Fjordkaffe card test; the truncation line is not rendered under test (needs > 48 images visible to one client in e2e), its inputs (limit, total) are pinned by the access unit test.
  - `[low]` `[reject]` (intent) The diff implements the capped "count plus newest 48" reading rather than listing every visible image — same as the blind cap finding; on the seed data both readings give the same page.
  - `[false]` `[reject]` (intent) The new e2e test does not assert details, account manager, contact status and setup-link actions — that markup is unchanged by this diff and is covered by `tests/e2e/clients.spec.ts` (Edit client values, account manager, UJ-4 copies a setup link from the card).
  - `[medium]` `[patch]` (intent) Revoked marking is not checked at the page — same root cause as the verification-gap finding; patched there.
  - `[false]` `[reject]` (intent) Card count compared with a fixture number, not the client's own view — refuted as above (client-access.spec:194-196 asserts the same number on Jonas's Find images).
  - `[false]` `[reject]` (intent) `epic-2-context.md` rewrites an unrelated line about the action log — the epic context was recompiled because planning files were newer; the line is accurate (Story 6.1 is done) and is cross-story context for this epic.

## Design Notes

The 48-thumbnail cap keeps the card bounded when a large public library makes thousands of images visible; the heading's count is always the full total from the same condition, and every image stays reachable through the Library. Licences are unpaged because a client's licence history is short and the AC asks for all of them.

## Verification

**Commands:**
- `docker compose -p crm-dam-s25 --profile test run --rm --build unit` -- expected: all Vitest tests pass.
- `docker compose -p crm-dam-s25 --profile test run --rm unit node_modules/.bin/tsc --noEmit` and `... unit node_modules/.bin/eslint` -- expected: no errors (run `next typegen` first if route types are missing).
- `docker compose -p crm-dam-s25 --profile test run --rm --build e2e npx playwright test --project="seeded library"` -- expected: the seeded-library project passes, incl. the new card test.
- Afterwards: `docker compose -p crm-dam-s25 --profile test down -v`.

## Auto Run Result

Status: done

**Summary:** The staff client page (`/clients/<id>`) is now the client card (FR-7, Story 2.5). Below the existing details (staff notes, account manager) and contacts (status, New setup link), it shows "Visible images" (the full count from access's one `visibleTo(clientId)` rule, so it equals the client's Find images total; the newest 48 thumbnails link to `/library/<id>`, own images tagged "Client's own") and "Licences" (every licence of the client, newest first, with the Licences tab's facts; revoked rows show Revoked, who/when/why and Credit flagged). Two new staff-only read functions supply the data; a contact still gets 403 on the address.

**Files changed:**
- `src/modules/access/client-images.ts`, `src/modules/access/index.ts` -- `listVisibleImagesForStaff(actor, clientId, limit)` with `visibleTo`/`ownedBy`, newest first, full total.
- `src/modules/licences/log.ts`, `src/modules/licences/index.ts` -- shared `selectLicenceLogRows` / `toLicenceLogRow`; new `listClientLicencesForStaff(actor, clientId)`.
- `src/app/(staff)/clients/[id]/page.tsx` -- the two new sections.
- `src/app/(staff)/licences/licence-status.tsx` (new), `src/app/(staff)/licences/page.tsx` -- shared Status cell for both tables.
- `messages/en.json` -- `clients.images.*`, `clients.licences.*`.
- `src/app/globals.css` -- thumbnail grid.
- `src/modules/access/access.test.ts`, `src/modules/licences/licences.test.ts`, `src/modules/role-assertions.test.ts` -- module tests and STAFF_ONLY entries.
- `tests/e2e/client-access.spec.ts`, `tests/e2e/db.ts`, `tests/e2e/revoke.spec.ts` -- Fjordkaffe card test (contacts, exact visible images, own tag, all licences, 403 for Jonas) and the card's revoked marking.
- `README.md` -- client card described, FR-7 moved to built, test counts 1262 Vitest / 276 Playwright.
- `_bmad-output/implementation-artifacts/epic-2-context.md` -- recompiled epic context (planning files were newer).

**Review findings:** 28 findings (high 0, medium 4, low 12, false 12, maybe-false 0). Patched 6 entries: shared licence Status cell (medium); page-level tests for revoked marking (medium, 3 findings grouped); own-tag test (low); "Yours" → "Client's own" (low); unused `height` removed (low); duplicate zero count hidden (low). Deferred: none. Rejected: 12 false and 8 low, each with its reason in the Review Triage Log (main ones: the 48-thumbnail cap, the count/rows two-statement read, an unbounded licence list, licence titles without image links).

**Follow-up review recommended:** false -- two medium entries were patched (high 0, medium 2, low 4), but both are verified by the full Playwright run (the shared Status cell renders on the Licences tab and the card in revoke.spec and licence-log.spec), so no specific unverified risk remains.

**Verification:** `docker compose -p crm-dam-s25 --profile test run --rm --build unit` -- 84 files, 1262 tests passed; `next typegen && tsc --noEmit` exit 0; `eslint` exit 0; `docker compose -p crm-dam-s25 --profile test run --rm --build e2e` (full suite, after the patches) -- 276 passed; seeded-library project also run alone before the patches -- 44 passed. Stack torn down with `down -v`.

**Matrix audit:** seeded Fjordkaffe (e2e card test), revoked licence (licences unit test + revoke.spec card assertions), archived/internal licensed image counted (access unit test, A10/A12), contact actor (unit Forbidden + e2e 403), no licences (unit empty list), many visible images (unit: limit truncates items, total stays full). Not rendered under test: the "Showing the newest 48 of N." line and the zero-images empty state (the shared test databases always hold public images visible to every client).

**Residual risks:**
- The card shows only the newest 48 visible images. With a large public library, a client's restricted or own images older than the newest 48 do not appear on the card (the count is still exact). Paging the grid would need a change to this spec's intent-contract ("no pagination UI"); the Design Notes' "reachable through the Library" holds only per image, since the Library has no "visible to client X" filter.
- The licence table is unpaged; fine for short histories.
- Docker project `crm-dam-s25` may collide with another parallel run using the same name.
