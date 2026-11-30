---
title: "Story 4.5: Contacts see the right details and actions for each image"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '21ceeaf7b1a651b5ca67140199d4c237a19dd6fa'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The client Details panel shows the same layout for every image. It shows a licence option only for buyable images; own and free images get no status, licence card or download area. Alt text has no single fallback chain, and wall tiles use `alt=""` (FR-30, UX-DR-15, -16, -34, -35, NFR-5a).

**Approach:** Give the client panel three layouts from the access flags (own, free A1, buyable A2/A5), each with its status line, licence card and actions. Add one `altFor()` helper in images and use it for every client image (panel and tiles).

## Boundaries & Constraints

**Always:**
- Layout from `ClientImage` flags only: `own` → own layout; `!own && price === "free"` → free (A1); `canBuy` → buyable. Nothing is read from `visibility`.
- Own: status "Your image" with the inline tick; the tick on the preview; a licence card; the download area; never a licence/checkout action. Licence card line: licensed → "Licensed to you on {date}. Download it as often as you need." with "Read the licence terms"; own with no licence (A4) → "Made for you. Download it as often as you need."
- Free (A1): status "Free to download", no tick; licence card with the licence type name, price "Free" and "Free for you. The first download records a free licence."; the download area with the note "Downloading accepts the licence terms." + "Read the terms" (opens the current licence text).
- Buyable (A2/A5): status "Preview, up to 800 px"; the existing licence option (name, `price-lg`, scope, "Read the licence terms", "License this image" → checkout). No download area.
- `altFor({ altText, title })` = trimmed alt text → `displayTitle(title)`, never empty. Every client `<Image>` uses it, including wall tiles. Staff tiles pass the title (their list has no alt text).
- Decision (user, 2026-11-30): the client image page is the existing deep link `/find-images?image=<id>` (and `/my-images?image=<id>`). No new route and no "Open full image page" icon for clients; the UX lists the full image page as staff only.
- Decision (user, 2026-11-30): until Epic 5, the download area shows the Download button disabled (`aria-disabled="true"`, still focusable) with the hint "Downloads open soon." Epic 5 wires it up.
- "About the image" and "Technical details" keep leaving out empty fields. `ClientImage` keeps its column list: no GPS, place name, credit, staff notes, provider or client lists. All strings in `messages/en.json`. WCAG 2.1 AA, 360 px.

**Never:**
- No migration, no change to `visibleTo`, `ownedBy`, `accessFlags` or `getClientImage`. No real download, no Add to cart or cart summary (Epic 5). No download format/size line in Technical details (needs the client copy, Story 5.2).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Own, licensed | Jonas selects A3 | "Your image" + tick, card "Licensed to you on …", download area, no "License this image" | N/A |
| Own, made for | Jonas selects A4 | "Your image" + tick, card "Made for you…", download area | N/A |
| Free | Jonas selects A1 | "Free to download", "Free" on tile and card, no tick, terms note with "Read the terms" | no licence text → note without the link |
| Buyable | Jonas selects A2 or A5 | preview ≤ 800 px, licence option, "License this image" | N/A |
| Alt chain | alt text blank, title set / both blank | alt = title / "Untitled image" | N/A |
| Hidden | `?image=` of A7, A9, A11, A13 | Not found (404) | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/images/display.ts:5` -- add `altFor({ altText, title })` next to `displayTitle`; export from `images/index.ts`. Unit test in the existing display test (or a new `display.test.ts`).
- `src/app/(client)/find-images/client-details-panel.tsx` -- the panel. Add the status line, tick on `panel-loupe`, a licence card per layout, the download area; `alt` via `altFor`. Keep `Fields`. The prop becomes `licence: PanelLicence` (a union per layout) instead of `LicenceOffer | null`.
- `src/app/(client)/find-images/licence-terms-dialog.tsx` -- reuse; add an optional `label` prop for "Read the terms".
- `src/app/(client)/client-browse.tsx:37` -- `licenceOffer()` becomes `panelLicence(actor, image)`: buyable → as now; own → the client's active licence (or none for A4); free → the current licence type and text.
- `src/modules/licences/log.ts:55` -- next to `getClientLicence`, add `getActiveImageLicence(actor, imageId)` → `{ licenceTypeId, licenceTypeName, priceMinor, currency, createdAt } | null` (`client_id = actor.clientId`, `revoked_at is null`, newest first). Export it in `licences/index.ts`.
- `src/app/_components/wall/wall.tsx:44` -- `WallTile` gets a required `alt` prop. `find-images/client-wall.tsx` passes `altFor`, so `ClientTile` gets `alt`. `(staff)/library/image-wall.tsx` passes `item.title`.
- `src/app/_components/shell/icons.tsx` -- `CheckIcon`, already used for the tick (`own-tick`, `own-tick-inline` CSS exist).
- `messages/en.json` `findImages.*` -- `status.own|free|buyable`, `licence.licensedOn`, `licence.madeFor`, `licence.freeFor`, `licence.readTermsShort`, `download.button`, `download.termsNote`, `download.soon`.
- Tests: `tests/e2e/client-access.spec.ts:117` (per-row panel check; extend it with the status text and License/Download presence), `tests/e2e/find-images.spec.ts`, `tests/e2e/a11y.spec.ts` (axe on an own, a free and a buyable panel). Seed rows: `src/db/seed/fixture.ts:72-90`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/display.ts`, `index.ts` + test -- `altFor` and its fallback cases.
- [x] `src/modules/licences/log.ts`, `index.ts`, `licences.test.ts` -- `getActiveImageLicence`: the active licence; revoked → null; another client's licence → null.
- [x] `src/app/(client)/client-browse.tsx`, `find-images/client-details-panel.tsx`, `licence-terms-dialog.tsx` -- the three layouts.
- [x] `src/app/_components/wall/wall.tsx`, `find-images/client-wall.tsx`, `client-browse.tsx` (tile alt), `(staff)/library/image-wall.tsx` -- the alt prop.
- [x] `messages/en.json` -- strings.
- [x] `tests/e2e/client-access.spec.ts`, `find-images.spec.ts`, `a11y.spec.ts` -- the matrix rows through real pages, tile alt never empty, and axe on the three layouts.

**Acceptance Criteria:**
- Given any client page, when it renders, then no `<img>` has an empty alt, and the HTML has no place name, GPS, staff notes or client names (role-separation check still passes).
- Given an own image, when its panel renders, then it never contains a link to `/checkout`.

## Verification

**Commands:**
- `npx tsc --noEmit && npm run lint` -- expected: clean.
- `docker compose -p crm-dam-test --profile test run --rm --build unit` -- expected: all Vitest suites pass.
- `docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Playwright projects pass.

## Implementation Notes

- Implemented inline in the main session (no subagent).
- `altFor()` in `images/display.ts`, exported from images; `display.test.ts`. `getActiveImageLicence(actor, imageId)` in `licences/log.ts` returns the licence type name, price, date and the licence text the client agreed to (`licence_text_id`), not the current text. Both classified in `role-assertions.test.ts` (`altFor` exempt, `getActiveImageLicence` contact-only).
- `PanelLicence` is a union `buyable | own | free`, built by `panelLicence(t, actor, image)` in `client-browse.tsx`. Own with a licence: its type, price ("Free" at 0) and "Licensed to you on {date}" (en-GB long date, UTC) with "Read the licence terms"; own with none (A4): current type, "Free", "Made for you", no terms link.
- The licence card is now shown for every layout (the old e2e "own or free image's panel has no licence option" was replaced by the own and free layout tests).
- Download: Designsystemet `Button` with `aria-disabled="true"` and `aria-describedby` → "Downloads open soon." It has no handler; Epic 5 wires it.
- `client-details-panel.test.ts` renders the panel for the cases the seed cannot reach: free with no licence text (note without link), own with no alt text.
- `tests/e2e/clients.spec.ts`: the "Set active" check matched the bare word "Active", which the contact row's tag also shows; it passed on `main` only when the first poll came before the client tag updated. Now it checks the status line "Active. Its contacts can log in.". Not part of this story, but it failed the e2e run.
- E2e flakiness under parallel load: across 7 full runs, `find-images.spec.ts` "filters apply at once" failed 3 times in a row (it passes alone and in the later runs; no server error was logged), and `library.spec.ts` "a save from a stale tab" failed once. Baseline (`main`) passed once at 191/191. A test-side retry was tried and reverted (it did not help, and its cause was not proven).
- Verification: tsc and lint clean; unit 60 files / 842 tests passed; e2e 195/195 passed in two full runs (one with tracing), the last run had the one Library flake above.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-11-30): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | EC, BH | The free-image terms dialog is rendered inside `<p className="download-note">`; a `<dialog>` with block content inside a `<p>` is invalid nesting | medium | `LicenceTermsDialog` renders Designsystemet `Dialog` (`<dialog>`, Heading, Paragraph); browsers close the `<p>` early, and React reports a nesting/hydration error | patch (`<div>`) |
| 2 | EC | A licence revoked between reading the image (own) and `getActiveImageLicence` shows a paid image as "Made for you" | low | Real only within one request's two queries; the next request reads it as buyable. Fixing it adds a branch | rejected |
| 3 | EC, BH | With no licence type, the card shows an empty licence name (and BH: a buy link with no licence) | low | The seed and `ensureStandardLicenceType` always create the type; for a paid image `toClientImage` already throws without one, so the buy-link case cannot happen. The free/own empty name needs a missing type that setup never leaves, and fixing it adds a branch | rejected |
| 4 | EC, BH, VG | The `type.id !== image.price.licenceTypeId` guard was removed, so name/terms could belong to another type than the price | false | `access/client-images.ts:75` `currentPrice` and `licences/types.ts` `currentLicenceType` choose the same type (the tenant's oldest, `createdAt asc, id asc`), so the ids always match | rejected |
| 5 | EC | The `panelLicence` comment says the type comes "from the image's price" | low | Name and text come from `currentLicenceType`, the same type the price is from; the wording is loose. A direct comment correction | patch |
| 6 | BH | A restricted, free, listed, non-own image is shown as "Free to download" although `canDownload` is false | false | `ownedBy` (`access/visibility.ts:20`) makes every published, free, restricted, listed image own (A4), so a visible free non-own image is always public (A1, `canDownload` true) | rejected |
| 7 | BH | The e2e expected layout repeats that mistake, and has no row for restricted-free-non-own | false | That row does not exist (see 6); `client-access.spec.ts` derives own the same way as `ownedBy` | rejected |
| 8 | BH, VG | Tile links now read the title twice when the alt falls back to the title | low | Real for tiles without alt text, but EXPERIENCE.md ("Image tile … alt follows the NFR-5a fallback chain"; "no image is presented as decorative") and the frozen intent require the alt on tiles. Changing it means changing the intent | rejected |
| 9 | BH | The date format is hard-coded to `en-GB` outside next-intl | low | The same pattern as `formatDateTaken` and `formatDay`; v1 UI is English (NFR-8). Locale formatting belongs with the language pack | rejected |
| 10 | BH | The code comment cites a decision without a D-ID; no `decisions.md` entry in the diff | false | The decision is in this spec's frozen block; process files and `decisions.md` are written by `/wrap-up` (D-013) and never go in a code diff | rejected |
| 11 | BH | `panelLicence` has no unit test | low | Each layout is proven through real routes for every A-row as two clients (`client-access.spec.ts`) and in `find-images.spec.ts`; extracting it for a unit test is a refactor beyond a direct fix | rejected |
| 12 | BH | The panel unit test says it covers "no title" but sets the title | low | Access hands the panel `displayTitle()` output, so "Untitled image" is the real input; the comment was misleading | patch (comment) |
| 13 | BH | E2e alt and licence assertions depend on seed data | low | The e2e suite depends on the seed fixture by design (AD-7, `TITLES` map); the A3 licence is named in `fixture.ts` | rejected |
| 14 | BH | `getActiveImageLicence`: two active licences untested; no visibility check | false | The partial unique index `licences_client_id_image_id_active_unique` allows one active licence per client and image (S5); the caller passes only own images | rejected |
| 15 | BH | The `.panel-file` class is reused for status; "800 px" is hard-coded in the copy | low | The class is the panel's existing subline style; the copy comes from UX-DR-34 | rejected |
| 16 | VG | No test checks that a tile uses the alt text before the title | low | Both e2e checks only assert non-empty alts; `alt: image.title` would pass. A one-line assertion | patch |
| 17 | VG | The staff Library tile alt has no test | low | Caused by this change; a one-line assertion in an existing test | patch |
| 18 | VG | The free panel's `kind !== "free"` guard on "Read the licence terms" is untested with text present | low | The unit test passes `text: null`, and the e2e never counts the long link. A one-line assertion | patch |
| 19 | VG | `licence &&` in ClientBrowse is dead | false | `licence` is `PanelLicence \| null` (null when no image is selected); the check narrows the type for `ClientDetailsPanel` | rejected |
| 20 | VG | The held licence at price 0 → "Free" branch is untested | low | Not reachable until Epic 5's free-download licence; a test now would need a hand-made licence row | rejected |

Patches applied in the main session (implementation ran inline). After the patches: tsc and lint clean; unit 60 files / 842 tests passed; e2e 195/195 passed.
