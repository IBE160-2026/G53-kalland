---
title: 'DW-4: a refused Settings field is described by both its hint and its error'
type: 'bugfix'
created: '2026-12-06'
status: 'done'
baseline_revision: '98b81f4d04e8ad08581518857a2bf0a020726133'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      Other forms still hand-set the error id in aria-describedby inside a Designsystemet Field, so a refused field there is described as "error hint error".
    evidence: |-
      Same pattern as DW-4, not touched by this bundle (the intent names only the two Settings forms). node_modules/@digdir/designsystemet-web/dist/esm/field/field.js appends author ids not in its previous list after its own, so a refused field with a Field.Description (e.g. the client org number) repeats the error id. Sites: src/app/(staff)/clients/client-form.tsx:50, src/app/(staff)/clients/contact-form.tsx:76, src/app/(staff)/library/metadata-fields.tsx:81, src/app/(staff)/upload/draft-editor.tsx:205, src/app/setup/[token]/set-password-form.tsx:28, src/app/(staff)/licences/licence-filters.tsx:69. Found by the blind-hunter and verification-gap layers.
    location: >-
      src/app/(staff)/clients/client-form.tsx:50
    severity: low
---

<intent-contract>

## Intent

**Problem:** `errorProps` in the Licence and AI Settings forms sets the input's `aria-describedby` to the error id by hand. Designsystemet's `<ds-field>` element already wires `aria-describedby` itself (validation message first, then `Field.Description`) and keeps any author ids after its own, so the hand-set error id is at best repeated ("error hint error") and at worst the only id if the element's wiring does not run. Screen-reader users must hear the price format hint and the error once each when a field is refused.

**Approach:** Let Designsystemet's own `ValidationMessage` wiring describe the control: `errorProps` keeps `aria-invalid` but no longer sets `aria-describedby` on controls inside a `Field`. Prove it in the browser with Playwright: a refused field's `aria-describedby` lists the hint's id and the error's id, each exactly once.

## Boundaries & Constraints

**Always:** `aria-invalid="true"` stays on a refused control. The `ValidationMessage` keeps its id. The assertion reads the real rendered DOM in the browser (the wiring runs only there). No new UI strings, no new dependencies.

**Never:** No change to the AI form's `Fieldset` `aria-describedby` (provider radios: `<fieldset>` wiring uses `aria-labelledby` for its description, so it does not conflict). No change to other forms with the same pattern (clients, contacts, library, upload, set-password, licence filters) — not in this bundle. No licence price is saved by the new tests (other e2e tests assume 90 USD); no AI key or provider is saved. Do not touch `docs/process/` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Licence price refused | price `0`, Save | price input `aria-describedby` = ids of the error and the price hint, each once; `aria-invalid="true"` | inline error shown |
| Licence text refused | text `   `, Save | text area described by its error and the note, each once | inline error shown |
| AI key refused | key of 501 characters, Save | key input described by its error and the key hint, each once; nothing saved | inline error shown |
| Not refused | page load | input described by its hint only; no `aria-invalid` | No error expected |

</intent-contract>

## Code Map

- `src/app/(staff)/settings/licence-settings-form.tsx:45-48` -- `errorId` / `errorProps`; used on the price `Input` and text `Textarea`, each inside `<Field>` with a `Field.Description`.
- `src/app/(staff)/settings/ai-settings-form.tsx:63-66` -- same helper; used on model/effort `Select` and apiKey `Input` inside `<Field>`. Line 104 `Fieldset` `aria-describedby` is out of scope.
- `node_modules/@digdir/designsystemet-web/dist/esm/field/field.js` -- read-only evidence: on mutation, collects `[data-field="validation"]` (unshifted) and other `[data-field]` ids (`Field.Description` is `data-field="description"`), then sets `aria-describedby` = its ids + author ids not in its previous list; sets `aria-invalid` itself only if absent.
- `tests/e2e/settings.spec.ts:94-118` -- existing refused-licence test (price `0`, text `   `); `aiStatus` helper and the 6.3 tests above it. `message()` from `tests/e2e/messages.ts` reads `messages/en.json` (`settings.licence.price.hint`, `settings.licence.note`, `settings.ai.key.hint`, `settings.ai.errors.apiKey` with `{max}`).
- `src/modules/ai/settings.ts:26,144` -- `AI_KEY_MAX = 500`; a longer key is refused with `settings.ai.errors.apiKey`.

## Tasks & Acceptance

**Execution:**
- `src/app/(staff)/settings/licence-settings-form.tsx` -- `errorProps` returns only `aria-invalid`; add a one-line comment that `<Field>` links the description and the `ValidationMessage` -- avoids a repeated or missing hint id.
- `src/app/(staff)/settings/ai-settings-form.tsx` -- same change to `errorProps`.
- `tests/e2e/settings.spec.ts` -- add a helper that returns an element's `aria-describedby` ids, and extend the refused-licence test (price and text) plus a new test refusing a 501-character AI key: each asserts the ids are exactly {hint id, error id} with no duplicates, where the ids are read from the hint and error elements found by text -- the browser is the only place the wiring runs.

**Acceptance Criteria:**
- Given staff on Settings, when they save a refused licence price, then the price input's `aria-describedby` contains the id of the element with the price hint and of the element with the price error, each exactly once, and nothing else.
- Given staff on Settings, when they save a 501-character AI key, then the key input is described by the key hint and the key error, each once, and no key is saved.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 13 findings — high 0, medium 0, low 3, false 10, maybe-false 0
- findings:
  - `[low]` `[patch]` Blind: the AI key test's "nothing saved" check (`toHaveCount(0)` after reload) passes before the page renders — patched: the test now waits for the key input to be visible before the absence check.
  - `[false]` `[reject]` Blind: no test of fixing the error and saving again — the clear path is ds-field's own recompute: removing the ValidationMessage is a childList mutation, and with no author id left (React drops the prop) the list becomes the hint only; no stale id can remain.
  - `[false]` `[reject]` Blind: model/effort Selects untested, unclear ds-field links a select — ds-field's control test is `'validity' in e` (not a button, not hidden), which a `<select>` meets; same `errorProps` as the tested key input.
  - `[false]` `[reject]` Blind: the key test hard-codes `key.hint`, fails without an encryption key — Compose fixes the test env with an encryption key; the file's first test already saves a key and depends on it.
  - `[low]` `[defer]` Blind: the same hand-set pattern stays in other forms — pre-existing and outside the intent (which names the two Settings forms); recorded in `deferred`.
  - `[false]` `[reject]` Blind: the new comment is misleading — it sits on `errorProps` and explains why that helper sets no aria-describedby; `errorId` is still visibly used by `error()`; the Fieldset is not a `<Field>`.
  - `[false]` `[reject]` Blind: no error link until ds-field runs — no error can render without JS: the form submits only through onSubmit/useActionState, and Field imports `@digdir/designsystemet-web`, which defines `ds-field`.
  - `[low]` `[reject]` Blind: `getByText` without `exact` could match more than one element — passes today, and a second match fails loudly in strict mode rather than passing wrongly; not worth changing.
  - `[low]` `[defer]` Verification-gap: other forms (client, contact, library, upload, set-password, licence filters) keep "error hint error" with no test — same root cause as the blind finding above; shares its `deferred` entry.
  - `[false]` `[reject]` Intent: tests are e2e, not a component test — the wiring runs only in the browser (custom element); a node render cannot observe it, and the ledger says to settle it in the browser. Recorded in Design Notes.
  - `[false]` `[reject]` Intent: model/effort Selects not tested — same as the blind finding: same helper, select qualifies as a control.
  - `[false]` `[reject]` Intent: form code no longer guarantees the ids itself — the guarantee lives in Designsystemet's `<Field>`, as the intent's first option allows; no JS-less error state exists.
  - `[false]` `[reject]` Intent: no recorded before state — the implementer ran the new tests against the old forms and both failed with one id too many (error id repeated, hint present); recorded in the Auto Run Result.

## Design Notes

The intent asks for a "component test", but the project has no DOM test environment (Vitest runs in node; `renderToStaticMarkup` never runs the `<ds-field>` custom element), and the ledger says to settle it in the browser. The outermost surface is the rendered page, so the test is Playwright. Joining both ids by hand was rejected: `<ds-field>` appends author ids not in its own previous list, so a hand-set "error hint" becomes "error hint error".

## Verification

**Commands:**
- `docker compose -p crm-dam-dw4 --profile test run --rm --build e2e npx playwright test settings.spec.ts` -- expected: all Settings tests pass (then `docker compose -p crm-dam-dw4 --profile test down -v`).
- `npx next typegen && npx tsc --noEmit` -- expected: no errors.
- `npx eslint "src/app/(staff)/settings" tests/e2e/settings.spec.ts` -- expected: no errors.

## Auto Run Result

Status: done

**Summary:** The hint was never lost: Designsystemet's `<ds-field>` already linked the hint and the error, then added the hand-set error id again, so a refused Settings field was described as "error, hint, error" and a screen reader read the error twice. `errorProps` in both Settings forms now sets only `aria-invalid`, and `<Field>` wires `aria-describedby` to the error and the hint, once each. Playwright tests read the real attribute in the browser.

**Files changed:**
- `src/app/(staff)/settings/licence-settings-form.tsx` -- `errorProps` sets only `aria-invalid`; one-line comment.
- `src/app/(staff)/settings/ai-settings-form.tsx` -- same change (the provider `Fieldset` is untouched).
- `tests/e2e/settings.spec.ts` -- `describedBy` / `expectDescribedBy` helpers; the refused-licence test checks price and text are described by hint only before and by hint + error once each after; new test refusing a 501-character AI key with the same checks and that no key is saved.

**Review:** 13 findings. Patched 1 (low): the "nothing saved" check now waits for the page to render. Deferred 2 (low, one root cause, pre-existing): the same pattern in six other forms. Rejected 10: one low (`getByText` without `exact`, fails loudly if ever ambiguous) and 9 false, each with its refutation in the triage log.

**Follow-up review recommended:** false -- patched 0 high, 0 medium, 1 low.

**Verification:** `npx next typegen && npx tsc --noEmit` clean; `npx eslint "src/app/(staff)/settings" tests/e2e/settings.spec.ts` clean; `docker compose -p crm-dam-dw4 --profile test run --rm --build e2e npx playwright test settings.spec.ts` 51 passed (7 Settings tests plus the dependency project), before and after the patch. Against the old form code the two changed tests failed with one id too many. The full README suite was not run.

**Residual risks:** The ids now come only from Designsystemet's browser-side wiring, so a future Designsystemet change to `<ds-field>` would show up only in the e2e tests. The model and effort selects rely on the same helper and are not tested on their own.
