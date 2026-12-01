# Epic 7 Context: Ready for the examiner

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The examiner can run and check everything from the README without asking the author anything. Pages pass automated and manual accessibility checks (WCAG 2.1 AA), every error says what happened and what to do next, search speed and AI timing are measured with real numbers rather than assumed, and the README gets someone from a fresh clone to the whole flow. It is the last spine epic: it hardens and proves the work of Epics 1–6 rather than adding features. WCAG 2.2 AA is a ranked bonus (rank 22, the lowest) with WCAG 2.1 AA as its fallback.

## Stories

- Story 7.1: Accessibility pass and error messages
- Story 7.2: Scale and AI timing are measured and recorded
- Story 7.3: The README works from a fresh clone
- Story 7.4: Pages meet WCAG 2.2 AA [bonus, rank 22]

## Requirements & Constraints

- **Accessibility (spine):** WCAG 2.1 A + AA on all staff and client pages; works from 360 px wide with no horizontal scroll. Automated axe scan with no serious or critical violations on the main pages, plus a manual keyboard pass recorded in `docs/` (date, pages, findings, fixes) at 1440 px and 360 px across the four user journeys.
- **Main pages to scan** (main states, both faces): Library, Upload, image page, Clients, Licences, Settings (only if built), Overview, My images, Find images, cart and checkout (or the single-image checkout fallback if the cart is not built), Login, Set password, 403, Not found.
- **Alt text:** every image has a non-empty alt attribute via the chain alt text → title → "Untitled image"; no image is decorative. Known exception, stated in the README: images published without alt text.
- **Errors:** every user-facing error in plain English with a next step; every list has an empty state; repeated or double-submitted actions never crash or duplicate. The ten fixed messages (wrong login, expired link, inactive account, file rejected, identical file, AI failure, locked, failed save, cart line removed, price changed) must be tested word for word against `messages/en.json` and at least one real route that shows each.
- **Bad input:** corrupt, renamed and oversized files, invalid values and double submits give the fixed messages or no effect, never a crash.
- **Scale:** with 500 generated images and 10 clients (in a separate database, never committed), staff and client search answer in < 1 s on a laptop; a repeatable script prints median and worst time over several runs; numbers and machine recorded in the README.
- **AI timing (by hand, once, with a real key):** median < 10 s per image, none over the 30 s timeout, a batch of 100 within 15 min; recorded in the README next to the pilot's numbers.
- **Runnable without keys:** Docker + README → full flow with seed data in about 20 minutes including the first image build; no API key needed. The end-to-end flow (staff upload → mock metadata → publish → client finds and checks out → licence in the transaction log) and the client self-serve flow (find by keyword, download own, buy paid) must be walkable as written.
- **README contents:** what the app does and for whom, prerequisites with versions, exact start and test commands, every environment variable, seeded users and passwords, sample images and credits, how to run tests, folder overview, link to `docs/process/`, and which ranked FRs were cut and which success criteria shrank with them. The README's test command must pass on a fresh clone.
- **WCAG 2.2 (bonus):** axe with the 2.2 rule set; by hand: focused elements never hidden by the sticky top bar or footers, targets ≥ 24 × 24 px, drop zone also usable via "Choose files".

## Technical Decisions

- Test stack: Playwright with `@axe-core/playwright`; axe scans live in `tests/e2e/` and the scan list started with the shell story is extended, not replaced.
- Errors: modules throw typed errors (`NotFound`, `Forbidden`, `Conflict`, `Validation`, `Locked`) with a message key; one shared helper maps them to HTTP status / form state and message text. Unexpected errors are logged (pino) and shown generically with a next step; never log passwords, tokens, setup links or API keys.
- Idempotency: unique constraints, form nonces for creates without a natural key, conditional updates with `version` for races.
- Text: next-intl; every UI string and error message in `messages/en.json`; no locale segment in URLs.
- Display: one `displayTitle()` / `altFor()` helper in the images module is used by every list and page — fix alt issues there.
- Search: one shared `buildSearchCondition` used by staff search and client access; the scale measurement must exercise both.
- Scale data: `scripts/generate-scale-data.ts` builds the 500 images / 10 clients into a separate database.
- Runtime: Docker Compose (`db`, `migrate`, `app`, `worker`, and a `test` profile with `app-test` and `e2e`); AI calls have a 30 s timeout and no retries; mock provider is the default without a key.

## UX & Interaction Patterns

- **Error alert:** an offline or server error on any list or page shows a Designsystemet alert at the top of main saying what failed, with "Try again".
- **Keyboard and focus:** every action reachable by Tab in reading order; Enter/Space act; Escape closes the topmost thing (dialog, then drawer). Focus rules: drawer in/out returns to toggle, Edit → Title, Save/Cancel → Edit, Close details → tile, Keep editing → last edited field. Visible focus ring on `:focus-visible` only (3 px, graphite outer, white inner) on every interactive element, including tiles and file rows.
- **Announcements:** save status, unsaved counts and processing updates via polite `role="status"`, one aggregated announcement per poll. Colour is never the only signal. Every icon-only button has an accessible name.
- **Reduced motion:** spinners, skeletons and the Generating pulse stop animating.
- **Reflow:** no horizontal scroll at 360 px; labels become visually hidden, not removed.
- **Contrast:** text ≥ 4.5:1, UI boundaries ≥ 3:1; the hairline colour is decorative only.
- **Bans:** no drag-and-drop except files onto the drop zone; no modal stacks; no hover-only information or actions; no silent loss of edits; paged lists, not infinite scroll.
- **Microcopy:** plain verbs on buttons ("Try again", "Save changes"); error messages verbatim from the fixed set.

## Cross-Story Dependencies

- Builds on every earlier epic: 7.1 scans and checks pages from Epics 1–6; scope follows what was actually built (Settings and the cart only if their stories shipped; otherwise their fallbacks).
- 7.1 extends the axe scan list begun in the shell/theme story (Epic 1).
- 7.2 uses the scale script introduced with the first search story (Epic 4) and the Claude provider (Epic 3).
- 7.3 should run last: it verifies the README after 7.1 and 7.2 have added the accessibility exception and measured numbers, and lists the final cut line.
- 7.4 reuses 7.1's axe setup and records its manual checks alongside the 7.1 keyboard pass.
