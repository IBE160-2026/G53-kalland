---
title: "Story 4.7: Image walls adapt to the screen and the viewer"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '5f5bf163eafc8a8a5409a734a7c4f738b0c1dfe0'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** At ≤ 1240 px the walls (Library, Find images, My images) show the Details panel above the whole wall (the cut fallback), captions are always on, and tiles are links with `aria-current` instead of toggle buttons (UX-DR-11, -13, -17, -19, -49, -50; NFR-5a).

**Approach:** The shared `Wall` places the details itself: beside the wall above 1240 px, inline under the selected full-row tile at ≤ 1240 px with "Close details". The wall toolbar gets a "Show captions" switch whose value is stored in `users.preferences.showCaptions`.

## Boundaries & Constraints

**Always:**
- Inline (≤ 1240 px, decided by `matchMedia` as in Upload; the server renders the wide layout): the selected tile takes a full row, its image up to `min(60vh, 520px)` high at its own ratio (preview file), the details follow in the next list item, the other tiles continue below. No loupe in inline details. "Close details" (text action) links to the wall without `image`; after closing, focus goes to that tile.
- Tile = the existing link with `role="button"`, `aria-pressed` (selected), and at ≤ 1240 px `aria-expanded`; Space activates it like Enter. At ≤ 1240 px the selected tile's href closes the details (second activation closes). It stays an `<a href>`, so the Library's unsaved-changes guard still catches it.
- Captions switch: Designsystemet `Switch`, label "Show captions", on by default, in the toolbar on every wall. Off: caption lines are visually hidden only (still in the tile's accessible name), tags, tick and ring stay, row gap 16 px. The new value shows at once and is saved through a Server Action; it holds across reloads and logins on another device.
- Preference column `users.preferences jsonb not null default '{}'` (architecture AD-3), owned by accounts; `showCaptions` absent → true.
- ≤ 560 px: row height 120 px, row gap 16 px (captions on or off), the switch on its own line under the count; no horizontal scroll at 360 px.
- All strings in `messages/en.json`; WCAG 2.1 AA; focus ring on tiles as today.

**Never:**
- No change to access, search, panels' content, Upload, or the Overview. No skeleton tiles, failed-image error line or sort select (other stories). No new route.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Narrow select | 1024 px, tile selected | full-row tile, details below it, `aria-expanded="true"`, tiles after it continue | N/A |
| Narrow close | "Close details" or the tile again | details gone, URL without `image`, focus on the tile | Library with unsaved edits → Unsaved dialog |
| Wide | 1280 px, tile selected | panel beside the wall, no `aria-expanded`, no Close | N/A |
| Captions off | switch off, reload / new context | captions hidden, accessible name unchanged, switch still off | save fails → switch reverts, no crash |
| 360 px | any wall | no horizontal scroll, switch on own line | N/A |

</frozen-after-approval>

## Code Map

- `src/app/_components/wall/wall.tsx` -- `Wall` takes `details?: ReactNode`, `closeHref`, `showCaptions`; owns the `.library` wrapper (`data-panel` only when wide). `WallTile` gets `expanded`/`inline` props, `role="button"`, `aria-pressed`, `aria-expanded`, Space handler, preview src when expanded. Focus-return effect: selection cleared and focus on `body` → focus the last selected tile (`[data-image-id]`).
- Copy `useInlinePanel` pattern from `src/app/(staff)/upload/upload-workspace.tsx:19-34` into the wall (same query).
- `src/app/_components/wall/captions-switch.tsx` (new, client) + `src/app/_components/wall/actions.ts` (new, `"use server"`, `requireUser()` first, zod boolean) → `accounts.setShowCaptions(userId, value)`.
- `src/modules/accounts/users.ts`, `index.ts` -- `getShowCaptions(userId)`, `setShowCaptions(userId, value)` (jsonb merge). Classify both as EXEMPT in `src/modules/role-assertions.test.ts` (take a userId, not an Actor, called after a guard with the caller's own id).
- `src/db/schema/accounts.ts:39` + `npm run db:generate` → `src/db/migrations/0011_*.sql`.
- `src/app/(staff)/library/page.tsx:124-150`, `image-wall.tsx` and `src/app/(client)/client-browse.tsx:174-188`, `find-images/client-wall.tsx` -- pass the panel, `closeHref` and `showCaptions` into the wall instead of rendering `.library` themselves.
- `src/app/(staff)/library/details-panel.tsx:56` -- `leavingHref` skips `aria-pressed="true"` tiles that are not `aria-expanded="true"` (instead of `aria-current`).
- `src/app/globals.css:774-880, 1461-1475, 1533` -- expanded tile, `.wall-details` item (hide `.panel-loupe`), captions-off, compact gaps, toolbar wrap; remove the `order: -1` fallback.
- Tests that find tiles by `getByRole("link")` / `aria-current`: `tests/e2e/library.spec.ts`, `find-images.spec.ts`, `my-images.spec.ts`, `client-access.spec.ts:78` -- switch to `button` / `aria-pressed`.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/accounts.ts`, migration -- `preferences` column.
- [x] `src/modules/accounts/users.ts`, `index.ts`, `accounts.test.ts`, `role-assertions.test.ts` -- get/set with default true, other keys kept.
- [x] `src/app/_components/wall/*` -- wall, tile, switch, action.
- [x] Library and client pages and walls -- wire details, close href, preference.
- [x] `details-panel.tsx` -- guard attribute.
- [x] `globals.css`, `messages/en.json` (`wall.showCaptions`, `wall.closeDetails`).
- [x] e2e: update tile locators; new `tests/e2e/walls.spec.ts` -- inline at 1024 px (both roles), close + focus, captions off persists in a new context, 360 px `scrollWidth <= clientWidth`; axe on an inline wall in `a11y.spec.ts`.

**Acceptance Criteria:**
- Given a Library tile in edit mode with changes at 1024 px, when "Close details" is clicked, then the Unsaved dialog opens.
- Given the full test run, when it finishes, then unit and all Playwright projects pass.

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all pass.

## Implementation Notes

- Implemented inline in the main session (no subagent), as in 4.5 and 4.6.
- `useInlineDetails()` moved from `upload-workspace.tsx` to `src/app/_components/use-inline-details.ts`, shared by Upload and the walls (no duplicate hook).
- `Wall` now owns the `.library` wrapper and the details placement; tiles read `inline`, `details` and `closeHref` from a context, so `WallTile` renders the inline details item after itself. When the selected image is not on the page (pagination keeps the selection), inline details show above the tiles, with Close details, instead of disappearing (`selectedOnPage` prop).
- Expanded tile: the inline `flexBasis` style is left out (it overrode the CSS full row); the image is centred at its own ratio up to min(60vh, 520px), from the preview file.
- The pre-hydration fallback (panel above the wall at ≤ 1240 px, `order: -1`) is kept: the server renders the wide layout, as on Upload.
- Resizing across 1240 px remounts the panel (it moves to another parent), so an unsaved Library edit is lost then; the same holds on Upload today.
- Captions: `users.preferences` jsonb (migration `0011_user-preferences.sql`), `getShowCaptions` / `setShowCaptions(userId, …)` in accounts, exempt in `role-assertions.test.ts` (they take the caller's own id, not an Actor). `setShowCaptionsAction` in `src/app/_components/wall/actions.ts` starts with `requireUser()`. The switch updates the wall at once; on a failed save it goes back and shows "Your caption choice was not saved. Try again."
- Tests: about 20 e2e tile locators moved from `link`/`aria-current` to `button`/`aria-pressed`; own tiles' names contain "Yours to download", so the a11y Download locator is now exact. `createClientWithContact` also returns the contact's email and password (to log in as another device). New `tests/e2e/walls.spec.ts` (9 tests), `src/app/_components/wall/wall.test.ts` (6), three accounts tests, two a11y scans of inline walls. `client-browse.test.ts` mocks `getShowCaptions` (its actor is not a stored user).
- Verification: tsc and lint clean; unit 61 files / 851 tests passed; e2e 212/212 passed in all three projects (run 4; runs 1–3 failed on test locator/assertion fixes and the flex-basis bug above).

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | VG | Clicking the selected, expanded tile with unsaved Library edits is not tested to open the Unsaved dialog | medium | `walls.spec.ts` tested only Close details (no `aria-pressed`); `library.spec.ts` clicks the tile at 1280 px, where `aria-expanded` is absent. Dropping the `aria-expanded` clause in `leavingHref` would lose edits silently with no failing test | patch (test: tile click → dialog, Keep editing, then Discard) |
| 2 | VG | The callers' `selectedOnPage` is not tested at ≤ 1240 px after paging | low | `wall.test.ts` sets the prop itself; the e2e pagination test runs wide. Needs a two-page fixture at narrow width | defer |
| 3 | VG | The staff Library captions wiring is not tested | low | Only factory contacts switch captions; there is no staff factory, and switching a seeded staff user affects other tests | defer |
| 4 | EC, BH | Quick toggles with a failing earlier save revert the switch to a stale value | low | Real only when a save fails while a later toggle is pending; Next.js runs Server Actions one at a time, so the stored order holds. Fixing it adds a sequence guard | rejected |
| 5 | EC, BH | `useState(showCaptions)` ignores later prop values | low | Deliberate: syncing from the prop would flip the switch back when a soft navigation lands before the save. A change on another device shows on the next full load | rejected |
| 6 | EC, BH | Crossing 1240 px while editing in the Library remounts the panel and drops unsaved edits without the dialog | low | Real (noted in Implementation Notes; Upload behaves the same since 3.3). Needs a resize mid-edit; hydration flips before any edit. A fix needs the panel at one tree position or lifted draft state, beyond a direct correction | rejected (raised with the user) |
| 7 | EC | `inline && selected` with no `details` gives a dangling `aria-controls` | false | Both callers always pass details when an image is selected (`library/page.tsx`; `client-browse.tsx`: `licence` is non-null whenever `selected` is) | rejected |
| 8 | EC, BH | Holding Space repeats keydown and toggles the details several times | low | Direct one-line correction | patch (`event.repeat`) |
| 9 | EC | An expired session's redirect inside the action is swallowed as "not saved" | low | Unverified how Next.js settles the awaited promise on a redirect; the next navigation goes to Login anyway. A fix adds branches | rejected |
| 10 | EC, BH | A non-boolean `showCaptions` in the jsonb passes through | false | The only writer is `setShowCaptions(userId, boolean)` behind a zod boolean; no other code writes `preferences` | rejected |
| 11 | BH | Inline details above the tiles (selected image on another page) hide the loupe, so no image shows | low | Real: `.wall-details .panel-loupe` also matched the `div` variant. Direct selector correction | patch (`li.wall-details`) |
| 12 | BH | `aria-pressed` above 1240 px cannot be turned off; toggle and disclosure mixed on a link | low | The tile pattern (button with `aria-pressed`, plus `aria-expanded` at ≤ 1240 px) is EXPERIENCE.md's and the frozen intent's; changing it edits the spec | rejected |
| 13 | BH | `setShowCaptionsAction` has no unit test | low | Its guard is checked from source by `server-actions.test.ts`; the rest is a zod parse and one module call covered by `accounts.test.ts` and e2e | rejected |
| 14 | BH | The Library reads the preference in its own round trip | low | Direct correction | patch (`Promise.all` with the selected image) |
| 15 | BH | At ≤ 1240 px the first paint is wide, then moves inline; the hidden loupe still downloads the preview | low | Same server-renders-wide pattern as Upload; not rendering the loupe needs the panels to know the layout | rejected |
| 16 | BH | Browser contexts leak when a captions test fails | low | Failure path only; Playwright closes them with the worker (as 4.6 #14) | rejected |
| 17 | BH | `0011_snapshot.json`, the spec and sprint status were not in the reviewed diff | false | Left out of the review diff on purpose (generated snapshot, process-side files); the snapshot is in the worktree and is committed with the migration | rejected |
| 18 | BH | The migration and journal have no trailing newline | false | Generated by drizzle-kit; `0010_place-name.sql` has none either | rejected |
| 19 | BH | Client walls now use the `.library` wrapper class | false | `client-browse.tsx` already wrapped the client walls in `.library` before this change | rejected |

Patches applied in the main session. After the patches: tsc and lint clean; unit 61 files / 851 tests passed; e2e 212/212 passed.
