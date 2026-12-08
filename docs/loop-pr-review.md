# Review of the PRs merged without human review

Grading check 2026-12-07, action 1. Ten PRs were merged on CI alone (D-114, D-116): the five bmad-loop stories and the five fixes from the deferred-work sweep. The table below is Claude's review of their code. It does not count as a human review: Marthe decides each finding in the **Decision** column, and runs Part 7 of the [manual test plan](manual-test-plan.md#part-7-stories-merged-without-human-review).

| PR | Story / fix | Merge |
| --- | --- | --- |
| #128 | 6.1 Every important action is recorded | `d86c2e0` |
| #129 | 2.5 Staff see everything about a client on one card | `723ffb8` |
| #130 | 5.8 Contacts download several images as one ZIP | `ced444f` |
| #131 | 2.6 Staff manage staff accounts | `2d0b0f3` |
| #132 | 6.2 Staff set the licence price and text | `0439276` |
| #134 | DW-8 Checkout ZIP offers only visible images | `4ab486f` |
| #135 | DW-6, DW-7 Licences ZIP selection: 200 limit and restored ticks | `4d6903b` |
| #136 | DW-5 ZIP entry names: NFC and Windows-safe | `f811702` |
| #137 | DW-4 Settings fields keep their hint in `aria-describedby` | `08dc15d` |
| #138 | DW-10 "Licence settings saved." hides after an edit | `7ba1d56` |

Part 7 was run on 2026-12-07 by Claude in Chrome on a fresh copy of `1b1ba89`: 20 of 20 pass, and R1 and R3 were seen in the app (M7.11, M7.1). That run is also Claude's, not a human one.

Story 2.7 (login delay, #127) and 3.12 (discard draft) had a human code review, but no hand test after the 12-05 pass, so they are in Part 7 too.

Marthe's own review of #130 and #131 is at the end: [Marthe's review of #130 and #131 (2026-12-08)](#marthes-review-of-130-and-131-2026-12-08).

## How it was reviewed

Claude read each PR's diff without the migration snapshots, specs and tests, then checked the code on `main` (`1b1ba89`) where a change depends on another: action-log calls across modules, the ZIP route and builder, the staff status lock, the licence-price lock in checkout. No code was run in this review. The tests are not re-reviewed here; CI ran them on every PR.

## Findings

Ranked by severity. **Decide** means it is not a bug, but a choice someone made for Marthe that she should make herself.

| ID | PR | Finding | Severity | Suggested action | Decision |
| --- | --- | --- | --- | --- | --- |
| R1 | #131 | **DW-9 was closed by the AI sweep, not by a person.** A staff user can deactivate themselves: their sessions end at once and they are locked out until another staff user reactivates them. Setting a status to what it already is still writes a `user.status_change` entry. The sweep marked DW-9 `done` as "rejected on purpose in the Story 2.6 review", which was also an unattended AI session. The last-active-staff refusal itself works (`lockLastActiveStaff`, `src/modules/accounts/users.ts:58`). | Medium (decide) | Either accept both in a D-entry, or a small `fix/` branch: refuse self-deactivation with a message, and skip the update and log entry when the status is unchanged. | Fix (Marthe, 2026-12-07): refuse self-deactivation, no update or log entry for an unchanged status. `fix/staff-status-guards`. |
| R2 | #131 | **Any staff user can take over any other staff account.** Staff can change another staff user's email (`updateStaffUser`) and make a new setup link for them (`newStaffSetupLink`), then set their password. This follows from v1 having one staff role with no admin, but nothing records that it was accepted. | Medium (decide) | Record it as an accepted v1 risk (D-entry and the README's limits), or refuse these two actions on one's own colleagues until an admin role exists. | Accept for v1 (Marthe, 2026-12-07): [D-124](process/decisions.md#d-124-v1-accepts-four-account-risks-that-follow-from-one-trusted-staff-role) and the README's security note. |
| R3 | #127 | **The login limit can lock a known user out.** After 10 failures for one email in 15 minutes, even the right password is refused (`src/modules/auth/login-attempts.ts:8`). Anyone who knows `ida@agency.example` can keep Ida out by typing wrong passwords. This is the usual trade-off of a per-email limit (NFR-2b). | Low (decide) | Accept and note it in the README's security notes. | Accept (Marthe, 2026-12-07): [D-125](process/decisions.md#d-125-the-per-email-login-limit-and-its-lockout-are-accepted-for-v1) and the README's security note. |
| R4 | #130 | **A ZIP holds the client's lock and one database transaction while it builds up to 200 copies.** Every copy is built (ExifTool) inside the transaction, and all copy streams are open at once until the ZIP is written (`src/modules/downloads/client-zip.ts:20`). While it runs, the same client's checkouts and free downloads wait. Already an open item from the auto-loop run. | Low | Accept for v1 (the 200 cap bounds it), and add it to deferred-work.md. | Accept for v1 (Marthe, 2026-12-07): [D-126](process/decisions.md#d-126-three-lock-windows-in-licences-and-downloads-are-accepted-for-v1), DW-22. |
| R5 | #128 | **`setUserStatus` is used only by tests.** Staff use `setStaffStatus` and contacts `setContactStatus`; `setUserStatus` (`src/modules/accounts/users.ts:74`) is exported and kept up to date (it got the lock and the log entry) but no page or action calls it. CLAUDE.md asks for no dead code. | Low | `fix/` branch: move the tests to `setContactStatus` / `setStaffStatus` and remove it, or keep it and say why. | Fix (Marthe, 2026-12-07): `setUserStatus` removed, its tests moved to `setContactStatus` / `setStaffStatus`. `fix/staff-status-guards`. |
| R6 | #132 | **Checkout does not take the licence-type lock.** A price saved in the milliseconds while a checkout transaction runs can let a licence be granted at the old price, and the licence text is read at grant time, so a contact can get a newer text version than the one they read. The window is very small. | Low | Accept for v1. | Accept for v1 (Marthe, 2026-12-07): D-126. |
| R7 | #130, #135 | **The ZIP limit lives in a UI file.** The API route `src/app/api/images/zip/route.ts` and the Licences tab import `MAX_ZIP_IMAGES` from `src/app/(client)/find-images/client-download.ts`. The limit belongs to the downloads module, next to `clientZip`. | Nit | Move it when the file is touched next. | Fix (Marthe, 2026-12-07): `MAX_ZIP_IMAGES` now lives next to `clientZip` in the downloads module and is exported by its index; the Licences page passes it to the client component as a prop. `fix/dw-21-test-gaps`. |
| R8 | #136 | ZIP entry names ending in a dot or a space are kept, so Windows renames them and they can clash (DW-13, still open). | Low | Already tracked in deferred-work.md. | Closed (Marthe, 2026-12-08): DW-13 fixed it in PR #149; [D-137](process/decisions.md#d-137-the-last-pre-freeze-fix-list-f1-f3-f4-f5-f7-the-sharp-pixel-limit-dw-20-and-a-time-boxed-look-at-dw-1718-f8-is-accepted). |
| R9 | #128 | The action log has no page (6.4 and FR-42b are cut), so SC-8 can only be shown from the database. | Info | Part 7 checks it with `psql`. Say so in the reflection report. | Accept (Marthe, 2026-12-07): [D-127](process/decisions.md#d-127-sc-8-is-shown-with-a-database-query-since-the-action-log-has-no-page). Part 7 checks it with `psql`; the reflection report says so. |

## What looked right

- Every write function records its action inside the same transaction as the write, so an action and its log entry commit or roll back together, and the database refuses updates, deletes and truncation of `action_log`.
- The client card counts visible images with the same `visibleTo` rule as the client's own Find images, so staff see exactly what the client sees.
- The ZIP is all or nothing: one image the client may not download fails the whole ZIP, and every licence, log entry and temporary file is rolled back or deleted.
- Staff-only and contact-only functions all assert the role first; a contact's id is never found by the staff-user functions, and the other way round.
- The licence price is parsed with integer maths only, and an unchanged save writes nothing.

## Marthe's review of #130 and #131 (2026-12-08)

Grading check 2026-12-07, action 1. I walked through both PRs with `bmad-walkthrough`, concern by concern, reading the code on `main` in the browser (main includes the later fixes to both stories). Claude then ran four hand tests of each in the running app (Claude in Chrome) while I watched; the database checks were Claude's queries.

### #130 Story 5.8: ZIP download — accepted

What I checked: the route and its Origin check, the all-or-nothing transaction (`copyInTx` shared with single downloads), the ZIP writer, the entry names, the Licences tab and confirmation UI, and the tests.

Hand tests (all pass): the button is disabled with its reason below two ticks; a ZIP of the three location test files has no GPS, City or Country tags (exiftool); a ZIP with an image whose licence was revoked a moment before fails with "no longer available" and records nothing (no log entries, licences or temp files); Kari can ZIP images Jonas bought.

My decisions:
- 200 images per ZIP is fine for v1. If it is too little, we can look at other options later.
- POST with the Origin check: I agree with Claude's verdict, keep it (exact Origin match plus SameSite=Lax cookies are two independent layers).
- Verdict: "That's fine." Accepted as built.

Raised by Claude, no change asked: the shared selection rule and the ZIP button live in other routes' folders (structure only); place names the agency wrote into title and keywords travel with the copy (FR-34, by design); revoking a free public image does not stop downloads (by design, the revoke dialog says so).

### #131 Story 2.6: Staff accounts — accepted, with one change

What I checked: the Settings list, the Server Actions, the staff-only module, the S9 lock against two parallel deactivations, the contact refactor into a shared person form, and the tests (including the parallel-transaction race test).

Hand tests (all pass): "(you)" with no Deactivate on my own row; adding a colleague shows a setup link and refuses the same email in capitals; deactivating ends the colleague's session (0 sessions in the database) and refuses their login; reactivating lets them in; with one active staff user left, the row shows "The last active staff user cannot be deactivated." (no automated test renders this note).

My decision:
- Verdict: "It's fine, except I think the log should specify the action." A deactivate and a reactivate are both logged as `user.status_change` with only the name, so the log does not say which happened. The same holds for `client.status_change` and `contact.status_change`. Fixed after v1: DW-26, issue #183.

Raised by Claude, no change asked: no confirmation step on Deactivate; the inactive-login message says "Contact the agency" also to staff; the staff rows reuse `Contact*` components from `clients/` (naming only).
