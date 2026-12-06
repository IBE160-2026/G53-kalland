---
title: 'Story 6.2: Staff set the licence price and text'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_revision: 'd2c1898fccd9938f6a9fcfca197c31ad58388752'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
warnings: ['oversized']
deferred:
  - summary: >-
      Inline error props may replace Designsystemet's own aria-describedby link to the field description.
    evidence: |-
      errorProps sets aria-describedby to the error id only (pattern copied from ai-settings-form.tsx). Unverified: settle by rendering a refused field and reading the input's aria-describedby in the browser; if the hint id is missing, screen-reader users lose the price format hint when it matters most. Pre-existing pattern, shared with the AI form.
    location: >-
      src/app/(staff)/settings/licence-settings-form.tsx
    severity: medium (unverified)
---

<intent-contract>

## Intent

**Problem:** The standard licence's price (9000 minor units, USD) and text come from the seed, and no page changes them (FR-40, UX-DR-43, SC-12). The agency cannot adjust its terms without a developer.

**Approach:** Add a staff-only read and write in the `licences` module for the one licence type: the price updates `licence_types.price_minor` in place, a changed text inserts a new immutable `licence_texts` version. Settings gets a "Licence" section with a price field, a text area, inline errors and the note that a new text applies to new licences only. The save is recorded in the action log (Story 6.1 shipped).

## Boundaries & Constraints

**Always:**
- Price is entered in major units of the type's currency ("90", "90.5", "90.50"; up to 2 decimals; a comma is not accepted) and converted with integer math to minor units. It must be > 0 and ≤ 1 000 000 major units. Text is trimmed, must not be empty, and is at most 20 000 characters. The currency is shown, never edited.
- Validation reports every refused field at once (price and text can both show an inline error), and nothing is written when any field is refused.
- One transaction, under the existing `LICENCE_TYPE_LOCK_ID` advisory lock: update the price only when it differs; insert text version `max(version) + 1` only when the trimmed text differs from the current body. When something changed, `record` exactly one `settings.licence_update` entry (subjectType `settings`, subjectId the licence type id, label "Licence settings"). An unchanged save writes nothing and records nothing.
- Existing licences and cart lines are never touched: licences keep their copied price and `licence_text_id`; cart lines are re-checked by the existing `checkOutCart` price-change path.
- No version number appears in any UI string or view the page gets.
- Module tests that change the price or text run under their own tenant (mock `@/db/tenant` as `src/modules/ai/settings.test.ts` does), so no other test file sees a changed price.
- Every new module export is classified in `src/modules/role-assertions.test.ts`. All UI strings go in `messages/en.json`.

**Never:**
- No new licence types, no currency change, no editing or deleting old text versions.
- No change to `checkOutCart`, `grantLicence` or pages that already read `currentLicenceType` (they read per request, so the new price shows at once).
- No Settings link from the access controls' price line (not in the story's ACs).
- Do not touch `sprint-status.yaml` or `docs/process/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| New price | "120" | type's priceMinor 12000; one entry; text versions unchanged | none |
| New text | same price, edited text | new version inserted; current text = new body; one entry | none |
| Both | new price and text | both written; one entry | none |
| Unchanged | current price and text (text with extra outer spaces) | nothing written, no entry, `{ changed: false }` | none |
| Bad price | "0", "-5", "abc", "1,5", "90.123", "" | nothing written | `price` field error |
| Bad text | "" or only spaces | nothing written | `text` field error |
| Both bad | "0" and "" | nothing written | both field errors |
| Contact | contact actor | nothing written | Forbidden |
| Existing licence | licence granted before the save | keeps priceMinor and licenceTextId | none |
| Open cart line | line stored at the old price | checkout returns `priceChanged` with the new price | existing message |

</intent-contract>

## Code Map

- `src/modules/licences/types.ts` -- `LICENCE_TYPE_LOCK_ID`, `currentLicenceType`, `currentLicenceText` (latest version by `version desc`). Add the new code in a new `settings.ts` beside it.
- `src/modules/licences/money.ts` -- `formatAmount` (minor → "90" / "90.50"): use it to pre-fill the price field.
- `src/modules/licences/index.ts` -- public API; export the new functions/types/constants.
- `src/modules/ai/settings.ts` -- pattern to copy: zod parse, `AI_SETTINGS_ERRORS` message keys, `AI_SETTINGS_ERROR_FIELDS`, `getDb().transaction` + `record(tx, …)` with label and subjectType `settings`.
- `src/modules/activity/record.ts` + `src/db/schema/activity.ts` -- `ACTION_TYPES` drives the DB check; add `settings.licence_update`. Migration via `drizzle-kit generate --name licence-settings` in the app container (pattern: `src/db/migrations/0018_staff-actions.sql`, drop + re-add `action_log_action_check`).
- `src/app/(staff)/settings/page.tsx` -- add a "Licence" section between AI and Staff users; load the view with the other reads in `Promise.all`.
- `src/app/(staff)/settings/actions.ts` -- add `saveLicenceSettingsAction` (requireStaff, validate → field errors, else call the module, `revalidatePath("/settings")`, return `{ saved: true }`).
- `src/app/(staff)/settings/ai-settings-form.tsx` -- client-form pattern to copy: `useActionState`, submit via `onSubmit` + `startTransition` (keeps values), `useFocusFirstError`, `ValidationMessage` with `aria-describedby`, `role="status"` line. `Textarea` usage: `src/app/(staff)/clients/client-form.tsx`.
- `src/app/(staff)/settings/actions.test.ts` -- action-test pattern (own tenant, mocked `next/headers`, `loginAs`).
- `src/modules/licences/licences.test.ts:335` -- existing cart price-change checkout test; reuse its setup idea for the open-cart-line row (or rely on it, and add one test where the price change comes from the new save under the test's own tenant if the fixtures allow).
- `src/modules/role-assertions.test.ts:118,222` -- STAFF_ONLY entries take `(tx, actor) => call`; EXEMPT entries need a reason > 10 chars.
- `tests/e2e/settings.spec.ts` -- Settings e2e; add a test that submits price "0" and an empty text and sees both inline errors with nothing changed (it must never save a different price: other e2e tests assume 90 USD).
- `README.md:75,229,236` -- test counts and the "no page changes a licence price yet" phrase; the "What v1 does not include" intro list and the FR-40 fallback row.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/activity.ts`, new migration `0019_licence-settings.sql` (+ meta) -- add `settings.licence_update` to `ACTION_TYPES` and regenerate the check.
- [x] `src/modules/licences/settings.ts`, `index.ts` -- `LICENCE_TEXT_MAX`, `LICENCE_PRICE_MAX_MAJOR`, `LICENCE_SETTINGS_ERRORS` (`settings.licence.errors.price|text`), `validateLicenceSettings(input: { price: string; text: string })` → `{ ok: true; priceMinor; text } | { ok: false; fieldErrors }` (pure), `getLicenceSettingsView(actor)` (assertStaff; `{ price: formatAmount(...), currency, text }`, no version, NotFound when no type), `saveLicenceSettings(actor, input)` → `{ changed: boolean }` (assertStaff; Validation with the first field's key when invalid; behaviour as in Boundaries).
- [x] `src/modules/role-assertions.test.ts` -- `getLicenceSettingsView`, `saveLicenceSettings` → STAFF_ONLY; `validateLicenceSettings` and constants → EXEMPT.
- [x] `src/app/(staff)/settings/actions.ts`, new `licence-settings-form.tsx`, `page.tsx` -- action, form (price `Input` with `inputMode="decimal"` and a label naming the currency and "excluding VAT"; `Textarea` for the text; the note "applies to new licences only"; one primary Save; status line "Licence settings saved." after any successful save), section.
- [x] `messages/en.json` -- `settings.licence.*` strings (title, price label/hint, text label, note, save, saved, errors.price, errors.text).
- [x] `src/modules/licences/licence-settings.test.ts` -- every matrix row except the cart row; plus `currentLicenceType`/`currentLicenceText` return the new values right after a save; the entry exists with the right actor; contact Forbidden.
- [x] `src/app/(staff)/settings/actions.test.ts` -- action returns both field errors for "0" + "", saves a valid input, refuses a contact.
- [x] `src/modules/licences/licences.test.ts` or the new test file -- an open cart line at the old price gets `priceChanged` with the new price at checkout after a save.
- [x] `tests/e2e/settings.spec.ts` -- the inline-errors test above.
- [x] `README.md` -- FR-40 moves to built (Story 6.2) and its fallback row goes; test counts; the cart-test sentence no longer says no page changes the price.

**Acceptance Criteria:**
- Given Settings → Licence, when staff save a price of 0 or less, or an empty text, then each refused field shows an inline error and nothing changes.
- Given a valid new price, when it is saved, then paid images show the new price on the next page load, open cart lines get the price-change message at checkout, and existing licences keep their price.
- Given a changed text, when it is saved, then a new immutable version is stored, the page says it applies to new licences only, existing licences keep their version, and no version number is shown.
- Given the full Vitest suite, tsc and eslint, when they run, then all pass.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 25 findings — high 0, medium 2, low 19, false 3, maybe-false 1
- findings:
  - `[low]` `[patch]` (blind) README action-log bullet omits licence settings changes — bullet now ends "and AI and licence settings changes".
  - `[low]` `[patch]` (blind) the edited SC-12 bullet still says the dashboard and staff accounts are not built — rewritten to list only the activity list, draft discarding and ZIP (draft discarding is the pre-existing item already deferred by Story 6.1).
  - `[low]` `[reject]` (blind) `actions.test.ts` `beforeAll` inserts a licence type non-idempotently — the `unit` service runs against a freshly migrated and seeded database every run; only a hand-reused database meets it.
  - `[low]` `[reject]` (blind) action tests miss the unchanged-save answer and the `toFormState` branch — the unchanged save is now covered end to end by the new e2e test; `toFormState` is the shared, already-tested mapper.
  - `[false]` `[reject]` (blind) the client-side price read in `access/client-images.ts` is untested after a save — the open-cart-line test checks out through `checkOutCart`, which reads the price via `getClientImage` and gets the new 12000.
  - `[low]` `[reject]` (blind) the log entry does not say what changed — FR-42a asks for action, user and time; same reasoning as Story 6.1's AI settings label.
  - `[low]` `[reject]` (blind) form keeps typed (untrimmed) values after a save — a reload shows the stored values; refreshing state from the view adds logic for a cosmetic difference.
  - `[low]` `[reject]` (blind) "saved" status stays while editing — same behaviour as the AI form; clearing it needs extra state.
  - `[maybe-false]` `[defer]` (blind) `aria-describedby` from errorProps may drop the Field description link — needs a browser check of the refused input's attributes; if true, medium; pre-existing pattern from the AI form.
  - `[low]` `[reject]` (blind) text limit only shown on refusal; price error has no currency — 20 000 characters is far beyond real licence texts; the label names the currency.
  - `[low]` `[reject]` (blind) dead `undefined` branch in `saveLicenceSettings` — harmless type narrowing; removing it is churn.
  - `[low]` `[reject]` (blind) the action validates and the module validates again — the module must validate on its own (it is the write boundary); the action needs every field's error.
  - `[false]` `[reject]` (blind) spec says constants → EXEMPT but only the function is listed — the role-assertions harness classifies functions only; the fix would edit this spec.
  - `[low]` `[reject]` (edge) Settings page throws NotFound when no licence type exists — the seed always creates the type at start; a guard adds a branch for a state the app never reaches.
  - `[low]` `[reject]` (edge) stale form from a second staff user overwrites the first save — last write wins, as for every other v1 form (FR-18 edit locks are cut).
  - `[low]` `[reject]` (edge) "saved" status during later edits — same as the blind finding.
  - `[low]` `[reject]` (edge) a NUL character in the text gives the generic error — needs a pasted control character; the generic message still saves nothing.
  - `[low]` `[reject]` (edge) non-idempotent test insert — same as the blind finding.
  - `[false]` `[reject]` (edge) constants not classified — same as the blind finding; edits the spec.
  - `[medium]` `[patch]` (verification-gap) no test that a licence granted after a text save gets the new version — added a test in `licence-settings.test.ts`: cart line, text save, checkout, `licenceTextId` equals the new current text and differs from the old one.
  - `[medium]` `[patch]` (verification-gap) the "Licence settings saved." status line is never asserted — added an e2e test in `tests/e2e/settings.spec.ts` that saves unchanged values and checks the status line (no shared price change).
  - `[low]` `[reject]` (intent) "paid images show the new price at once" is not tested on a page — every reader queries the licence type per request with no cache; the checkout path proves the client read sees the new price.
  - `[low]` `[reject]` (intent) the checkout price-change message is tested only at the module for a Settings save — the existing cart e2e test already shows the message for a changed line price; the source of the change does not matter to the page.
  - `[low]` `[reject]` (intent) "no version number anywhere" is checked only on the Settings view — no page or view model carries `licence_texts.version`; the only reader of `version` is `currentLicenceText` ordering.
  - `[low]` `[reject]` (intent) no successful price change is run in the browser — a real price change would break other parallel e2e tests that assume 90 USD; the module and action tests cover it.

### 2026-12-06 — Review pass
- verdicts: 25 findings — high 0, medium 0, low 13, false 7, maybe-false 0 (5 more carried from the first pass: 4 rejected, 1 deferred)
- findings:
  - `[low]` `[patch]` (blind) README says the Settings e2e test "only submits refused values", but the second test saves unchanged values — sentence now says the tests never save a different price: one submits refused values, the other saves the values unchanged.
  - `[low]` `[reject]` (blind) no test shows a failed licence save rolls back — the price update, text insert and `record` share one `getDb().transaction`, the same as the AI settings save, which has no such test either; adding a `record` failure mock to this tenant-scoped file is more than a direct correction.
  - `[low]` `[reject]` (blind) the licence history reader (`log.ts`) is not tested for showing the old body after a text change — it joins by `licence_text_id`, which the tests show is unchanged, and no code path updates a `licence_texts` body.
  - `[low]` `[reject]` (blind) the fixed `licence.scope` summary can disagree with an edited licence text — a product-content question that needs a decision about what the summary should say; agencies rarely change the scope of their standard licence.
  - `[maybe-false]` `[defer]` (blind) errorProps' `aria-describedby` drops the field description — carried: same location and claim as the first pass's deferred row (DW-4); not deferred again.
  - `[low]` `[patch]` (blind) the price error shows "1,000,000" while the field refuses commas — the form now formats the price maximum without grouping ("1000000"); the e2e assertion follows.
  - `[false]` `[reject]` (blind) a module `Validation` would show the price message without `{max}` in the Alert — the action calls the same pure `validateLicenceSettings` on the same input first and returns field errors, so the module refusal can't be reached from the action.
  - `[low]` `[reject]` (blind) the log entry does not record the old and new price; there is no D-xxx for overwriting the price — carried (log content): FR-42a asks for action, user and time. Overwriting the price is the spec's design: each licence keeps its own copy of the price, and `docs/process/` is outside this run.
  - `[false]` `[reject]` (blind) the spec's task says constants → EXEMPT — carried: the harness classifies functions only; fixing it would mean editing the spec.
  - `[low]` `[patch]` (blind) the label says "excluding VAT", but other strings say "ex VAT" — label now reads "Price in {currency}, ex VAT". The hint's "one paid image" is left as is: it describes what the price buys.
  - `[low]` `[reject]` (blind) the action tests leave changed data behind and skip the unchanged save — carried: the database is new on every run, and the unchanged save is covered end to end.
  - `[false]` `[reject]` (blind) the view returns an empty text when the type has no version — `ensureStandardLicenceType` inserts the type and text version 1 in one transaction, so a type never exists without a text.
  - `[low]` `[reject]` (edge) a NUL character gives the generic error — carried.
  - `[low]` `[reject]` (edge) `.length` counts UTF-16 code units, so an emoji-heavy text under 20 000 characters can be refused — a real licence text is far below the limit; counting code points adds logic for an input nobody meets.
  - `[low]` `[reject]` (edge) a stale form overwrites a newer save — carried (last write wins, FR-18 cut).
  - `[false]` `[reject]` (edge) no price change can be saved while the text is empty — same refutation as the empty-view row: the type always has a text.
  - `[false]` `[reject]` (intent) the module save gives only the first field's error for "both bad" — the spec's Tasks define it so (Validation with the first field's key); `validateLicenceSettings` and the action report both, and both have tests.
  - `[false]` `[reject]` (intent) the page does not tell a changed save from an unchanged one — Design Notes require the saved status after any successful save.
  - `[low]` `[reject]` (intent) the checkout message and "new price on next page load" are not tested on a page after a Settings save — carried.
  - `[false]` `[reject]` (intent) normalising CRLF could make an unchanged re-save create a version when the stored body has `\r\n` or outer spaces — every stored body comes from the seed constant (no CR, no outer space) or this save path, which normalises first.
  - `[low]` `[reject]` (intent) the price is trimmed and leading zeros are accepted — harmless: " 120 " and "0120" mean 120; refusing them adds rules with no benefit.
  - `[low]` `[reject]` (intent) the constants are not classified in the role harness — carried.
  - `[false]` `[reject]` (intent) `LICENCE_TYPE_LOCK_ID` is now exported — it is the same lock and is exported only from `types.ts`, not from the module's public API; no harm.
  - `[low]` `[reject]` (intent) the change edits other tests to scope by tenant and narrows the AI status selector — necessary results of the tenant the intent asks for, and of the page's second status line; no behaviour changed.
  - `[low]` `[reject]` (intent) "no version number" is tested only on the settings view — carried.

## Design Notes

Price parsing (integer math, no floats): `/^\d{1,7}(\.\d{1,2})?$/` → `major * 100 + Number(cents.padEnd(2, "0"))`; then check `> 0` and `≤ LICENCE_PRICE_MAX_MAJOR * 100`. The form's status line says saved after any successful save, including an unchanged one; the module just writes nothing then.

## Verification

**Commands:**
- `docker compose -p crm-dam-s62 --profile test run --rm --build unit` -- expected: all Vitest tests pass.
- `docker compose -p crm-dam-s62 --profile test run --rm unit node_modules/.bin/tsc --noEmit` and `... unit node_modules/.bin/eslint` -- expected: no errors.
- `docker compose -p crm-dam-s62 --profile test run --rm e2e` (if the stack allows, after `unit`) -- expected: Settings tests pass.

## Auto Run Result

Status: done

**Summary:** Follow-up review pass on Story 6.2 (FR-40, UX-DR-43), where staff set the standard licence's price and text under Settings → Licence. The feature itself is unchanged since the first pass:
- The price is stored in place.
- A changed text becomes a new immutable version under the licence-type lock.
- Both fields show inline errors together.
- One `settings.licence_update` entry is recorded per changing save.
- Existing licences keep their price and text version, and open cart lines are re-checked at checkout.

This pass made three small wording and formatting patches.

**Files changed in this pass:**
- `README.md` -- the e2e sentence describes both Settings licence tests correctly.
- `messages/en.json` -- the price label says "ex VAT", like the other price strings.
- `src/app/(staff)/settings/licence-settings-form.tsx` -- the price error's maximum has no thousands separator.
- `tests/e2e/settings.spec.ts` -- the error assertion follows that format.

Files from the first pass (unchanged here):
- `src/modules/licences/settings.ts`, `index.ts`, `types.ts`
- the migration `0019_licence-settings.sql` (+ meta) and `src/db/schema/activity.ts`
- `src/app/(staff)/settings/actions.ts`, `page.tsx`, `licence-settings-form.tsx`
- `messages/en.json`
- the tests in `licence-settings.test.ts`, `actions.test.ts`, `licences.test.ts`, `seed.test.ts`, `activity.test.ts`, `role-assertions.test.ts` and `tests/e2e/settings.spec.ts`
- `README.md`

**Review findings (this pass):** 25 in total: high 0, medium 0, low 13, false 7, plus 5 carried from the first pass.
- Patched: 3, all low (README sentence, label wording, price maximum format).
- Deferred: none new. The `aria-describedby` item is carried from the first pass as DW-4.
- Rejected: 21. Each reason is in the Review Triage Log.

**Follow-up review recommended:** false. This is a follow-up pass and patched no high finding (patched counts: high 0, medium 0, low 3).

**Verification:**
- `docker compose -p crm-dam-s62 --profile test run --rm --build unit`: 87 files, 1344 tests passed.
- `tsc --noEmit`: exit 0.
- `eslint`: exit 0.
- `docker compose -p crm-dam-s62 --profile test run --rm --build e2e`: 280 passed on a clean stack (after `down -v`).
- An earlier e2e run on the same stack, after the unit run, had 1 failure and the rest did not run. A run straight after it, without a reset, failed at once (0 ms) in `client-access.spec.ts`. The clean rerun passed everything, so this was leftover state in the stack, not this change.

**Residual risks:**
- No browser test saves a different price, because it would change the shared 90 USD that other e2e tests assume.
- When two staff edit at the same time, the last save wins.
- The `licence.scope` summary is fixed text and can disagree with a heavily edited licence text.
- The `aria-describedby` question is still open as DW-4.
