# Session 2026-11-29: 2.4-contacts-never-reach-staff-routes

- **Story/task:** Story 2.4 – Contacts can never reach staff routes or data
- **Prompts:** [prompts/2026-11-29.md](../prompts/2026-11-29.md) (17:13–17:37, plus this wrap-up)
- **Transcript:** [transcripts/2026-11-29-3badb547.md](../transcripts/2026-11-29-3badb547.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/966-2026-11-29-17-39-11-2-4-contacts-never-reach-staff-routes.md](../../../.logs/marthekalland3/966-2026-11-29-17-39-11-2-4-contacts-never-reach-staff-routes.md)
- **Branch and PR:** `story/2.4-contacts-never-reach-staff-routes`, #73 (open)
- **Commits:**
  - `ff348f7` test(auth): guard tests prove contacts never reach staff routes or data [S-2.4]
  - `e386cf1` docs(story): story 2.4 spec, review triage and sprint status [S-2.4]
  - `56b37f0` Logg: 2-4-contacts-never-reach-staff-routes

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Leave `accounts.createClient` (and `createUser`, `setPassword`, `ensureStandardLicenceType`) exported as seed/test-only, and fail if `src/app` imports them (deferred from 2.1) | Accepted (spec approval) | Keeps the seed and the test factories simple and makes the exemption checked rather than trusted |
| Add distinctive staff notes to the seed clients, and copy `src/app` into the e2e image | Accepted (spec approval) | The leak checks need data to look for, and the route tree must be readable in the e2e container |
| Keep the ~1,900-token spec whole | Accepted | One goal; splitting the e2e and Vitest parts would split the ACs |
| Spec: client pages must contain none of the data names `staffNotes`, `accountManager`, `clientNames`, `visibility` | Adjusted: a page may hold each name only as often as the public Login page does (user's choice) | The root layout sends the whole messages file to every page, where these names are message keys, so the rule as written could not pass |
| `landingPathFor(actor: Actor)` unchanged | Adjusted: takes `{ role }` | It only reads the role, and an exempt function may not take an Actor |
| 30 review findings (17 after merging duplicates) | Adjusted: 7 fixed, 10 rejected, 0 deferred | Fixed: Route Handlers that forgot their guard were never found; any guard satisfied the Server Action test; actions in `.tsx`, inline or other export forms were skipped; no staff control for Route Handlers; `page.ts`, `route.tsx`, `HEAD` and `OPTIONS` were not discovered; direct imports of module internals were allowed; the README overstated what is called as a contact. Every finding is logged in the spec's triage table. |
| The build workflow's final step makes a local commit | Rejected | CLAUDE.md: commit only when the user asks (`/wrap-up`) |

## Bugs found in AI-generated code
- **The spec's own design had a gap the review caught.** The planned e2e discovery only picked up Route Handlers that call `requireStaff(`. A handler that forgot its guard, the very case the story is about, would never be tested. All three reviewers found it. It was fixed with a static test that every Route Handler method starts with its route group's guard, or is listed as public.
- **The first Server Action test was too weak.** It accepted any guard, including `requireUser()`, which lets contacts in. It also skipped actions in `.tsx` files, inline `"use server"` and other export forms. Found in review and fixed: each action must now use its route group's guard, and any export the test can't read fails by name.
- **A spec rule that could not pass.** The implementing agent found the rule while writing the test: the messages file puts the data names on every page. The user chose the Login-comparison rule.
- **Process slip (no code bug):** my first local verification run failed, because the new worktree had no `node_modules`. It was rerun with lint and typecheck inside the unit container.
- No guard gap was found in the app code itself.

## Decisions
- [D-073](../decisions.md): role-separation guard tests discover routes and exports from the source.
