---
title: 'Story 2.4: Contacts can never reach staff routes or data'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '1a25a61120462b444633d41c5b9a06a10ef030fa'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Role separation is enforced per route and per module function, but only spot-checked (a few 403 tests). Nothing fails when a new staff page, Route Handler, Server Action or module write function forgets its guard or role assertion (FR-6, NFR-2a, AD-5, AD-7, S6).

**Approach:** Add guard tests that discover what to check instead of a hand-kept list: an e2e test that walks the `src/app` route tree and calls every staff page and staff Route Handler as a logged-in contact; a Vitest test that classifies every exported module function and calls each staff-only one with a contact `Actor`; a static test that every Server Action starts with a guard. Add tests that another client's id in a contact's input reaches nothing, and that contact pages hold no staff data.

## Boundaries & Constraints

**Always:** The ACs in `epics.md` § Story 2.4 are the contract.
- Route discovery reads the file tree at test time: every `page.tsx` under `src/app/(staff)` and every `route.ts` whose source calls `requireStaff(`. Each exported HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) is called. A dynamic segment with no test value fails the test with its name; the test also fails if it discovers fewer than the known staff pages (`/library`, `/upload`, `/licences`, `/clients`).
- Dynamic segments get real ids of another client (Nordlys Sykkel AS and its contact Emil Strand), read from Ida's Clients pages, so a leak would show real data. Expected: status 403 and a body without "Nordlys Sykkel AS", "Gammel Kunde AS", Emil's email, the seed staff notes or "Ida Berg".
- Module test: every function exported from `src/modules/*/index.ts` is in exactly one list: staff-only (called with a contact `Actor` → `Forbidden`), contact-only (called with a staff `Actor` → `Forbidden`) or exempt with a one-line reason. An unlisted export fails the test by name. An exempt function whose parameter list names `actor` fails. Calls that would write run in a transaction that is rolled back.
- Decision (deferred from 2.1): `createClient`, `createUser`, `setPassword` and `ensureStandardLicenceType` stay exported as seed/test-only, exempt, and a static test fails if any file under `src/app` imports them.
- Server Action test: in every `src/app/**/*.ts` file starting with `"use server"`, each exported async function's first statement awaits `requireStaff()`, `requireContact()` or `requireUser()`, except a listed public set (login, logout, setup-link redeem) with reasons.
- Seed fixture clients get distinctive staff notes (shown to staff on the client page), so the leak checks have something to find.
- Contact page check discovers every `page.tsx` under `src/app/(client)`; each needs a URL in the test (fails by name otherwise). The HTML of each, as Jonas, holds no other client's name, no staff notes, not "Ida Berg", and none of the data names `staffNotes`, `accountManager`, `clientNames`, `visibility` more often than the public Login page holds them. Decision (user, review 2026-11-29): the root layout sends the whole messages file to every page, where these names are message keys, so the count is compared with Login instead of required to be zero.

**Never:** No change to guard behaviour or routes unless a test finds a real gap (then fix it and log it in Implementation Notes). No new dependencies, no migrations, no hand-kept route list. No staff-user UI (2.6).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Staff page | Jonas GETs `/clients/<nordlys id>/edit` | 403, no Nordlys data | N/A |
| Staff route | Jonas PUTs `/api/images/<id>/file` | 403 | no file stored |
| Staff write | `updateClient(tx, jonasActor, …)` | throws `Forbidden` | rolled back |
| Contact write | `checkOut(idaActor, …)` | throws `Forbidden` | N/A |
| New export | unlisted function in a module index | test fails naming it | N/A |
| Foreign id | Jonas checks out with `clientId`/`contactId` of Nordlys in the form | licence is Fjordkaffe's and Jonas's | N/A |
| Foreign licence | Jonas opens Emil's licence confirmation | 404, no data | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/auth/guards.ts`, `actor.ts` -- `requireStaff/Contact/User`, `assertStaff/Contact`; unchanged.
- `src/modules/{access,accounts,ai,auth,images,licences,media}/index.ts` -- the exports to classify. Actor-less by design: system jobs (`generateMetadata`, `failInterruptedGenerations`, `sweepStaleUploads`), auth flows (`login`, `logout`, `resolveSession`, `issueSetupLink`, `redeemSetupLink`, `isSetupLinkValid`, cookie/guard helpers), display reads called after a guard (`getClient`, `getUser`, `listActiveClients`, `listActiveStaff`, `currentLicenceType/Text`), pure helpers (`formatPrice`, `displayTitle`, `pageWindow`, `isValidPhone`, …), media functions (no tables, called from images).
- `src/db/seed/fixture.ts` -- add `staffNotes` per client; `src/db/seed/seed.ts` passes `...details` to `createClient` already.
- `src/test/factories.ts`, `src/test/login-as.ts`, `src/test/library-images.ts` -- reuse for actors and images.
- `src/app/(client)/checkout/actions.test.ts` -- pattern for mocking `next/headers`/`next/navigation`; add the foreign-id case here.
- `src/modules/licences/log.ts` `getClientLicence` -- foreign licence → `null`.
- `tests/e2e/client-access.spec.ts` -- `get()` helper and the existing leak check on `/find-images`; `tests/e2e/helpers.ts` `loginAs`, `publishPaidImage`.
- `tests/e2e/checkout.spec.ts` -- how a contact checks out in e2e (for a confirmation URL).
- `Dockerfile` e2e stage -- copies only `tests/e2e` and `fixture.ts`; add `COPY src/app ./src/app` (read as text, never imported).
- `playwright.config.ts` -- new spec runs in the `app` project (it checks out one image).

## Tasks & Acceptance

**Execution:**
- [x] `src/db/seed/fixture.ts` -- staff notes for the three clients -- leak markers.
- [x] `src/modules/role-assertions.test.ts` (new) -- classified export lists, Forbidden calls in rolled-back transactions, unlisted/`actor`-param failures, seed-only imports absent from `src/app`.
- [x] `src/app/server-actions.test.ts` (new) -- static first-statement guard check for every `"use server"` file.
- [x] `src/app/(client)/checkout/actions.test.ts`, `src/modules/licences/licences.test.ts` -- foreign `clientId`/`contactId` ignored; foreign licence → `null`.
- [x] `tests/e2e/route-tree.ts` (new) -- discovery helper: staff pages, staff routes with methods, client pages, as URL patterns.
- [x] `tests/e2e/role-separation.spec.ts` (new) -- staff routes as Jonas (403, no data); every contact page's HTML (no staff data); Emil's confirmation URL as Jonas → 404.
- [x] `Dockerfile` -- copy `src/app` into the e2e stage.
- [x] `README.md` -- story summary and test counts.

**Acceptance Criteria:**
- Given a new `page.tsx` under `(staff)` with a new dynamic segment, when the e2e test runs, then it fails naming the segment until a test value is added.
- Given a new exported module function, when Vitest runs, then the role test fails naming it until it is classified.

## Implementation Notes

- No guard gap found: every staff page, the one staff Route Handler (`PUT /api/images/[id]/file`), every Server Action and every staff/contact module function already refused the other role. No guard or route behaviour changed.
- `auth.landingPathFor` took the whole `Actor` but only reads its role, which the "exempt function names `actor`" rule refuses. Its parameter is now `{ role }: Pick<Actor, "role">`; callers pass an `Actor` unchanged and behaviour is the same.
- `assertStaff`/`assertContact` are classified staff-only/contact-only (they throw `Forbidden` for the other role) rather than exempt, since they take an `actor`.
- Data names on contact pages: the root `NextIntlClientProvider` sends the whole messages file to every page, and it has keys such as `staffNotes`, `accountManager` and `visibility`. The e2e test therefore allows each data name only as often as it appears in the public Login page's HTML (same messages, no data); any extra occurrence is data and fails. Narrowing the messages sent to client pages would be a layout change outside this story.
- The role-assertion test also refuses `import * as` / `export *` from a module under `src/app`, since that would hide a seed-only import.
- After review: the static guard checks (shared parser in `src/test/guard-source.ts`) now require the route group's guard (`requireStaff()` under `(staff)`, `requireContact()` under `(client)`, any guard elsewhere) for Server Actions and, in the new `src/app/route-handlers.test.ts`, for every exported method of every route file (`api/health` GET is public). They scan `.ts` and `.tsx`, refuse inline `"use server"` directives, and count any export they cannot read as unguarded. Deep imports from `@/modules/<module>/<path>` under `src/app` fail, except `shared` and test files (tests read internals such as the session cookie name). The e2e control also sends each staff Route Handler method as Ida and expects a status other than 403.
- The e2e spec has a control test: the same staff URLs give Ida 200 and Nordlys's staff notes, Emil's email and "Ida Berg", so the leak markers are really rendered for staff.
- Verified that the tests catch regressions by temporarily removing `assertStaff` from `updateClient`, adding an unlisted export to `images/index.ts` and moving `requireStaff()` below the parse in `publishImageAction`: each made its test fail by name (reverted).

## Spec Change Log

## Review Triage Log

Pass 1 (Blind Hunter = BH, Edge Case Hunter = EC, Verification Gap = VG).

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | VG/BH/EC: Route Handler discovery keeps only files containing `requireStaff(`, so a handler that forgot its guard is never tested | medium | `route-tree.ts` `staffRouteHandlers` filters on the text; the problem statement names exactly this case; fix is an additive static test | patch |
| 2 | VG/BH/EC: Server Action test accepts any guard, so a `(staff)` action on `requireUser()` passes | medium | `GUARDS` holds all three; library and upload actions have no contact test; the module assertion would only show a form error | patch |
| 3 | VG/BH/EC: Server Action discovery skips `.tsx`, inline `"use server"` and other export forms | medium | only `.ts` files with a file-level directive and `function`/arrow exports are read; an unread action is never checked | patch |
| 4 | VG/BH: README says Server Actions are called as a contact | low | they are checked from source only; direct wording fix | patch |
| 5 | BH/EC: no staff control for Route Handlers; a handler that refuses everyone passes | low | control test loops pages only; fix is one loop like the pages one | patch |
| 6 | EC: `page.ts`/`route.tsx` names and `HEAD`/`OPTIONS` are not discovered | low | regexes name `page.tsx`, `route.ts` and five methods; direct correction | patch |
| 7 | BH/EC: deep imports `@/modules/<m>/<file>` bypass the index classification | low | today `src/app` deep-imports only `@/modules/shared/*`; refusing others is one condition in the existing check | patch |
| 8 | BH/EC: data-name count on client pages is fragile / not as specified | low | deviation from the frozen rule; asked the user, who chose the Login comparison; frozen block amended | intent_gap → resolved |
| 9 | BH/EC: exempt check matches the parameter name `actor` only | low | a renamed parameter passes; fix needs the TypeScript checker; every Actor parameter is named `actor` today | rejected |
| 10 | BH/EC: exempt reads (`getClient`, `getUser`) are "called after a guard" unchecked | low | callers pass `actor.clientId`/`actor.userId` (top bar) or run on staff pages; the contact-page HTML test would show a leak | rejected |
| 11 | BH/EC: one `[id]` value for every segment; a future non-client `[id]` page breaks | low | today every staff `[id]` is a client; a future mismatch fails loudly in the Ida control | rejected |
| 12 | BH/EC: seed-only import check misses relative and dynamic imports and default imports | low | `src/app` has no relative or dynamic module imports, and modules have no default exports | rejected |
| 13 | BH: no inactive-user cases at the module seam | false | status is re-checked by the guards (AD-5) and tested in `guards.test.ts`; module functions take an already-resolved Actor | rejected |
| 14 | BH: no D-xxx entry or sprint-status update | false | sprint-status is updated (outside the review diff); decisions are written by `/wrap-up` | rejected |
| 15 | BH: README omits the new e2e files and the e2e image layer cost | low | the folder overview lists `tests/e2e/` as a whole; copying `src/app` costs seconds | rejected |
| 16 | BH: control test leaves Ida's page open on failure | low | Playwright closes the browser context after the test | rejected |
| 17 | EC: parallel `@slot` and intercepting `(.)x` folders give wrong URLs | low | the app has neither; would fail loudly with a wrong status | rejected |

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: no errors
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all pass
