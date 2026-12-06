---
title: 'DW-10: "Licence settings saved." hides once a field is edited after the save'
type: 'bugfix'
created: '2026-12-06'
status: 'done'
baseline_revision: 'd359603d082dd5084f135c2d6eba564496d4fe35'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      The AI settings form keeps "AI settings saved." (or the saved-key message) visible after a later edit, the same defect DW-10 fixes in the licence form.
    evidence: |-
      src/app/(staff)/settings/ai-settings-form.tsx:59-61 `set(field)` only updates values, and the key input's onChange only sets the key; the status (lines ~80-92) shows `t("saved")` / `t("savedKey")` whenever `!pending && !removing && state.saved`. Nothing clears it on change. Pre-existing; the DW-10 intent names only the licence form. Found by the blind-hunter layer.
    location: >-
      src/app/(staff)/settings/ai-settings-form.tsx:80
    severity: low
---

<intent-contract>

## Intent

**Problem:** In Settings → Licence, the status line "Licence settings saved." stays visible after the user edits the price or the text, so it claims that unsaved edits are saved.

**Approach:** The form remembers whether a field has changed since the last submit. The saved message shows only when the last save succeeded, nothing is pending, and no field has changed since that submit. Submitting clears the flag, so the next successful save shows the message again. A Playwright test proves it on the real page.

## Boundaries & Constraints

**Always:** The `role="status"` paragraph stays in the DOM (empty when there is no message), so the live region keeps working. An edit made while a save is pending also hides the message when that save returns, because the edit was not part of it. No new UI strings, no new dependencies.

**Never:** No change to the AI settings form, the server action or the licence module. No licence price other than 90 USD is saved by the test (other e2e tests assume 90 USD): edits are reverted to the saved values before saving again. Do not touch `docs/process/` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Save succeeds | Save clicked | status reads "Licence settings saved." | No error expected |
| Edit after save | type in price or text after a successful save | status is empty at once | No error expected |
| Edit back to the saved value | field changed then restored, not saved | status stays empty (edits happened since the save) | No error expected |
| Next save | Save clicked again and succeeds | status reads "Licence settings saved." again | No error expected |
| Refused save | price `0` | status empty, inline error (unchanged behaviour) | inline error |

</intent-contract>

## Code Map

- `src/app/(staff)/settings/licence-settings-form.tsx:29-43` -- `useActionState(saveAction, {})`; `submit` (onSubmit → `startTransition(formAction)`); `set(field)` is the single `onChange` handler for both controls -- the place to mark an edit.
- `src/app/(staff)/settings/licence-settings-form.tsx:88-90` -- the `role="status"` `Paragraph` shows `t("saved")` when `!pending && state.saved`.
- `src/app/(staff)/settings/actions.ts:55-75` -- `LicenceSettingsFormState` (`saved?: boolean`, `fieldErrors`, `error`); a save that changes nothing still answers `saved: true` and writes nothing -- read-only.
- `tests/e2e/settings.spec.ts:172-183` -- "staff who save the licence settings unchanged see the saved status" test, which saves 90 USD unchanged; extend it. `message("settings.licence.saved")` from `tests/e2e/messages.ts`.
- `vitest.config.ts` -- Vitest runs in `node` with no DOM library, so a client component's state cannot be driven there; the browser test is the outermost surface (same call as DW-4).

## Tasks & Acceptance

**Execution:**
- `src/app/(staff)/settings/licence-settings-form.tsx` -- add an "edited since submit" boolean state: `set(field)` sets it, `submit` clears it; the status shows `t("saved")` only when `!pending && state.saved && !edited`; extend the header comment by one sentence -- the message must not claim unsaved edits are saved.
- `tests/e2e/settings.spec.ts` -- extend the unchanged-save test: after the saved status shows, fill the price with `91` → status empty; fill it back to `90` → still empty; type in the text and restore it → still empty; save → saved status again; reload → price 90 -- proves hide-on-edit and show-on-next-save on the real page without changing the saved price.

**Acceptance Criteria:**
- Given staff saw "Licence settings saved.", when they change the price or the licence text, then the status line is empty right away.
- Given staff edited a field after a save, when they save again successfully, then "Licence settings saved." shows again.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 11 findings — high 0, medium 0, low 5, false 6, maybe-false 0
- findings:
  - `[low]` `[patch]` Blind: the text-edit steps ran while the status was already empty from the price edit, so they proved nothing about the text field — patched: the test saves again after the price edit, so the text edit starts from a shown message.
  - `[low]` `[reject]` Blind: no test of an edit made while a save is pending — true, but holding a Next server-action response with `page.route` adds a fragile test for a sub-second window staff rarely hit; the code path (`setEdited(false)` before `startTransition`, `set` sets it after) is plain and in Design Notes.
  - `[low]` `[patch]` Blind: test title still said "unchanged … the price stays" and the "Nothing changed" comment sat above declarations — patched: renamed the test to name hide-on-edit / show-on-next-save, moved the comment above the first save.
  - `[low]` `[defer]` Blind: the AI settings form has the same stale-"saved" defect — confirmed at `ai-settings-form.tsx:59-92`; pre-existing and outside the intent (names only the licence form); recorded in `deferred`.
  - `[false]` `[reject]` Blind: a refused save after a successful one could bring back the old "saved" — the refused action returns `{ fieldErrors }` with no `saved`, so `state.saved` is falsy; while pending the message is hidden anyway. The existing refused-save test asserts an empty status.
  - `[low]` `[patch]` Blind: header comment did not say an undone edit still hides the message — patched: the sentence now says "even if the edit is undone, and stays hidden until the next save".
  - `[false]` `[reject]` Blind: the DW-10 ledger entry is not updated — the invocation says not to edit the ledger; the orchestrator records resolution.
  - `[false]` `[reject]` Intent: a Playwright test instead of a component test — Vitest runs in `node` with no DOM library (`vitest.config.ts`, no testing-library/jsdom in `package.json`); the test drives this component directly on the page where it renders, so the behaviour is covered at its outermost surface (same call as DW-4). Adding a DOM test stack would be new dependencies.
  - `[false]` `[reject]` Intent: show-again is checked only with an unchanged save — the action answers `saved: true` whether or not it wrote (`actions.ts:62-74`), and the form only reads `state.saved`, so a writing save takes the same path; saving another price would break the other tests' 90 USD.
  - `[low]` `[reject]` Intent: refused-after-edit and edit-while-pending are not tested — the refused part is false (see the blind finding above); the pending part is the same rejected low as the blind finding.
  - `[false]` `[reject]` Intent: "a field changes" could mean "differs from the saved value" — the intent says the message shows again "only after the next successful save", which rules out reappearing when a value is typed back; the diff follows that.

## Design Notes

A flag cleared on submit was chosen over remembering which action result was dismissed: with the latter, an edit made while a save is pending would be "forgotten" when the new result arrives, and the message would claim that edit is saved. The intent asks for a "component test"; with no DOM test environment the Playwright test on the real page is the component's outermost surface.

## Verification

**Commands:**
- `docker compose -p crm-dam-dw10 --profile test run --rm --build e2e npx playwright test settings.spec.ts` -- expected: all Settings tests pass (then `docker compose -p crm-dam-dw10 --profile test down -v`).
- `npx next typegen && npx tsc --noEmit` -- expected: no errors.
- `npx eslint "src/app/(staff)/settings" tests/e2e/settings.spec.ts` -- expected: no errors.

## Auto Run Result

Status: done

**Summary:** In Settings → Licence, "Licence settings saved." now disappears as soon as the price or the text is edited after a save, even if the edit is undone, and shows again only after the next successful save. The form keeps an `edited` flag: any field change sets it, submitting clears it, and the status shows the message only when the save succeeded, nothing is pending and nothing was edited since. An edit made while a save is pending keeps the message hidden when that save returns. A Playwright test on the real page covers it.

**Files changed:**
- `src/app/(staff)/settings/licence-settings-form.tsx` -- `edited` state, set in `set(field)`, cleared in `submit`; the status line checks it; one sentence added to the header comment.
- `tests/e2e/settings.spec.ts` -- the save-unchanged test is renamed and extended: save → price edited and undone (status empty) → save (message back) → text edited and undone (status empty) → save (message back) → reload keeps 90 USD and the text.

**Review:** 11 findings. Patched 3 (all low): the text edit now starts from a shown message, the test title and a misplaced comment, and the header comment. Deferred 1 (low, pre-existing): the AI settings form has the same stale-"saved" defect. Rejected 7: 2 low (no test of an edit made while a save is pending: fragile to stage and rarely hit; the same point raised by the intent auditor) and 5 false (refused save cannot show the old message; ledger left to the orchestrator; Playwright instead of a component test since there is no DOM test environment; unchanged save takes the same code path; the "value differs" reading is ruled out by the intent), each with its refutation in the triage log.

**Follow-up review recommended:** false -- patched 0 high, 0 medium, 3 low.

**Verification:** `npx next typegen && npx tsc --noEmit` clean; `npx eslint "src/app/(staff)/settings" tests/e2e/settings.spec.ts` clean; `docker compose -p crm-dam-dw10 --profile test run --rm --build e2e npx playwright test settings.spec.ts` 51 passed (7 Settings tests plus the seeded-library setup project), before and after the patches. The implementer ran the first version of the test with the display check reverted and it failed on the "status is empty" assertion; this was not re-run after the reorder. The full README suite was not run.

**Residual risks:** The edit-while-pending case is untested. The AI settings form still shows a stale "saved" message after edits (deferred).
