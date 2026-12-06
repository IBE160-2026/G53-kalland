---
title: 'Story 6.1: Every important action is recorded'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_revision: '9aa8606c454e54fb51e6de2612a318e8999e08fd'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
warnings: ['oversized']
deferred:
  - summary: >-
      No test shows that the image.upload entry rolls back when storing the files fails after record.
    evidence: |-
      completeUpload records before storeStagedFiles inside one transaction (correct), but no test injects a storage failure; passing db instead of tx would go unnoticed.
    location: >-
      src/modules/images/uploads.ts
    severity: medium
  - summary: >-
      The listActions default limit of 50 is asserted only as "at most 50".
    evidence: |-
      activity.test.ts checks length <= 50 on a shared database; dropping the default limit would still pass. Tighten when Story 6.4 adds a consumer.
    location: >-
      src/modules/activity/activity.test.ts
    severity: low
  - summary: >-
      README SC-12 bullet still lists draft discarding as not built.
    evidence: |-
      Story 3.12 built discarding before this story; the bullet was not updated then.
    location: >-
      README.md
    severity: low
---

<intent-contract>

## Intent

**Problem:** Nothing records who uploaded, edited, published, downloaded or changed an image, a client, a contact or the settings (FR-42a, SC-8). The `activity` module is an empty placeholder and the `action_log` table named in AD-3 does not exist.

**Approach:** Build the `activity` module with one append-only `action_log` table, `record(tx, entry)` as its only writer and one staff-only read function. Each FR-42a write function that exists today calls `record` inside the transaction that does the write, so an action and its entry commit or roll back together.

## Boundaries & Constraints

**Always:**
- `activity` exports only `record(tx, entry)`, `listActions(actor, query)` (staff only) and the `ACTIONS` enum/types. No update or delete function exists, and the database refuses UPDATE and DELETE on `action_log` (trigger) so "no one can edit the log" holds below the module too.
- An entry holds `actorId`, `action` (fixed enum, DB check), `subjectType` + `subjectId`, optional `clientId` and `imageId` (no foreign keys on any of these, so an entry outlives a discarded image), a snapshot `label` (text as it was at the time), and `createdAt` (DB `now()`). Plus `tenantId` (FK tenants), like every top-level table.
- `record` runs in the caller's transaction (AD-20). A write function that ran its statement on a plain `Db` is wrapped in `getDb().transaction` or `tx.transaction` (savepoint when nested), so callers in `src/app/` stay unchanged.
- An entry is recorded only when the action actually wrote something: idempotent no-ops (publishing an already published image, the nonce replay of `createClientAsStaff`) record nothing.
- The label never holds a secret (no API key, token or setup-link URL).
- Every new export is classified in `src/modules/role-assertions.test.ts`.

**Never:**
- No UI: the action-log page is Story 6.4 (cut), the client activity feed 6.5 (cut).
- No entries for actions outside FR-42a: login/logout, password set via setup link, caption preference, cart and checkout (the licences table is already the transaction log), AI generation and retry, batch defaults saved without apply (`saveBatchSettings`).
- No entries written from `src/app/` or from seed-only functions without an Actor (`createClient`, `createUser`, `setPassword`).
- Do not touch `sprint-status.yaml` or `docs/process/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Successful action | staff publishes a ready draft | one `image.publish` entry, actor = staff, imageId set, label = title or filename | none |
| Failed action | publish of a still-generating draft | `Validation` thrown, no entry | caller unchanged |
| Rolled back | revoke with one already-revoked id (`Conflict`) | no licence change, no entry | Conflict as today |
| Record fails | `record` throws inside the tx | the action itself rolls back | error propagates |
| No-op | publish an already published image | returns false, no entry | none |
| Edit with access | `saveImageEdits` with fields and access | one `image.metadata_edit` and one `image.access_change` | none |
| Download | staff copy, or contact client copy | one `image.download` each time, contact entries carry clientId | build failure: no entry |
| Edit attempt | raw `UPDATE`/`DELETE` on action_log | refused by the database | exception |

</intent-contract>

## Code Map

- `src/modules/activity/index.ts` -- empty placeholder; becomes the public API. Add `record.ts` (writer) and `log.ts` (read) beside it.
- `src/db/schema/` -- one file per owning module; add `activity.ts` and export it from `index.ts`. Migration via `npm run db:generate` inside the app container (host has no node_modules): `drizzle-kit generate --name action-log`, then append the append-only trigger SQL to the generated file (snapshot stays generated).
- `src/db/client.ts` -- `Tx` type (Db or transaction). `src/db/tenant.ts` -- `DEFAULT_TENANT_ID`.
- `src/modules/images/uploads.ts:246` `completeUpload` -- record `image.upload` inside its existing transaction (label = filename; read `uploadedBy` row already loaded at :226).
- `src/modules/images/edit.ts:147` `updateDraftField` (→ `image.metadata_edit`) and `:203` `saveImageEdits` (metadata when `editsMetadata`, access when `input.access`); both already transactional. Return title/filename from the conditional UPDATE for the label.
- `src/modules/images/publish.ts` -- `publishImage`, `archiveImage`, `restoreImage` run one UPDATE on `getDb()`: wrap in a transaction and record when the UPDATE returned a row. `discardDraft` already has a transaction: record inside it with the label read before the delete. `saveAccess` → `image.access_change`.
- `src/modules/images/batch-settings.ts:169` `applyBatchSettings` -- one `image.access_change` per draft it overwrote (it rewrites their visibility, price and clients).
- `src/modules/licences/revoke.ts` -- one `licence.revoke` per revoked licence (subject licence, clientId, imageId, label = licence's `imageTitle` or image id).
- `src/modules/downloads/client-copy.ts` -- record `image.download` in its transaction after the build and grant. `staff-copy.ts` has no transaction: record with `getDb()` after the build; if record throws, call `copy.cleanup()` and rethrow.
- `src/modules/accounts/clients.ts` -- `createClientAsStaff` (only when inserted), `updateClient`, `setClientStatus` → `client.create`/`client.update`/`client.status_change`, label = client name. Callers pass `getDb()` (`src/app/(staff)/clients/actions.ts:81,102,118`), so wrap bodies in `tx.transaction`.
- `src/modules/accounts/contacts.ts` -- `createContact` (`contact.create` + `setup_link.create`), `newContactSetupLink` (`setup_link.create`), `updateContact`, `setContactStatus`; label = contact name; subjectType `user`, clientId = contact's client. `users.ts` `setUserStatus` → `user.status_change`.
- `src/modules/ai/settings.ts` -- `saveAiSettings` (`settings.ai_update`), `removeAiKey` (`settings.ai_key_remove`); label "AI settings"; wrap in `getDb().transaction`. AD-3 lets ai call activity.
- `src/modules/role-assertions.test.ts` -- every module export must be in exactly one list: `listActions` → STAFF_ONLY, `record` → EXEMPT (reason: called by module write functions inside their transaction after they asserted the role), `ACTIONS` → EXEMPT.
- Existing per-module tests (`publish.test.ts`, `edit.test.ts`, `discard.test.ts`, `licences.test.ts`, `accounts.test.ts`, `contacts.test.ts`, `settings.test.ts`, `uploads.test.ts`) and `src/test/factories.ts` -- reuse their setup for the new tests.

## Tasks & Acceptance

**Execution:**
- [ ] `src/db/schema/activity.ts`, `src/db/schema/index.ts`, migration `0017_action-log.sql` -- table `action_log` (`id` uuidv7, `tenant_id` FK tenants, `actor_id` uuid, `action` text + check, `subject_type` text, `subject_id` uuid, `client_id`, `image_id` nullable uuid, `label` text, `created_at` timestamptz default now()); indexes on `(actor_id, created_at desc)` and `(created_at desc, id desc)`; a trigger function that raises on UPDATE or DELETE.
- [ ] `src/modules/activity/record.ts`, `log.ts`, `index.ts` -- `ACTIONS` const, `ActionEntry` type, `record(tx, entry)`, `listActions(actor, { actorId?, subjectId?, limit? })` newest first (assertStaff; limit 1–200, default 50).
- [ ] images, licences, downloads, accounts, ai write functions above -- call `record` as the Code Map says.
- [ ] `src/modules/role-assertions.test.ts` -- classify the new exports.
- [ ] `src/modules/activity/activity.test.ts` -- the SC-8 test: perform each listed action through its module function and assert exactly one matching entry with the right actor and a recent time; the failure/rollback/no-op rows of the matrix; UPDATE and DELETE on action_log are refused; `listActions` order, filter and contact Forbidden.
- [ ] `README.md` -- mention the action log under what v1 records, the new test file in the test summary, and remove/adjust any "FR-42a not in v1" row.

**Acceptance Criteria:**
- Given the activity module, when it is built, then it exposes only `record`, `listActions` and the action enum, and no update or delete path exists in code or database.
- Given each FR-42a action that exists, when it succeeds, then its module write function records exactly one entry in the same transaction, with the right actor, subject and time.
- Given an action that fails or is rolled back, when the transaction ends, then no entry exists for it.
- Given the full Vitest suite, when it runs, then all existing tests still pass.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 31 findings — high 0, medium 5, low 22, false 4, maybe-false 0
- findings:
  - `[medium]` `[patch]` (blind) TRUNCATE bypasses the row-level append-only trigger — added statement-level `action_log_no_truncate` trigger to 0017 and a truncate assertion in activity.test.ts.
  - `[low]` `[reject]` (blind) `subject_type` has no DB check — only the module writes it with a typed union; adding a check guards no demonstrated state.
  - `[low]` `[patch]` (blind) `"setup_link"` subject type is never used — deleted from `SubjectType`.
  - `[low]` `[patch]` (blind) `listActions` ignores tenant; no subject index — tenant filter added; the index part rejected (no consumer until 6.4).
  - `[low]` `[patch]` (blind) `removeAiKey` records a no-op when no key is saved — update now requires `keyCiphertext is not null`; test added.
  - `[low]` `[reject]` (blind) entries carry no detail of what changed — FR-42a asks for action, user and time; a detail column is new surface.
  - `[false]` `[reject]` (blind) purchases, password redeem, AI retries not recorded — not in FR-42a's list; licences are the transaction log; a contact redeeming their own link is an auth event, the listed credential action (setup link creation) is recorded.
  - `[low]` `[reject]` (blind) batch apply's shared-keyword changes not logged as metadata edits — one access entry per overwritten draft records the apply; an extra branch is not worth it.
  - `[low]` `[reject]` (blind) revoke label falls back to UUID; label rule duplicated in downloads — only untitled licensed images hit it; fix needs an extra read.
  - `[medium]` `[patch]` (blind) record-failure tests miss copy cleanup and clientCopy rollback — staff-copy test now asserts no tmp files; new clientCopy record-failure test asserts no licence, no entry, no tmp files.
  - `[low]` `[defer]` (blind) `listActions` default-limit test is weak — same as verification-gap finding 3; deferred to 6.4.
  - `[low]` `[reject]` (blind) one entry per autosaved draft field — each save is a metadata edit by design.
  - `[false]` `[reject]` (blind) spec untracked, sprint-status and PRD not updated — the spec is committed at finalize; sprint-status is orchestrator-owned; building an if-time story is not a plan change.
  - `[low]` `[reject]` (blind) `setUserStatus` on a contact logs `user.status_change` — not called from the app; both use subject user id, so per-user reads still find it.
  - `[low]` `[patch]` (edge) removeAiKey no-op entry — same fix as above.
  - `[low]` `[reject]` (edge) setClientStatus to the same status logs an entry — the UI only offers the other status; a guard would also change the NotFound path.
  - `[low]` `[reject]` (edge) setContactStatus same-status entry — as above.
  - `[low]` `[reject]` (edge) setUserStatus same-status entry — as above.
  - `[low]` `[reject]` (edge) keyword add/remove no-op still logs metadata_edit — the save still bumped the version; acceptable.
  - `[low]` `[patch]` (edge) listActions returns other tenants' rows — tenant filter added.
  - `[low]` `[reject]` (edge) unchecked subjectType cast — as the blind finding.
  - `[low]` `[reject]` (edge) cleanup error masks record error in staffCopy — temp-file deletion rarely throws; same pattern as clientCopy.
  - `[low]` `[reject]` (edge) revoke UUID label — as the blind finding.
  - `[medium]` `[patch]` (edge) TRUNCATE empties the log — same fix as the blind finding.
  - `[medium]` `[patch]` (verification-gap) staff-copy cleanup unverified — tmp assertion added.
  - `[medium]` `[defer]` (verification-gap) upload entry rollback on storage failure untested — code is correct; needs file-store fault injection.
  - `[low]` `[defer]` (verification-gap) default limit of 50 not really asserted — no consumer in v1.
  - `[false]` `[reject]` (intent) no single SC-8 scenario test — the suite runs every listed action and asserts exactly one entry each.
  - `[low]` `[reject]` (intent) visibility and price share `image.access_change` — FR-42a names them as one item; splitting adds surface.
  - `[false]` `[reject]` (intent) `ACTIONS` constant exported beside record/read — a constant enum is no write path.
  - `[low]` `[defer]` (intent) README SC-12 bullet still says draft discarding is not built — pre-existing since Story 3.12.

### 2026-12-06 — Review pass (follow-up)
- verdicts: 31 findings — high 0, medium 1, low 20, false 10, maybe-false 0
- findings:
  - `[low]` `[reject]` (blind) `record` accepts a plain `Db`, so nothing forces the caller's transaction — `staffCopy` needs the `Db` form by design; splitting the type adds surface, and the upload rollback test is already deferred.
  - `[false]` `[reject]` (blind) README/`index.ts` overstate append-only because the owner role can disable triggers — the database does refuse UPDATE, DELETE and TRUNCATE; disabling a trigger is a schema change, not an edit to an entry.
  - `[low]` `[reject]` (blind) update entries carry the new name, not the old one — the label is the name at the time of the action, as the spec defines; the old name needs an extra read per update.
  - `[low]` `[reject]` (blind) setting or replacing the AI key gives the same `settings.ai_update` entry as a model change — FR-42a asks for "settings changed"; a new action type is new surface.
  - `[low]` `[reject]` (blind) a download entry means "copy built", not "copy delivered" — the matrix defines the download entry at build time; recording after streaming cannot share the transaction.
  - `[false]` `[reject]` (blind) spec tasks unchecked, change log empty, Design Notes trigger SQL stale — the fix edits this build's spec.
  - carried `[low]` `[defer]` (blind) README SC-12 bullet still lists draft discarding — carried: pre-existing since Story 3.12, already in `deferred`.
  - `[medium]` `[patch]` (blind) untested no-entry/one-entry cases (metadata-only and keyword-only Library saves; stale `updateDraftField` and batch apply; NotFound on client/contact status) — same root cause as the verification-gap finding below: added two tests for fields-only and keyword-only `saveImageEdits`. The stale and NotFound paths throw before `record` in straight-line code (read at `edit.ts:243`, `batch-settings.ts:180`).
  - `[false]` `[reject]` (blind) scope exclusions not recorded as a D-xxx decision — the exclusions are in the story spec (the BMad document); building an if-time story as planned is not a plan change.
  - carried `[low]` `[reject]` (blind) actor index has no `id` tiebreak and `subjectId` has no index — carried: no consumer until Story 6.4.
  - `[low]` `[reject]` (blind) `createdAt` is the transaction start (`now()`), not the insert time — seconds of skew at most in a log no v1 page shows; the spec sets `now()` and changing it means a migration and snapshot change.
  - `[false]` `[reject]` (blind) `onlyEntry` compares the DB clock with the app clock — both containers read the same host kernel clock.
  - `[low]` `[reject]` (edge) `now()` vs `clock_timestamp()` for `created_at` — same as the blind finding above.
  - `[low]` `[reject]` (edge) batch apply on drafts still uploading records an access change before the upload entry — the access write really happens on that draft row; the entry is accurate.
  - `[false]` `[reject]` (edge) `saveImageEdits` with nothing in it bumps the version and records nothing — no field, keyword or access changed, so "nothing recorded" is the no-op rule.
  - `[low]` `[reject]` (edge) `removeAiKey` with no key no longer updates `updatedAt`/`updatedBy` — intended by the earlier pass's no-op fix: nothing was removed.
  - `[medium]` `[patch]` (verification-gap) metadata-only and keyword-only Library saves never checked for a stray access entry — two tests added in `activity.test.ts` ("records only the metadata entry when a Library edit changes fields alone", "records a metadata entry for a Library edit that only adds a keyword"); README test count 1252 → 1254.
  - `[low]` `[reject]` (verification-gap) `listActions` tenant filter untested — v1 has one tenant and `listActions` has no consumer; a second-tenant fixture is more than a direct correction. Fits the Story 6.4 work.
  - carried `[low]` `[defer]` (verification-gap other) README SC-12 bullet — carried, as above.
  - `[low]` `[reject]` (intent) identical re-saves (client, contact, AI settings, access) still record — a save by staff is an action even when the values match; detecting equality adds reads.
  - `[false]` `[reject]` (intent) `index.ts` exports supporting types beyond the three names — the intent says "the `ACTIONS` enum/types".
  - `[false]` `[reject]` (intent) the seed now writes entries credited to its staff actor — only the actorless seed functions are excluded; the seeded actions are real module actions with an actor.
  - carried `[low]` `[reject]` (intent) batch apply's shared-keyword changes not logged as metadata edits — carried from the first pass.
  - `[false]` `[reject]` (intent) TRUNCATE trigger goes beyond UPDATE/DELETE — it closes a bypass of the same "no one can edit the log" rule.
  - carried `[low]` `[reject]` (intent) revoke label can fall back to a UUID — carried from the first pass.
  - `[low]` `[reject]` (intent) AI settings entries use the fixed label "AI settings" — no secret may appear in the label, and the action names what changed.
  - carried `[medium]` `[defer]` (intent) upload entry rollback on storage failure untested — carried, already in `deferred`.
  - `[low]` `[reject]` (intent) client copy build failure untested — the build throws before `record` in `client-copy.ts`; the staff build-failure test covers the same order.
  - `[low]` `[reject]` (intent) app-level Server Actions and Route Handlers not exercised — `src/app/` is unchanged; the module surface is the one the intent names.
  - `[false]` `[reject]` (intent) `staffCopy` records outside a transaction — the spec's Code Map chooses this; it has no other write, and fail-closed cleanup is tested.
  - carried `[low]` `[defer]` (intent) default limit of 50 asserted only as "at most 50" — carried, already in `deferred`.

## Design Notes

Actions enum: `image.upload`, `image.metadata_edit`, `image.access_change`, `image.publish`, `image.discard`, `image.archive`, `image.restore`, `image.download`, `licence.revoke`, `client.create`, `client.update`, `client.status_change`, `contact.create`, `contact.update`, `contact.status_change`, `user.status_change`, `setup_link.create`, `settings.ai_update`, `settings.ai_key_remove`.

Trigger (appended to the generated migration):
```sql
CREATE FUNCTION action_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'action_log is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER action_log_append_only BEFORE UPDATE OR DELETE ON action_log
FOR EACH ROW EXECUTE FUNCTION action_log_append_only();
```
The test DB is reset with `drop schema public cascade`, so the trigger never blocks resets.

## Verification

**Commands:**
- `docker compose -p crm-dam-s61 --profile test run --rm --build unit` -- expected: all Vitest tests pass (unique project name so parallel loop runs do not collide).
- `docker compose -p crm-dam-s61 --profile test run --rm unit node_modules/.bin/tsc --noEmit` and `... unit node_modules/.bin/eslint` -- expected: no errors.

## Auto Run Result

Status: done (follow-up review pass)

**Summary:** The `activity` module (FR-42a, SC-8) as built in the first pass: an append-only `action_log` table (action enum checked by the database; triggers refuse UPDATE, DELETE and TRUNCATE), `record(tx, entry)` as the only writer and a staff-only `listActions`. Every FR-42a write function that exists records one entry in the transaction that does the write. This follow-up pass added two tests and nothing else.

**Files changed in this pass:**
- `src/modules/activity/activity.test.ts` -- two tests: a fields-only Library save records only `image.metadata_edit`; a keyword-only save records one `image.metadata_edit`.
- `README.md` -- Vitest count 1252 → 1254.

**Review findings:** 31 findings (high 0, medium 1, low 20, false 10). Patched: 1 entry (medium; the verification-gap finding and the blind "untested cases" finding share one root cause). Deferred: none new (3 carried items already in `deferred`). Rejected: every other finding, each with its reason in the Review Triage Log.

**Follow-up review recommended:** false -- a follow-up pass that patched no `high` entry (patched counts: high 0, medium 1, low 0).

**Verification:** `docker compose -p crm-dam-s61 --profile test run --rm --build unit` -- 84 files, 1254 tests passed; `tsc --noEmit` exit 0; `eslint` exit 0.

**Residual risks:** the Playwright e2e suite was not run, so the transactions wrapped around publish/archive/restore and the accounts savepoints are checked through Vitest only; `created_at` is the transaction start time; `listActions` tenant filter and default limit are untested until Story 6.4.
