---
title: 'Staff manage staff accounts'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_revision: 'f30c32439ad5b4f88b51cca1c893f696cbc51d3e'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** Only the two seeded staff users exist; staff cannot add a colleague, edit one, or take access away from a leaver (Story 2.6, FR-3, FR-4, FR-5, UX-DR-43 staff users). Nothing stops the last active staff user from being deactivated (S9).

**Approach:** Add a "Staff users" section to Settings with Add / Edit / New setup link / Deactivate / Reactivate, built the same way as contacts (Stories 2.2, 2.3), backed by new staff-only accounts functions. Deactivation locks the tenant's active staff rows so the last active staff user can never be deactivated, even by two concurrent deactivations, and ends the user's sessions.

## Boundaries & Constraints

**Always:**
- Every new module function calls `assertStaff(actor)` first and is classified in `src/modules/role-assertions.test.ts`; every new page and Server Action starts with `requireStaff()`.
- Staff functions act only on rows with `role = 'staff'` (a contact's id → `NotFound`), mirroring `isContact` in `contacts.ts`.
- Creating a staff user and its first setup link happen in one transaction via `createUser` + `auth.issueSetupLink`; a duplicate email (any case) is the email field's inline error and creates nothing.
- S9: any deactivation path — the new staff function and the existing `setUserStatus` — locks the target tenant's active staff rows (`SELECT … FOR UPDATE`, ordered by id) and throws `Conflict("staffUsers.errors.lastActive")` if no other active staff user remains. Reactivation is never refused.
- Deactivating a staff user deletes their sessions in the same transaction (new `auth` function; auth alone writes `sessions`).
- Every write records in the action log in the same transaction: `staff.create`, `staff.update`, `user.status_change`, `setup_link.create` (`subjectType "user"`, `clientId null`, label = name).
- All UI strings in `messages/en.json` under `staffUsers`; plain-English errors with a next step.

**Never:**
- No delete path for users. No change to contacts' behaviour or messages (refactors that keep output identical are allowed).
- No email sending; no hand-kept route lists in tests.
- E2E never deactivates the seeded Ida or Per (other tests log in as them).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Add colleague | name + email, unused | active staff user, setup link panel shown, link sets password → lands on staff Library | none |
| Duplicate email | email of any user, other case | nothing created | email field: "This email is already used by another user." |
| Invalid input | empty name / bad email / bad phone | nothing saved | inline per-field errors |
| Deactivate | another active staff user, ≥ 2 active | status inactive, sessions deleted, next request refused | none |
| Reactivate | inactive staff user | active; can log in with their password | none |
| Last active | only one active staff user in tenant | refused, still active | form error "…the last active staff user…" |
| Mutual race | 2 active, A and B deactivate each other in parallel transactions | exactly one succeeds, one `Conflict`; one stays active | Conflict message |
| Contact id | staff function called with a contact's id | — | `NotFound` |
| Contact actor | any new function with a contact `Actor` | — | `Forbidden`; pages 403 |

</intent-contract>

## Code Map

- `src/modules/accounts/contacts.ts` -- model to mirror: `checkContactInput`, `CONTACT_FIELD_ERRORS`, `createContact` (savepoint, `Conflict`→`Validation(CONTACT_EMAIL_TAKEN)`), `newContactSetupLink`, `updateContact`, `setContactStatus`, `UUID_SHAPE`. Make `checkContactInput` take an error map so staff reuse it.
- `src/modules/accounts/users.ts` -- `createUser`, `setUserStatus` (no S9 today; only tests call it), `listActiveStaff`. Add the shared last-active lock helper here and use it in `setUserStatus`.
- `src/modules/accounts/index.ts` -- public API; export the new staff functions/types.
- `src/modules/auth/sessions.ts`, `src/modules/auth/index.ts` -- `setPassword` already deletes a user's sessions; add exported `endUserSessions(tx, userId)`. `resolveSession` already refuses inactive users on the next request.
- `src/db/schema/activity.ts` -- `ACTION_TYPES` + DB check; add `staff.create`, `staff.update`; new migration `0018_*` via `drizzle-kit generate` (host has no node_modules: run inside the app image with `src/db` bind-mounted).
- `src/db/tenant.ts`, `src/db/schema/accounts.ts` -- `DEFAULT_TENANT_ID`, `tenants`, `users` (tenantId, role, status). The staff list is scoped to `DEFAULT_TENANT_ID`; the S9 lock to the target's tenant.
- `src/app/(staff)/settings/page.tsx`, `actions.ts` -- Settings page (AI section, `requireStaff`); add the Staff users section and actions.
- `src/app/(staff)/clients/contact-actions.ts` -- zod `contactInput`, `parse`, `stateOf`, `viewOf`, `SetupLinkView`; move the reusable parse/state helpers to a shared non-"use server" file so staff actions reuse them.
- `src/app/(staff)/clients/contact-form.tsx`, `contact-row.tsx`, `contact-status-form.tsx`, `setup-link-panel.tsx` -- contact UI; generalise form (message namespace, back label), row (setup-link action prop) and status form (action prop) for reuse; keep contact output identical.
- `src/app/(staff)/clients/[id]/page.tsx` lines 99–135 -- contact list markup (`contact-list`, `contact-who`, `StatusTag`, Edit link with `editLabel`) to mirror.
- `src/app/(staff)/clients/[id]/contacts/new/page.tsx`, `.../[contactId]/edit/page.tsx` -- page pattern for new/edit.
- `_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/mockups/prototype/screens/admin.js` `staffSettings()` (~line 956) -- UX: "(you)" after own name, "N active" meta, "Add staff user", last-active note "The last active staff user cannot be deactivated." with disabled Deactivate.
- `src/modules/role-assertions.test.ts` -- `STAFF_ONLY` / `EXEMPT` lists; new exports fail until classified.
- `tests/e2e/role-separation.spec.ts` lines 27–65 -- dynamic segment values (`segments`); a new `[userId]` segment needs a value (Per's id from Ida's Settings edit link).
- `tests/e2e/settings.spec.ts` -- Settings e2e ("app" project); `tests/e2e/helpers.ts` `loginAs`, `firstName`; `tests/e2e/auth.spec.ts` for setup-link redemption and deactivation patterns.
- `src/test/factories.ts` -- `createTestStaff`; `src/modules/accounts/accounts.test.ts` / `contacts.test.ts` -- unit-test patterns.
- `README.md` -- feature list (FR-3 bonus status) and test-count paragraph.

## Tasks & Acceptance

**Execution:**
- `src/db/schema/activity.ts` + generated `src/db/migrations/0018_*.sql` and snapshot -- add `staff.create`, `staff.update`.
- `src/modules/auth/sessions.ts`, `index.ts` -- `endUserSessions(tx, userId)`.
- `src/modules/accounts/contacts.ts` -- `checkContactInput(input, errors)` parameterised; contacts pass `CONTACT_FIELD_ERRORS`.
- `src/modules/accounts/users.ts` -- `lockLastActiveStaff(tx, userId)` helper (reads target; if active staff, locks tenant's active staff ordered by id, throws Conflict when none other); `setUserStatus` calls it on deactivation.
- `src/modules/accounts/staff.ts` (new) -- `STAFF_FIELD_ERRORS`, `StaffUser` type, `createStaffUser`, `updateStaffUser`, `setStaffStatus` (lock + update + end sessions on deactivate + record), `newStaffSetupLink`, `listStaffUsers` (tenant-scoped, by name), `getStaffUserForStaff`.
- `src/modules/accounts/index.ts`, `src/modules/role-assertions.test.ts` -- export and classify (`endUserSessions` EXEMPT: called by accounts inside a staff function).
- `src/app/(staff)/person-input.ts` (new) -- shared zod parse/state helpers for person forms, parameterised by error map; contact-actions uses it unchanged in behaviour.
- `src/app/(staff)/clients/contact-form.tsx`, `contact-row.tsx`, `contact-status-form.tsx` + the two contact pages and client card -- generalise props; contact output unchanged.
- `src/app/(staff)/settings/staff-actions.ts` (new, "use server") -- create/update/status/setup-link actions mirroring contact-actions; `revalidatePath("/settings")`.
- `src/app/(staff)/settings/page.tsx` -- "Staff users" section; `src/app/(staff)/settings/staff/new/page.tsx`, `src/app/(staff)/settings/staff/[userId]/edit/page.tsx` (new).
- `messages/en.json` -- `staffUsers.*`; `src/app/globals.css` only if needed.
- `src/modules/accounts/staff.test.ts` (new) -- matrix rows incl. the mutual race in two parallel transactions on a fresh tenant with two staff users, `setUserStatus` refusing the last one, sessions ended, action-log entries, contact id → NotFound.
- `src/app/(staff)/settings/staff-actions.test.ts` (new) -- action parsing, inline errors, contact actor forbidden.
- `tests/e2e/staff-users.spec.ts` (new, "app" project) -- Ida adds a colleague, copies the link, colleague sets a password and lands on staff pages; Ida deactivates them → their next request goes to Login; reactivates → they log in.
- `tests/e2e/role-separation.spec.ts` -- `segments.userId`.
- `README.md` -- FR-3 built; test counts.

**Acceptance Criteria:**
- Given Settings → Staff users, when a staff user adds a colleague with name and email, then the colleague is created as active staff and a setup link is shown, exactly as for contacts.
- Given an active staff user, when another staff user deactivates them, then their next request is refused and their sessions end; reactivating lets them log in.
- Given only one active staff user, when anyone tries to deactivate that user, including two staff deactivating each other at the same time, then the action is refused with a plain message and at least one staff user stays active (tested as parallel transactions).
- Given a contact, when they request any new Settings staff page or call a new function, then they get 403 / `Forbidden` and no data.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 21 findings — high 0, medium 1, low 16, false 4, maybe-false 0
- findings:
  - `[low]` `[reject]` (blind) Staff can deactivate themselves and end their own session — allowed as long as another staff user stays active (the AC does not forbid it, and S9 still holds); a mis-click on one's own "(you)" row is rare, and hiding or confirming it adds a branch.
  - `[low]` `[reject]` (blind) Tenant scoping inconsistent: `listStaffUsers` filters `DEFAULT_TENANT_ID`, the other staff functions do not — v1 has one tenant and no scoping layer anywhere (`src/db/tenant.ts`: "no scoping layer yet (NFR-9)"; clients and contacts are unscoped too), so no user meets it; scoping `isStaff` would also change the race tests' design, which is more than a direct correction.
  - `[low]` `[reject]` (blind) Status change and update record an entry even when nothing changed — mirrors `setContactStatus`/`setClientStatus`/`updateContact`, which record unconditionally too; only a stale-tab resubmit triggers it, and the fix adds a branch. `staff.create`/`staff.update` entries are asserted in `staff.test.ts`.
  - `[low]` `[patch]` (blind) The last active user's Deactivate was natively disabled, so its `aria-describedby` note was unreachable by keyboard — removed the `disabled` prop from `ContactStatusForm` and the Settings page; the note and `describedBy` stay, and a click shows the module's plain refusal in the form alert.
  - `[low]` `[patch]` (blind) No test shows the action turning the S9 Conflict into the plain message — grouped with intent finding below; added a `staff-actions.test.ts` case on a fresh two-staff tenant: second deactivation returns `{ error: "staffUsers.errors.lastActive" }` and the user stays active.
  - `[low]` `[reject]` (blind) Shared components keep Contact* names and live under `clients/` — naming only; renames and moves across ten files are more than a direct correction, and behaviour is identical.
  - `[low]` `[reject]` (blind) `staffUsers.*` strings duplicate `contacts.*` (setup link, labels) — copies can drift, but merging namespaces means reworking the panel/row message lookup, more than a direct correction; each namespace stays self-contained for the later Norwegian pack.
  - `[false]` `[reject]` (blind) `KNOWN_STAFF_PAGES` not updated, so the new pages are unguarded — the list only checks that route discovery works, which the existing entries already prove; the new pages are discovered and requested as a contact in "every staff page answers a contact 403" (ran and passed with `segments.userId`).
  - `[low]` `[reject]` (blind) "New setup link" is offered for inactive staff users — same as contact rows; preparing a password before reactivating is a legitimate use, and hiding/refusing adds a branch.
  - `[low]` `[reject]` (blind) e2e uses literal "New password"/"Set password" — the existing `clients.spec.ts` and `a11y.spec.ts` use the same literals; a copy change fails loudly at that locator.
  - `[false]` `[reject]` (blind) `createStaffUser` maps any `Conflict` to "email taken" — inside that transaction only `createUser` throws `Conflict` (`issueSetupLink` and `activity.record` throw none); same pattern as `createContact`.
  - `[medium]` `[patch]` (edge) `lockLastActiveStaff` read the target's status unlocked and skipped the lock for an inactive target, so a stale deactivation racing a reactivation and another deactivation could leave zero active staff — the target read now takes only tenant and role (immutable); every staff target locks the tenant's active set, and status is judged from the locked rows.
  - `[low]` `[reject]` (edge) Other-tenant staff can be read/edited by id — same as the blind tenant-scoping finding.
  - `[low]` `[reject]` (edge) Duplicate `user.status_change` for a no-op status change — same as the blind no-op finding.
  - `[low]` `[patch]` (edge) The `listStaffUsers` test created the other tenant after listing, so its exclusion check could never fail — the other tenant's staff are now created before the call.
  - `[low]` `[patch]` (verification-gap) The staff row's "New setup link" was never pressed in a test — `staff-users.spec.ts` now clicks it on Mia's row after reactivation and asserts a new setup URL that differs from the first.
  - `[low]` `[reject]` (verification-gap) The last-active note on Settings is never rendered under test — the shared e2e database cannot drop to one active staff user without breaking parallel tests that log in as Ida and Per; the refusal and its message are pinned in `staff.test.ts` and `staff-actions.test.ts`.
  - `[low]` `[patch]` (intent) AC3's "plain message" is never checked outside the module — grouped with the blind S9-message finding; patched by the action test, and the button is no longer disabled, so the message is what staff see on a refused click.
  - `[false]` `[reject]` (intent) The race is tested only at module level, not through the browser — the story asks for exactly this: "tested as parallel transactions" (epics.md, Story 2.6).
  - `[low]` `[reject]` (intent) List fixed to the default tenant while the lock uses the target's tenant — same as the blind tenant-scoping finding; identical in the single-tenant app.
  - `[false]` `[reject]` (intent) Nothing checks that the contact refactor left contact output unchanged — the full `clients.spec.ts` (add, edit, deactivate, setup link, UJ-4) and `contact-actions.test.ts` ran and passed against the refactored components.

## Design Notes

Why a lock, not a conditional update: under READ COMMITTED, `UPDATE … WHERE EXISTS (other active staff)` lets A and B each see the other still active and both commit (write skew). Locking all active staff rows of the tenant in id order serialises the two; the second re-checks after the first commits, sees only itself, and is refused. Same lock order means no deadlock.

The race test uses its own tenant (a `tenants` row plus two staff `users` inserted directly in the test) so it can drop to one active staff user without affecting parallel test files that log in as the seeded staff.

## Verification

**Commands:**
- `docker compose -p crm-dam-s26 --profile test run --rm --build unit` -- expected: all Vitest tests pass.
- `docker compose -p crm-dam-s26 --profile test run --rm unit sh -c "node_modules/.bin/next typegen && node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint"` -- expected: exit 0.
- `docker compose -p crm-dam-s26 --profile test run --rm --build e2e` -- expected: full Playwright suite passes incl. staff-users.spec and role-separation.
- Afterwards: `docker compose -p crm-dam-s26 --profile test down -v`.

## Auto Run Result

Status: done

**Summary:** Staff now manage staff users under Settings → Staff users (FR-3, FR-4, FR-5, Story 2.6), the same way as contacts. They can add a colleague (name, email, optional phone), which creates an active staff user and shows a copyable setup link. They can also edit, issue a new setup link, deactivate (which ends the user's sessions in the same transaction, so their next request goes to Login) and reactivate. The list shows "N active" and "(you)", plus a note on the last active staff user. S9 holds on every deactivation path (`setStaffStatus` and the existing `setUserStatus`): the tenant's active staff rows are locked in id order, and deactivating the last active one is refused with a plain message, including when two staff deactivate each other at once (tested as parallel transactions). Every write is recorded in the action log (`staff.create`, `staff.update`, `user.status_change`, `setup_link.create`).

**Files changed:**
- `src/db/schema/activity.ts`, `src/db/migrations/0018_staff-actions.sql`, `meta/0018_snapshot.json`, `meta/_journal.json` -- `staff.create` and `staff.update` actions.
- `src/modules/auth/sessions.ts`, `index.ts` -- `endUserSessions(tx, userId)`.
- `src/modules/accounts/users.ts` -- `lockLastActiveStaff`, `STAFF_LAST_ACTIVE`; `setUserStatus` enforces S9.
- `src/modules/accounts/staff.ts` (new), `index.ts`, `contacts.ts` -- staff-user functions; `checkContactInput` takes the error map.
- `src/app/(staff)/person-input.ts` (new), `clients/contact-actions.ts`, `contact-form.tsx`, `contact-row.tsx`, `contact-status-form.tsx`, `setup-link-panel.tsx`, the two contact pages and the client card -- shared person form, row and status helpers; contact output unchanged.
- `src/app/(staff)/settings/page.tsx`, `staff-actions.ts` (new), `staff/new/page.tsx` (new), `staff/[userId]/edit/page.tsx` (new) -- the Staff users UI.
- `messages/en.json` -- `staffUsers.*`; `src/app/globals.css` -- section styles.
- `src/modules/accounts/staff.test.ts`, `src/app/(staff)/settings/staff-actions.test.ts` (new), `src/modules/role-assertions.test.ts` -- module and action tests, role classification.
- `tests/e2e/staff-users.spec.ts` (new), `tests/e2e/role-separation.spec.ts` -- the add, setup link, deactivate, reactivate and edit flow; `userId` segment value.
- `README.md` -- FR-3 built; test counts.

**Review findings:** 21 findings (high 0, medium 1, low 16, false 4, maybe-false 0). Patched 5 entries:
- the S9 lock gap (medium): status is now judged only from locked rows;
- the disabled button's unreachable note (low): button no longer disabled;
- the S9 message tested through the action (low; 2 findings grouped);
- the vacuous tenant-exclusion test (low);
- e2e for a staff row's New setup link (low).

Deferred: none. Rejected: 4 false and 11 low, each with its reason in the Review Triage Log. The main rejections are self-deactivation, tenant scoping in a single-tenant v1, no-op status entries, and duplicated message strings.

**Follow-up review recommended:** false. Patched counts by verdict are high 0, medium 1, low 4. No high was patched and only one medium; the medium fix is verified by the parallel-deactivation test and the full suite.

**Verification:** run before and after the patches, with stack project `crm-dam-s26`, torn down with `down -v` afterwards.
- `docker compose -p crm-dam-s26 --profile test run --rm --build unit`: 86 files, 1295 tests passed (1294 before the patches).
- `next typegen && tsc --noEmit && eslint`: exit 0.
- `docker compose -p crm-dam-s26 --profile test run --rm --build e2e`: full suite, 278 passed.

**Matrix audit:**
- Add colleague: `staff.test`, `staff-actions.test`, e2e.
- Duplicate email: unit, action and e2e.
- Invalid input: unit and action.
- Deactivate (sessions deleted, next request refused): unit and e2e.
- Reactivate: unit and e2e.
- Last active: unit and action.
- Mutual race: `staff.test` parallel transactions.
- Contact id: unit and action.
- Contact actor: unit `Forbidden`, role-assertions, and the role-separation 403 sweep over the new pages.

**Residual risks:**
- The last-active note on Settings is not rendered under any test (the e2e database always has two active seeded staff users).
- Only `listStaffUsers` is scoped to the default tenant. The other staff functions act on any tenant's staff by id. This is harmless in single-tenant v1, but must be revisited with NFR-9.
- A rare deadlock between a stale deactivation and concurrent status changes aborts one transaction with the generic error. It never leaves zero active staff.
