---
title: 'Story 4.2: Staff archive and restore images, and change access after publishing'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'a415d11da0da219691735df107dc1ffe1f95e1a4'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Staff cannot archive or restore an image from the Library. `archiveImage` exists only for the seed and accepts published images only, and there is no restore. Edit mode also changes visibility and price on a licensed image without saying that sold licences are unaffected (FR-21, FR-24, FR-26, UX-DR-5).

**Approach:** Widen `archiveImage` to drafts, and add `restoreImage` (AD-8 rule) and an active-licence count. In the Details panel's view mode, add a more-actions menu with Archive or Restore. In edit mode, show the consequence line under Visibility and Price when the image has active licences and that group was changed.

## Boundaries & Constraints

**Always:**
- Archive: one conditional `UPDATE … WHERE status in ('published','draft') … RETURNING`, bumping `version`. A draft is archivable only when processing is `ready` or `failed` (a generating draft would strand the generation lease, because the generation save requires `status = 'draft'`). Otherwise throw `Validation("errors.archiveNotReady")` (a new key). Already archived → Conflict; missing → NotFound.
- Restore: one conditional `UPDATE … WHERE status = 'archived'` that sets `status = case when published_at is not null then 'published' else 'draft' end` and bumps `version`. `publishedAt` is never changed. Not archived → Conflict; missing → NotFound.
- Server actions `archiveImageAction` / `restoreImageAction`: `requireStaff()` → zod uuid → one module write → `revalidatePath("/library")`; return `FormState`.
- Active licences = `licences` rows for the image with `revoked_at is null`, read through a new licences-module function (AD-3: the licences module owns that table). Archive, restore and access saves never touch `licences` rows.
- Consequence copy, shown only in edit mode, only when the count is ≥ 1, under the changed group: Price → "Changing the price does not affect the {n} licences already sold." Visibility → "Changing who can see it does not affect the {n} licences already sold; those clients keep the image." Use ICU plural for n = 1.
- The menu trigger is an icon button named "More actions: archive" or "More actions: restore" (a Designsystemet `Dropdown`, as in `account-menu.tsx`). It is shown in view mode only. After the action the panel stays open on the same image with the new status tag, focus returns to the trigger, and the status line says "Image archived" / "Image restored" (`role="status"`).
- Clients: an archived image is gone for clients without an active licence and stays own for licence holders (A11, A12, S3). This already follows from `visibleTo`; prove it after a real `archiveImage` call.
- All strings go in `messages/en.json`. WCAG 2.1 AA.

**Never:**
- No confirm dialog for Archive or Restore (they are reversible, and UX-DR-46 does not list them).
- No hard delete or discard (that is Story 3.12) and no revoke item in the menu (Story 5.7).
- No migration, and no changes to `visibleTo` / `ownedBy` or to the client pages.
- No archive or restore from the Upload page or from tiles.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Archive published | published, any access | archived, version +1, `publishedAt` kept | N/A |
| Archive ready draft | draft, processing ready or failed | archived | N/A |
| Archive generating draft | draft, processing uploading/queued/generating | unchanged | Validation, panel shows a reason |
| Archive twice / parallel | archived, or 5 parallel calls | one write | Conflict (`errors.conflict`); the panel refreshes |
| Restore ever-published | archived, `publishedAt` set | published | N/A |
| Restore never-published | archived, `publishedAt` null | draft | N/A |
| Restore non-archived | draft/published | unchanged | Conflict |
| Unknown id / bad uuid | — | nothing written | NotFound / `errors.validation` |
| Contact calls the action | contact session | nothing written | Forbidden by `requireStaff` |
| Licensed image archived | A12-like: licence for client X | X sees it as own; Y gets not found | N/A |
| Access change, licensed | price paid→free, or public→internal, with 2 licences | line shows n = 2; after save the licence rows are byte-identical | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/images/publish.ts` -- `archiveImage` (widen; update the comment that says "No UI yet"); add `restoreImage` beside it with the same pattern (conditional update, then a read to tell NotFound from Conflict). `publishImage` shows the Validation-reason pattern.
- `src/modules/images/index.ts` -- export `restoreImage`.
- `src/modules/licences/log.ts` or a new `src/modules/licences/count.ts` + `index.ts` -- `activeLicenceCount(actor, imageId): Promise<number>` (`assertStaff`; `count()` where `image_id = $1 and revoked_at is null`).
- `src/app/(staff)/library/actions.ts` -- add the two actions next to `publishImageAction` (same shape).
- `src/app/(staff)/library/page.tsx` -- when an image is selected, also load `activeLicenceCount` and pass `activeLicences` to `DetailsPanel`.
- `src/app/(staff)/library/details-panel.tsx` -- the header gets an actions area with the Dropdown (view mode only, `!edit`). `canPublish` stays `status === "draft"` (so an archived image shows no Publish). Reuse the `saved`/`error` state and the `focusTarget` pattern used by `publish()`. Pass `activeLicences` to `AccessControls`.
- `src/app/(staff)/library/access-controls.tsx` -- add an `activeLicences` prop and render the consequence `<p className="access-hint">` under Visibility (when `changed.visibility`) and under Price (when `changed.priceTier`).
- `src/app/_components/shell/account-menu.tsx` -- the reference Dropdown pattern (`popoverTarget`, `Dropdown.List/Item/Button`).
- `messages/en.json` -- `library.panel.*` (moreActions labels, archive, restore, archived/restored status) and `library.access.consequence.{price,visibility}`; the root `errors.archiveNotReady` key.
- `src/db/seed/seed.ts:141` -- calls `archiveImage` for A11/A12 on published images; this must keep working.
- Tests: `src/modules/images/publish.test.ts:100-125` (the archive suite; the `draft` → Conflict case flips), `src/app/(staff)/library/actions.test.ts` (action pattern), `src/modules/licences/licences.test.ts` (`grantLicence` to create licences), `src/modules/access/client-images.ts` `getClientImage` / `listClientImages` for the client side, `src/test/library-images.ts` `createLibraryImage`, `tests/e2e/library.spec.ts` (Ida flows; creates its own images and never uses matrix rows).

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/publish.ts`, `index.ts` -- widen `archiveImage`, add `restoreImage` -- AD-8 transitions.
- [x] `src/modules/licences/*` -- `activeLicenceCount` -- the number for the consequence line.
- [x] `src/app/(staff)/library/actions.ts` -- `archiveImageAction`, `restoreImageAction`.
- [x] `src/app/(staff)/library/page.tsx`, `details-panel.tsx`, `access-controls.tsx`, `messages/en.json` -- the menu, status feedback and consequence lines.
- [x] `src/modules/images/publish.test.ts` -- every I/O row for archive and restore, including parallel restore and an unchanged `publishedAt`.
- [x] `src/modules/access/access.test.ts` (or a new `archive-access.test.ts`) -- archive a licensed published image through `archiveImage`: the licence holder gets it from `getClientImage` and the lists as own; another listed or public client gets null and a lower count; restore brings it back.
- [x] `src/modules/images/edit.test.ts` -- `saveImageEdits` changing price and visibility on a licensed image leaves every licence row unchanged; `activeLicenceCount` ignores revoked rows (licences tests).
- [x] `src/app/(staff)/library/actions.test.ts` -- actions: bad uuid → validation, contact → refused, happy path.
- [x] `tests/e2e/library.spec.ts` -- Ida archives a published image from the menu: the Archived tag shows, it is found with Status = Archived, and Restore returns it to Published. A licensed image in edit mode shows the price line after the price is toggled.

**Acceptance Criteria:**
- Given a published or ready draft image, when staff choose Archive in the more-actions menu, then the tag reads Archived and the image is listed under the Archived status filter.
- Given an archived image, when staff choose Restore, then it becomes Published if `publishedAt` is set, else Draft.
- Given an archived image, when a client without an active licence asks for it in any list, count or page, then it is not found, while a licence holder still has it as own.
- Given a published image with 3 active licences, when staff change its price in edit mode, then "Changing the price does not affect the 3 licences already sold." shows, and after saving all 3 licences are unchanged.

## Implementation Notes

- `activeLicenceCount` lives in a new `src/modules/licences/count.ts`; both new exports are classified as staff-only in `src/modules/role-assertions.test.ts`.
- The more-actions trigger is a tertiary icon button with a new `MoreIcon` (three dots) in `src/app/_components/shell/icons.tsx`. The `Dropdown` is controlled (`open`/`onOpen`/`onClose`) so it closes when an item is chosen; Designsystemet's popover does not close on an inner click.
- The panel's `saved` flag became `"saved" | "archived" | "restored" | null`, so the one `role="status"` line announces all three.
- The client-side archive proof is `src/modules/access/archive-access.test.ts` (public paid + restricted-to-both, licensed to one client; count compared as a holder-minus-other difference, robust to concurrent publishes).
- Matrix audit (orchestrator): the "line shows n = 2" row had only an n = 1 e2e check. A new `src/app/(staff)/library/access-controls.test.ts` renders `AccessControls` with 2 licences and checks each line appears only under its changed group, and not at all with 0 licences.
- `archive-access.test.ts` failed once in four full runs: offset paging newest first can skip a row while other test files archive images concurrently. The list checks now use three full reads (present if any read has it, absent if none does). Afterwards 3/3 unit runs passed and e2e passed 176/176.
- Review pass 1 patches (#1–#4) applied: the visibility line also shows when only the restricted list changes; Edit is disabled while an action is pending; `archiveImage` reports `archiveNotReady` only for an unfinished draft, else Conflict; a new e2e test covers the stale-panel conflict and refresh.
- Verification after the patches: tsc and lint clean; unit 55 files / 813 tests passed; e2e 177/177 passed twice. Three e2e runs before that failed at the first login (staff stayed on `/login`, 175 did not run). An unchanged `main` checkout passed 174/174, and after `docker compose -p crm-dam-test --profile test down` and a rebuild this branch passed. Probable cause: the `crm-dam-app:local` image tag is shared across worktrees, and app-test ran a stale image (not verified further).
- Known edge (not changed): with a Status filter set, restoring an image that was the only match leaves the wall empty, and `page.tsx` renders no panel when the filtered total is 0, so the panel closes in that case.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | BH, EC | Removing a client from a licensed Restricted image shows no consequence line | medium | `access-controls.tsx` shows the visibility line only on `changed.visibility`; a client removal sets only `changed.clients`, yet it changes who sees the image | patch |
| 2 | EC | Edit is clickable while Archive/Restore is pending | low | `details-panel.tsx`: only the menu trigger has `disabled={pending}`; edit mode can open mid-action and the "more" focus target then has no element. A one-attribute fix | patch |
| 3 | EC | Archive misses, then the draft turns ready: reports `archiveNotReady` instead of Conflict | low | `archiveImage`'s explanatory read only checks `status === "draft"`; the fix is a direct correction (read `processingState` too) | patch |
| 4 | VG | The panel's conflict branch (`router.refresh()`) has no test | medium | Only the success path clicks the menu (e2e); `actions.test.ts` checks the returned key but never renders the panel | patch |
| 5 | BH, EC | Restoring/archiving the only match under a Status filter closes the panel | low | `page.tsx` renders no panel when the filtered total is 0; the same happens today after other edits (pre-existing page behaviour) | defer |
| 6 | VG | An archived never-published draft counts as "Published" in an Upload batch | low | `batch-progress.ts:171-172` maps `archived` → `published`; now reachable for archived drafts. Rare (archive a draft while its batch is reviewed), and the fix needs `publishedAt` on `UploadRow` and a new kind | rejected (raised to the user) |
| 7 | BH | `sprint-status.yaml` still shows 4-1 `review` and 4-2 `in-progress` | false | 4-2 moves to `review` at the end of this workflow; 4-1's status is not this story's change | rejected |
| 8 | BH | Spec change/triage logs empty while the spec is in review | false | This table is the triage log; no bad_spec loopback happened, so the change log stays empty by design | rejected |
| 9 | BH | No D-xxx for archive-drafts and no-confirm | false | Decisions are written in the main folder's `docs/process/decisions.md` at `/wrap-up` (D-013/D-016), never in a code diff | rejected |
| 10 | BH | Archive is offered for an unfinished draft | false | The frozen I/O matrix asks for exactly this: Validation and the panel shows the reason | rejected |
| 11 | BH | Editing an archived image is undecided | false | `saveImageEdits` saves "an image in any status" and "never changes `status`" (`edit.ts:196-202`) | rejected |
| 12 | BH | Restoring a never-published image is not tested in the panel | low | Module and transition are tested (`publish.test.ts`); the panel's Publish button follows the pre-existing `canPublish = status === "draft"` | rejected |
| 13 | BH | The licensed e2e test makes the fixture user Jonas buy a licence | false | Each e2e run starts from a freshly seeded DB, and `checkout.spec.ts` already checks out as Jonas | rejected |
| 14 | BH | The AC's n = 3 is not tested | low | ICU `other` is covered with n = 2 (unit) and `one` with n = 1 (e2e); n = 3 takes the same branch | rejected |
| 15 | BH | `countDifference()` null gives an unclear failure | low | Developer-only, on an already-flaky run; the assertion still fails | rejected |
| 16 | BH | `activeLicenceCount` runs sequentially on every panel load | low | One indexed count (`licences_image_id_idx`); negligible | rejected |
| 17 | EC | Archive/Restore returning NotFound leaves a stale panel | false | No image delete exists in v1 (discard is Story 3.12) | rejected |

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass.
- `npx tsc --noEmit && npm run lint` -- expected: clean.
