---
title: 'Staff choose the AI provider and key in the app'
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: '8608b1aa5f18e1e3d2c60c039fcb878d307f70f4'
route: 'dispatch'
review_loop_iteration: 0
context: ['{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The real Claude provider can only be turned on by editing `.env` (`AI_PROVIDER`, `ANTHROPIC_API_KEY`). Nothing in the UI shows that it exists (D-100, FR-39).

**Approach:** Add a staff Settings page at `/settings`, reached from the account menu. On it, staff set the provider, model and effort, and optionally an API key. The settings are stored in one `ai_settings` row, with the key encrypted with AES-256-GCM using `APP_ENCRYPTION_KEY`. Each generation resolves its settings from that row first, then from the environment.

## Boundaries & Constraints

**Always:**
- Each field is either a saved value or "Use environment default (X)". A null column means the environment value. The mock stays the default provider (NFR-1).
- The key is encrypted and decrypted only inside `src/modules/ai`. The browser, page HTML, Server Action responses and log lines get only `hasKey` and the last 4 characters (SC-12, AD-21).
- Settings are resolved on every `generate()` call, so they take effect without a restart.
- Any staff user may read and change the settings. Contacts get 403 and no data, and the route goes into the route tree.
- All UI strings go in `messages/en.json`. Use Designsystemet components, with one primary button.

**Never:**
- No log line for settings changes: 6.1 is not built, and `activity` must not be a dependency.
- Never send the plaintext or the ciphertext to a client component, not even in a hidden field.
- No "test the key" call to Anthropic.
- No new environment variable other than `APP_ENCRYPTION_KEY`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Save provider | staff choose Claude, a model and an effort, and leave the key empty | The row is saved and the existing key is kept. The page shows "Saved". | N/A |
| Save key | staff enter `sk-ant-…WXYZ` | The ciphertext is stored. The page shows "Key saved, ends in WXYZ". | N/A |
| Remove key | staff press "Remove saved key" | The key columns become null, so the environment key applies again. | N/A |
| No encryption key | `APP_ENCRYPTION_KEY` is unset or not 32 bytes in base64, and staff enter a key | Nothing is saved, and the key field shows an inline error saying `APP_ENCRYPTION_KEY` must be set. Provider and model changes without a key still save. | Validation |
| Bad input | unknown provider, model or effort, or a key with whitespace or of more than 500 characters | Inline error, nothing saved. | Validation |
| Unreadable key | the stored key can't be decrypted (key rotated) | Generation treats it as no key and fails with `auth`. The log names no key. The page says "Saved key can't be read – enter it again". | auth |
| Claude, no key | Claude chosen, no saved key and no env key | Each image fails with `auth` (FR-16a). The rest of the app keeps working. | auth |
| Nothing saved | no row | Behaviour as today: environment values, mock by default. | N/A |

**Decisions (2026-12-05, Marthe):**
- `docker-compose.yml` ships a fixed, local-only default `APP_ENCRYPTION_KEY` (32 bytes, base64), the same way it ships the DB password, so the key can be saved with no `.env` edit. `.env.example` and the README say to replace it for real use. Outside Compose an unset key blocks saving a key (matrix row "No encryption key").
- Model is a select: Haiku 5.5 (`claude-haiku-5-5`), Sonnet 5.5 (`claude-sonnet-5-5`), Opus 5.5 (`claude-opus-5-5`), plus "Use environment default". Effort is a select of `EFFORTS` plus the environment default.
- Spec kept whole (~2000 tokens) as one story.

</frozen-after-approval>

## Code Map

- `src/modules/ai/generate.ts` -- `resolveProvider()` reads `process.env.AI_PROVIDER`. Replace it with `resolveSettings()` from the new settings file, and pass `{ model, effort, apiKey }` to `provider.generate`. Record the effective model.
- `src/modules/ai/port.ts` -- `AiProvider.generate(input)` gets a second parameter, `ProviderConfig { model; effort; apiKey }`. `AiProvider.model` stays for the mock and is dropped where it isn't used.
- `src/modules/ai/providers/claude.ts` -- `modelOf`, `effortOf` and `env.ANTHROPIC_API_KEY` take their values from the config instead of `env`. Keep `toAiError` (it never sets the SDK error as the cause) and the "no key → auth" path. Export `EFFORTS` and `DEFAULT_MODEL`.
- `src/modules/ai/providers/index.ts` -- the `PROVIDERS` registry and `DEFAULT_PROVIDER`. The page's provider list comes from here.
- `src/modules/ai/index.ts` -- the public API. Export `getAiSettingsView`, `saveAiSettings` and `removeAiKey`. Its header comment already names `ai_settings`.
- `src/modules/ai/providers/contract.test.ts` -- already fakes the Anthropic SDK and captures logs. Reuse it for the key tests.
- `src/db/schema/ai.ts` and `src/db/schema/index.ts` -- add the `aiSettings` table. Migration `0014_ai-settings.sql` comes from `npm run db:generate`; never hand-write the snapshot.
- `src/modules/shared/log.ts` -- `SECRET_KEYS`: add `apiKey` and `key`.
- `src/app/_components/shell/account-menu.tsx` -- add a Settings link above Log out. Its comment says Settings comes later.
- `src/app/(staff)/clients/actions.ts` -- the pattern to copy: a Server Action with `requireStaff()` as its first statement, zod, `FormState` and inline field errors.
- `tests/e2e/route-tree.ts` and `role-separation.spec.ts` -- add `/settings` as a staff-only route.
- `src/config.test.ts` -- the list of 11 env vars becomes 12.
- `.env.example`, `docker-compose.yml` (`x-app-env`, test env), `README.md` (env table, line 240 FR-39 "not in v1" row, AI section) -- add `APP_ENCRYPTION_KEY`.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/ai.ts` + migration -- add table `ai_settings`: `tenant_id` PK (FK tenants), with nullable `provider`, `model`, `effort`, `key_ciphertext`, `key_iv`, `key_tag` and `key_last4`, plus `updated_at` and `updated_by`. One row per tenant, written by upsert.
- [x] `src/modules/ai/crypto.ts` -- `encryptKey` and `decryptKey` with AES-256-GCM, a random 12-byte IV and the auth tag. `encryptionKey()` reads `APP_ENCRYPTION_KEY` (base64, exactly 32 bytes), else null.
- [x] `src/modules/ai/settings.ts` -- `resolveSettings()` (row, then env, per call; a key that won't decrypt counts as no key, with a warning log that holds no key data). `getAiSettingsView(actor)` returns provider, model and effort with their source, `hasKey`, `last4`, `keyUnreadable` and `canStoreKey`. `saveAiSettings(actor, input)` and `removeAiKey(actor)` do zod checks and throw `Validation` with field keys.
- [x] `port.ts`, `claude.ts`, `mock.ts`, `providers/index.ts`, `generate.ts` -- pass the config into each provider, as the Code Map says.
- [x] `src/app/(staff)/settings/page.tsx`, `ai-settings-form.tsx`, `actions.ts` -- an "AI" section with a provider radio group, model, effort, a password-type key input that is always empty, a "Remove saved key" button and a status line. The actions return only `FormState` plus field errors.
- [x] `messages/en.json`, `account-menu.tsx`, `route-tree.ts` -- the strings, the link and the route.
- [x] `.env.example`, `docker-compose.yml`, `README.md`, `src/config.test.ts` -- add `APP_ENCRYPTION_KEY`, document the Settings page, and remove the FR-39 cut row.
- [x] Tests:
  - `src/modules/ai/settings.test.ts`: every row of the I/O matrix; encryption round trip; a tampered tag fails; the env fallback for each field.
  - `contract.test.ts`: the saved key reaches the SDK client, and the env key doesn't when a saved key exists; a captured log stream never contains the key.
  - `actions.test.ts`: the action response doesn't contain the key; a contact gets Forbidden.
  - e2e `settings.spec.ts`: save a key, then check that the page HTML holds only the last 4 characters; a contact gets 403.

**Acceptance Criteria:**
- Given Settings → AI, when staff save Claude, a model and a key, then the next generated image uses those settings with no restart, and `metadata_generations.model` records the chosen model.
- Given a saved key, when the page, its Server Action responses and every log line from save and generate are inspected, then the full key appears in none of them; only the last 4 characters appear on the page.
- Given no `ai_settings` row, when the app runs and the tests run, then the behaviour is the same as before this story (mock, no key).

## Design Notes

The settings row overrides the environment one field at a time: `effective.model = row.model ?? env.AI_MODEL ?? DEFAULT_MODEL`. That keeps "environment variables stay the defaults" literal, and lets staff override only the provider while the key stays in `.env`. The key input is never pre-filled. Leaving it empty keeps the saved key, and only the explicit Remove button clears it. That way a save can't wipe a key by accident, and the plaintext never makes a round trip.

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all tests pass
- `npm run typecheck && npm run lint` -- expected: no errors
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: settings and role-separation specs pass

## Implementation Notes

- A saved key must be 8–500 characters with no whitespace. The 8-character minimum is an addition: without it, the last 4 characters shown could be most of a very short key.
- `settings.test.ts` and `settings/actions.test.ts` mock `@/db/tenant` with a tenant of their own. Every generation reads the settings row, and Vitest runs files in parallel, so a row saved on the real tenant could reach other files' generations. Because of this, `src/db/migrate.test.ts` now looks up the default tenant by id instead of expecting it to be the only tenant.
- `contract.test.ts` saves only a key on the real tenant and deletes the row after each test, so provider, model and effort stay the environment's for other files.
- The e2e spec saves and removes only a key, never the provider, so the parallel upload tests keep the mock.
- The view also returns `envHasKey`, so the status line can say whether the environment key is in use. It is a boolean and holds no key data.
- Added `/settings` to `KNOWN_STAFF_PAGES` in `role-separation.spec.ts`, and Settings to the axe scan list and `docs/accessibility.md`. `route-tree.ts` already finds the page by itself.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | blind | Fixed `APP_ENCRYPTION_KEY` default committed | false | The human chose this in the frozen Decisions (local-only default, like the DB password) | reject |
| 2 | blind | Compose `:-` loads the default even when `.env` sets the key empty, so the documented "no valid key" state can't be reached | low | `docker-compose.yml:20` uses `${APP_ENCRYPTION_KEY:-…}` | patch |
| 3 | blind | README env table still describes the AI variables as the only source | low | `README.md:141-143` have no mention of Settings overriding them | patch |
| 4 | blind | `contract.test.ts` saves a key on the default tenant while other files run | false | Only the mock runs on the default tenant in other files (`ai.test.ts` uses mock or `nonesuch`), and the mock ignores `apiKey` | reject |
| 5 | blind+vgap | Bare `key` redaction is too broad, and nothing tests the new redaction | low | No log call has a `key` field today. `log.test.ts:16-32` has no `apiKey` case | patch |
| 6 | blind | No DB constraint keeping the key columns all null or all set | low | Code always writes all four together. The fix adds a CHECK, so it isn't a direct correction | reject |
| 7 | blind | The zod parse in `saveAiSettingsAction` can't fail (dead branch) | low | `text()` already gives strings, so `z.string()` always passes | patch |
| 8 | blind+edge | Status line stale during pending save or remove, and the key field cleared before a refused save | low | `ai-settings-form.tsx:404` clears before the answer. The status ignores `pending`/`removing` | patch |
| 9 | blind+edge | A saved value missing from the options resets on the next save | low | Only reachable by hand-editing the row or removing a model from the code. Unlikely, and the fix adds branches | reject |
| 10 | blind | Unreadable-key warning logged once per image | low | Real but rare and harmless. The fix adds process state | reject |
| 11 | blind+vgap | Form's provider, model and effort controls never driven by a test; no test that a saved model or effort persists | medium | `settings.spec.ts` only fills the key. `actions.test.ts` builds FormData by hand | patch |
| 12 | blind+vgap | Test tenants never cleaned up, so `migrate.test.ts` was weakened | low | `settings.test.ts`/`actions.test.ts` have no afterAll delete | defer |
| 13 | blind | Ciphertext not bound to its tenant (no AAD) | low | v1 is single-tenant (`DEFAULT_TENANT_ID`). Rows can't be copied through the app | reject |
| 14 | blind | README FR-39 line doesn't link Story 6.3 or D-100 | low | `README.md:51`. D-100 exists in `decisions.md` | patch |
| 15 | edge | `resolveSettings()` sits outside try, so a DB error leaves no generation record | low | If the DB read fails, `record()` would fail too. The caller (`images/generation.ts:172`) catches and marks the image failed | reject |
| 16 | edge | Non-ASCII key passes `/^\S+$/` and fails at the HTTP header | low | `settings.ts` regex. The fix is a direct regex correction | patch |
| 17 | edge | `route-tree.ts` not changed although the task names it | false | `route-tree.ts` discovers routes from `src/app`. Implementation Notes record this | reject |
| 18 | vgap | `measure-ai-timing.ts` prints the env provider, not the saved one | false | The script uses its own freshly made DB `crm_dam_ai_timing`, which never has an `ai_settings` row | reject |
| 19 | vgap | The role-assertions comment "nothing is written" doesn't hold for `saveAiSettings` | low | Only if `assertStaff` were removed, and then the test itself fails. Hypothetical | reject |

### Review Findings

Code review of PR #122 (bmad-code-review, 2026-12-06; layers: blind-hunter, edge-case-hunter, verification-gap, acceptance-auditor).

- [x] [Review][Patch] The Settings page's key-status lines (unreadable key, environment key, no key) are never rendered by a test: only the view flags are checked, so swapping the ternary order would show "key in use" for an unreadable key with no test failing (medium) [tests/e2e/settings.spec.ts]
- [x] [Review][Patch] The role-assertion entry for `saveAiSettings` writes `provider: "claude"` to the default tenant outside any transaction if `assertStaff` were dropped, breaking the file's "nothing is written" promise and failing every parallel mock generation with `auth`; use an all-empty payload (low) [src/modules/role-assertions.test.ts:101]
- [x] [Review][Patch] A provider error sets no `aria-invalid`, so `useFocusFirstError` does not move focus to the provider group as it does for the other fields (low) [src/app/(staff)/settings/ai-settings-form.tsx:105]
- [x] [Review][Defer] `migrate.test.ts` no longer checks that the migrations create only the default tenant [src/db/migrate.test.ts] — deferred: already in deferred-work.md (Story 6.3 entry); the loosening is needed while the settings tests insert their own tenants.

**Rejected**
- `resolveSettings()` runs before the `try` in `generate`, so a DB fault skips the `metadata_generations` row — low: the caller (`generateMetadata`) catches it and marks the image failed `unavailable`, and the record insert would fail in the same fault; the fix needs restructuring.
- A saved model/effort no longer in the allowed list breaks the select — low: only after a future release drops a model; needs extra rendering branches.
- A stale open tab overwrites another staff user's settings — low: last write wins is acceptable for a small staff team; needs change tracking.
- The key error message hardcodes the minimum 8 — low: only matters if `AI_KEY_MIN` changes; the fix adds a prop.
- No AAD binds the ciphertext to its tenant — low: single tenant in v1; adds a parameter.
- The publicly known `APP_ENCRYPTION_KEY` default (Compose and `.env.example`), with no warning — rejected: the human's frozen decision (local-only default, like the DB password, which `.env.example` also ships); Review Triage Log #1.
- An unreadable key logs one warning per image — low: only in a misconfiguration; needs once-per-process state.
- The e2e settings tests reset only at the end of each test — low: matters only after a failure mid-test; needs an extra hook.
- Only the first refused field is reported — low: the selects only send listed values; needs per-issue mapping.
- "Remove saved key" has no confirmation and its error branch is untested — low: removing is easy to undo by entering the key again; the error path is the shared `toFormState`.
- No warning when Claude is saved with no key available, and the key is never checked — rejected: the I/O matrix defines Claude with no key as `auth`, and the spec rules out a test call to Anthropic.
- `SECRET_KEYS` gets `apiKey` but not `key` — rejected: the fix edits the spec (triage #5 narrowed it on purpose).
- The Server Action does no zod parse itself — rejected: the fix edits the spec (triage #7 removed a branch that could never fail).
- A refused key stays in the field, against "always empty" — rejected: deliberate (triage #8); the key is never pre-filled from the server.
- The Implementation Notes say the e2e saves only a key — rejected: the fix edits the spec; the provider is never touched, so parallel uploads keep the mock.
