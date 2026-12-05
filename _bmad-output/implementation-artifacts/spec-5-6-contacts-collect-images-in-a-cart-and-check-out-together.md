---
title: "Story 5.6: Contacts collect images in a cart and check out together"
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: '76fe8629d0fb4ea3eb7249aa33fc17af22060207'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A contact can license only one paid image per checkout (`/checkout?image=<id>`, Story 1.9), so a campaign's images take one checkout each (FR-31, FR-32, NFR-7, AD-19, SC-3, SC-15, UX-DR-34, UX-DR-36, UX-DR-37).

**Approach:** Add a per-contact cart stored in a new `cart_items` table. Buyable images get Add to cart; a Cart page lists lines with Remove and a summary; Check out re-checks every line in one transaction and grants one licence per line; the confirmation lists each licence with Download. The single-image path is removed: every purchase goes through the cart.

## Boundaries & Constraints

**Always:**
- A cart belongs to one contact (not the client), survives logout, and has at most one line per image. A line stores the licence type, the price seen and its currency, and the title seen.
- Only an image with `canBuy` and a paid price can be added; anything else is refused at the module (S7) and no Add to cart shows. An image the client may not see is Not found.
- Checkout runs under `pg_advisory_xact_lock(hashtextextended(clientId::text, 0))` (the lock 1.9 and 5.3 use) and re-checks every line through `getClientImage(actor, id, tx)`. All lines hold → one `grantLicence(..., source "purchase")` per line and the cart emptied, in that transaction. Any line not visible, free, own/held, or with another licence type or price → nothing granted; a second transaction drops the removed lines and updates changed lines to the new type and price; the NFR-7 messages (`checkout.removed`, `checkout.priceChanged`, existing keys) are returned and shown, and the contact confirms again.
- Double submit or two parallel checkouts never give extra licences (S5, SC-15); a checkout of an empty cart records nothing.
- Pages: `/cart` (lines with Remove, summary with count, licence and total ex VAT, "Go to checkout"; empty state linking to Find images, no checkout), `/checkout` (the cart's lines, the terms dialog, terms checkbox; Check out disabled with its reason until ticked), `/checkout/confirmation` (every licensed image with Download).
- Top bar for contacts: secondary Cart link with cart icon, "Cart" and a count badge (label visually hidden at ≤ 560 px). Tiles of images in the cart show "In cart" instead of the price. The buyable panel shows Add to cart, or "In cart" with a link to the cart; when the cart has lines it also shows "Cart: {n} images, {total}" and "Go to checkout".
- Client and contact come from the session; WCAG 2.1 AA; works at 360 px; strings in `messages/en.json`.

**Never:** No payment, no quantities, no "Remove it from the cart" button in the price-change alert, no ZIP (5.8), no revoke (5.7), no staff view of carts, no change to the free-download path.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Add twice | image already in cart | still one line | N/A |
| S7 | add a free, own or held image | nothing stored | refused (Conflict) |
| Hidden | add an image the client cannot see | nothing stored | Not found |
| Two contacts | Jonas and Emil (same client) | each sees only their own cart | N/A |
| Happy checkout | 2 lines, prices unchanged | 2 licences, cart empty, confirmation lists both | N/A |
| Price changed | 1 of 2 lines now 120 → 150 | no licence; line updated to 150; message "The price of X has changed from 120 to 150 USD. Confirm to continue."; second submit succeeds | N/A |
| Removed | a line now hidden, free or held | no licence; line dropped; "X was removed from your cart: it is no longer available." | N/A |
| S5 | two parallel `checkOutCart` for the same cart | exactly one licence per image | second sees an empty cart |

</frozen-after-approval>

## Code Map

- `src/db/schema/licences.ts` -- add `cartItems` (`cart_items`): id uuidv7, tenant_id, contact_id → users (cascade), image_id → images (cascade), image_title text not null, licence_type_id → licence_types (restrict), price_minor int ≥ 0, currency char(3), created_at; unique (contact_id, image_id). Then `npm run db:generate` → `src/db/migrations/0013_*.sql`. Never edit applied migrations.
- `src/modules/licences/cart.ts` (new) -- `addToCart(actor, imageId)`, `removeFromCart(actor, imageId)`, `listCart(actor)` (lines oldest first), `cartCount(actor)`. Insert on conflict do nothing.
- `src/modules/licences/checkout.ts` -- replace `checkOut`/`CheckoutInput` with `checkOutCart(actor)` → `{ ok, licenceIds } | { changes: ({ removed, title } | { priceChanged, title, oldMinor, newMinor, currency })[] } | { empty }`. Reuse the existing lock, the classification and `grantLicence`; a `created: false` grant (race) throws inside the tx so it rolls back, then that line counts as removed. Update `index.ts` exports.
- `src/app/(client)/cart/` (new) -- `page.tsx`, `actions.ts` (`addToCartAction`, `removeFromCartAction`; `requireContact`, zod uuid, `revalidatePath("/", "layout")`), `add-to-cart-button.tsx` (client, shows error).
- `src/app/(client)/checkout/page.tsx`, `checkout-form.tsx`, `actions.ts` -- read lines from `listCart`; form renders all lines and the messages; keep the `onSubmit` + `useActionState` pattern (1.9 note: React resets the form otherwise); redirect to `/checkout/confirmation?licence=<id>&licence=<id>`. Terms label "…for these images…".
- `src/app/(client)/checkout/confirmation/page.tsx` -- read every `licence` param via `getClientLicence`; none valid → 404; each row with `ClientDownloadButton`.
- `src/app/(client)/find-images/client-details-panel.tsx` + `client-browse.tsx` -- buyable `PanelLicence` gains `cart: { inCart, count, totalLabel }`; drop the "License this image" link. `ClientTile` gains `inCart`; `client-wall.tsx` shows "In cart".
- `src/app/_components/shell/top-bar.tsx`, `icons.tsx` -- `CartIcon`; Cart link with Designsystemet `Badge` for contacts only.
- `src/app/globals.css` -- cart lines, summary, cart button (reuse `.checkout-*` classes).
- `messages/en.json` -- `cart.*`, `checkout.*` additions; remove `findImages.licence.licenseImage`.
- Tests to update: `src/modules/licences/licences.test.ts` (add a `buy(contact, imageId)` helper = add + checkout for the many licence-creating tests), `checkout/actions.test.ts`, `client-details-panel.test.ts`, `role-assertions.test.ts:115`; e2e `checkout.spec.ts`, `sc3.spec.ts`, `licence-log.spec.ts:23`, `a11y.spec.ts:157` (+ `/cart` in `SCAN_LIST`), `client-access.spec.ts:127-128` (Add to cart present iff `canBuy`). Add a shared e2e helper `buyThroughCart(page, imageId)` in `tests/e2e/helpers.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/db/schema/licences.ts` + generated migration -- the table.
- [x] `src/modules/licences/cart.ts`, `checkout.ts`, `index.ts` + `licences.test.ts` -- every I/O matrix row at module level against the real DB.
- [x] Cart page and actions, checkout page/form/action, confirmation, panel, tile, top bar, CSS, `en.json` + `actions.test.ts` (terms required, validation, redirect ids) and `client-details-panel.test.ts` (Add to cart / In cart / summary; none for own or free).
- [x] e2e: `checkout.spec.ts` (add two, badge and tile "In cart", panel summary, remove last line → empty state, logout/login keeps cart, other contact's cart empty, checkout with terms gating, confirmation lists both with Download, price-change message word for word via a cart line whose stored price differs, double submit gives no extra licence); update the other specs listed in the Code Map.

**Acceptance Criteria:**
- Given the README test command, then all Vitest and Playwright tests pass, and lint and typecheck are clean.
- Given a contact on a buyable image, when they press Add to cart, then the cart badge, the tile and the panel update without a full reload.

## Implementation Notes

- The price-change e2e test sets the stored price of a cart line straight in the test database (`tests/e2e/db.ts`); `docker-compose.yml` gives the `e2e` service `DATABASE_URL` for it, since no page can change a licence price before Epic 6.
- E2e tests that buy go through fresh clients' contacts (sc3, library, a11y, access-rules, licence-log, checkout), because a checkout takes every line of the contact's cart and a fixture contact's cart would be shared by parallel tests. Only role-separation still buys as Jonas and Emil.
- The raw HTML of a page carries every UI string (the messages payload), so client-access and access-rules detect the buy offer by the panel's `panel-cart` class rather than the "Add to cart" text.
- Extra tests beyond the Code Map: `src/app/(client)/cart/actions.test.ts` (validation, S7 and Not found messages) and a check in `shell.spec.ts` that the Cart label is visually hidden at <= 560 px.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | verification-gap | No test for a cart line whose licence type or currency differs at the same price; the old licence-type assertion was deleted | medium | Pre-verified: every price-change test changes only `priceMinor`; the currency term is new and untested | patch |
| 2 | blind | README still describes single-image checkout ("cart is not built", "License this image", "Licence recorded", FR-31 cut row, SC-3/4/15 lines) | medium | README.md:54-55, 63, 65, 232, 256, 258 | patch |
| 3 | blind | Empty-cart submit shows "Your cart is empty. Nothing was recorded." and the empty state "Your cart is empty." together | low | `checkOutAction` returns `checkout.empty`; the form renders alerts above the empty state when `lines` is empty. Fix is a deletion | patch |
| 4 | blind | Confirmation list's accessible name is "Images to license" for images already licensed | low | `confirmation/page.tsx` uses `t("lines")`; direct correction with its own key | patch |
| 5 | blind, edge-case | Confirmation accepts any number of `licence` params | low | `getClientLicence` already rejects non-UUIDs (log.ts:86), but the count is uncapped; a `slice` is a direct correction | patch |
| 6 | verification-gap, blind | `AlreadyHeld` rollback path untested | low | Unreachable today: every grant (checkout, free download) takes the same client lock; a test needs a mocked race. Revisit with a staff grant | reject |
| 7 | blind, edge-case | Price-change message hard-codes USD and drops currency; a type-only change reads "90 to 90 USD" | low | v1 has one licence type and one currency with no way to change either before 6.2; NFR-7 fixes the wording with "USD" | reject |
| 8 | blind | Checkout can grant a line added, or repriced by a failed checkout, in another tab after this page loaded | low | Needs two tabs racing; fix adds a posted snapshot. The added-line case was accepted in Design Notes | reject |
| 9 | blind | No D-xxx for removing `/checkout?image=` and for direct e2e DB writes | false | Decisions go into `docs/process/` in the main folder at `/wrap-up` (D-013, D-016), never in a code diff | reject |
| 10 | blind | Spec status `in-review` vs sprint-status `in-progress` | false | The workflow moves sprint status at step 5; the mismatch is the expected mid-review state | reject |
| 11 | blind, edge-case | Unbounded cart size; per-line checks under the client lock | low | A design-agency cart holds a handful of images; a cap adds a rule and a message | reject |
| 12 | blind | /cart, badge and panel summary show stale lines until checkout | low | By intent: checkout is the re-check (NFR-7); the fix adds per-line access calls | reject |
| 13 | blind | Terms dialog shows only the current licence type | low | v1 has one licence type | reject |
| 14 | blind | `setCartLinePrice` updates every contact's line; `DATABASE_URL` repeats credentials | low | Tests use fresh images, so only the test's line matches; the e2e service does not merge `x-app-env`, so the anchor cannot be reused without restructuring | reject |
| 15 | blind | No test of the Add to cart error alert; a11y does not scan the changed-price state | low | Test additions for rare states; not a defect | reject |
| 16 | verification-gap | a11y Cart scan state depends on timing with role-separation's buys | low | Either state is scanned and passes; nothing breaks | reject |
| 17 | edge-case | Image delete cascades the cart line silently | false | Only the unfinished-upload sweep deletes images, and a cart line needs a published, buyable image | reject |
| 18 | edge-case | Confirmation offers Download for a revoked licence | low | Revoke does not exist until 5.7 | reject |
| 19 | edge-case | A rejected cart action promise escapes to the error boundary | low | `(client)/error.tsx` shows a plain message; needs a network failure | reject |
| 20 | edge-case | Removing a line while a checkout holds the lock still grants it | low | Needs a remove in one tab during a checkout in another; fix adds locking to remove | reject |
| 21 | edge-case | Re-adding an image after a price change keeps the stale line price | low | Checkout catches it with the NFR-7 message, as intended | reject |
| 22 | edge-case | Checkout page renders without terms when no licence type exists | low | The app ensures the standard licence type on every start | reject |

## Design Notes

The cart line keeps the title and price the contact saw, so the Cart and Checkout pages show those (never a title the client can no longer see), and the checkout compares them with access inside the transaction. Lines added in another tab after the checkout page loaded are checked out too; they are re-checked like any line, so nothing unpaid-for or unseen-priced is granted.

## Verification

**Commands:**
- README test command (Docker `crm-dam-test`: `unit` then `e2e`) -- expected: all pass; update the test counts in README "Run the tests"
- `npm run lint && npm run typecheck` -- expected: clean
