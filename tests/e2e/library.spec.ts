import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { chooseOption as choose, loginAs, publishPaidImage } from "./helpers.ts";
import { makePng } from "./png.ts";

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
  const tile = page.getByRole("list", { name: "Images" }).getByRole("link").filter({ hasText: title });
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
  await expect(tile).toHaveAttribute("aria-current", "true");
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

test("Cancel drops the edits and returns to view mode", async ({ page }) => {
  const title = `Pier ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-pier.png", title);
  await tile.click();
  const panel = page.getByRole("region", { name: title });
  await panel.getByRole("button", { name: "Edit" }).click();
  await choose(panel, "Public");
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(panel.getByText("Internal only")).toBeVisible();
  await expect(tile).toContainText("Internal only");
});

test("Restricted with no clients saves, and behaves as internal only on the tile and in the panel (S4)", async ({ page }) => {
  const title = `Jetty ${crypto.randomUUID()}`;
  const tile = await uploadAndOpenLibrary(page, "fail-jetty.png", title);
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
async function uploadImage(page: Page, filename: string, state: string, title?: string): Promise<string> {
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: filename, mimeType: "image/png", buffer: makePng({ title }) });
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
    .getByRole("link")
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
  await expect(panel.getByText("Your change was not saved. Try again.", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Place name")).toHaveValue("Bergen");
  await expect(panel.getByText("Unsaved changes (1 field)")).toBeVisible();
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
  const firstTile = wall.getByRole("link").filter({ hasText: first });
  const otherTile = wall.getByRole("link").filter({ hasText: second });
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
  // The mock waits a few seconds longer for a file name containing "slow". The Upload page stays open
  // while the file generates; a second tab opens the batch, reads the image id from the server-rendered
  // row, and opens it in the Library.
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: "slow-library-edit.png", mimeType: "image/png", buffer: makePng() });
  const fileRow = (tab: Page) =>
    tab.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: "slow-library-edit.png" });
  await expect(fileRow(page).getByText("Generating", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const library = await page.context().newPage();
  await library.goto(page.url());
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

  // Once ready, the mock's run is shown.
  await expect(fileRow(page).getByText("Ready", { exact: true })).toBeVisible({ timeout: 15_000 });
  await library.reload();
  const made = details(library).locator("section", { has: library.getByRole("heading", { name: "How the metadata was made" }) });
  await expect(made).toContainText("Written by");
  await expect(made).toContainText("mock");
  await expect(made).toContainText("v3");
  await library.close();
});
