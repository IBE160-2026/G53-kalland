import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { buyThroughCart, chooseOption as choose, createClientWithContact, expectDescribedBy, holdToken, loginAs, publishPaidImage, releaseHold } from "./helpers.ts";
import { message } from "./messages.ts";
import { makePng } from "./png.ts";

// The mock provider's placeholder metadata (src/modules/ai/providers/mock.ts).
const PLACEHOLDER_TITLE = "Placeholder title from the mock AI";
const PLACEHOLDER_ALT = "Placeholder alt text from the mock AI provider.";
const S4_WARNING = "No clients are chosen, so this image behaves as internal only.";

// Uploads one PNG as Ida and opens the Library. A `fail-` name makes the mock fail, so the image keeps
// only its embedded title and lacks description, alt text and keywords. The title is unique per test,
// so the tile can be found among the other tests' uploads.
async function uploadAndOpenLibrary(page: Page, filename: string, title: string) {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: filename, mimeType: "image/png", buffer: makePng({ title }) });
  const row = page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: filename });
  await expect(row.getByText("Failed", { exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" }).click();
  const tile = page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: title });
  await expect(tile).toBeVisible();
  return tile;
}

test("Ida restricts a draft to Fjordkaffe at the paid price, then publishes it after the missing-metadata dialog", async ({ page }) => {
  const title = `Quay ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-quay.png", title);
  await expect(tile).toContainText("Draft");
  await expect(tile).toContainText("Internal only");
  await expect(tile).toContainText("Free");

  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  const panel = page.getByRole("region", { name: title });
  await expect(panel.getByRole("heading", { name: "Who can see it" })).toBeVisible();
  await expect(panel.getByText("fail-quay.png")).toBeVisible();

  await panel.getByRole("button", { name: "Edit" }).click();
  // A failed image's metadata is editable, so Edit puts focus on Title.
  await expect(panel.getByLabel("Title", { exact: true })).toBeFocused();
  await expect(panel.getByText("No changes yet")).toBeVisible();
  await choose(panel, "Restricted");
  await expect(panel.getByText(S4_WARNING)).toBeVisible();
  await panel.getByLabel("Add client").selectOption({ label: "Fjordkaffe AS" });
  await expect(panel.getByRole("button", { name: "Remove Fjordkaffe AS" })).toBeVisible();
  await expect(panel.getByText(S4_WARNING)).toHaveCount(0);
  await choose(panel, "Paid");
  await expect(panel.getByText("90 USD per licence, ex VAT")).toBeVisible();
  await expect(panel.getByText("Unsaved changes (3 fields)")).toBeVisible();

  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(panel.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(panel.getByText("90 USD per licence, ex VAT")).toBeVisible();
  await expect(tile).toContainText("Fjordkaffe AS");
  await expect(tile).toContainText("90 USD");

  const dialog = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Publish this image" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("This image is missing: description, alt text, keywords.");
  await expect(dialog).toContainText("harder to find and less accessible");
  await dialog.getByRole("button", { name: "Go back" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByRole("button", { name: "Publish this image" })).toBeFocused();

  await panel.getByRole("button", { name: "Publish this image" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(panel.getByText("Draft", { exact: true })).toBeVisible();

  await panel.getByRole("button", { name: "Publish this image" }).click();
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Publish this image" })).toHaveCount(0);
  await expect(tile).toContainText("Published");

  // The selection is in the URL, so it survives a reload.
  await page.reload();
  await expect(page.getByRole("region", { name: title }).getByText("Published", { exact: true })).toBeVisible();
});

test("a failed image filled in by hand and published loses its Failed tag; a failed draft keeps it", async ({ page }) => {
  const word = uniqueWord("buoy");
  const tile = await uploadAndOpenLibrary(page, "fail-filled.png", `${word} filled`);
  await expect(tile).toContainText("Failed");

  await tile.click();
  const panel = details(page);
  await expect(panel.getByText("Failed", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Description").fill("A red buoy in a calm harbour");
  await panel.getByLabel("Alt text").fill("Red buoy floating in a harbour");
  await panel.getByLabel("New keyword").fill("buoy");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  // Nothing is missing any more, so Publish goes straight through.
  await panel.getByRole("button", { name: "Publish this image" }).click();
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();
  await expect(panel.getByText("Failed", { exact: true })).toHaveCount(0);

  await uploadImage(page, "fail-unfilled.png", "Failed", `${word} unfilled`);
  await page.goto(`/library?q=${word}`);
  const tiles = page.getByRole("list", { name: "Images" }).getByRole("button");
  const published = tiles.filter({ hasText: `${word} filled` });
  await expect(published).toContainText("Published");
  await expect(published.getByText("Failed", { exact: true })).toHaveCount(0);
  const draft = tiles.filter({ hasText: `${word} unfilled` });
  await expect(draft).toContainText("Draft");
  await expect(draft.getByText("Failed", { exact: true })).toBeVisible();
});

test("Cancel drops the edits and returns to view mode", async ({ page }) => {
  const title = `Pier ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-pier.png", title);
  await tile.click();
  const panel = page.getByRole("region", { name: title });
  await panel.getByRole("button", { name: "Edit" }).click();
  await choose(panel, "Public");
  // The unsaved count is announced: it sits in a polite live region (UX-DR-51, Story 7.1).
  await expect(panel.getByText("Unsaved changes (1 field)")).toHaveAttribute("aria-live", "polite");
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(panel.getByText("Internal only")).toBeVisible();
  await expect(tile).toContainText("Internal only");
});

test("a tile's image has the image's alt text as its alt, not its title (NFR-5a)", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  // Not a `fail-` file: the mock writes its placeholder title and alt text.
  await page.getByLabel("Choose files").setInputFiles({ name: "alt-tile.png", mimeType: "image/png", buffer: makePng() });
  const row = page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: "alt-tile.png" });
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  const src = (await row.locator("img").getAttribute("src")) ?? "";
  const imageId = /\/api\/images\/([0-9a-f-]{36})\/thumbnail/.exec(src)?.[1];
  expect(imageId).toBeTruthy();
  await page.goto(`/library?image=${imageId}`);
  const img = page.locator(`[data-image-id="${imageId}"] img`);
  await expect(img).toHaveAttribute("alt", PLACEHOLDER_ALT);
  await expect(img).not.toHaveAttribute("alt", PLACEHOLDER_TITLE);
});

test("Restricted with no clients saves, and behaves as internal only on the tile and in the panel (S4)", async ({ page }) => {
  const title = `Jetty ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-jetty.png", title);
  // A failed (`fail-`) image has no alt text, so the tile image's alt falls back to the title, never empty (NFR-5a).
  await expect(tile.locator("img")).toHaveAttribute("alt", title);
  await tile.click();
  const panel = page.getByRole("region", { name: title });
  await panel.getByRole("button", { name: "Edit" }).click();
  await choose(panel, "Restricted");
  await expect(panel.getByText(S4_WARNING)).toBeVisible();
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(panel.getByText("Restricted", { exact: true })).toBeVisible();
  await expect(panel.getByText(S4_WARNING)).toBeVisible();
  await expect(tile).toContainText("Internal only");
});

// The Details panel by its class: its accessible name is the image title, which these tests change.
function details(page: Page) {
  return page.locator(".details-panel");
}

// Uploads one PNG as Ida (logged in) and returns its image id, read from the file row's thumbnail, once
// the row shows `state`.
async function uploadImage(page: Page, filename: string, state: string, title?: string, buffer = makePng({ title })): Promise<string> {
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: filename, mimeType: "image/png", buffer });
  const row = page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: filename });
  await expect(row.getByText(state, { exact: true })).toBeVisible();
  const src = (await row.locator("img").getAttribute("src")) ?? "";
  const imageId = /\/api\/images\/([0-9a-f-]{36})\/thumbnail/.exec(src)?.[1];
  if (!imageId) throw new Error(`No image id in the thumbnail URL ${src}.`);
  return imageId;
}

test("Ida corrects a published image's title and alt text in one save, and the client sees the new title", async ({ page, browser }) => {
  const before = `Before ${crypto.randomUUID()}`;
  // The mock succeeds for this file, so the image has keywords (`mock <category>`) to remove.
  const imageId = await publishPaidImage(browser, "edit-published.png", before, makePng({ title: before, make: "Canon" }));
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();

  await panel.getByRole("button", { name: "Edit" }).click();
  const title = panel.getByLabel("Title");
  await expect(title).toBeFocused();
  const original = await title.inputValue();
  const originalAlt = await panel.getByLabel("Alt text").inputValue();
  // Camera data stays read-only: shown as text, never an input.
  const camera = panel.locator("section", { has: page.getByRole("heading", { name: "Camera details" }) });
  await expect(camera).toContainText("Canon");
  await expect(camera.getByRole("textbox")).toHaveCount(0);

  const newTitle = `Corrected ${crypto.randomUUID()}`;
  await title.fill(newTitle);
  await expect(panel.getByLabel("Title Changed")).toBeVisible();
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();
  await panel.getByLabel("Alt text").fill("Boats moored at a quay");
  await expect(panel.getByText("Unsaved changes (2 fields)")).toBeVisible();

  // Typing the old value back removes the marker and the count.
  await title.fill(original);
  await expect(panel.getByText("Changed", { exact: true })).toHaveCount(1);
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();
  await panel.getByLabel("Alt text").fill(originalAlt);
  await expect(panel.getByText("No changes yet")).toBeVisible();
  await expect(panel.getByText("Changed", { exact: true })).toHaveCount(0);

  await title.fill(newTitle);
  await panel.getByLabel("Alt text").fill("Boats moored at a quay");
  // Keywords: remove one chip, add a new one; both count as one field.
  await panel.getByRole("button", { name: "Remove keyword mock place" }).click();
  await panel.getByLabel("New keyword").fill("quay");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await expect(panel.getByRole("button", { name: "Remove keyword quay" })).toBeVisible();
  // A keyword the image already has, in another letter case, adds no chip: the input keeps the text and
  // says why, until it is changed (DW-25).
  const newKeyword = panel.getByLabel("New keyword");
  const duplicate = "The keyword mock emotion is already in the list.";
  await newKeyword.fill("MOCK EMOTION");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await expect(newKeyword).toHaveValue("MOCK EMOTION");
  await expect(newKeyword).toHaveAttribute("aria-invalid", "true");
  await expect(newKeyword).toHaveAccessibleDescription(duplicate);
  await expect(panel.getByRole("button", { name: /^Remove keyword mock emotion$/i })).toHaveCount(1);
  await newKeyword.fill("");
  await expect(panel.getByText(duplicate)).toHaveCount(0);
  await expect(newKeyword).not.toHaveAttribute("aria-invalid");
  await expect(panel.getByText("Unsaved changes (3 fields)")).toBeVisible();
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(panel.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(panel.getByRole("heading", { level: 2, name: newTitle })).toBeVisible();
  await expect(panel.getByText("Boats moored at a quay")).toBeVisible();
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();

  await page.reload();
  await expect(details(page).getByRole("heading", { level: 2, name: newTitle })).toBeVisible();
  await expect(details(page).getByText("Boats moored at a quay")).toBeVisible();
  const keywords = details(page).locator("dt", { hasText: /^Keywords$/ }).locator("xpath=following-sibling::dd[1]");
  await expect(keywords).toContainText("quay");
  await expect(keywords).toContainText("mock emotion");
  await expect(keywords).not.toContainText("mock place");

  const client = await browser.newPage();
  await loginAs(client, fixtureUsers.jonas);
  await client.goto(`/find-images?image=${imageId}`);
  await expect(client.getByRole("heading", { name: newTitle })).toBeVisible();
  await client.close();
});

test("refused values are shown under their fields, all at once, and nothing is saved", async ({ page }) => {
  const title = `Refused ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-refused.png", title);
  await tile.click();
  const panel = details(page);
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Alt text").fill("a".repeat(251));
  await panel.getByLabel("Latitude").fill("91");
  await panel.getByLabel("Longitude").fill("10");
  await choose(panel, "Public");
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByText("Alt text can be at most 250 characters.", { exact: true })).toBeVisible();
  await expect(panel.getByText("Latitude must be between -90 and 90.", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Alt text")).toHaveValue("a".repeat(251));
  await expectDescribedBy(
    panel.getByLabel("Alt text"),
    panel.getByText("Describe the image for someone who cannot see it. At most 250 characters.", { exact: true }),
    panel.getByText("Alt text can be at most 250 characters.", { exact: true }),
  );
  await expect(panel.getByText("Unsaved changes (3 fields)")).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("");

  await page.reload();
  await expect(details(page).getByText("Internal only")).toBeVisible();
  // Sections with nothing to show are left out: no place, and a PNG without camera data.
  await expect(details(page).getByRole("heading", { name: "Place" })).toHaveCount(0);
  await expect(details(page).getByRole("heading", { name: "Camera details" })).toHaveCount(0);
});

test("a save from a stale tab is refused, keeps the edits, and the retry succeeds", async ({ page }) => {
  const title = `Stale ${crypto.randomUUID()}`;
  await uploadAndOpenLibrary(page, "fail-stale.png", title);
  const imageId = await page
    .getByRole("list", { name: "Images" })
    .getByRole("button")
    .filter({ hasText: title })
    .getAttribute("href")
    .then((href) => new URLSearchParams(href?.split("?")[1]).get("image"));
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto(`/library?image=${imageId}`);
    await details(tab).getByRole("button", { name: "Edit" }).click();
  }

  await details(other).getByLabel("Description").fill("Saved first, in the other tab.");
  await choose(details(other), "Public");
  await details(other).getByRole("button", { name: "Save changes" }).click();
  await expect(details(other).getByRole("status")).toHaveText("Changes saved");

  const panel = details(page);
  await panel.getByLabel("Place name").fill("Bergen");
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByText(message("errors.saveFailed"), { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Place name")).toHaveValue("Bergen");
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();
  // Focus returns to the last edited field once the current version has loaded; typing before that
  // would land in Place name.
  await expect(panel.getByLabel("Place name")).toBeFocused();
  await panel.getByLabel("Latitude").fill("60.39");
  await panel.getByLabel("Longitude").fill("5.32");
  await expect(panel.getByText("Unsaved changes (2 fields)")).toBeVisible();

  // The retry sends only the metadata, so the other tab's visibility stays.
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(panel.getByText("Saved first, in the other tab.")).toBeVisible();
  await expect(panel.getByText("Public", { exact: true })).toBeVisible();
  await expect(panel.getByText("60.39, 5.32", { exact: true })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Place" })).toBeVisible();
  await expect(panel.getByText("Staff only. Clients never see the place.")).toBeVisible();
  await expect(panel.getByText("Bergen", { exact: true })).toBeVisible();
  await other.close();
});

test("leaving with changes asks first: Keep editing, Escape, Discard and Save changes", async ({ page }) => {
  const first = `Leave ${crypto.randomUUID()}`;
  const second = `Other ${crypto.randomUUID()}`;
  await loginAs(page, fixtureUsers.ida);
  const firstId = await uploadImage(page, "fail-leave-one.png", "Failed", first);
  await uploadImage(page, "fail-leave-two.png", "Failed", second);
  await page.goto("/library");
  const wall = page.getByRole("list", { name: "Images" });
  const firstTile = wall.getByRole("button").filter({ hasText: first });
  const otherTile = wall.getByRole("button").filter({ hasText: second });
  await firstTile.click();
  const panel = details(page);
  const dialog = page.getByRole("dialog");

  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Description").fill("Edited before leaving.");

  // The image's own (selected) tile does not leave it: no dialog, the edits stay.
  await firstTile.click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByLabel("Description")).toHaveValue("Edited before leaving.");
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();

  // Another tile: Keep editing stays and puts focus back on the last edited field.
  await otherTile.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "You have unsaved changes" })).toBeVisible();
  await expect(dialog).toContainText(`Your edits to ${first} are not saved yet. Save them before you go on, or discard them.`);
  await expect(dialog.locator("strong")).toHaveText(first);
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByLabel("Description")).toBeFocused();
  await expect(panel.getByRole("heading", { level: 2, name: first })).toBeVisible();

  // A main tab: Escape stays too.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Upload" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/library\?/);
  await expect(panel.getByLabel("Description")).toHaveValue("Edited before leaving.");

  // Discard goes on without saving.
  await otherTile.click();
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(panel.getByRole("heading", { level: 2, name: second })).toBeVisible();
  await firstTile.click();
  await expect(panel.getByRole("heading", { level: 2, name: first })).toBeVisible();
  await expect(panel.getByText("Edited before leaving.")).toHaveCount(0);

  // Save changes with a refused value stays in edit mode with the message, and does not leave.
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Alt text").fill("a".repeat(251));
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Upload" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByText("Alt text can be at most 250 characters.", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/library\?/);
  await expect(panel.getByLabel("Alt text")).toHaveValue("a".repeat(251));

  // Save changes saves, then goes on.
  await panel.getByLabel("Alt text").fill("");
  await panel.getByLabel("Description").fill("Saved on the way out.");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Upload" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/upload/);
  await page.goto(`/library?image=${firstId}`);
  await expect(details(page).getByText("Saved on the way out.")).toBeVisible();
});

test("reload or close with changes asks the browser's leave-page question; Cancel drops metadata edits", async ({ page }) => {
  const title = `Unload ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-unload.png", title);
  await tile.click();
  const panel = details(page);
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Title").fill("Not kept");
  await panel.getByLabel("New keyword").fill("quay");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await expect(panel.getByRole("button", { name: "Remove keyword quay" })).toBeVisible();
  await expect(panel.getByText("Unsaved changes (2 fields)")).toBeVisible();

  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const prompt = await asked;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.dismiss();
  expect(page.isClosed()).toBe(false);

  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(panel.getByRole("heading", { level: 2, name: title })).toBeVisible();
  await expect(panel.getByText("quay")).toHaveCount(0);
});

test("a generating image: access is editable, the metadata read-only; a ready one shows how its metadata was made", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  // The mock holds a hold- file in generating until the test releases it. The Upload page stays open
  // while the file generates; a second tab opens the batch, reads the image id from the server-rendered
  // row, and opens it in the Library.
  const token = holdToken();
  const name = `hold-${token}-library-edit.png`;
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name, mimeType: "image/png", buffer: makePng() });
  const fileRow = (tab: Page) => tab.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: name });
  await expect(fileRow(page).getByText("Generating", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  // The Upload page shows Generating once the file is sent; the server stores it (and its thumbnail) a
  // moment later, so the second tab reloads until its server-rendered row is generating too (DW-16).
  const library = await page.context().newPage();
  await expect(async () => {
    await library.goto(page.url());
    await expect(fileRow(library).getByText("Generating", { exact: true })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const src = (await fileRow(library).locator("img").getAttribute("src")) ?? "";
  const imageId = /\/api\/images\/([0-9a-f-]{36})\/thumbnail/.exec(src)?.[1];
  await library.goto(`/library?image=${imageId}`);
  const panel = details(library);
  await expect(panel.getByText("In progress", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Edit" }).click();
  await expect(panel.getByRole("radio", { name: "Internal" })).toBeFocused();
  await expect(panel.getByText("You can check and correct it when the metadata is ready.", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Title", { exact: true })).toHaveAttribute("readonly", "");
  await expect(panel.getByRole("button", { name: "Add keyword" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Cancel" }).click();

  // Once released and ready, the mock's run is shown.
  await releaseHold(page, token);
  await expect(fileRow(page).getByText("Ready", { exact: true })).toBeVisible();
  await library.reload();
  const made = details(library).locator("section", { has: library.getByRole("heading", { name: "How the metadata was made" }) });
  await expect(made).toContainText("Written by");
  await expect(made).toContainText("mock");
  await expect(made).toContainText("v3");
  await library.close();
});

// A word no seed image or other test uses, so a search for it finds only this test's uploads.
function uniqueWord(prefix: string): string {
  return `${prefix}${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

test("Ida searches from the header, narrows with filter chips, removes one, and Clear filters resets everything", async ({ page }) => {
  const word = uniqueWord("kelp");
  await loginAs(page, fixtureUsers.ida);
  // `fail-` files keep their embedded title and end Failed: internal, free drafts.
  await uploadImage(page, "fail-search-one.png", "Failed", `${word} one`);
  await uploadImage(page, "fail-search-two.png", "Failed", `${word} two`);
  await page.goto("/library");

  const search = page.getByRole("searchbox", { name: "Search title, description, keywords and places" });
  await search.fill(word);
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/library\\?q=${word}$`));
  await expect(page.getByText("2 images, newest first")).toBeVisible();
  await expect(search).toHaveValue(word);
  const wall = page.getByRole("list", { name: "Images" });
  await expect(wall.getByRole("button")).toHaveCount(2);
  await expect(wall.getByRole("button").first()).toContainText(`${word} two`);
  const chips = page.getByRole("list", { name: "Active filters" });
  await expect(chips.getByRole("link", { name: `Remove filter: Search: ${word}` })).toBeVisible();

  // Filters apply at once and are ORed within a group.
  const filters = page.getByRole("complementary", { name: "Filters" });
  await filters.getByRole("checkbox", { name: "Draft" }).check();
  await expect(page).toHaveURL(/status=draft/);
  await expect(page).toHaveURL(new RegExp(`q=${word}`));
  await expect(chips.getByRole("link", { name: "Remove filter: Draft" })).toBeVisible();
  await filters.getByRole("checkbox", { name: "Published" }).check();
  await expect(page).toHaveURL(/status=draft&status=published/);
  await expect(page.getByText("2 images, newest first")).toBeVisible();

  // Filters are ANDed: none of them is paid, so nothing matches.
  await filters.getByRole("checkbox", { name: "Paid" }).check();
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
  await expect(filters.getByRole("checkbox", { name: "Paid" })).toBeChecked();
  await filters.getByRole("checkbox", { name: "Paid" }).uncheck();
  await expect(page.getByText("2 images, newest first")).toBeVisible();
  await expect(page).not.toHaveURL(/price=/);

  // The client select and the date range, each with its chip, which stays above the no-match state.
  await filters.getByLabel("Client").selectOption({ label: "Fjordkaffe AS" });
  await expect(page).toHaveURL(/client=[0-9a-f-]{36}/);
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
  await chips.getByRole("link", { name: "Remove filter: Client: Fjordkaffe AS" }).click();
  await expect(page).not.toHaveURL(/client=/);
  await expect(filters.getByLabel("Client")).toHaveValue("");
  await filters.getByLabel("From").fill("2025-01-01");
  await expect(page).toHaveURL(/from=2025-01-01/);
  // Uploads without a date taken never match a date filter.
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
  await chips.getByRole("link", { name: "Remove filter: Taken from 1 Jan 2025" }).click();
  await expect(page.getByText("2 images, newest first")).toBeVisible();

  // Removing a chip clears that filter alone.
  await chips.getByRole("link", { name: "Remove filter: Published" }).click();
  await expect(page).not.toHaveURL(/status=published/);
  await expect(page).toHaveURL(/status=draft/);
  await expect(chips.getByRole("link", { name: "Remove filter: Draft" })).toBeVisible();
  await expect(filters.getByRole("checkbox", { name: "Published" })).not.toBeChecked();

  // A new header search keeps the filters and starts on page 1.
  await search.fill(`${word} one`);
  await search.press("Enter");
  await expect(page).toHaveURL(/status=draft/);
  await expect(page).toHaveURL(new RegExp(`q=${word}\\+one`));
  await expect(page.getByText("1 image, newest first")).toBeVisible();

  // The search chip removes the search alone; the filters stay.
  await filters.getByRole("checkbox", { name: "Ready" }).check();
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
  await chips.getByRole("link", { name: `Remove filter: Search: ${word} one` }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page).toHaveURL(/status=draft&processing=ready/);
  await expect(search).toHaveValue("");

  // Clear filters resets the search and every filter.
  await page.goto(`/library?q=${word}&processing=ready`);
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole("list", { name: "Active filters" })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "Search title, description, keywords and places" })).toHaveValue("");
});

test("a filtered result over two pages keeps the search and filters on page 2 and when an image is selected", async ({ page }) => {
  test.setTimeout(120_000);
  const word = uniqueWord("page");
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  const files = Array.from({ length: 49 }, (_, i) => ({
    name: `fail-page-${i}.png`,
    mimeType: "image/png",
    buffer: makePng({ title: `${word} ${i}` }),
  }));
  await page.getByLabel("Choose files").setInputFiles(files);
  await expect(page.getByRole("list", { name: "Files in this batch" }).getByText("Failed", { exact: true })).toHaveCount(49, { timeout: 90_000 });

  await page.goto(`/library?q=${word}&processing=failed`);
  await expect(page.getByText("49 images, newest first")).toBeVisible();
  await expect(page.getByRole("list", { name: "Images" }).getByRole("button")).toHaveCount(48);
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Page 2" }).click();
  await expect(page).toHaveURL(new RegExp(`q=${word}&processing=failed&page=2$`));
  await expect(page.getByText("49 images, newest first")).toBeVisible();
  const tile = page.getByRole("list", { name: "Images" }).getByRole("button");
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText(word);
  await tile.click();
  await expect(page).toHaveURL(new RegExp(`q=${word}&processing=failed&image=[0-9a-f-]{36}&page=2$`));
  await expect(tile).toHaveAttribute("aria-pressed", "true");

  // A filter change starts on page 1 with no image selected.
  await page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: "Draft" }).check();
  await expect(page).toHaveURL(new RegExp(`q=${word}&status=draft&processing=failed$`));
  await expect(page.getByText("49 images, newest first")).toBeVisible();
});

test("a filter change with unsaved edits asks first, keeps the edits on Keep editing, and leaves on Discard", async ({ page }) => {
  const title = `Guard ${crypto.randomUUID()}`;
  await loginAs(page, fixtureUsers.ida);
  const imageId = await uploadImage(page, "fail-filter-guard.png", "Failed", title);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Description").fill("Kept while filtering.");

  const draft = page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: "Draft" });
  const dialog = page.getByRole("dialog");
  await draft.click();
  await expect(dialog.getByRole("heading", { name: "You have unsaved changes" })).toBeVisible();
  await expect(draft).not.toBeChecked();
  await expect(page).toHaveURL(new RegExp(`/library\\?image=${imageId}$`));
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByLabel("Description")).toHaveValue("Kept while filtering.");

  await draft.click();
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(page).toHaveURL(/\/library\?status=draft$/);
  await expect(draft).toBeChecked();
});

test("Ida archives a published image from the more-actions menu, finds it under Archived, and restores it", async ({ page, browser }) => {
  const word = uniqueWord("dune");
  const imageId = await publishPaidImage(browser, "fail-archive.png", `${word} archive`);
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();

  // No confirmation: Archive is reversible. The panel stays on the image and focus returns to the menu.
  await panel.getByRole("button", { name: "More actions: archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Image archived");
  await expect(panel.getByText("Archived", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "More actions: restore" })).toBeFocused();
  await expect(panel.getByRole("button", { name: "Publish this image" })).toHaveCount(0);

  await page.goto(`/library?q=${word}`);
  await page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: "Archived" }).check();
  await expect(page).toHaveURL(/status=archived/);
  await expect(page.getByText("1 image, newest first")).toBeVisible();
  const tile = page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: `${word} archive` });
  await expect(tile).toContainText("Archived");

  // Restore returns an image that was published to Published.
  await page.goto(`/library?image=${imageId}`);
  await panel.getByRole("button", { name: "More actions: restore" }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Image restored");
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "More actions: archive" })).toBeFocused();

  // The menu belongs to view mode only.
  await panel.getByRole("button", { name: "Edit" }).click();
  await expect(panel.getByRole("button", { name: /^More actions/ })).toHaveCount(0);
});

test("archiving in a stale panel after another tab archived the image shows the conflict and loads the current state", async ({ page, browser }) => {
  const imageId = await publishPaidImage(browser, "fail-archive-conflict.png", `Conflict ${crypto.randomUUID()}`);
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();

  // Another tab archives the same image first.
  const other = await browser.newPage();
  await loginAs(other, fixtureUsers.ida);
  await other.goto(`/library?image=${imageId}`);
  await details(other).getByRole("button", { name: "More actions: archive" }).click();
  await other.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(details(other).getByRole("status")).toHaveText("Image archived");
  await other.close();

  await panel.getByRole("button", { name: "More actions: archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(panel.getByText("Someone changed this at the same time. Reload the page and try again.")).toBeVisible();
  await expect(panel.getByText("Archived", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "More actions: restore" })).toBeVisible();
});

test("Ida discards a draft from the more-actions menu after the danger dialog; Go back and Escape change nothing (Story 3.12)", async ({ page }) => {
  const word = uniqueWord("discard");
  await loginAs(page, fixtureUsers.ida);
  const imageId = await uploadImage(page, "fail-discard.png", "Failed", `${word} draft`);
  await page.goto(`/library?q=${word}&image=${imageId}`);
  const panel = details(page);
  const more = panel.getByRole("button", { name: "More actions: archive, discard draft" });
  const dialog = page.getByRole("dialog");

  // Go back and Escape close the dialog, keep the image and return focus to the menu.
  await more.click();
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Discard this draft?" })).toBeVisible();
  await expect(dialog).toContainText(`${word} draft and its file are deleted permanently.`);
  await dialog.getByRole("button", { name: "Go back" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();

  // Confirmed: the Library comes back with no image selected, and the image is gone.
  await more.click();
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  await dialog.getByRole("button", { name: "Discard draft" }).click();
  await expect(page).toHaveURL(new RegExp(`/library\\?q=${word}$`));
  await expect(panel).toHaveCount(0);
  await expect(page.getByText("No images match your search and filters.")).toBeVisible();
});

test("discarding in a stale panel after another tab published the draft shows the conflict and loads the current state", async ({ page, browser }) => {
  const word = uniqueWord("stale");
  await loginAs(page, fixtureUsers.ida);
  const imageId = await uploadImage(page, "fail-discard-stale.png", "Failed", `${word} draft`);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await expect(panel.getByText("Draft", { exact: true })).toBeVisible();

  // Another tab publishes the same draft first.
  const other = await browser.newPage();
  await loginAs(other, fixtureUsers.ida);
  await other.goto(`/library?image=${imageId}`);
  await details(other).getByRole("button", { name: "Publish this image" }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(details(other).getByText("Published", { exact: true })).toBeVisible();
  await other.close();

  await panel.getByRole("button", { name: "More actions: archive, discard draft" }).click();
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Discard draft" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByText("Someone changed this at the same time. Reload the page and try again.")).toBeVisible();
  await expect(panel.getByText("Published", { exact: true })).toBeVisible();
  const more = panel.getByRole("button", { name: /^More actions/ });
  await expect(more).toHaveAccessibleName("More actions: archive");
});

test("a published image's more-actions menu has no Discard draft; a draft discarded from its full page goes back to the Library", async ({ page, browser }) => {
  const word = uniqueWord("keep");
  const publishedId = await publishPaidImage(browser, "fail-keep.png", `${word} published`);
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${publishedId}`);
  await details(page).getByRole("button", { name: "More actions: archive" }).click();
  await expect(page.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Discard draft" })).toHaveCount(0);

  const draftId = await uploadImage(page, "fail-discard-page.png", "Failed", `${word} draft`);
  await page.goto(`/library/${draftId}?q=${word}`);
  await details(page).getByRole("button", { name: "More actions: archive, discard draft" }).click();
  await page.getByRole("button", { name: "Discard draft", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard draft" }).click();
  await expect(page).toHaveURL(new RegExp(`/library\\?q=${word}$`));
  await expect(page.getByText("1 image, newest first")).toBeVisible();
  await expect(page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: `${word} draft` })).toHaveCount(0);
});

test("on a licensed image, edit mode says that changing price or visibility does not affect the licences sold", async ({ page, browser }) => {
  const title = `Licensed ${crypto.randomUUID()}`;
  const imageId = await publishPaidImage(browser, "fail-licensed.png", title);
  const contact = await createClientWithContact(browser, "Licensed");
  await buyThroughCart(contact.page, imageId);
  await contact.context.close();

  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  await panel.getByRole("button", { name: "Edit" }).click();
  const priceLine = panel.getByText("Changing the price does not affect the 1 licence already sold.");
  const visibilityLine = panel.getByText("Changing who can see it does not affect the 1 licence already sold; those clients keep the image.");
  await expect(priceLine).toHaveCount(0);
  await expect(visibilityLine).toHaveCount(0);
  await choose(panel, "Free");
  await expect(priceLine).toBeVisible();
  await expect(visibilityLine).toHaveCount(0);
  await choose(panel, "Internal");
  await expect(visibilityLine).toBeVisible();
  await choose(panel, "Paid");
  await expect(priceLine).toHaveCount(0);
  await panel.getByRole("button", { name: "Cancel" }).click();
});

test("Ida opens an image's full page from the panel, edits it there, leaves with changes, and archives and restores it", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  // The mock succeeds for this file, so the page shows how the metadata was made; the camera make gives
  // the Camera details section.
  const imageId = await uploadImage(page, "full-page.png", "Ready", undefined, makePng({ make: "Canon" }));
  // Opened from a filtered Library page: the image page keeps the filter and page for Back.
  await page.goto(`/library?status=draft&image=${imageId}&page=1`);
  const panel = details(page);
  const dialog = page.getByRole("dialog");
  const open = panel.getByRole("link", { name: "Open full image page" });

  // The link is in edit mode too; with unsaved changes it asks first, and Discard goes on.
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Description").fill("Edited in the panel.");
  await open.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(page).toHaveURL(new RegExp(`/library/${imageId}\\?status=draft&page=1$`));

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Placeholder title from the mock AI");
  const image = panel.locator(".panel-loupe img");
  await expect(image).toHaveAttribute("src", `/api/images/${imageId}/preview`);
  await expect(image).toHaveAttribute("alt", "Placeholder alt text from the mock AI provider.");
  for (const section of ["Who can see it", "Metadata", "Camera details", "How the metadata was made"]) {
    await expect(panel.getByRole("heading", { level: 3, name: section, exact: true })).toBeVisible();
  }
  await expect(panel.getByText("Edited in the panel.")).toHaveCount(0);
  // No link to the page it is on, and no context sidebar.
  await expect(page.getByRole("link", { name: "Open full image page" })).toHaveCount(0);
  await expect(page.locator(".sidebar-toggle")).toHaveCount(0);

  // Edit and save on the page; the address survives a reload.
  const title = `Full page ${crypto.randomUUID()}`;
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Title").fill(title);
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(heading).toHaveText(title);
  await page.reload();
  await expect(heading).toHaveText(title);
  await expect(page).toHaveTitle(title);

  // A blank title reads "Untitled image", on the page and in the Unsaved-changes dialog.
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Title").fill("");
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await expect(heading).toHaveText("Untitled image");

  // Leaving with a change asks first; Discard goes back to the filtered Library with the image selected.
  await panel.getByRole("button", { name: "Edit" }).click();
  await panel.getByLabel("Description").fill("Edited on the page.");
  await page.getByRole("link", { name: "Back to Library" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("strong")).toHaveText("Untitled image");
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(page).toHaveURL(new RegExp(`/library\\?status=draft&image=${imageId}&page=1$`));
  await expect(panel.getByRole("heading", { level: 2, name: "Untitled image" })).toBeVisible();

  // A direct address backs to the plain Library. Archive and Restore from the more-actions menu; the
  // page shows the new status.
  await page.goto(`/library/${imageId}`);
  await expect(page.getByRole("link", { name: "Back to Library" })).toHaveAttribute("href", "/library");
  await expect(panel.getByText("Edited on the page.")).toHaveCount(0);
  await panel.getByRole("button", { name: "More actions: archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Image archived");
  await expect(panel.getByText("Archived", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "More actions: restore" }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Image restored");
  // Never published, so it is a draft again.
  await expect(panel.getByText("Draft", { exact: true })).toBeVisible();
});

test("Ida edits a title and downloads a staff copy from the panel and the image page, carrying the new title and the original name", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  const imageId = await uploadImage(page, "staff-copy.png", "Ready");
  await page.goto(`/library?image=${imageId}`);
  const panel = details(page);
  const staffCopy = panel.getByRole("link", { name: "Staff copy" });
  await expect(staffCopy).toBeVisible();

  // Edit mode has no Staff copy.
  const title = `Staff copy ${crypto.randomUUID()}`;
  await panel.getByRole("button", { name: "Edit" }).click();
  await expect(staffCopy).toHaveCount(0);
  await panel.getByLabel("Title").fill(title);
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");

  // The file's XMP is plain text in the PNG, so the new title can be found in its bytes.
  async function download(): Promise<void> {
    const [file] = await Promise.all([page.waitForEvent("download"), staffCopy.click()]);
    expect(file.suggestedFilename()).toBe("staff-copy.png");
    const bytes = await readFile(await file.path());
    expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(bytes.toString("utf8")).toContain(title);
  }
  await download();
  // A download link never asks about leaving, and the panel stays.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel.getByRole("heading", { level: 2, name: title })).toBeVisible();

  await page.goto(`/library/${imageId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await download();
});

test("an image page with a malformed or unknown id is Not found", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  for (const id of ["abc", crypto.randomUUID()]) {
    const response = await page.goto(`/library/${id}`);
    expect(response?.status(), id).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
  }
});
