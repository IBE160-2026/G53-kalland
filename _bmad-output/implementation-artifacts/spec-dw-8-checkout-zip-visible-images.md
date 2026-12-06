---
title: 'DW-8: the checkout confirmation ZIP only offers images the client can see'
type: 'bugfix'
created: '2026-12-06'
status: 'done'
baseline_revision: 'a1c16a4f3c8a36705f9600e6dcb91c43ddc3919d'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      The checkout confirmation shows a Download button on every licence row, including a revoked licence's image, which the single-copy download may refuse.
    evidence: |-
      Pre-existing, not caused by this change: page.tsx renders ClientDownloadButton for every licence, while the ZIP selection now and before skipped revoked licences. A revoked licence on a fresh confirmation is rare (staff must revoke between checkout and reload). Found by the blind-hunter layer.
    location: >-
      src/app/(client)/checkout/confirmation/page.tsx:51
    severity: low
---

<intent-contract>

## Intent

**Problem:** The checkout confirmation (`/checkout/confirmation`) builds its ZIP selection from every non-revoked licence, while the ZIP route refuses (404, all or nothing) any image the client cannot see. The Licences tab already filters its ZIP checkboxes by `visibleImageIds`; the confirmation does not, so the two ZIP entry points use different rules.

**Approach:** Choose the confirmation's ZIP ids with the same rule as the Licences tab: active licence AND image in `visibleImageIds(actor, …)`. Put that choice in a small pure function next to the page, so it can be unit-tested without a database, and use it for both the button's presence (more than one id) and its ids.

## Boundaries & Constraints

**Always:** Same rule as `src/app/(client)/licence-history/page.tsx:60` (`!row.revoked && visible.has(row.imageId)`). Ids stay de-duplicated, in licence order. Every licence still gets its own row and its own Download button; only the ZIP selection changes. One extra query at most (`visibleImageIds` takes all ids at once).

**Never:** No change to the access rule (`src/modules/access/visibility.ts`), the ZIP route, `clientZip`, or the Licences tab. No new UI strings. Do not touch `docs/process/` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| All active and visible | 3 licences, 3 distinct visible images | 3 ids, "Download all 3 as ZIP" | No error expected |
| One not visible | 3 active licences, 1 image not in the visible set | 2 ids, "Download both as ZIP" | No error expected |
| Revoked | 2 licences, 1 revoked, both visible | 1 id, no ZIP button | No error expected |
| Duplicate image | 2 active licences for the same visible image | 1 id, no ZIP button | No error expected |
| None visible | 2 active licences, empty visible set | 0 ids, no ZIP button | No error expected |

</intent-contract>

## Code Map

- `src/app/(client)/checkout/confirmation/page.tsx:26` -- builds `zipImageIds` from `licences.filter(!revoked)`; header comment (lines 12-16) describes the ZIP rule and must name visibility too.
- `src/app/(client)/licence-history/page.tsx:24,60` -- the reference rule: `visibleImageIds(actor, ids)` then `!row.revoked && visible.has(row.imageId)`.
- `src/modules/access/client-images.ts:175` -- `visibleImageIds(actor, ids): Promise<Set<string>>`, exported from `@/modules/access`; same `visibleTo` condition as `getClientImage`, which `copyInTx` (`src/modules/downloads/client-copy.ts:52`) uses to 404 a ZIP image.
- `src/modules/licences/log.ts:122` -- `getClientLicence` returns `ClientLicence` with `imageId` and `revoked: boolean`.
- `src/app/(client)/checkout/actions.test.ts` -- precedent for a Vitest file inside `src/app/(client)/checkout/`; `vitest.config.ts` includes `src/**/*.test.ts`, environment node.

## Tasks & Acceptance

**Execution:**
- `src/app/(client)/checkout/confirmation/zip-selection.ts` -- new: export `zipSelection(licences: { imageId: string; revoked: boolean }[], visible: Set<string>): string[]` returning de-duplicated image ids of active licences whose image is in `visible`, in licence order -- pure and testable.
- `src/app/(client)/checkout/confirmation/page.tsx` -- import `visibleImageIds` from `@/modules/access`; compute `visible` for the licences' image ids; set `zipImageIds = zipSelection(licences, visible)`; update the header comment -- one rule for both ZIP entry points.
- `src/app/(client)/checkout/confirmation/zip-selection.test.ts` -- new: cover every row of the I/O matrix -- proves a licence whose image is no longer visible is left out.

**Acceptance Criteria:**
- Given a confirmation whose licences are active but one image is not in the client's visible set, when the ZIP selection is computed, then that image's id is not in it and the remaining ids keep licence order.
- Given the confirmation page, when it renders, then the ZIP button appears only when `zipSelection` returns more than one id, and receives exactly those ids.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 13 findings — high 0, medium 0, low 5, false 8, maybe-false 0
- findings:
  - `[low]` `[reject]` Blind: the rule is copied into zipSelection, not shared with the Licences tab — real drift risk, but the fix moves the helper to a module and edits licence-history/page.tsx; unlikely to bite in everyday use and more than a direct correction.
  - `[low]` `[defer]` Blind: per-row Download still shows for a revoked licence's image — pre-existing, not caused by this change; recorded in `deferred`.
  - `[false]` `[reject]` Blind: AC2 (button only for >1 id, exactly those ids) untested — the existing e2e tests in tests/e2e/checkout.spec.ts cover it through the real page: one image shows no "as ZIP" button, two images show "Download both as ZIP" and the ZIP holds exactly 2 entries.
  - `[low]` `[patch]` Blind: no test for one image with a revoked and an active licence — added the case `[{a,revoked}, b, a]` → `["b","a"]`.
  - `[false]` `[reject]` Blind: comments claim a live failure — the comments state the route's behaviour (all or nothing, Not found), which is true; they do not claim the state occurs today.
  - `[false]` `[reject]` Blind: no decision or ledger note — the intent forbids editing the ledger (the orchestrator records resolution), and process files never go in a code change (D-013).
  - `[false]` `[reject]` Blind: the ZIP can still fail between render and click with a bare Not found — ZipDownloadButton shows the plain zipNotFound message on 404 (tested in checkout.spec.ts "A failed ZIP saves nothing and shows its plain message"); pre-existing route behaviour, unchanged.
  - `[low]` `[patch]` Blind: helper comment repeats the page header — shortened the zip-selection.ts comment to what it returns and the rule it follows.
  - `[low]` `[patch]` Blind: one ~140-character chained line — split into a filter then map/Set; no behaviour change.
  - `[false]` `[reject]` Edge: stale selection after render answers Not found for the whole ZIP — same as the render-to-click finding: the button shows an understandable message, and the route is untouched by this change.
  - `[false]` `[reject]` Intent: the filter has no runtime effect today — not a defect; the intent asks for exactly this filter, and the spec's Design Notes record that it is defence-in-depth.
  - `[false]` `[reject]` Intent: no test runs the real visibleImageIds against an active-licence image that is not visible — no reachable state produces it (ownedBy → licensed), so no such test can be built; visibleImageIds itself is covered in src/modules/access/access.test.ts.
  - `[false]` `[reject]` Verification-gap layer: reported no gaps — nothing to triage (logged for count completeness).

## Design Notes

Under the current access rule an active licence makes the image visible to its client whatever its status or visibility (`ownedBy` → `licensed`, `src/modules/access/visibility.ts:15-25`; archived images stay with the holder, S3 in `tests/e2e/access-rules.spec.ts:107`). So today no real state produces "active licence, image not visible", and the ledger's "always fails" is not reproducible through the pages; the filter is defence-in-depth that keeps the confirmation on the same rule as the Licences tab if access ever narrows. That is why the test is a unit test of the selection with a supplied visible set rather than an e2e test: no page can create the state.

## Verification

**Commands:**
- `npx vitest run --config <scratch config with environment node and include ["src/app/**/confirmation/zip-selection.test.ts"], no globalSetup>` -- expected: 5 pass (pure, no DB). The project config resets a test database first and the `(client)` parentheses break a CLI file filter, so a path filter with the default config finds nothing; in the Compose `unit` service the file runs with the rest of the suite.
- `npx tsc --noEmit` (after `npx next typegen`) -- expected: no errors.
- `npx eslint "src/app/(client)/checkout/confirmation"` -- expected: no errors.

## Auto Run Result

Status: done

**Summary:** The checkout confirmation now chooses its ZIP images by the same rule as the Licences tab: an active licence and an image the client can see (`visibleImageIds`). The rule sits in a pure helper, `zipSelection`, which decides both whether the ZIP button shows and which ids it gets. Under today's access rule an active licence always makes its image visible, so this is defence-in-depth: the ledger's "always fails" cannot be reproduced through the pages (see Design Notes).

**Files changed:**
- `src/app/(client)/checkout/confirmation/page.tsx` -- fetches the visible set in one query and uses `zipSelection`; header comment names visibility.
- `src/app/(client)/checkout/confirmation/zip-selection.ts` -- new pure helper: active, visible, de-duplicated, licence order.
- `src/app/(client)/checkout/confirmation/zip-selection.test.ts` -- new: 6 unit tests, one per I/O matrix row plus revoked-and-active for the same image.

**Review:** 13 findings. Patched 3 (all low): extra edge-case test, shorter helper comment, split one-liner. Deferred 1 (low, pre-existing): per-row Download for a revoked licence. Rejected 9: the shared-helper refactor (low, touches the Licences tab, more than a direct fix) and 8 false findings, each with its refutation in the triage log.

**Follow-up review recommended:** false -- patched 0 high, 0 medium, 3 low.

**Verification:** `zip-selection.test.ts` 6/6 pass (run with a scratch Vitest config without the DB global setup, since this worktree has no `TEST_DATABASE_URL`); `npx next typegen && npx tsc --noEmit` clean; `npx eslint "src/app/(client)/checkout/confirmation"` clean. The full README suite (Compose `unit` + `e2e`) was not run here.

**Residual risks:** The page wiring is covered by the existing checkout e2e tests, not by a new one. The extra query runs on every confirmation load.
