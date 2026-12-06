---
title: "Story 5.7: Staff revoke a licence"
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: '8608b1aa5f18e1e3d2c60c039fcb878d307f70f4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Staff cannot withdraw a licence: a licence row can only be created, so the agency has no way to take an image back from a client while keeping the record for billing (FR-25, FR-24, AD-8, AD-18, AD-20, SC-1 S11–S14, UX-DR-42, UX-DR-46).

**Approach:** Add revoke columns to `licences` and one module write `revokeLicences`. The staff Details panel's more-actions menu (panel and image page) gets "Revoke licences", which opens a danger confirm dialog listing the image's active licences (all ticked; untick to revoke for one client) with a required reason. The staff transaction log and the client Licences tab show revoked rows.

## Boundaries & Constraints

**Always:**
- `licences` gains `revoked_by` (→ users, restrict), `revoke_reason` text, `credit_flagged` boolean not null default false; a check keeps `revoked_at`, `revoked_by` and `revoke_reason` all null or all set. Never delete a licence.
- `revokeLicences(actor, { imageId, licenceIds, reason })` (staff only): reason trimmed, 1–1000 chars, else Validation `errors.revokeReasonRequired` (S11); 1–500 ids. One transaction: conditional update of the listed licences of that image with `revoked_at is null` → `revoked_at now()`, `revoked_by` actor, the reason, `credit_flagged = price_minor > 0` (S13). Fewer rows updated than ids → Conflict, nothing written. Then, in the same tx, `images.removeRevokedClients(tx, imageId, clientIds)` deletes those clients from `image_clients` and bumps the image's `version` (AD-8, AD-20).
- Access needs no change: a revoked licence already counts as none (`visibility.ts`), so a client with no other access gets Not found for the image and its download (S12); a public or still-listed image follows its normal row. A later share and download or purchase creates a new licence; the revoked row stays revoked (S14).
- Dialog (UX-DR-46, Designsystemet `Dialog`, like `unsaved-dialog.tsx`): heading "Revoke licences?"; one checkbox per active licence ("{client}, {price or Free}, {date}"), all ticked; a note by visibility (public: stays available under its normal access row; restricted: removed from the client list; internal: can no longer see it); "Paid licences are flagged for a possible credit." when one is paid; Reason textarea. Danger "Revoke licences" first, disabled with its reason shown until a reason is entered and one licence is ticked; then "Go back"; Escape = Go back. Success announces "{n} licences revoked" in the panel status line; Conflict refreshes.
- The menu item shows only in view mode when the image has active licences; the more-actions button's accessible name says "archive, revoke licences" / "restore, revoke licences" then.
- Staff log: a Status column, "Active" or a "Revoked" tag plus a "Credit flagged" tag when flagged, and "By {name} on {date}: {reason}". Client Licences tab: revoked rows add "Removed by the agency" under the title. Strings in `messages/en.json`; WCAG 2.1 AA; 360 px.

**Never:** No client card entry (2.5 not built), no un-revoke, no change to grant/checkout/access rules, no seed change, no credit amount or invoicing, no revoke of another image's licence through this call.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Revoke one | restricted image, 2 holders, revoke A | A revoked with who/when/reason; A off the list; B untouched; version +1 | N/A |
| S11 | reason blank or spaces | nothing written | Validation `errors.revokeReasonRequired` |
| S13 | paid and free licence revoked | paid `credit_flagged` true, free false; both stay in the log | N/A |
| Twice / race | id already revoked, or of another image | nothing written | Conflict |
| S12 | internal or restricted image, revoked, no other access | `getClientImage` null; client-copy route 404; history row "Removed by the agency" | N/A |
| Public | public image revoked | still visible and buyable again (A2) | N/A |
| S14 | re-listed and downloaded/bought again | new active licence; old row still revoked | N/A |
| Contact | contact calls `revokeLicences` | nothing written | Forbidden |

</frozen-after-approval>

## Code Map

- `src/db/schema/licences.ts` -- add the three columns and the check; `npm run db:generate` → `src/db/migrations/0014_*.sql`. Never edit applied migrations.
- `src/modules/licences/revoke.ts` (new) -- `revokeLicences`; opens `getDb().transaction`. Export from `index.ts`.
- `src/modules/images/publish.ts` -- `removeRevokedClients(tx, imageId, clientIds)` next to `applyAccess`; export from `images/index.ts` (cross-module writes take `tx` first).
- `src/modules/licences/count.ts` -- replace `activeLicenceCount` with `listActiveImageLicences(actor, imageId)` → `{ id, clientName, priceMinor, currency, createdAt }[]` oldest first; `load-image.ts` passes `activeLicences` as that list, and `access-controls.tsx` uses `.length` (update `details-panel.test.ts`, `access-controls.test.ts`, `upload/batch-settings-form.tsx` passes `[]`, `role-assertions.test.ts:96`, `licences.test.ts:442`).
- `src/modules/licences/log.ts` -- `LicenceLogRow` gains `revokedAt`, `revokedByName` (alias-joined users), `revokeReason`, `creditFlagged`; `ClientLicenceRow` gains `revoked: boolean`.
- `src/app/(staff)/library/actions.ts` -- `revokeLicencesAction({ imageId, licenceIds, reason })`, zod, `toFormState`, `revalidatePath("/library", "layout")` and `revalidatePath("/licences")`.
- `src/app/(staff)/library/revoke-dialog.tsx` (new) + `details-panel.tsx` -- menu item, dialog state, `saved` gains `"revoked"` with count.
- `src/app/(staff)/licences/page.tsx`, `src/app/(client)/licence-history/page.tsx`, `src/app/globals.css` -- the revoked rows.
- `messages/en.json` -- `library.revoke.*`, `library.panel.*` keys, `licences.status*`, `licenceHistory.removed`, `errors.revokeReasonRequired`.

## Tasks & Acceptance

**Execution:**
- [x] Schema + migration, `revoke.ts`, `removeRevokedClients`, `listActiveImageLicences`, log fields -- with `licences.test.ts` covering every matrix row against the real DB (S12 via `getClientImage`, S14 via re-list + grant).
- [x] Action, dialog, panel, both log pages, CSS, `en.json` -- with `actions.test.ts` (validation, S11 message) and a render test of the dialog (confirm disabled until reason; public note).
- [x] e2e `tests/e2e/revoke.spec.ts` on a fresh client and image: buy, revoke one with a reason in the dialog (confirm disabled before), staff log shows Revoked, by, reason and Credit flagged; contact gets Not found on the image page and the download, history shows "Removed by the agency". Add `/library/<id>` dialog open state to `a11y.spec.ts` if cheap; update `licence-history.spec.ts:73` comment.

**Acceptance Criteria:**
- Given the README test command, then all Vitest and Playwright tests pass, and lint and typecheck are clean; README test counts and the FR-25 row are updated.
- Given an image without active licences, then the more-actions menu has no Revoke item.

## Implementation Notes

- `load-image.ts` passes `listActiveImageLicences`'s rows with one extra field, `priceLabel` (type `ImageLicence`), formatted server-side with `formatPrice`. The dialog is a client component and may not import `@/modules/licences/money` (the role-assertion test forbids deep module imports from `src/app`, and the module index holds server code). The date is formatted in the dialog with `@/modules/shared/time`, which the rule allows.
- Existing tests that revoked by setting `revoked_at` alone (`access.test.ts`, `licences.test.ts`) now call `revokeLicences`, since the new check needs who, when and why together.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | verification-gap, blind | Partial selection (untick) never tested; sending all licences would pass | medium | Pre-verified: render test never toggles, e2e has one holder | patch |
| 2 | blind | Public note wrong for an archived public image | medium | Note chosen by visibility only; S3 hides archived images from clients without a licence, so "stays available" is false | patch |
| 3 | blind, edge-case | Escape closes the dialog while pending; a later refused-reason error goes to a closed dialog | low | `Dialog onClose={onCancel}` not gated by `pending`; fix is a one-line guard | patch |
| 4 | blind | Action comment says both licence pages are refreshed; /licence-history is not revalidated | low | Comment only; the client page is per-request (requireContact) | patch |
| 5 | verification-gap, blind | Panel's Conflict branch (close, show error, refresh) untested | low | Pre-verified; needs two staff sessions or a mid-dialog DB write; server guard is tested at module and action level | defer |
| 6 | blind | Staff grants with a price are flagged for credit | low | The frozen intent fixes `credit_flagged = price_minor > 0`; no app path creates a staff grant (grantLicence asserts a contact) | reject |
| 7 | blind | Revoking a public image silently removes the client from image_clients | false | applyAccess deletes the list whenever the image is not restricted, so a public image has no list rows | reject |
| 8 | blind | Dialog Alert not announced to screen readers | low | Same Alert pattern as the panel; reachable only by an unexpected error since the textarea caps at 1000 | reject |
| 9 | blind | Public-image case not tested end to end | low | Matrix row covered against the real DB in licences.test.ts | reject |
| 10 | blind | removeRevokedClients exported without a role check | low | Cross-module writes take tx and run inside the owning use case (AD-20); exemption documented in role-assertions.test.ts | reject |
| 11 | blind | Status cell could read "By  on …" when the revoker name is null | false | The check forces revoked_by when revoked_at is set; FK restrict keeps the user; `??` only satisfies the left-join type | reject |
| 12 | blind | Spec in-review vs sprint-status in-progress; 5-6 still `review` after merge | low | 5-7 mismatch is the expected mid-review state (step 5 syncs); 5-6 is not this story | defer |
| 13 | blind | Migration CHECK fails on rows with revoked_at only | low | No app path ever set revoked_at before; test DB is reset each run | reject |
| 14 | blind | Reason validated before ids; order untested | low | Both are refusals that write nothing; no user-visible harm | reject |
| 15 | edge-case | New licences appear unticked if the prop changes while the dialog is open | low | Only a conflict refreshes, and it closes the dialog first; needs a concurrent grant during the open dialog | reject |
| 16 | verification-gap | Unescaped client name in a RegExp in revoke.spec.ts | low | Test names are generated by the helper; no metacharacters today | reject |

## Design Notes

Revoke lives in the shared Details panel menu, as in the UX prototype, so it is on the image page (the AC) and in the Library panel at no extra cost. Ticking clients in one dialog covers both "one client" and "all holders". The Conflict check on the row count makes a double submit or two staff revoking at once safe without a lock: the conditional update is the guard.

## Verification

**Commands:**
- README test command (Docker `crm-dam-test`: `unit` then `e2e`) -- expected: all pass
- `npm run lint && npm run typecheck` -- expected: clean
