# Accessibility

How CRM-DAM is checked against WCAG 2.1 level A and AA (NFR-5a, Story 7.1): an automated axe scan on every main page, and a manual keyboard pass recorded below.

## Scope

- Every staff and client page, from 360 px wide, with no horizontal scroll (UX-DR-49).
- The target is WCAG 2.1 A + AA. WCAG 2.2 AA is a bonus (NFR-5b, Story 7.4) and is not checked here.
- **Known exception (NFR-5a).** Staff may publish an image without alt text (FR-19a). Its alt attribute is then its title, or "Untitled image" with no title, so no image is presented as decorative, but neither fallback is a real text alternative: such an image falls short of WCAG 1.1.1. The axe scan does not catch this.

## Automated scan

[`tests/e2e/a11y.spec.ts`](../tests/e2e/a11y.spec.ts) runs axe (`@axe-core/playwright`) with the tags `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` on every entry of `SCAN_LIST`, and fails on any serious or critical violation. It runs with the e2e tests (see the README's test command). Each entry checks the page's h1 first, so the scan never passes on the wrong page.

| Area | Pages and states scanned |
|---|---|
| Public | Login, Login with the expired message, Set password (valid link), Set password with an inline error |
| Library | Wall, no match, Details panel, edit mode, publish dialog, unsaved-changes dialog, inline details at 1000 px, image page |
| Upload | New batch, file row, Details panel, editor with an inline error, accordion at 1000 px, duplicate selected |
| Clients | Clients, client page, new client, edit client, new contact, contact added with its setup link, edit contact |
| Licences | Licences, filtered, no match |
| Settings | Settings (AI) |
| Client | My images, Find images (filtered, no match, Details panel, own image, free image, inline details at 1000 px, licence terms dialog), Checkout, Checkout confirmation, client Licences |
| Errors | 403, client 404, staff 404 |

The client Overview page was removed in Story 7.3 (FR-38a is cut, and its fallback lands contacts on My images), so it is no longer scanned. The manual passes below predate that and still name it.

Found and fixed by the scan in Story 7.1 (2026-12-01): on the Clients pages, the contact count of the selected client in the sidebar was subtle text on the active surface, under 4.5:1 (`color-contrast`); it now uses the default text colour.

The same file checks that with `prefers-reduced-motion: reduce` no animation runs longer than 1 ms with the publish dialog open (UX-DR-51). The page-error alert (UX-DR-48) cannot be caused on a real page without a throw switch in app code, so its markup is checked in [`page-error.test.ts`](../src/app/_components/page-error.test.ts) instead.

## Manual keyboard pass

Done by hand, without a mouse, at 1440 px and at 360 px wide, in Chrome. Log in with the [demo users](../README.md#test-data) on a fresh `docker compose up`.

For every step check:

- Every action is reachable with Tab, in reading order, and Enter or Space acts on it.
- The focus ring is visible on every focused element (tiles and file rows included), and focus is never hidden behind the top bar.
- Escape closes the topmost thing: a dialog first, then the drawer.
- Focus lands where UX-DR-50 says: drawer open and close return to its toggle; Edit → Title; Save changes or Cancel → Edit; Close details → the tile; Keep editing → the last edited field.
- Status changes are announced (save status, unsaved count, processing), and nothing is shown by colour alone.
- At 360 px nothing scrolls sideways, and hidden labels are still read.

Walk list, by user journey:

1. **Log in and out.** Skip link → Login form → wrong password (message) → log in as Ida → account menu → Log out.
2. **UJ-2, Ida uploads a client shoot.** Upload → Choose files (keyboard only, no drag) → file rows → select a row → edit title, alt text, keywords (add and remove a chip) → Next image → Publish this image → the missing-metadata dialog (Escape, then confirm) → a duplicate row → Remove from this list.
3. **UJ-1, Ida finds images for a leaflet.** Header search → Filters drawer (open, choose filters, Escape) → chips (remove one, Clear filters) → captions switch → tiles → Details panel → Edit → change visibility, clients and price → Save changes → leave with unsaved changes (the dialog: Keep editing, Discard) → Open full image page → pagination.
4. **UJ-4, Ida onboards a client.** Clients → Add client (an invalid org number, then valid) → Add contact → Copy link → Edit contact → Deactivate and Reactivate → New setup link. In a private window: open the link → Set password (too short, then valid).
5. **UJ-3, Jonas buys images.** My images → Find images → search and filters → a paid image's Details panel → Read the licence terms (dialog, Escape) → License this image → checkout (accept the terms, Check out) → confirmation → My images → Download → Licences → the terms of a licence.
6. **Errors.** A staff page as Jonas (403), an unknown image (404), `/login?reason=expired`.

## Results

The pass on 2026-12-01 was walked by Claude through Claude in Chrome, at Marthe's request, on the dev stack started from the Story 7.1 branch. Chrome cannot make a window narrower than 500 px, so the 360 px pass loaded each page in a 360 px wide same-origin frame (same session) and measured overflow and drawer behaviour there. Focus order and rings were read from a focus log and screenshots; screen-reader output was not heard, only the ARIA that drives it was checked. Actions that write data (Save changes, uploading files, adding clients or contacts, Check out, Download) were not taken on the dev data; the e2e tests cover them.

| Date | Who | Width | Pages | Findings | Fixes |
|---|---|---|---|---|---|
| 2026-12-01 | Claude (Claude in Chrome), at Marthe's request | 1440 px | Login (wrong password, log in), Library (skip link, filters, captions switch, tiles, Details panel, Edit, unsaved-changes dialog, Cancel), image page, Upload (new batch, batch, to-do item, file row, Details panel), Clients (Add client with invalid values), Licences, account menu and Log out; as Jonas: Overview, Find images (header search, tile, Details panel, licence terms dialog), checkout up to Check out, 403, 404 | 1. The unsaved count in the Library Details panel's edit mode was not in a status region, so it was never announced (UX-DR-51). 2. After a refused Add client or Add contact, focus fell back to the page (Save is disabled while the action runs). 3. The Details panel comes after every tile in the tab order, so reaching it takes as many Tabs as there are tiles left on the page. 4. After the header search, focus starts again at the top of the new page. 5. Each invalid field's `aria-describedby` names its error message twice (the form and Designsystemet's field both add it), in the client, contact, Set password, Licences filter, Library and Upload forms. | 1. The edit-mode save status is a polite live region (`aria-live="polite"`; the panel keeps one `role="status"`). 2. Focus moves to the first invalid field after a refused submit (`useFocusFirstError`). 3–5. Open, see below. |
| 2026-12-01 | Claude (Claude in Chrome), at Marthe's request | 360 px | Staff: Library, Library with the Details panel, image page, Upload, batch, Clients, Add client, Licences, 404. Client: Overview, My images, Find images, Find images with the Details panel, checkout, Licences, 404. Filters drawer opened and closed by keyboard | 6. On narrow tiles the meta line ("Yours to download", the price) was cut off mid-word, with no ellipsis. No page scrolls sideways; the Licences tables scroll inside their own container (allowed for data tables, WCAG 1.4.10). | 6. The own label is inline in a tile's meta line, so the line's ellipsis applies. |

Passed without findings: every control reachable by Tab in reading order with a visible 3 px ring (on the chip, field or label where the input itself is hidden); the skip link moves focus to main; Edit → Title; Cancel → Edit; Escape in the unsaved-changes dialog keeps the edits and returns to Title; the licence terms dialog keeps focus inside and returns it to its button; Escape closes the account menu and the filters drawer and returns focus to the toggle; Check out is disabled with its reason linked until the terms are accepted; error pages say what happened and what to do next.

Open (not fixed on the Story 7.1 branch):

- **3. Details panel late in the tab order.** It meets WCAG 2.4.3 (the order follows the layout: wall, then panel), but it is slow by keyboard. A "Go to details" link on the selected tile, or moving focus to the panel on open, needs a UX decision.
- **4. Focus after the header search.** Next.js resets focus to the page on navigation; the result count is in a status region. Low impact.
- **5. Duplicate `aria-describedby` id.** Not shown to cause a double reading in Chrome; removing the form's own id would leave the description to Designsystemet's client-side field element. Low impact.

During the pass one dev image ("Misty spring orchard with budding trees") was published by mistake: it had no missing fields, so "Publish this image" published it without a dialog. It was internal only and free, with no licences or client links, and was set back to draft in the database afterwards (status draft, published_at cleared, version raised).
