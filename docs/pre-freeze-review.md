# Pre-freeze code review of `main`

A `bmad-code-review` of the merged code on `main` (`1207d2d`), run on 2026-12-07 before the freeze at the end of 2026-12-10. It reviewed the files as they stand, not a diff. Sixteen reviewer subagents ran: Blind Hunter, Edge Case Hunter, Verification Gap and an Acceptance Auditor (against the stories' acceptance criteria in `epics.md`). Each of the four layers ran once per scope group:

| Group | Scope |
| --- | --- |
| A | Access rules (visibility × price): `src/modules/access/`, the `images` read paths, the `(client)` routes and the image file routes |
| B | Cart, checkout, grant, revoke, licence settings and downloads, including the ZIP |
| C | Auth (guards, sessions, setup links, login delay, return-to, origin) and accounts (staff and contact status) |
| D | The upload path (`src/modules/media/`, upload actions) and the action log inside publish, edit and upload |

Claude triaged every finding against the code. This document is Claude's review: Marthe decides each open row in the **Decision** column.

**Result:** no access rule leak. Every client read, file route, copy, ZIP and cart path goes through `visibleTo` / `getClientImage`. One bug was fixed (M1). Four accepted-risk proposals wait for a decision, three items were deferred (DW-19 to DW-21), and about 30 findings were rejected with a reason.

## Must fix before the freeze

| ID | Finding | Where | Decision |
| --- | --- | --- | --- |
| M1 | **The client Overview showed revoked licences as active** (boundary of Stories 4.8 and 5.7). A revoked row kept its price and title link, with no "Removed by the agency" mark, while the Licences tab marked the same row (S12). | `src/app/(client)/overview/page.tsx:157-173` | Fixed on `fix/overview-revoked-licences`: the row is marked as on the Licences tab, and `revoke.spec.ts` checks it. The count line still counts every row the Licences tab lists, revoked ones included. |

## Accepted risk (proposed, to be decided)

| ID | Finding | Where | Failure scenario | Proposed rationale | Decision |
| --- | --- | --- | --- | --- | --- |
| A1 | Revoke does not take the client's advisory lock (5.7 vs 5.3 and 5.8). | `src/modules/licences/revoke.ts:31-36`; `src/modules/downloads/client-copy.ts:28`, `client-zip.ts:21` | A revoke that commits while a 200-image ZIP is being built still lets through copies whose access check ran before it. | Revoke governs later access. A download whose access check came before the revoke committed may finish, and the licence record is correct either way. | Accept (Marthe, 2026-12-07): [D-126](process/decisions.md#d-126-three-lock-windows-in-licences-and-downloads-are-accepted-for-v1). |
| A2 | Deactivating a contact or client ends no sessions, and no deactivation cancels open setup links (2.3 vs 2.6). | `src/modules/accounts/contacts.ts:167-179`, `clients.ts:139-146`; enforced in `src/modules/auth/sessions.ts:143` and at redeem (`setup-links.ts:76`) | If staff deactivate a contact and reactivate them before the contact's next request, the old session still works. An unused setup link from before the deactivation works again after reactivation if it is under 7 days old. | Deactivation is enforced on every request and at every redeem. Reactivating is a deliberate staff act that also restores the earlier sessions and links. | Accept (Marthe, 2026-12-07): [D-124](process/decisions.md#d-124-v1-accepts-four-account-risks-that-follow-from-one-trusted-staff-role). |
| A3 | Changing a contact's or staff user's email keeps their sessions and password. | `src/modules/accounts/contacts.ts:144-162`, `staff.ts:82` | Staff change the email to hand an account to a new person. The old holder stays logged in and knows the password. | An email change is for the same person (FR-2). To hand an account over, deactivate it and add a new contact. Could share R2's D-entry. | Accept (Marthe, 2026-12-07): D-124, shared with R2. |
| A4 | A deactivated account manager blocks edits of their clients. | `src/modules/accounts/clients.ts:89-94`; `src/app/(staff)/clients/[id]/edit/page.tsx:15` | Ida is deactivated. Editing a client she manages is refused with "Choose an account manager from the active staff users." | The refusal says what to do. Reassigning clients at deactivation is out of scope for v1. | Accept (Marthe, 2026-12-07): D-124. |
| R3+ | Addition to R3 (`loop-pr-review.md`): a password set from a setup link does not clear the login delay. | `src/modules/auth/setup-links.ts:59-87`; `login-attempts.ts:42` | Ida is locked out by someone else's wrong passwords. She sets a new password from a link and is logged in, but after logging out she is refused again until the 15-minute window passes. | The same as R3. | Accept (Marthe, 2026-12-07): [D-125](process/decisions.md#d-125-the-per-email-login-limit-and-its-lockout-are-accepted-for-v1), with R3. |

## Later (deferred-work.md)

| ID | Finding | Where |
| --- | --- | --- |
| L1 = DW-19 | An image stays `generating` after a restart that comes within its 60 s lease; no path can then edit, retry or discard it. | `src/modules/images/generation.ts:204-210` |
| L2 = DW-20 | The staff copy keeps some of the original's date and place tags (staff only; the client copy starts from `-all=`). | `src/modules/media/copy-metadata.ts:76`, `:117-131` |
| L3 = DW-21 | Test gaps on the boundaries: the Licences tab's revoked check, the Login Server Action, the `readEmbeddedMetadata` guards, and `discardDraft` when deleting files fails. | see DW-21 |

## Already known: confirmed, with new evidence

- **R6** (`loop-pr-review.md`): confirmed. The checkout page shows the text it reads at `checkout/page.tsx:17`, while `checkOutCart` compares only type, price and currency (`checkout.ts:64`). The free first download also reads the current text when it grants (`grant.ts:62-66`, via `client-copy.ts:57`).
- **Epic 6 retro P1 (no-op logging rule):** two more places.
  - `updateDraftField` bumps the version and records `image.metadata_edit` when a keyword add is skipped as a duplicate or a remove deletes nothing (`images/edit.ts:158-177`).
  - `applyBatchSettings` records `image.access_change` for every draft (`images/batch-settings.ts:180-202`). That includes unchanged drafts and drafts still `uploading` that are later rejected and deleted.
- **Epic 3 retro A1 (keyword lower-casing in five places):** the shared-keyword insert in `images/uploads.ts:164-168` has no `onConflictDoNothing`, so a JavaScript-vs-Postgres case mismatch would fail the whole `startUpload`.
- **R4** confirmed at `downloads/client-zip.ts:20-25`; **R7** at `api/images/zip/route.ts:6`.
- **#78:** `LOCATION_TAG` is unchanged at `media/location-check.ts:6`.

## Priority list for the rest of the freeze

Ordered by what an examiner could hit or grade, then by effort. Decided by Marthe on 2026-12-07 (see the D-entry for this review).

1. **Fix #78** (`fix/location-check-chromaticity`). It is the largest user-facing bug still open: real photos with an ICC profile cannot be uploaded at all. Fixing it closes the epic-3 retro action 2 and PRD Open Question 3. About 1 h, plus running pilot images 11 and 12 again.
2. **Decision session (docs only):** D-entries for A1–A4 and the R3 addition, the open Decision cells in `loop-pr-review.md` (R2, R3, R4, R6, R9), and the Log-out gap (epic-3 retro action 5). About 1 h.
3. **One no-op rule for the action log** (epic-6 retro P1 plus the evidence above): decide it in step 2, then a small `fix/` branch if one rule is chosen. About 1.5 h.
4. **DW-19:** fail every `generating` row at startup. About 45 min.
5. **DW-21:** the test gaps. About 2 h.
6. **R7:** move `MAX_ZIP_IMAGES` into the downloads module. 15 min.
7. **DW-20:** the staff copy's leftover tags. After the freeze.

The code alternatives to A1–A4 (a client lock in revoke, ending sessions and cancelling links on deactivation) are needed only if a proposal above is rejected.

## Rejected (summary)

- **Blind-layer "no tests" findings:** false. Those layers saw source files only; the tests exist and CI runs them.
- **Possible access leaks:**
  - `canDownload` for a public free image needs no separate published check, since `visibleTo` requires published unless the image is own.
  - `getClientCopySource` is only ever passed `getClientImage`'s result.
- **Checkout edge cases:** a `"90 → 90"` price message, missing terms, and carts over 200 lines are unreachable with one seeded licence type or unlikely. A line added in another tab was added by the contact themselves.
- **`grantLicence` returning `undefined`:** checkout turns `created: false` into `AlreadyHeld`, and the free-download path ignores the result.
- **Overview "New" missing licence-only and restored images:** v1 has no staff-grant path, and a restored image was seen before.
- **Location text to the AI with place names off:** the code meets Story 3.7's AC, which filters only location fields. The filename is not one.
- **Staff-copy GET under SameSite=Lax:** a forged request only causes a download in the staff user's own browser and a log entry. Nothing leaks.
- **Single-tenant scoping, table growth and batch-list paging:** out of v1's scope.
- **Low and unlikely:** numeric-looking text tags, an inverted date filter, `Secure` depending on `APP_ORIGIN`, a double submit of Add contact, the "Copied" status.
