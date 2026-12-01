---
title: "Story 5.4: Contacts see their client's licence history"
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '7772f199cf83085e4e8aa6137b857291de93119f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Contacts have no place to see which licences their client holds, who got them and on what terms, so they must ask the agency (FR-33, FR-24, AD-6, AD-18, SC-5, UX-DR-40, UX-DR-47).

**Approach:** A new client tab "Licences" lists every licence of the actor's client, newest first, from the facts stored with each licence (title at the time, type, price, date, contact, accepted text version). A row links to the image only when access says the client can still see it; the list itself is never filtered by visibility.

## Boundaries & Constraints

**Always:**
- The client comes from the Actor only (AD-5); every contact of the client sees the same list. Contact role asserted in each new module function.
- Columns: Image (title at the time, through `displayTitle`), Licence (type name), Price ("Free" for 0, else `formatPrice`), Date (`formatOsloDateTime`), Contact (name; "Given by the agency" when `contactId` is null), and a per-row "Read the terms" button opening the licence text by the licence's own `licenceTextId` (the accepted version), with an accessible name that includes the title.
- Link: the title links to `/find-images?image=<id>` only when the image is visible to the client now (the same `visibleTo` rule as `getClientImage`); otherwise plain text. Visibility is decided by the access module in one query for the page's image ids, never per row.
- Revoked licences are listed like the rest (no revoke UI exists yet; "removed by the agency" comes with 5.7).
- Empty state: "No licences yet. You get one when you download a free image or check out." with a link "Find images" (no client name: the Actor carries none, and reading it is not worth a query).
- Route `/licence-history` (the staff tab owns `/licences`); nav tab label "Licences", added to the client tabs after Find images. All strings in `messages/en.json`.

**Never:** No filters, no paging (5.5 builds the table pager; noted in deferred work), no status column, no revoke, no change to the staff Licences page or to `listLicences`, no new table or migration, no write of any kind.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Two contacts | contacts A and B of one client; licences by A and B | both see both rows, newest first, with the acquiring contact's name | N/A |
| Other client | licence of client X | never in client Y's list | N/A |
| Text changed | new licence text version added after the grant | terms show the accepted (old) body | N/A |
| Still visible | own or visible image | title is a link to `/find-images?image=<id>` | N/A |
| Not visible | image archived / unlisted / made restricted without the client, licence revoked | row still listed, unchanged facts, title as text | N/A |
| Contact deactivated | acquiring contact deactivated | row unchanged, contact name still shown | N/A |
| Title changed / untitled | image retitled after grant; null title | old title; fallback title | N/A |
| Empty | client with no licences | empty state with Find images link | N/A |
| Staff | staff actor calls the module functions or opens the route | refused (`Forbidden`) / existing guard behaviour | role assertion |

</frozen-after-approval>

## Code Map

- `src/modules/licences/log.ts` -- add `listClientLicences(actor)` → `ClientLicenceRow[]` (`id, imageId, imageTitle, licenceTypeName, priceMinor, currency, createdAt, contactName | null, text`), filtered by `licences.clientId = actor.clientId`, joins `licenceTypes`, `licenceTexts` (on `licences.licenceTextId`), left join `users` on `contactId`; order `desc(createdAt), desc(id)`; `displayTitle`. Pattern: `listLicences` and `getActiveImageLicence` in the same file. Export both from `licences/index.ts`.
- `src/modules/access/client-images.ts` + `index.ts` -- add `visibleImageIds(actor, ids: string[]): Promise<Set<string>>`: `assertContact`, drop non-uuids, empty → empty set, else `select images.id where inArray(images.id, ids) and visibleTo(actor.clientId)`. Access must not import licences (AD-3), so the page joins the two.
- `src/modules/role-assertions.test.ts:97` -- classify both in `CONTACT_ONLY` (`licences.listClientLicences`, `access.visibleImageIds`).
- `src/app/(client)/licence-history/page.tsx` (new) -- `requireContact()`, both calls, table modelled on `src/app/(staff)/licences/page.tsx` (Designsystemet `Table`, `.licence-table`, visually hidden caption), `EmptyState` with a `next/link` to `/find-images`.
- `src/app/(client)/find-images/licence-terms-dialog.tsx` -- reuse `LicenceTermsDialog({ name, text, label })`; add an optional `ariaLabel` prop for the per-row button. Do not change its other behaviour.
- `src/app/_components/shell/nav.ts` -- client tab `{ href: "/licence-history", labelKey: "licences" }` (key exists in `nav`).
- `messages/en.json` -- new `licenceHistory` namespace (title, caption, column headers, free, byAgency, empty, emptyAction, termsFor).
- Tests: `src/modules/licences/licences.test.ts` (`describe("getClientLicence")` area: real DB setup patterns, insert a newer `licence_texts` row directly), access tests next to `getClientImage`'s, `tests/e2e/role-separation.spec.ts:95` (add `/licence-history` to `clientUrls`), `tests/e2e/a11y.spec.ts:187` (add the page), a new `tests/e2e/licence-history.spec.ts` using `createClientWithContact` + `publishImage` like `free-download.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/licences/log.ts`, `index.ts` (+ tests) -- `listClientLicences`; every matrix row at module level (two contacts, other client, text version, title change, deactivated contact, staff refused).
- [x] `src/modules/access/client-images.ts`, `index.ts` (+ tests) -- `visibleImageIds`: visible, own-but-archived (licensed) stays visible, archived non-licensed / unlisted not, bad uuid ignored, staff refused.
- [x] `src/modules/role-assertions.test.ts` -- classify both.
- [x] `src/app/_components/shell/nav.ts`, `messages/en.json`, `licence-terms-dialog.tsx`, `src/app/(client)/licence-history/page.tsx` -- tab, strings, page.
- [x] `tests/e2e/role-separation.spec.ts`, `a11y.spec.ts`, new `licence-history.spec.ts` -- a fresh client: empty state links to Find images; after a free download the row shows title, Free, contact and links to the image; a second contact of the client sees the same row; after staff archive the image, the row stays with the same facts and (the licence keeps it own, S3) the title still links; terms dialog opens with the text. Title-as-text needs a revoke (5.7) and is proven at module level.

**Acceptance Criteria:**
- Given a contact, when they open the Licences tab, then the table shows their client's licences newest first and the tab is marked current in the client nav.
- Given a staff user, when they open `/licence-history`, then the existing client-route guard applies (role-separation test).

## Implementation Notes

- Implemented by an implementation subagent from this spec; verified by the orchestrator against the diff.
- **Archive keeps the link.** The e2e task originally said the title turns to text after archiving; an active licence keeps an archived image visible (A12/S3), so the link stays. Title-as-text happens only once the licence is revoked: `visibleImageIds` tests cover A11 (archived, no licence), A9 (internal) and a revoked licence. Task text corrected.
- **`listClientLicences(actor, db = getDb())`.** The text-version test inserts version 2 inside a rolled-back transaction, because a committed second version would break `seed.test.ts` (exactly one version) running in parallel.
- **`visibleImageIds` test** compares the set with the access table's `getClientImage` expectations for both clients.
- Outside the Code Map: `tests/e2e/shell.spec.ts` (client nav list now ends with "Licences"); the new e2e spec also checks staff get 403 on `/licence-history`.
- Verified by the subagent: lint and typecheck clean; Vitest 933/933; Playwright 222/222 (Compose project `crm-dam-test-s54`, because another session's stack was up).

- **Review patches (pass 1):** price changes added to the facts test (image `priceTier`, and the type's price inside the rolled-back transaction); an e2e test for a seeded purchase's "90 USD"; the client table scrolls sideways in `.licence-table-scroll`; one README sentence. The subagent also copied `money.ts` into the e2e image through `Dockerfile` to import `formatPrice`; the orchestrator reverted that and used the literal "90 USD", as `checkout.spec.ts` does.
- **Final verification (orchestrator):** lint and typecheck clean; Vitest 933/933; Playwright 223/223 (Compose project `crm-dam-test-s54`).

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | VG: no page test renders a non-visible row as plain text | medium (VG pre-verified) | Only a revoke makes a licensed image non-visible; no revoke UI or e2e DB access until 5.7 | defer |
| 2 | VG: the paid Price cell is never asserted on the page | medium (VG pre-verified) | e2e checks only "Free"; Jonas's seeded paid rows are only axe-scanned | patch: assert a seeded paid row's price |
| 3 | VG: "Given by the agency" is never rendered in a test | low (VG pre-verified) | No flow creates a `staff_grant` licence in v1 | defer |
| 4 | BH: the "facts unchanged" test never changes the price | medium | `licences.test.ts` updates title, status, visibility, user status; not `priceTier` or the type's price | patch: change both (type price inside a rolled-back tx) |
| 5 | BH: six-column table has no narrow-screen handling; CSS comment says "Staff Licences" only | medium | `.licence-table` is `width: 100%` with no overflow wrapper; epic requires 360 px | patch: overflow-x wrapper, comment names both tabs |
| 6 | BH: README not updated for 5.4 | low | CLAUDE.md requires a current README | patch: one sentence in the access section. The stale story list (stops at 4.1) and test counts are pre-existing → defer |
| 7 | BH/EC: revoked rows have no "removed by the agency" marker | false | The frozen intent lists revoked rows like the rest; the marker belongs to 5.7 | reject |
| 8 | EC: licence type and contact names are live joins, so a rename changes history | low | The licence stores the contact and type ids (FR-23); the staff log uses the same joins; a rename corrects the same person's name | reject |
| 9 | EC: the test never renames the contact or type | low | Follows #8 | reject |
| 10 | BH/EC: no paging; `inArray` past the bind limit | low | The frozen intent excludes paging (deferred to 5.5's pager); 65k licences per client is not reachable in v1 | reject |
| 11 | BH/EC: `visibleImageIds` takes no `db: Tx` | low | No caller uses it in a transaction; adding the parameter is surface with no user | reject |
| 12 | BH: spec and sprint status missing | false | The reviewed diff excludes `_bmad-output` on purpose; both are updated on the branch | reject |
| 13 | BH: "Free" rule and string duplicated across the two Licences pages | low | Real but cosmetic; the fix adds a shared helper | reject |
| 14 | BH: the terms dialog heading does not name the image | low | The button's accessible name does; adds a prop | reject |
| 15 | EC: repeated titles give identical button names | low | Needs a revoke and re-grant of one image (5.7) | reject |
| 16 | BH: duplicate ids, same-timestamp tiebreak and `createdAt` untested | low | Each a one-line rule mirrored from existing queries | reject |

## Design Notes

**Route name.** The prototype uses `/licences` for both roles, but `(staff)/licences` already owns that URL and two route groups cannot share it. A shared page with a role switch would mix the staff and client layouts (the staff layout carries the upload queue), so the client page lives at `/licence-history` and only the tab label says "Licences". Record as a decision at wrap-up.

**Why the facts come from the licence row.** FR-24 and SC-5: visibility, price, archive or deactivation changes never touch the licence, so reading only stored facts (title at the time, `priceMinor`, `licenceTextId`) makes the history stable by construction. Only the link depends on current access.

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: clean
- `npm test` -- expected: all pass, including new licences, access and role-assertion cases
- `npm run test:e2e` -- expected: all pass, including `licence-history.spec.ts`, role separation and a11y
