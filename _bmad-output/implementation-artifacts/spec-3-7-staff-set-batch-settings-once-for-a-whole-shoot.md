---
title: 'Story 3.7: Staff set batch settings once for a whole shoot'
type: 'feature'
created: '2026-12-05'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '7556a0126c91e68a3ebd3a0bc5edc04ed8b42ea0'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every new batch gets internal-only, free, AI metadata and no shared keywords, so staff fix 50–100 images one by one (FR-9, FR-12, AD-9, AD-10, SC-13, UX-DR-26, UX-DR-46).

**Approach:** "New batch" shows a settings form above the drop zone: visibility (clients for Restricted), price, AI or manual metadata, place names to the AI, and shared keywords. The settings are stored on the batch when its first files start, and copied onto each image row as it is created. Generation and upload read only the image's own columns. An open batch shows a settings summary under its title with "Edit batch settings"; saving changed visibility, price or keywords asks to confirm, then `images.applyBatchSettings` overwrites those values on the batch's draft images.

## Boundaries & Constraints

**Always:** Defaults: internal-only, free, AI on, place names on, no keywords. Copied per image: visibility, `image_clients`, `priceTier`, `aiEnabled`, `placeNamesToAi`, and one `shared` keyword row per batch keyword. Access, generation and retry read the image row, never the batch. Manual metadata: the upload ends `ready` with no AI call, keeping embedded text. Place names off: the provider text has no GPS line and no place name, filtered with media's `LOCATION_TAG`. `applyBatchSettings` writes only drafts (`status = draft`, any processing state), replaces only visibility, client list, price tier and `shared` keyword rows, bumps each image's `version`, and never touches `published` or `archived` images. Only active clients may be chosen; Restricted with no clients shows the S4 warning. Schema changes only through a `drizzle-kit generate` migration. All strings in `messages/en.json`.

**Decisions (2026-12-05):** Only the batch owner sees "Edit batch settings" and may save batch settings; other staff see the summary only (Forbidden otherwise). "Edit batch settings" also offers AI on/off and place names on/off: they change the batch defaults for files added later only, the apply never changes them on existing images, and the confirm dialog says so. The spec is kept whole above the size target.

**Never:** No batch name (the page keeps naming batches from owner and time). No change to AI on/off or place names on existing images through the apply. No edit lock. No change to the 15-keyword limit (Story 3.8) or retry (Story 3.9).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Defaults | New batch, form untouched, 2 files | both images internal, free, `aiEnabled` and `placeNamesToAi` true, no shared rows | N/A |
| Settings copied | Restricted to A, Paid, keywords "fjordkaffe", "Autumn" | each image restricted with client A, paid, two `shared` rows | N/A |
| Manual metadata | AI off, file with embedded title | `ready`, embedded title kept, mock `received` unchanged | N/A |
| Place names off | file with GPS, place names off | mock input text has no "GPS:" line and no place name | N/A |
| Place names on | file with GPS | text has the GPS line, as before | N/A |
| Shared keyword equals embedded | shared "Oslo", embedded "oslo" | one row, source `shared` | unique index; embedded insert skips it |
| Apply to drafts | batch: draft A (staff keyword), published B; change price to Paid, keyword "x" → "y" | A paid, shared "y", staff keyword kept; B unchanged | N/A |
| Edit with no drafts | only published images | saved for later files; no dialog | N/A |
| Stale edit | batch `version` changed meanwhile | nothing written | "Your change was not saved. Try again." |
| Not the owner | other staff open the batch | summary, no edit action; a direct save | Forbidden, nothing written |
| Inactive client | client deactivated before save | nothing written | validation message |

</frozen-after-approval>

## Code Map

- `src/db/schema/images.ts` -- `batches`: add `aiEnabled`, `placeNamesToAi` (boolean, default true), `sharedKeywords` (text[] default `{}`). New `batchClients` (batchId, clientId, PK both, FK restrict on client). `images`: add `aiEnabled`, `placeNamesToAi` (boolean not null default true, so existing rows backfill). `image_keywords.source` already allows `shared`.
- `src/db/migrations/` -- next is `0012_…` via `npm run db:generate`; never hand-edit.
- `src/modules/images/uploads.ts` -- `createUploadRows` copies batch defaults; extend with the new columns, clients and shared rows, and accept settings when it creates the batch. `completeUpload` sets `queued` then calls `generateMetadata`; branch on the row's `aiEnabled` (→ `ready`, no call). Embedded keyword insert already uses `onConflictDoNothing`. `listBatchUploads` returns the batch head; add its settings.
- `src/modules/images/generation.ts` -- `buildMetadataText(row, keywords)`: add a "Place name" line when set, and when `row.placeNamesToAi` is false drop the place name and every line whose label matches `LOCATION_TAG` (export it from `@/modules/media`).
- `src/modules/images/publish.ts` -- `applyAccess(tx, imageId, …)` does visibility, price, `visibleToAllSince` and the client list for one image; reuse it per draft in `applyBatchSettings` (send the full list as `added`, the rest as `removed`).
- `src/modules/images/edit.ts` -- `validateDraftField({ name: "addKeyword" })` is the keyword rule; reuse for shared keywords.
- `src/modules/images/index.ts` -- export the new functions and types.
- `src/modules/accounts/clients.ts` -- `listActiveClients()` for the client picker.
- `src/app/(staff)/library/access-controls.tsx` -- `AccessControls` (visibility, clients, price, S4 warning, paid price). Reuse as is with `changed` all false and `activeLicences` 0.
- `src/app/(staff)/library/publish-dialog.tsx` -- the confirm dialog pattern (UX-DR-46): primary first, "Go back", Escape = Go back.
- `src/app/(staff)/upload/actions.ts` -- `startUpload` (zod → `createUploadRows`); add the settings to its input. Add `saveBatchSettingsAction`.
- `src/app/(staff)/upload/upload-queue.tsx` -- `startUpload` call at line 143; the new-batch settings must reach it. The fresh-run `router.replace` remounts the workspace.
- `src/app/(staff)/upload/page.tsx` -- renders the batch head and `UploadWorkspace`; add the form or the summary there.
- `src/app/(staff)/upload/upload-workspace.tsx` -- holds the drop zone; the new-batch form sits above it.
- `src/modules/ai/providers/mock.ts` -- `received` records inputs; `generation.test.ts` line 129 shows how tests read it.
- `src/db/seed/seed.ts` -- creates its batch through `createUploadRows`; must keep working with defaults.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/images.ts` + generated migration -- the columns and table above.
- [x] `src/modules/images/batch-settings.ts` -- `BatchSettings` type and zod-free validator (`validateBatchSettings`: trims and dedupes keywords case-insensitively with the keyword rule), `getBatchSettings(actor, batchId)`, `saveBatchSettings(actor, batchId, { version, settings })` (conditional on `version`, bumps it, rewrites `batch_clients`), and `applyBatchSettings(actor, batchId, { version, settings })`: in one transaction saves the batch, then for each draft runs `applyAccess`, bumps `version`, deletes its `shared` rows and inserts the new ones `onConflictDoNothing`.
- [x] `src/modules/images/uploads.ts` -- settings input on batch creation, copy onto each image, manual branch in `completeUpload`.
- [x] `src/modules/images/generation.ts`, `src/modules/media/index.ts` -- place-name filter.
- [x] `src/modules/images/batch-settings.test.ts`, `uploads.test.ts`, `generation.test.ts` -- every matrix row (DB tests, as the existing ones).
- [x] `src/app/(staff)/upload/actions.ts` (+ `actions.test.ts`) -- settings in `startUpload`; `saveBatchSettingsAction` with `apply: boolean`; `revalidatePath("/upload")`.
- [x] `src/app/(staff)/upload/batch-settings-form.tsx` -- client form: `AccessControls`, AI toggle group (AI / Manual), place-names checkbox (disabled when Manual), keyword chips with add/remove. Used for new batches (state lifted so `upload-queue.tsx` sends it) and for "Edit batch settings" (Save / Cancel; Save opens the confirm dialog when visibility, clients, price or keywords changed and the batch has drafts).
- [x] `src/app/(staff)/upload/batch-settings-summary.tsx`, `page.tsx`, `upload-workspace.tsx`, `upload-queue.tsx` -- summary under the title ("Restricted: Fjordkaffe AS · Free · AI metadata · Place names on · Keywords: fjordkaffe, autumn campaign"), "Edit batch settings" text action on its own line, form wiring.
- [x] `messages/en.json`, `src/app/globals.css` -- strings and styles.
- [x] `tests/e2e/upload.spec.ts` -- one test: new batch Restricted + keyword, upload, row's panel shows the client and keyword; edit price to Paid, confirm, panel shows Paid.

**Acceptance Criteria:**
- Given "New batch", when the page loads, then the form shows the defaults and the drop zone below it.
- Given the confirm dialog, when staff choose "Go back" or press Escape, then nothing is saved and focus returns to Save.
- Given `npm run lint`, `npm run typecheck` and `npm test`, when they run, then all pass.

## Implementation Notes

- Migration `0012_batch-settings.sql`; `batch_clients` cascades with its batch and restricts client deletion.
- `batch-settings.ts` holds `validateBatchSettings`, `getBatchSettings`, `saveBatchSettings` (owner only) and `applyBatchSettings`; `listBatchUploads` returns the settings for the summary. An inactive client gives `errors.batchClientInactive`.
- When files are added to an existing batch, a client deactivated since the batch was saved is not copied. A new image that starts Public gets `visibleToAllSince` at creation, as `applyAccess` does.
- The summary leaves out place names with Manual metadata, and keywords when there are none. The new-batch form stays until the batch exists, so a refused first start can be corrected.
- The confirm decision (`needsConfirm`, `changesDrafts`, `toBatchSettings`) lives in the pure `batch-settings-value.ts` with unit tests, so the "edit with no drafts: no dialog" row is tested. The e2e test also checks that another staff user sees the summary without "Edit batch settings".
- The Upload page now always loads the licence price, and the active clients for the owner.
- Known: the S4 warning reused from `AccessControls` speaks of "this image" in the batch form. The README's test counts (from story 7.3) are out of date; the command is still right.

## Spec Change Log

## Review Triage Log

Review pass 1 (Blind Hunter BH, Edge Case Hunter EC, Verification Gap VG).

| Finding | Verdict | Evidence | Route |
|---|---|---|---|
| BH1 / EC1: after a stale-version save the editor keeps the old `version`, so every retry fails | medium | `saveBatchSettingsAction` returns before `revalidatePath` on Conflict, and the summary passes the same `version` prop again | patch |
| BH2: the summary and editor list inactive clients; a save that leaves them in fails | medium | `getBatchSettings` joins `clients` with no status filter; `createUploadRows` skips them silently, while `saveBatchRow` → `assertActiveClients` refuses them | patch |
| BH3: Manual metadata stores `placeNamesToAi: true` while the box shows unchecked | low | `toBatchSettings` sends the hidden value unchanged; the direct fix is one line in `validateBatchSettings` | patch |
| BH4: `generateMetadata` does not check `aiEnabled` | false | Its only caller, `uploads.ts:290`, is guarded by `row.aiEnabled`; a manual image is never `queued`. Story 3.9's retry must read the column | reject |
| BH5: keyword chips in the batch form accept duplicates and case variants, and an invalid keyword refuses the whole upload | medium | `onAdd` always appends and returns true; the chip id is the keyword, so two equal chips share a React key and are removed together | patch |
| BH6 / EC4: form edits between the first drop and the batch id are ignored | low | Real, but the window is one `startUpload` round trip; hiding the form there conflicts with the "correct a refused start" note and adds state | reject |
| BH7 / VG2: the refused-first-start correction and the inactive-client message on the fresh page have no test | gap | Filed pre-verified; the queue shows `result.error` as the row message (`upload-queue.tsx:155`); a test needs a client deactivated mid-form | defer |
| BH8: `applyBatchSettings` runs about four queries per draft in one transaction | low | Real, but a 50–100 image batch costs a few hundred quick queries; a set-based rewrite is not a direct fix | reject |
| BH9: `listBatchUploads` reads the batch twice | low | One extra primary-key read per page load; no caller is harmed | reject |
| BH10: a case-only keyword change ("autumn" → "Autumn") is not treated as a change to drafts | low | `sameList` lower-cases, so the save skips apply and the batch and drafts diverge in spelling; direct fix is a case-sensitive compare | patch |
| BH11: a nonexistent client id gets the "no longer active" message | low | Only a forged or racing id reaches it; the message is still actionable | reject |
| BH12: "no batch name" needs a D-xxx entry | low | A process record, not code: `/wrap-up` writes decisions in the main folder's `docs/process/` | reject (noted for /wrap-up) |
| BH13: test setting objects duplicated; `as const` workaround in role-assertions | low | Test-only style; no caller diverges | reject |
| BH14: `runSettings` never cleared; hardcoded heading id; place text inside embedded fields | false | The map holds one small object per fresh run in one tab; the fresh-page form and the editor never render together; FR-36 says place names in agency text fields are content and stay, and the stored embedded fields hold no location tags | reject |
| EC2 / EC3: adding files to an existing batch while its settings save can copy old values or mix old and new | low | `createUploadRows` reads the batch and `batch_clients` without a lock; locking the batch row (`for update`) is a direct one-line fix | patch |
| EC5: place names can stay inside embedded title, description or keywords | false | Same as BH14: by FR-36 that text is content; the filter covers the place name and location fields | reject |
| VG1: Manual and place names off are never chosen through the form in a test | gap | Filed pre-verified: the e2e test only checks the defaults, and every module test builds settings by hand | patch |
| VG other: `visibleToAllSince` on a Public batch's new images is not asserted | low | Nothing reads it yet; note only | reject |

## Design Notes

The new-batch form's state lives in the Upload view (above the queue), because the batch row is created by `startUpload` with the first files, not when the form opens. Files added to an existing batch use the stored batch row.

## Verification

**Commands:**
- `npm run db:generate` -- expected: one new migration, no other changes
- `npm test` -- expected: all pass, including the new tests
- `npm run lint && npm run typecheck` -- expected: clean
- `npm run test:e2e -- upload` -- expected: pass (needs the test database, see README)
