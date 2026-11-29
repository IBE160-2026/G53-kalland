---
title: 'Story 3.6: Files that need you come first'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '24a7245f8b5600b24a2747be102ad9f9bcc0df9c'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Upload file list shows files in upload order, so in a 65-file batch, staff must hunt for the few files that need them. The to-do items only count files and cannot be chosen (UJ-2, UX-DR-29, UX-DR-30, UX-DR-50, UX-DR-51).

**Approach:** One pure, tested ordering module puts files that need the user first: failed, then missing alt text, then not added, then still processing. File name matches will lead once Story 3.14 exists. Ready and published files fold into one group row at the end. The order is frozen while the user works in the list or the panel, and it catches up when they are idle. Each to-do item becomes a button that moves its files to the top.

## Boundaries & Constraints

**Always:** Inside each section, rows keep their current relative order (upload order). Archived rows count as published, as `COUNTED_AS` already does. Every file stays in the list; folding only hides the rows. The list head is text, and the group row is a `<button aria-expanded>`. Focus stays on that button after Show or Hide. A re-layout never moves the row the user is on: the frozen order changes only when the user is idle (no file selected, focus outside the file list and the Details panel), or when the user chooses a to-do item or "Back to the usual order". All strings live in `messages/en.json`.

**Never:** No server, database or module changes; the order is client-side only. No "Needs a decision" or filename-match section (that is Story 3.14). No "Try the n failed again" (Story 3.9). The row stays a link: do not turn it into an `aria-pressed` button. No persistence of the chosen item across reloads.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior |
|----------|--------------|---------------------------|
| Usual order | rows: ready A, failed B, uploading C, needsAltText D, rejected E, published F | B, D, E, C, then group [A, F], folded; head "6 files, files that need you first" |
| Only ready/published | 3 ready | the group is open and shows no Show/Hide toggle (nothing else is left) |
| State changes while busy | D selected; B becomes ready | B keeps its place, now tagged Ready; after deselecting with focus outside, B moves into the group |
| New rows while busy | a file is added while a row is selected | the new row goes at the end of its section in the frozen order; existing rows do not move |
| Choose "need alt text" | 12 needsAltText rows | those rows go first, the rest stay in the usual order; head "65 files. At the top: 12 need alt text" + "Back to the usual order"; the list scrolls into view; focus moves to the first of those rows |
| Choose "ready to publish" | ready rows | the group goes first and is open, ready rows before published rows; focus moves to the first ready row |
| Choose the current item again / Back | an item is chosen | the usual order comes back; the head returns to the usual text |
| Hide with a file inside selected | selected row in the open group | the group folds, the file is deselected (URL → `?batch=<id>`), and focus stays on the group button |
| Hide while "ready to publish" is chosen | the group is open because of the item | the group folds, and the usual order comes back |
| Chosen item has no files left | the count drops to 0 | the item leaves the to-do list, and the usual order comes back |

</frozen-after-approval>

## Code Map

- `src/app/(staff)/upload/batch-progress.ts` -- `RowKind`, `BatchRow`, `COUNTED_AS`, `CountKey`. Reuse `COUNTED_AS` to map kind → section; do not change the counting.
- `src/app/(staff)/upload/upload-workspace.tsx` -- renders the file list from `rows` (`linked`, `nextHref`, inline panel after the selected row). The order and the group get applied here; `nextHref` must follow the displayed order.
- `src/app/(staff)/upload/batch-sidebar.tsx` -- the `TODO` list renders `<li>` items; they become buttons. This is a sibling of the workspace under `page.tsx`, so the chosen item needs shared client state.
- `src/app/(staff)/upload/page.tsx` -- server page that renders `BatchSidebar` + `UploadWorkspace`; wrap both in a new client provider keyed by batch id.
- `src/app/(staff)/upload/upload-queue.tsx` -- `useBatchRows`. Do not change it.
- `src/app/(staff)/upload/file-row.tsx` -- non-link rows render a `div.file-row-body`; give it `tabIndex={-1}` so it can take programmatic focus.
- `messages/en.json` `upload.*` -- `count.*` holds the labels reused in "At the top: {n} {label}".
- `src/app/globals.css` (`.file-list`, `.todo-list` near lines 396 and 583) -- add `.file-group` (DESIGN.md: full width, `surface-tinted`, hover `surface-hover`, counts semibold on the left, underlined Show/Hide on the right), the list head, and button styles for to-do items.
- `tests/e2e/upload.spec.ts` -- several tests expect a Ready row to be visible in a batch that also has other rows (e.g. the test at line 51, "failed … next file ends Ready"). Such rows are now folded, so those tests must open the group or assert through it.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/(staff)/upload/file-order.ts` -- pure functions: `sectionOf(kind)`, `layoutRows(rows, chosen)` → `{ top: key[], group: key[] }`, `reconcile(frozen, rows)` (keeps known keys in place, drops gone ones, appends new keys to the end of their section), `groupOpen({ userOpen, chosen, selectedInGroup, topEmpty })`, and `groupCounts`.
- [x] `src/app/(staff)/upload/file-order.test.ts` -- unit tests for every row of the I/O matrix that the pure functions cover.
- [x] `src/app/(staff)/upload/upload-view.tsx` -- a client context `{ chosen, choose(key), back() }` for the chosen to-do item. Choosing the current item again calls `back()`.
- [x] `src/app/(staff)/upload/page.tsx` -- wrap the sidebar and the workspace in the provider, keyed by batch.
- [x] `src/app/(staff)/upload/batch-sidebar.tsx` -- to-do items become `<button aria-pressed>` that call `choose`; clear a chosen item whose count is 0.
- [x] `src/app/(staff)/upload/upload-workspace.tsx` -- add the list head, the frozen order with idle detection (`focusin`/`focusout` on the list and the panel, plus the selection), the group row with Show/Hide, and after a choice: scroll to the list and focus the first moved row. Hide deselects a selected file inside the group.
- [x] `src/app/(staff)/upload/file-row.tsx` -- add `tabIndex={-1}` on the non-link body, and forward a ref or `data-key` for focus.
- [x] `messages/en.json`, `src/app/globals.css` -- the new strings ("{n, plural, …} files, files that need you first", "{n} files. At the top: {count} {label}", "Back to the usual order", group text "{ready} ready to publish, {published} published" with empty parts left out, "Show", "Hide") and the styles.
- [x] `tests/e2e/upload.spec.ts` -- fix the visibility assertions on Ready rows. Add one e2e test: a failed + ready batch shows the failed row first and the group folded; choosing "ready to publish" opens the group and focuses its first row.

**Acceptance Criteria:**
- Given a mixed batch, when the Upload page loads, then the rows follow the I/O matrix order and the group is folded.
- Given the group row, when it is activated with the keyboard (Enter or Space), then it toggles, `aria-expanded` matches, and focus stays on it.
- Given `npm run lint`, `npm run typecheck` and `npm test`, when they run, then all pass.

## Design Notes

The frozen order lives in component state. It is updated with the "adjust state during render" pattern (or an effect) only when idle, or when an item is chosen or cleared, never by reading refs during render (React 19 lint). While the user is busy, `reconcile(frozen, rows)` runs on every render, so a row's tag changes in place.

## Verification

**Commands:**
- `npm test` -- expected: all pass, including `file-order.test.ts`
- `npm run lint && npm run typecheck` -- expected: clean
- `npm run test:e2e -- upload` -- expected: pass (needs the test database, see README)

## Implementation Notes

- The chosen item is cleared when its count drops to 0 in `UploadViewProvider` (adjust-state-during-render on its own state), not in `batch-sidebar.tsx`: the sidebar cannot set the provider's state while rendering, and the provider already sees the same rows through `useBatchRows`.
- With only ready/published rows (top empty) no group row is rendered at all: nothing is folded, so there is no Show/Hide and the list reads as before.
- `COUNTED_AS` is now exported from `batch-progress.ts` (no change to counting) so `file-order.ts` maps kind → section with it.
- `withQueueKeys` (in `file-order.ts`): a file this browser sent changes its row key from the queue key to the image id when the server lists it. The order and the React key follow the queue key, so that switch does not move the row while the user is busy.
- Idle detection reads `document.activeElement` through `useSyncExternalStore` (subscribed to `focusin`/`focusout`), so a panel that closes with focus inside counts as focus leaving.
- Only explicit user actions (choose, choosing the current item again, Back, Hide while "ready to publish" is chosen) re-lay the list at once: the provider's `order` counter grows with each, and the workspace compares it, not `chosen`. An item that runs out of files clears `chosen` but the list holds until idle. While busy, `reconcile` appends new rows to the end of their section and the result is stored in `frozen`, so they stay put.
- A frozen group row whose current state needs the user again is not hidden in the folded group, and the group row shows only when it has ready or published files. With nothing needing the user and nothing chosen, the head reads just "{n} files" (`upload.order.none`).

## Spec Change Log

## Review Triage Log

Review pass 1 (Blind Hunter BH, Edge Case Hunter EC, Verification Gap VG).

| Finding | Verdict | Evidence | Route |
|---|---|---|---|
| BH1 / EC1 / EC-claim2: the auto-clear of `chosen` (count 0) forces a re-layout while the user is busy | medium | `relayout` includes `frozen.chosen !== chosen`, and the provider clears `chosen` during render; the 3.6 e2e "no files left" test publishes the selected row, so the list re-sorts under the open panel. The matrix row can be met without breaking the Always rule (the usual order comes back once the user is idle) | patch |
| EC3 / EC-claim1: `reconcile` inserts new keys by rank and never stores them, so existing rows shift down and new rows re-rank as their state changes | medium | `file-order.ts` walks back over higher-ranked rows before `splice`; `frozen` is only set when idle. This is a direct deviation from the matrix row "New rows while busy" (end of section, existing rows do not move), and `file-order.test.ts` encodes the deviation | patch |
| BH2 / BH3 / EC2: a frozen group row that needs the user again stays hidden; an all-such group reads "0 published" | low | `hidden={!open && inGroup.has(key)}` ignores the current kind; `groupLabelKey` falls back to "published" at 0. Reachable: clear the alt text on a selected group row, then select a top row. Direct fix | patch |
| BH4: the head says "files that need you first" when nothing does | low | `order.usual` is used whenever nothing is chosen; every finished batch shows it. One string plus one branch | patch |
| VG1 / BH8: the busy-state wiring (`relayout`, `useFocusInWork`) has no browser test | gap | Filed pre-verified: no e2e test checks a row's position while it is selected | patch |
| VG2: focus on a non-link row after a choice is untested | gap | Filed pre-verified: the only focus-after-choice assertion is on a link row | patch |
| VG3: focus after "Back to the usual order" is unasserted | gap | Filed pre-verified | patch |
| BH7 / VG-other: `sprint-status.yaml` `last_updated` changed format | low | Changed to `2026-11-29` from `MM-DD-YYYY HH:MM` (written by the orchestrator). Direct fix | patch |
| VG4: the `withQueueKeys` wiring in the workspace is unverified | gap | Filed pre-verified, filed disposition defer; the upload timing is costly to reproduce in Playwright, and the pure function is pinned | defer |
| BH12: Show un-hides the whole group inside the `aria-live` list and may announce every row | maybe-false | Needs a screen-reader check (VoiceOver/NVDA) of whether un-hiding counts as an addition; it would be medium for a 65-file batch | defer |
| EC4: the fresh-run `router.replace` remounts the provider and loses the chosen item, Show state and frozen order | low | Real, but the window lasts only until `startUpload` returns. The workspace was already keyed the same way before 3.6. The fix (carrying state across the remount) adds complexity | reject |
| EC5: focus falls to body when the focused chosen to-do button disappears | low | After a choice, focus moves to the first moved row, so the button rarely holds focus when its count reaches 0; the fix adds focus handling | reject |
| EC6: Next image goes to a hidden group row | false | Selecting a file inside the group opens it, which is the spec's rule "opens when the selected file is inside it" | reject |
| EC7: Hide on a fresh run navigates to bare `/upload` | false | On the fresh page nothing can be selected: `selected` comes from `?image=` on a `?batch=` page, and row links already point at `?batch=<id>` | reject |
| BH5 / EC-claim3: the checked task names `batch-sidebar.tsx` for the auto-clear | false | The Implementation Notes record the move to the provider; the fix would edit this spec | reject |
| BH6: spec `in-review` vs sprint `in-progress` | false | Step 5 syncs the sprint status; this is not a defect in the change | reject |
| BH9: `choose` calls `setChosen(null)` instead of `back()` | false | No behaviour differs today; the BH1 patch routes re-choosing through `back()` anyway | reject |
| BH10: `rankOf` has no guard for an unknown top key | false | Every top `CountKey` is in `TOP_ORDER` today; Story 3.14 adds its key together with its rank | reject |
| BH11: the rejected-files test now counts `.file-row` instead of list items | low | The hidden-but-present rule is checked in the first 3.6 e2e test (`ready hidden`) | reject |
| BH13: the `key` on `UploadWorkspace` is now redundant | false | It has no harmful effect; the provider key already remounts the subtree, and no caller diverges | reject |
| BH14: the to-do buttons have long accessible names | low | The hint is useful context; the name is not wrong, and the fix adds markup | reject |
