---
title: 'DW-6, DW-7: the Licences tab ZIP selection counts restored ticks and stops at 200 images'
type: 'bugfix'
created: '2026-12-06'
status: 'done'
baseline_revision: '485fe3e6ea1c134669b84cc92825fc60cd370bbd'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** On the Licences tab (`/licence-history`) the ZIP selection count comes only from the form's `onChange`, so checkboxes the browser restores after Back stay ticked while the button says "Download 0 selected as ZIP" (DW-7). And nothing on the client stops a selection above the ZIP route's 200-image limit, so the route's 422 `errors.zipSelection` surfaces as the generic `zipFailed` message (DW-6).

**Approach:** Read the form's ticked `image` checkboxes once on mount as well as on every change, through one pure helper. Disable the button with a translated reason when more than 200 are ticked, using one shared limit constant that the route also uses.

## Boundaries & Constraints

**Always:** One limit value (200) shared by the route and the client, so they cannot drift. The new reason is a translated string in `messages/en.json` (`licenceHistory`), shown next to the disabled button through `ZipDownloadButton`'s existing `disabledReason` (UX-DR-45). Ids stay de-duplicated. The existing "at least two" rule and its reason stay as they are.

**Never:** No change to the route's behaviour (still 1–200 ids, 422 `errors.zipSelection` above), `ZipDownloadButton`, `clientZip`, the checkout confirmation, or the access rule. No new dependency (no jsdom / React Testing Library). Do not touch `docs/process/` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| None ticked | 0 ids | disabled, `zipReason` | No error expected |
| One ticked | 1 id | disabled, `zipReason` | No error expected |
| Two ticked | 2 ids | enabled, no reason | No error expected |
| At the limit | 200 ids | enabled, no reason | No error expected |
| Over the limit | 201 ids | disabled, `zipTooMany` ("at most 200") | Route is never called |
| Duplicate ids in the form | `image=a`, `image=a`, `image=b` | 2 ids `[a, b]` | No error expected |
| Restored after Back | form mounts with 2 boxes already ticked | "Download 2 selected as ZIP", enabled | No error expected |

</intent-contract>

## Code Map

- `src/app/(client)/licence-history/licence-zip-selection.tsx` -- the client form; `update` reads `new FormData(event.currentTarget).getAll("image")` on `onChange` only; `disabledReason={imageIds.length < 2 ? t("zipReason") : undefined}`.
- `src/app/(client)/licence-history/page.tsx:60-62` -- renders `<Checkbox name="image" value={row.imageId}>` for active, visible rows inside `LicenceZipSelection`. Read-only.
- `src/app/(client)/find-images/zip-download-button.tsx` -- `disabledReason` disables the button and shows the reason linked by `aria-describedby`. Read-only.
- `src/app/(client)/find-images/client-download.ts` -- pure (no `"use client"`, no server imports) client side of the ZIP route (`fetchClientZip`); the natural home for the shared limit, importable from both the client form and the route.
- `src/app/api/images/zip/route.ts:10-12` -- `const MAX_IMAGES = 200; Body = z.object({ imageIds: z.array(z.uuid()).min(1).max(MAX_IMAGES) })`.
- `messages/en.json:628-629` -- `licenceHistory.zipSelected`, `licenceHistory.zipReason`; `errors.zipSelection` at :889 says "between 1 and 200".
- `tests/e2e/checkout.spec.ts:243-300` -- the existing Licences-tab ZIP e2e test (tick, count, reason, download); the place to add the Back-restore check.
- `vitest.config.ts` -- environment node, `src/**/*.test.ts`; Node has `FormData`, so a pure helper over `FormData` is unit-testable without a DOM.

## Tasks & Acceptance

**Execution:**
- `src/app/(client)/find-images/client-download.ts` -- export `MAX_ZIP_IMAGES = 200` -- one limit for both sides.
- `src/app/api/images/zip/route.ts` -- use `MAX_ZIP_IMAGES` instead of the local `MAX_IMAGES` -- no behaviour change.
- `src/app/(client)/licence-history/zip-selection.ts` -- new pure helpers: `tickedImageIds(data: FormData): string[]` (de-duplicated `image` values, form order) and `zipSelectionBlock(count: number): "tooFew" | "tooMany" | null`.
- `src/app/(client)/licence-history/licence-zip-selection.tsx` -- use the helpers for `onChange` and for one read on mount (form ref); map `tooFew` → `zipReason`, `tooMany` → `zipTooMany` with `{ max }`.
- `messages/en.json` -- add `licenceHistory.zipTooMany`: "Tick at most {max} images to download them as one ZIP."
- `src/app/(client)/licence-history/zip-selection.test.ts` -- new: every count row and the duplicate row of the I/O matrix.
- `tests/e2e/checkout.spec.ts` -- in the Licences-tab part: tick two, leave the page, go Back, and expect the button to count the restored ticks.

**Acceptance Criteria:**
- Given a contact on the Licences tab with two boxes ticked, when they leave the page and come back with the browser's Back and the browser restores the ticks, then the button reads "Download 2 selected as ZIP" and is enabled without any box changing.
- Given more than 200 ticked boxes, when the selection is evaluated, then the button is disabled and shows the `zipTooMany` reason instead of calling the route.
- Given the ZIP route, when it validates a body, then its upper bound is the same `MAX_ZIP_IMAGES` constant the client uses.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 16 findings — high 0, medium 3, low 5, false 8, maybe-false 0
- findings:
  - `[low]` `[reject]` blind: "200" is still written in the route's comments and in `errors.zipSelection` — a cosmetic drift risk only if the limit ever changes; the route's message is route behaviour, which the intent says not to change.
  - `[low]` `[reject]` blind: the API route imports the limit from a `(client)` folder — `client-download.ts` is pure (no `"use client"`, no browser code at module scope), so nothing breaks; moving it to `@/modules/downloads` would risk pulling server code into the client bundle; a layering preference with no named failure.
  - `[low]` `[reject]` blind: no route test sends `MAX_ZIP_IMAGES + 1` — the existing route test (`images-routes.test.ts:770-778`) still sends 201 ids and expects 422, and the unit test pins the constant at 200; drift cannot pass both.
  - `[false]` `[reject]` blind: the Back e2e step may pass from the bfcache without the fix — Playwright launches Chromium with `disable-back-forward-cache` (found in `playwright-core`), and the step was run red against the old component.
  - `[false]` `[reject]` blind: a bfcache restore is not handled — with bfcache, the DOM and React state are frozen together, so they cannot disagree; the DW-7 case is a reload with form restoration, which the mount read covers.
  - `[false]` `[reject]` blind: `useEffect(update, [])` triggers react-hooks lint warnings — eslint on the changed files is clean.
  - `[low]` `[reject]` blind: unit tests hard-code 200/201 — deliberate: the intent's matrix states 200 and 201, and the test pins the shared constant.
  - `[medium]` `[patch]` blind: the tooMany → `zipTooMany` mapping in the component is untested — grouped with the verification-gap finding; fixed as below.
  - `[false]` `[reject]` blind: the spec is left unfinished — it is finalized by this step; a fix would edit this build's spec.
  - `[false]` `[reject]` edge: the browser restores ticks by position when rows change between visits — the button zips exactly the boxes shown as ticked, so what the client sees is what they get; the baseline showed "0 selected" instead.
  - `[false]` `[reject]` edge: a server re-render unmounts a ticked box without a change event — nothing on `/licence-history` calls `router.refresh` or `revalidatePath` while the page is open (grep).
  - `[false]` `[reject]` edge: the e2e step passes from the bfcache — same refutation as the blind bfcache row.
  - `[medium]` `[patch]` verification-gap: the form's block → message mapping is untested, so DW-6 could regress silently — moved the mapping into `zip-selection.ts` as `ZIP_BLOCK_REASON`, the component uses it, and `zip-selection.test.ts` asserts 0/1 → `zipReason`, 2 → none, 201 → `zipTooMany`.
  - `[medium]` `[patch]` intent-alignment: over-limit (201) is checked only at helper level, not where the component maps it — grouped with the verification-gap finding; same fix.
  - `[false]` `[reject]` intent-alignment: whether the Back e2e step proves DW-7 is unclear — bfcache is disabled under Playwright, and the step failed against the old component.
  - `[low]` `[reject]` intent-alignment: rows 0/1/2/200 and duplicates are checked through the helpers rather than the page — the existing e2e already covers 0/1/2 on the page; 200 would need 200 purchases (Design Notes); the duplicate test uses the same `FormData` the form produces.

## Design Notes

`setImageIds` from a mount effect reads DOM state the browser owns (restored form controls), which React cannot know at render time; that is the legitimate use of an effect. The over-limit case needs a client with more than 200 active licences, so it is proven by the pure helper's unit test rather than an e2e test that would have to buy 201 images.

## Verification

**Commands:**
- `npx vitest run --config <scratch config: environment node, include the new zip-selection.test.ts, no globalSetup>` -- expected: all pass (pure, no DB).
- `npx next typegen && npx tsc --noEmit` -- expected: no errors.
- `npx eslint "src/app/(client)/licence-history" "src/app/(client)/find-images/client-download.ts" src/app/api/images/zip tests/e2e/checkout.spec.ts` -- expected: no errors.
- Compose `e2e` run of `checkout.spec.ts` if the stack can be started -- expected: the Licences-tab test passes, including the Back step.

## Auto Run Result

**Summary:** On the Licences tab, the ZIP selection now reads the form's ticked boxes once on mount as well as on change, so ticks the browser restores after Back are counted (DW-7). It also disables the button with a translated "at most 200" reason above the route's limit (DW-6). One `MAX_ZIP_IMAGES` constant is shared by the route and the client. This was attempt 2: attempt 1 stalled at the usage limit, and its code was gone from the worktree, so the code was built again from this spec.

**Files changed:**
- `src/app/(client)/find-images/client-download.ts`: exports `MAX_ZIP_IMAGES = 200`.
- `src/app/api/images/zip/route.ts`: uses `MAX_ZIP_IMAGES`; its behaviour is unchanged.
- `src/app/(client)/licence-history/zip-selection.ts`: new pure helpers `tickedImageIds`, `zipSelectionBlock` and `ZIP_BLOCK_REASON`.
- `src/app/(client)/licence-history/licence-zip-selection.tsx`: reads the form through a ref on mount and on change, and maps the block to its translated reason.
- `src/app/(client)/licence-history/zip-selection.test.ts`: new unit tests for every count row, the duplicate row and the reason mapping.
- `messages/en.json`: `licenceHistory.zipTooMany`.
- `tests/e2e/checkout.spec.ts`: ticks two images, leaves the page, goes Back, and expects both boxes still ticked and "Download 2 selected as ZIP" enabled.

**Review findings:** 16 in all.
- One patch, merging three findings at medium: the block-to-message mapping moved into the pure helper module, with a unit test.
- Nothing deferred.
- Rejected: 5 low and 8 false. The reasons are in the Review Triage Log above; one of the false findings would have needed an edit to this spec.

**Follow-up review recommended:** false. This pass patched one entry at medium and none at high.

**Verification:**
- `npx vitest run` with a temporary node config covering `zip-selection.test.ts` and `client-download.test.ts`: 15 of 15 passed after the patch.
- `npx next typegen && npx tsc --noEmit`: clean.
- The spec's eslint command: clean.
- Compose e2e run of `checkout.spec.ts` in stack `crm-dam-dw67`, done by the implementer before the patch: 51 of 51 passed, including the Back step. The Back step failed against the old component, so it catches the bug.
- The e2e run was not repeated after the patch, which only moved the message mapping into the helper.

**Residual risks:**
- The over-200 path is only unit-tested; there is no e2e test for it.
- `errors.zipSelection` still writes "200" in its text.
