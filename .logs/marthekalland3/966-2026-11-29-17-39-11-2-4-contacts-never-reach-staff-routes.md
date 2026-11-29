# 2.4 Contacts never reach staff routes

## 2026-11-29 kl. 17:39 — marthekalland3

### Oppgave
The user asked to pull the latest `main` and continue building. The next story in the build order was 2.4, the last Epic 2 spine story: every staff route, action and module function must refuse contacts, and contact pages must hold no staff data (FR-6, NFR-2a, AD-5, AD-7, S6).

### Plan
- Pulled `main` (already up to date) and made the worktree `story/2.4-contacts-never-reach-staff-routes` with `start.sh`.
- `/bmad-build`: spec [spec-2-4-contacts-can-never-reach-staff-routes-or-data.md](../../_bmad-output/implementation-artifacts/spec-2-4-contacts-can-never-reach-staff-routes-or-data.md), approved by the user unchanged (~1,900 tokens, kept whole).
- Implemented by a fresh subagent from the spec; reviewed by three parallel reviewers (blind, edge case, verification gap); triage in the spec.

### Resultat
- Guard tests that discover what to check from the source:
  - e2e `tests/e2e/role-separation.spec.ts` and `route-tree.ts`:
    - every staff page and staff Route Handler method, called as Jonas, gives 403 with no Nordlys data;
    - an Ida control test on the same URLs;
    - every client page's HTML is checked for staff data;
    - Emil's licence confirmation is 404 for Jonas.
  - Vitest:
    - `src/modules/role-assertions.test.ts`: every module export is classified, and staff-only and contact-only functions throw `Forbidden` for the other role;
    - `src/app/server-actions.test.ts` and `src/app/route-handlers.test.ts`: static first-statement guard checks by route group, using the shared parser `src/test/guard-source.ts`;
    - foreign-id cases in the checkout action and licence tests.
- No guard gap was found, so no app behaviour changed.
- Supporting changes:
  - The seed clients got staff notes.
  - The e2e image copies `src/app`.
  - `landingPathFor` takes `{ role }`.
- The deferred 2.1 item on `accounts.createClient` is resolved: it is exempt as seed/test-only, and a test fails if `src/app` imports it (also covers `createUser`, `setPassword` and `ensureStandardLicenceType`).
- The user decided, during review, that the data-name check compares counts with the Login page. Every page carries the messages file, so the names can never be fully absent.
- Review: 17 findings; 7 fixed, 10 rejected, 0 deferred.
- Verified in Docker:
  - lint and typecheck are clean;
  - Vitest 564/564 (45 files);
  - Playwright 135/135.
- Commits:
  - `ff348f7` test(auth): guard tests prove contacts never reach staff routes or data [S-2.4]
  - `e386cf1` docs(story): story 2.4 spec, review triage and sprint status [S-2.4]
- PR #73 (open). Decision D-073.

### Åpne punkter
- Client pages receive the whole messages file from the root layout. Sending only the messages each page needs would let the data-name check require zero, instead of comparing with Login.
