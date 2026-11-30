---
title: "Story 4.6: Every read rule of the access table is proven through real routes"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '72c5271179f4b756c8f8be326607931f3aef7429'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `client-access.spec.ts` walks A1–A13 and S4 through the image page, checkout, thumbnail, preview, the My images list and the Find images wall as Jonas and Emil. It does not walk them through search, the My images count or the `/my-images?image=` page. S1 and S2 are tested only as a page reload to Login, never on a file route. S3 is tested only on static seed rows. No test names SC-1 (FR-22, FR-5, FR-6, NFR-2a, AD-7, SC-1).

**Approach:** Add the missing surfaces to the table-driven matrix test. Add one new spec (`access-rules.spec.ts`) that proves S1, S2, S3 and SC-1 through real routes on rows made by fixture factories, never on the matrix rows. Story 4.6 adds tests only; the app code does not change.

## Boundaries & Constraints

**Always:**
- Matrix per row and per contact (Jonas/Fjordkaffe, Emil/Nordlys). The image page, thumbnail and preview behave as now. `/my-images?image=<id>` → 200 if own, otherwise 404. `/find-images?q=<distinctive title word>` shows the title only when the row is visible, and `/my-images?q=<word>` only when it is own; when hidden, the result also holds no id. The expectation comes from the existing `visibleTo` and `ownedBy` derivation, never from a hand-written list.
- Counts: My images shows exactly "{n} images, newest first", where n is the number of own seed rows, for both contacts. The existing Find images count test stays.
- S1: a logged-in factory contact is deactivated by staff. Their next request to Find images, My images, the thumbnail and the preview of an image they could see is a redirect to Login (checked with `maxRedirects: 0`) with no image data in the body. Decision (user, 2026-11-30): the first request after the change goes to `/login?reason=inactive`; it ends the session (`sessions.ts:82` deletes a refused session), so later requests go to plain Login. S1 makes its first request to a file route and S2 to the image page, so both guards meet the inactive check. The app is unchanged.
- S2: a factory client with a logged-in contact is set inactive. The same routes refuse that contact the same way.
- S3: a factory paid image is licensed by Jonas, then archived by Ida. Jonas still gets the page, thumbnail and preview (200) and sees it in My images. Emil gets 404 on them and does not find it in search.
- SC-1: a factory image restricted only to a factory client B. Contact A (Jonas) gets 404 on the page, thumbnail, preview and `/checkout`, and a search for its unique title finds no match ("No images match your search and filters."). Contact B sees it. That B's view passes is what gives A's 404 its meaning.
- S4 stays covered by matrix row `s4` and S6 by `role-separation.spec.ts`. A header comment in `access-rules.spec.ts` maps each rule to its test.
- Factories: `createClientWithContact(browser)` (Ida creates a client and a contact; the contact sets a password from the setup link and is logged in, in its own context) and `publishImage(browser, filename, { title, visibility, clients, price })`, which generalises `publishPaidImage`. Both live in `tests/e2e/helpers.ts`. `clients.spec.ts` reuses the moved `addClient`/`addContact` helpers instead of keeping its own copies.
- New tests that create rows run in the "app" project, never in "seeded library", so the seeded counts stay exact. Each e2e run starts from a test DB freshly reset, migrated and seeded (`test-reset` → `app-test`), as now.

**Never:**
- No change to `src/`, no migration, no seed change. Never mutate a matrix row (A1–A13, S4) or a seeded client or contact. No new UI strings.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Visible row via search | Jonas, `q=` A2 word | A2 tile in result | N/A |
| Hidden row via search | Jonas, `q=` A7 word | no A7 title or id | N/A |
| Own deep link | Jonas `/my-images?image=` A3 / A2 | 200 / 404 | N/A |
| Deactivated mid-session | factory contact, then deactivated | first request → login?reason=inactive, later ones → Login | no image data in the body |
| Archived after licence | factory image, Jonas licensed | Jonas 200, Emil 404 | N/A |
| Restricted to other client | factory image → client B | A: 404 + no search hit; B: 200 | N/A |

</frozen-after-approval>

## Code Map

- `tests/e2e/client-access.spec.ts` -- the matrix. Per-row test at `:96`, `get()` with an Origin header at `:89`, `visibleTo`/`ownedBy` at `:43-60`, `TITLES` at `:18`. Add a `SEARCH_WORDS` map, one word per row that is unique in the seed titles (e.g. `jellyfish` is not unique: A1 and locationPng share it). It runs in "seeded library" (`playwright.config.ts`).
- `tests/e2e/helpers.ts` -- `loginAs`, `fillLogin`, `chooseOption` and `publishPaidImage` (`:39`). Turn `publishPaidImage` into a wrapper over `publishImage`. Restricting uses `panel.getByLabel("Add client").selectOption({ label })` (`library.spec.ts:42`).
- `tests/e2e/clients.spec.ts:127` `addClient` and `:240` `addContact` (returns the setup link) -- move them to helpers. The setup flow: `goto(link)`, fill "New password", "Set password" → `/overview` (`:291-300`). Deactivate and set-inactive buttons: `:67`, `:193`.
- `src/modules/auth/guards.ts:9` -- an inactive session → `redirect('/login?reason=inactive')`, also in Route Handlers (thumbnail/preview use `requireUser`). The guard needs no change.
- `src/app/api/images/derived-file.ts` -- 404 for a contact without access; `Cache-Control: private, no-store`.
- `tests/e2e/role-separation.spec.ts` (S6) and the `checkout.spec.ts` buy flow -- reuse the `buy()` pattern for S3.

## Tasks & Acceptance

**Execution:**
- [x] `tests/e2e/helpers.ts` -- add `addClient`, `addContact`, `createClientWithContact` and `publishImage`; keep `publishPaidImage` as a thin wrapper -- the shared fixture factories.
- [x] `tests/e2e/clients.spec.ts` -- import the moved helpers and delete the local copies -- no duplicate helpers.
- [x] `tests/e2e/client-access.spec.ts` -- per row: the `/my-images?image=` status and search on both walls; a My images count test per contact -- the remaining read surfaces.
- [x] `tests/e2e/access-rules.spec.ts` -- S1, S2, S3 and SC-1 through real routes on factory rows, with a header mapping each rule (S4 → `client-access`, S6 → `role-separation`) -- the edge rules.

**Acceptance Criteria:**
- Given the full e2e run, when it finishes, then every Playwright project passes and the seeded-library counts stay exact.
- Given `access-rules.spec.ts`, when it is read, then each of S1, S2, S3, S4, S6 and SC-1 names the test that covers it.

## Implementation Notes

- Implemented inline in the main session (no subagent), as in 4.5.
- `helpers.ts`: `addClient`, `addContact` (moved from `clients.spec.ts`), `createClientWithContact(browser, prefix)` (a new client and contact; the contact sets a password from the setup link in its own context) and `publishImage(browser, filename, { title, visibility, clients, price })`; `publishPaidImage` is now a wrapper.
- `client-access.spec.ts`: per row and contact, `/my-images?image=` (200 if own, else 404) and search on Find images and My images. The query is the full title (every term is in a client search field), and the tile is found by id, because the page echoes the query in the search box. New test per contact: the exact My images count.
- `access-rules.spec.ts` (app project): S1, S2, S3 and SC-1 on factory rows, with a header mapping S4 to row `s4` and S6 to `role-separation.spec.ts`.
- Found in the first runs: the redirect shell of a refused page repeats the request URL, so the id check skips paths that hold the id. A refused session is deleted, so only the first request shows `reason=inactive`. That was a deviation from the frozen intent; the user decided to amend the spec (see Boundaries).
- After the review patches: tsc and lint clean; unit 60 files / 842 tests passed; e2e 201/201 passed in all three projects.
- A fresh worktree needs `npm ci` and `npx next typegen` before `tsc`.
- Verification: tsc and lint clean; e2e 201/201 passed (run 3; runs 1–2 failed only on the S1/S2 checks above, and the `clients` project did not run).

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | VG, EC | The My images count test uses `toContain`, so Jonas's "6 images" also passes on "16 images" | medium | Jonas's Find images count is 16; a count taken from the visible condition would pass | patch (anchored regex) |
| 2 | BH | S3 licenses as seeded Jonas and shows an image to seeded Emil, against "Never mutate … a seeded client or contact" | low | A literal deviation from Boundaries; it is harmless in the app project, but the fix is direct | patch (two factory contacts) |
| 3 | BH | S3 has no control that the other client saw the image before archiving | low | Without it, a publish that failed to make the image Public would still give 404s | patch |
| 4 | BH | S3 does not check the holder's `/my-images?image=` or the other client's My images search | low | One-line additions on surfaces the matrix lists | patch |
| 5 | BH | S1/S2 leave out `/checkout?image=` and `/my-images?image=` | low | Both are client pages behind the same guard; one entry each in the surface list | patch |
| 6 | BH | The S2 header says "all its contacts", but the test has one contact | low | The comment claimed more than the test shows | patch (comment) |
| 7 | BH | `origin()`/`get()` duplicated in two specs | low | The same helper in `client-access.spec.ts` and `access-rules.spec.ts` | patch (moved to `helpers.ts`) |
| 8 | BH | The `client-access.spec.ts` header line is not wrapped | low | Line 14 was 151 characters | patch |
| 9 | BH | `publishPaidImage` repeats `publishImage`'s buffer default | low | A direct deletion | patch |
| 10 | BH | Sprint status `in-progress` vs spec `in-review` | false | Sprint status follows the workflow and is set to `review` when the story is presented (step 5) | rejected |
| 11 | BH | The Spec Change Log is empty although the S1 rule changed; no D-xxx | false | The change is a user decision recorded in the frozen block; the Change Log is for bad_spec loopbacks; D-entries are written by `/wrap-up` (D-013) | rejected |
| 12 | BH | The Code Map still names `SEARCH_WORDS`, and the intent says a "distinctive title word"; the code uses the full title | low | The full title contains the distinctive words, so it is the stricter form of the same check (Implementation Notes). The fix edits the spec | rejected |
| 13 | BH | The verification note is unclear whether the `clients` project ran | false | 201/201 in run 3 covers all three projects | rejected |
| 14 | BH, EC | Pages and contexts leak when a test fails before closing them | low | Failure path only; Playwright closes them with the worker. The fix adds try/finally | rejected |
| 15 | BH | The hidden-row search check cannot tell an error page from no match | low | The status is asserted 200, and the visible rows prove that search matches; a no-match text cannot be asserted because other seed images may match | rejected |
| 16 | BH, EC | `publishImage` accepts clients with Public/Internal, or Restricted with none | low | Test-helper misuse fails loudly (a timeout on "Add client"); a guard adds a branch | rejected |
| 17 | EC | A background request from the contact's open page could take the inactive redirect first | false | No client page polls or refreshes (`setInterval`/`router.refresh`: none in `src/app/(client)`); prefetches happen on load, before staff act | rejected |
| 18 | VG | `my-images.spec.ts:35` has the same substring count check | low | Pre-existing (Story 4.4) | defer |

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass (unchanged).
