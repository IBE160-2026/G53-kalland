import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureClients, fixtureUsers, type FixtureUser } from "../../src/db/seed/fixture.ts";
import { addClient, addContact, addToCart, buyThroughCart, createClientWithContact, fillLogin, loginAs, publishPaidImage } from "./helpers.ts";
import { message } from "./messages.ts";
import { makePng } from "./png.ts";

// Starts a batch and uploads one PNG, so the scan covers the bar and a file row.
async function uploadOneFile(page: Page) {
  await page.getByLabel("Choose files").setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: makePng() });
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
}

// Uploads one PNG and selects its row, so the scan covers the Upload Details panel.
async function selectUploadedFile(page: Page) {
  await uploadOneFile(page);
  await page.getByRole("list", { name: "Files in this batch" }).getByRole("link").first().click();
  await expect(page.getByRole("button", { name: "Publish this image" })).toBeVisible();
}

// The editor (Story 3.3) with an inline error and a saved change, so the scan covers the fields, the
// keyword chips, the camera data, the status line and a refused value.
async function editorWithError(page: Page) {
  await selectUploadedFile(page);
  const panel = page.locator(".details-panel");
  await panel.getByLabel("Title", { exact: true }).fill("Scanned title");
  await expect(panel.getByRole("status")).toHaveText("Saved");
  await panel.getByLabel("Alt text", { exact: true }).fill("a".repeat(251));
  await panel.getByLabel("Alt text", { exact: true }).blur();
  await expect(panel.getByText("Alt text can be at most 250 characters.")).toBeVisible();
}

// At 1000 px the Details panel opens as an accordion under the selected row.
async function narrowAccordion(page: Page) {
  await page.setViewportSize({ width: 1000, height: 900 });
  await selectUploadedFile(page);
  await expect(page.getByRole("list", { name: "Files in this batch" }).locator(".details-panel")).toBeVisible();
}

// Uploads the same PNG twice and selects the second, duplicate row, so the scan covers the context alert
// with its link, the card of the existing image and "Remove from this list" (Story 3.2).
async function selectDuplicateRow(page: Page) {
  const bytes = makePng();
  await page.getByLabel("Choose files").setInputFiles({ name: "scan-original.png", mimeType: "image/png", buffer: bytes });
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  await page.getByLabel("Add more files").setInputFiles({ name: "scan-again.png", mimeType: "image/png", buffer: bytes });
  const row = page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: "scan-again.png" });
  await row.locator("a.file-row-body").click();
  await expect(page.getByRole("button", { name: "Remove from this list" })).toBeVisible();
}

// Uploads one PNG with a unique title, opens the Library and selects that tile, so the scan covers the
// wall and the Details panel. The `fail-` name makes the mock fail, so the embedded title is kept (the
// tile can be found by it) and the other metadata is missing.
async function openDetailsPanel(page: Page, filename = "fail-scan.png") {
  const title = `Scan ${crypto.randomUUID()}`;
  await page.getByLabel("Choose files").setInputFiles({ name: filename, mimeType: "image/png", buffer: makePng({ title }) });
  await expect(page.getByText("Failed", { exact: true })).toBeVisible();
  await page.goto("/library");
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: title }).click();
  await expect(page.getByRole("heading", { name: "Who can see it" })).toBeVisible();
}

// Edit mode with Restricted and no clients: the toggle groups, the client picker and the S4 alert, the
// metadata inputs with a changed-field marker, a refused value and "Unsaved changes" (Story 3.4).
async function openEditMode(page: Page) {
  await openDetailsPanel(page, "fail-scan-edit.png");
  await page.getByRole("button", { name: "Edit" }).click();
  // In the panel: the Library's Filters sidebar has a Restricted chip too.
  await page.locator(".details-panel label", { hasText: /^Restricted$/ }).click();
  await expect(page.getByText("No clients are chosen, so this image behaves as internal only.", { exact: false })).toBeVisible();
  const panel = page.locator(".details-panel");
  await panel.getByLabel("Latitude").fill("91");
  await panel.getByLabel("Longitude").fill("10");
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByText("Latitude must be between -90 and 90.", { exact: true })).toBeVisible();
  await panel.getByLabel("Description").fill("A scan.");
  await expect(page.getByText("Unsaved changes (3 fields)")).toBeVisible();
}

// The Unsaved-changes dialog, opened by choosing the Upload tab with a change in edit mode (Story 3.4).
async function openUnsavedDialog(page: Page) {
  await openDetailsPanel(page, "fail-scan-unsaved.png");
  await page.getByRole("button", { name: "Edit" }).click();
  await page.locator(".details-panel").getByLabel("Description").fill("A scan.");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Upload" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
}

// The missing-metadata confirm dialog.
async function openPublishDialog(page: Page) {
  await openDetailsPanel(page, "fail-scan-dialog.png");
  await page.getByRole("button", { name: "Publish this image" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // The dialog fades in; axe measures contrast at the colours of the moment, so wait for the end.
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
}

// Find images with the client Details panel of a paid image (A5) and its licence terms dialog open.
async function openLicenceTerms(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Painting of a mountain farm" }).click();
  await page.getByRole("button", { name: "Read the licence terms" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
}

// The client Details panel of an own image (A3, licensed) and a free one (A1), Story 4.5.
async function openOwnPanel(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Coastline from a plane window" }).click();
  // Exact: own tiles' names hold "Yours to download".
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeVisible();
}

async function openFreePanel(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Moon jellyfish close up" }).click();
  await expect(page.getByText("Downloading accepts the licence terms.")).toBeVisible();
}

async function openClientPanel(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Painting of a mountain farm" }).click();
  await expect(page.getByRole("heading", { name: "About the image" })).toBeVisible();
}

// The Overview with the client Details panel of one of the client's own images (Story 4.8).
async function openOverviewPanel(page: Page) {
  await page.getByRole("list", { name: "Your newest images" }).getByRole("button").first().click();
  await expect(page.locator(".overview .details-panel")).toBeVisible();
}

// At 1000 px a wall's details open inline under the selected full-row tile (Story 4.7).
async function inlineLibraryDetails(page: Page) {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.getByRole("list", { name: "Images" }).getByRole("button").first().click();
  await expect(page.locator(".wall-details").getByRole("heading", { name: "Who can see it" })).toBeVisible();
}

async function inlineClientDetails(page: Page) {
  await page.setViewportSize({ width: 1000, height: 900 });
  await openOwnPanel(page);
  await expect(page.locator(".wall-details").getByRole("link", { name: "Close details" })).toBeVisible();
}

// A fresh client's contact, logged in on `page` (the entry has no `as`), with one paid image published here
// in the cart, so the cart scanned is theirs alone and the seeded rows stay as they are.
async function freshContactWithCart(page: Page) {
  const browser = page.context().browser()!;
  const contact = await createClientWithContact(browser, "Scan");
  await contact.context.close();
  const imageId = await publishPaidImage(browser, "fail-scan-cart.png", `Scan ${crypto.randomUUID()}`);
  await page.goto("/login");
  await fillLogin(page, contact.email, contact.password);
  await expect(page).toHaveURL(/\/overview$/);
  return imageId;
}

// The cart with one line and the summary (Story 5.6).
async function openCart(page: Page) {
  await addToCart(page, await freshContactWithCart(page));
  await page.goto("/cart");
}

// A buyable image's panel once it is in the cart: In cart, the cart summary and Go to checkout.
async function openPanelInCart(page: Page) {
  await addToCart(page, await freshContactWithCart(page));
}

// The checkout of a cart with one line. Nothing is checked out.
async function openCheckout(page: Page) {
  await addToCart(page, await freshContactWithCart(page));
  await page.goto("/checkout");
}

// The full page of a sample image (A5), opened from its Library Details panel (Story 4.3).
async function openImagePage(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Painting of a mountain farm" }).click();
  await page.getByRole("link", { name: "Open full image page" }).click();
  await expect(page).toHaveURL(/\/library\/[0-9a-f-]{36}\?q=mountain\+farm&page=1$/);
}

// The Revoke dialog on the page of a seeded licensed image (A3, Fjordkaffe's), opened and left without
// revoking (Story 5.7), so the seeded licences stay as they are.
async function openRevokeDialog(page: Page) {
  await page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: "Coastline from a plane window" }).click();
  await page.getByRole("link", { name: "Open full image page" }).click();
  // The page, not the Library panel it replaces, holds the menu clicked next.
  await expect(page.getByRole("heading", { level: 1, name: "Coastline from a plane window" })).toBeVisible();
  await page.getByRole("button", { name: "More actions: archive, revoke licences" }).click();
  await page.getByRole("button", { name: "Revoke licences", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Revoke licences?" });
  await expect(dialog).toBeVisible();
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
}

// The confirmation of a checkout of an image published here, so the seeded rows stay as they are.
async function openConfirmation(page: Page) {
  await buyThroughCart(page, await freshContactWithCart(page));
}

async function tickLicenceRow(page: Page) {
  await page.getByRole("checkbox").first().check();
}

// The seeded Fjordkaffe client page, from the Clients sidebar (Story 2.1).
async function openSeededClient(page: Page) {
  await page.getByRole("complementary", { name: "Client list" }).getByRole("link", { name: new RegExp(fixtureClients.fjordkaffe.name) }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
}

async function openEditClient(page: Page) {
  await openSeededClient(page);
  await page.getByRole("main").getByRole("link", { name: "Edit client" }).click();
}

async function openNewContact(page: Page) {
  await openSeededClient(page);
  await page.getByRole("main").getByRole("link", { name: "Add contact" }).click();
}

async function openEditContact(page: Page) {
  await openSeededClient(page);
  await page.getByRole("main").getByRole("link", { name: `Edit ${fixtureUsers.jonas.name}` }).click();
}

// A new client and contact of its own, so the scan covers "Contact added" with its setup link panel
// (Story 2.3); returns the link.
async function addContactWithLink(page: Page): Promise<string> {
  const unique = crypto.randomUUID().slice(0, 8);
  await addClient(page, `Scan ${unique} AS`);
  return addContact(page, `Scan Contact ${unique}`, `scan-${unique}@contacts.example`);
}

// Set password from a fresh, valid setup link, in a browser with no session, as the contact opens it.
async function openSetPassword(page: Page) {
  const link = await addContactWithLink(page);
  await page.context().clearCookies();
  await page.goto(link);
}

// The same page with the too-short password refused inline.
async function setPasswordWithError(page: Page) {
  await openSetPassword(page);
  await page.getByLabel("New password").fill("eleven char");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByLabel("New password")).toHaveAttribute("aria-invalid", "true");
}

type ScanEntry = { name: string; path: string; h1: string; title?: string; as?: FixtureUser; setup?: (page: Page) => Promise<void> };

// Scans the page once it shows the entry's h1 and its tab title. Next.js streams the metadata, so after a
// navigation or a server action's redirect the <title> can arrive after the content; axe's document-title
// rule would then see no title. Every scan waits here, so no page is scanned in that moment.
async function scan(page: Page, entry: ScanEntry) {
  await expect(page.getByRole("heading", { level: 1, name: entry.h1 })).toBeAttached();
  await expect(page).toHaveTitle(entry.title ?? message("app.name"));
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target.join(" ")) }));
}

// Every page goes on this list as it is built (NFR-5a). `as` logs in first; the 403 page is a
// contact on a staff route; an entry with a setup and no `as` logs in a fresh contact itself. `h1` confirms which page was scanned; `title` is the tab title, the app's
// name unless the page sets its own; `setup` brings the page to the state scanned.
const SCAN_LIST: ScanEntry[] = [
  { name: "Login", path: "/login", h1: "Log in" },
  // A used or replaced setup link lands here with the expired message (S8).
  { name: "Login with the expired message", path: "/login?reason=expired", h1: "Log in" },
  { name: "Set password", path: "/clients", h1: "Set your password", as: fixtureUsers.ida, setup: openSetPassword },
  { name: "Set password with an inline error", path: "/clients", h1: "Set your password", as: fixtureUsers.ida, setup: setPasswordWithError },
  { name: "403", path: "/library", h1: "No access", as: fixtureUsers.jonas },
  // The empty Library is checked in src/app/_components/shell/empty-state.test.ts (no axe scan); here the wall holds the sample library and other tests' uploads.
  { name: "Library wall", path: "/library", h1: "Library", as: fixtureUsers.ida },
  // A search and filters that match nothing: the chips, the sidebar filters and "Clear filters" stay.
  { name: "Library with no match", path: "/library?q=no-such-image&status=archived&from=2025-01-01", h1: "Library", as: fixtureUsers.ida },
  // These start on Upload: setup uploads a file first, then opens the Library.
  { name: "Library with the Details panel", path: "/upload", h1: "Library", as: fixtureUsers.ida, setup: (page) => openDetailsPanel(page) },
  { name: "Library Details panel in edit mode", path: "/upload", h1: "Library", as: fixtureUsers.ida, setup: openEditMode },
  { name: "Library publish dialog", path: "/upload", h1: "Library", as: fixtureUsers.ida, setup: openPublishDialog },
  { name: "Library unsaved-changes dialog", path: "/upload", h1: "Library", as: fixtureUsers.ida, setup: openUnsavedDialog },
  // Searched, so the sample image is on the first page among the other tests' uploads.
  { name: "Library inline details at 1000 px", path: "/library?q=jellyfish", h1: "Library", as: fixtureUsers.ida, setup: inlineLibraryDetails },
  { name: "Image page", path: "/library?q=mountain%20farm", h1: "Painting of a mountain farm", title: "Painting of a mountain farm", as: fixtureUsers.ida, setup: openImagePage },
  { name: "Image page revoke dialog", path: "/library?q=coastline", h1: "Coastline from a plane window", title: "Coastline from a plane window", as: fixtureUsers.ida, setup: openRevokeDialog },
  { name: "Upload", path: "/upload", h1: "New batch", as: fixtureUsers.ida },
  { name: "Upload with a file row", path: "/upload", h1: "Batch from", as: fixtureUsers.ida, setup: uploadOneFile },
  { name: "Upload with the Details panel", path: "/upload", h1: "Batch from", as: fixtureUsers.ida, setup: selectUploadedFile },
  { name: "Upload editor with an inline error", path: "/upload", h1: "Batch from", as: fixtureUsers.ida, setup: editorWithError },
  { name: "Upload accordion at 1000 px", path: "/upload", h1: "Batch from", as: fixtureUsers.ida, setup: narrowAccordion },
  { name: "Upload with a duplicate selected", path: "/upload", h1: "Batch from", as: fixtureUsers.ida, setup: selectDuplicateRow },
  { name: "Overview", path: "/overview", h1: "Welcome", as: fixtureUsers.jonas },
  { name: "Overview with the Details panel", path: "/overview", h1: "Welcome", as: fixtureUsers.jonas, setup: openOverviewPanel },
  { name: "My images", path: "/my-images", h1: "My images", as: fixtureUsers.jonas },
  { name: "Find images", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas },
  // A search and filters: the chips on the toolbar and the checked filters in the sidebar.
  { name: "Find images filtered", path: "/find-images?q=crab&own=1&price=paid", h1: "Find images", as: fixtureUsers.jonas },
  { name: "Find images with no match", path: "/find-images?q=no-such-image&from=2025-01-01", h1: "Find images", as: fixtureUsers.jonas },
  { name: "Find images with the Details panel", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas, setup: openClientPanel },
  { name: "Find images with an own image's panel", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas, setup: openOwnPanel },
  { name: "Find images with a free image's panel", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas, setup: openFreePanel },
  { name: "Find images inline details at 1000 px", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas, setup: inlineClientDetails },
  { name: "Find images licence terms dialog", path: "/find-images", h1: "Find images", as: fixtureUsers.jonas, setup: openLicenceTerms },
  { name: "Cart", path: "/cart", h1: "Cart", as: fixtureUsers.jonas },
  { name: "Find images with an image in the cart", path: "/login", h1: "Find images", setup: openPanelInCart },
  { name: "Cart with a line", path: "/login", h1: "Cart", setup: openCart },
  { name: "Checkout", path: "/login", h1: "Check out", setup: openCheckout },
  { name: "Checkout confirmation", path: "/login", h1: "Licences recorded", setup: openConfirmation },
  { name: "Clients", path: "/clients", h1: "Clients", as: fixtureUsers.ida },
  { name: "Client page", path: "/clients", h1: fixtureClients.fjordkaffe.name, as: fixtureUsers.ida, setup: openSeededClient },
  { name: "New client", path: "/clients/new", h1: "Add client", as: fixtureUsers.ida },
  { name: "Edit client", path: "/clients", h1: `Edit ${fixtureClients.fjordkaffe.name}`, as: fixtureUsers.ida, setup: openEditClient },
  { name: "New contact", path: "/clients", h1: `Add contact to ${fixtureClients.fjordkaffe.name}`, as: fixtureUsers.ida, setup: openNewContact },
  { name: "Contact added with its setup link", path: "/clients", h1: "Add contact to Scan", as: fixtureUsers.ida, setup: async (page) => void (await addContactWithLink(page)) },
  { name: "Edit contact", path: "/clients", h1: `Edit ${fixtureUsers.jonas.name}`, as: fixtureUsers.ida, setup: openEditContact },
  { name: "Licences", path: "/licences", h1: "Licences", as: fixtureUsers.ida },
  { name: "Settings", path: "/settings", h1: "Settings", as: fixtureUsers.ida },
  // Paid only and an inverted date range: the switch on, the To field's message and the table.
  { name: "Licences filtered", path: "/licences?from=2099-01-01&to=2000-01-01&paid=1", h1: "Licences", as: fixtureUsers.ida },
  { name: "Licences with no match", path: "/licences?from=2099-01-01", h1: "Licences", as: fixtureUsers.ida },
  // Jonas's client holds the seed's licences, so the table has rows and a terms button on each.
  { name: "Client Licences", path: "/licence-history", h1: "Licences", as: fixtureUsers.jonas },
  // A ticked row enables the ZIP button and hides its reason (Story 5.8).
  { name: "Client Licences with a ticked row", path: "/licence-history", h1: "Licences", as: fixtureUsers.jonas, setup: tickLicenceRow },
  { name: "404", path: "/find-images?image=00000000-0000-7000-8000-000000000000", h1: "Not found", as: fixtureUsers.jonas },
  { name: "Staff 404", path: "/library/00000000-0000-7000-8000-000000000000", h1: "Not found", as: fixtureUsers.ida },
];

for (const entry of SCAN_LIST) {
  test(`${entry.name} has no serious or critical axe violations`, async ({ page }) => {
    // A setup that makes its own client and contact (no `as`) takes longer.
    if (entry.setup && !entry.as) test.slow();
    if (entry.as) await loginAs(page, entry.as);
    await page.goto(entry.path);
    await entry.setup?.(page);
    expect(await scan(page, entry)).toEqual([]);
  });
}

// With reduced motion (UX-DR-51), checked with the publish dialog open: the browser reports the reduced
// preference, the dialog and its buttons have no transition or animation longer than 1 ms (the global
// reduced-motion rule in globals.css), and no animation on the page runs longer than 1 ms.
test("with reduced motion no animation runs longer than 1 ms", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  await openDetailsPanel(page, "fail-scan-motion.png");
  await page.getByRole("button", { name: "Publish this image" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Read at once, without waiting for the fade to end: a running fade would be listed here.
  const durations = await page.evaluate(() =>
    document.getAnimations().map((animation) => Number(animation.effect?.getComputedTiming().activeDuration ?? 0)),
  );
  expect(durations.filter((duration) => !(duration <= 1))).toEqual([]);
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);

  // CSS durations are lists of seconds or milliseconds, e.g. "0.00001s, 0.00001s".
  const longestMs = (value: string) =>
    Math.max(...value.split(",").map((part) => (part.trim().endsWith("ms") ? parseFloat(part) : parseFloat(part) * 1000)));
  for (const element of [dialog, dialog.getByRole("button").first()]) {
    const timing = await element.evaluate((node) => {
      const style = getComputedStyle(node);
      return { transition: style.transitionDuration, animation: style.animationDuration };
    });
    expect(longestMs(timing.transition)).toBeLessThanOrEqual(1);
    expect(longestMs(timing.animation)).toBeLessThanOrEqual(1);
  }
});
