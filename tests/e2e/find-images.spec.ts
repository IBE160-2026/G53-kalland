import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { loginAs } from "./helpers.ts";

// Titles from the mock AI fixtures of the seed images A1–A5, seen from Fjordkaffe.
const A1 = "Moon jellyfish close up";
const A2 = "Low tide in a quiet bay";
const A3 = "Coastline from a plane window";
const A4 = "Venison dinner with red wine";
const A5 = "Painting of a mountain farm";

function tile(page: Page, title: string) {
  return page.getByRole("list", { name: "Images" }).getByRole("button").filter({ has: page.getByText(title, { exact: true }) });
}

test.beforeEach(async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Find images" }).click();
  await expect(page).toHaveURL(/\/find-images$/);
});

test("tiles show the price, Free, or the tick and Yours to download for an own image", async ({ page }) => {
  await expect(page.getByText(/^\d+ images, newest first$/)).toBeVisible();
  await expect(tile(page, A1)).toContainText("Free");
  await expect(tile(page, A2)).toContainText("90 USD");
  await expect(tile(page, A5)).toContainText("90 USD");
  await expect(tile(page, A4)).toContainText("Yours to download");
  await expect(tile(page, A4).locator(".own-tick")).toBeVisible();
  await expect(tile(page, A1).locator(".own-tick")).toHaveCount(0);
});

test("a paid image's panel shows the sections and the licence option, whose terms open in a dialog", async ({ page }) => {
  await tile(page, A5).click();
  await expect(page).toHaveURL(/\?image=[0-9a-f-]+&page=1$/);
  await expect(tile(page, A5)).toHaveAttribute("aria-pressed", "true");
  const panel = page.getByRole("region", { name: A5 });
  await expect(panel.getByRole("heading", { level: 2, name: A5 })).toBeVisible();
  await expect(panel.getByRole("img")).toHaveAttribute("src", /\/preview$/);

  await expect(panel.getByRole("heading", { name: "About the image" })).toBeVisible();
  for (const label of ["Description", "Alt text", "Keywords"]) await expect(panel.getByRole("term").filter({ hasText: label })).toBeVisible();
  // The seed files carry no date taken or camera data, so those fields are left out.
  await expect(panel.getByRole("term").filter({ hasText: "Date taken" })).toHaveCount(0);
  await expect(panel.getByRole("term").filter({ hasText: "Camera" })).toHaveCount(0);
  await expect(panel.getByRole("heading", { name: "Technical details" })).toBeVisible();
  await expect(panel.getByRole("definition").filter({ hasText: / × \d+ px, (landscape|portrait|square)$/ })).toBeVisible();

  const licence = panel.getByRole("region", { name: "Licence" });
  await expect(licence).toContainText("Standard commercial use — 90 USD");
  const readTerms = licence.getByRole("button", { name: "Read the licence terms" });
  await readTerms.click();
  const dialog = page.getByRole("dialog", { name: "Licence terms: Standard commercial use" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("The client may use the image in its own marketing");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(readTerms).toBeFocused();
});

// Story 4.5 (UX-DR-34): an own image shows "Your image" with the tick, its licence card and Download, and
// never the licence to buy; a licensed one names the date, one made for the client (A4) says so.
test("an own image's panel shows Your image, the tick, the licence card and a working Download, never Add to cart", async ({ page }) => {
  for (const [title, line] of [
    [A3, /^Licensed to you on \d{1,2} \w+ \d{4}\. Download it as often as you need\.$/],
    [A4, /^Made for you\. Download it as often as you need\.$/],
  ] as const) {
    await tile(page, title).click();
    const panel = page.getByRole("region", { name: title });
    await expect(panel.locator(".panel-file")).toHaveText("Your image");
    await expect(panel.locator(".panel-loupe .own-tick")).toBeVisible();
    const licence = panel.getByRole("region", { name: "Licence" });
    await expect(licence.locator(".licence-scope")).toHaveText(line);
    await expect(licence.getByRole("button", { name: "Read the licence terms" })).toHaveCount(title === A3 ? 1 : 0);
    await expect(panel.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
    const download = panel.getByRole("button", { name: "Download" });
    await expect(download).not.toHaveAttribute("aria-disabled", "true");
    if (title === A4) {
      // A4 holds no licence yet: its first download records one (Story 5.3), so the panel shows the terms
      // note, and this test does not download it, which would change the seeded row. free-download.spec.ts
      // downloads such an image.
      await expect(panel.getByText("Downloading accepts the licence terms.")).toBeVisible();
      continue;
    }
    // Download saves the client copy (Story 5.2) under the original file name.
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    expect(file.suggestedFilename()).toMatch(/\.jpg$/);
    await expect(panel.getByRole("alert")).toHaveCount(0);
    await expect(panel.getByText("Downloading accepts the licence terms.")).toHaveCount(0);
  }
});

test("a failed download shows a plain error in the panel and saves no file (Story 5.2)", async ({ page }) => {
  await page.route("**/api/images/*/client-copy", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "errors.unexpected" }) }),
  );
  let downloads = 0;
  page.on("download", () => {
    downloads += 1;
  });
  await tile(page, A4).click();
  const panel = page.getByRole("region", { name: A4 });
  await panel.getByRole("button", { name: "Download" }).click();
  await expect(panel.getByRole("alert")).toHaveText("The download did not work. Try again, and contact the agency if it keeps happening.");
  expect(downloads).toBe(0);
});

test("a download of an image no longer available shows the not-found message and saves no file (Story 5.2)", async ({ page }) => {
  await page.route("**/api/images/*/client-copy", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "errors.notFound" }) }),
  );
  let downloads = 0;
  page.on("download", () => {
    downloads += 1;
  });
  await tile(page, A4).click();
  const panel = page.getByRole("region", { name: A4 });
  await panel.getByRole("button", { name: "Download" }).click();
  await expect(panel.getByRole("alert")).toHaveText(
    "This image is no longer available to download. Reload the page to see what you can download.",
  );
  expect(downloads).toBe(0);
});

test("a download refused as busy shows the busy message and saves no file (AD-19, security review S1)", async ({ page }) => {
  await page.route("**/api/images/*/client-copy", (route) =>
    route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "errors.downloadBusy" }) }),
  );
  let downloads = 0;
  page.on("download", () => {
    downloads += 1;
  });
  await tile(page, A4).click();
  const panel = page.getByRole("region", { name: A4 });
  await panel.getByRole("button", { name: "Download" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Another download or checkout for your organisation is in progress. Try again in a moment.");
  expect(downloads).toBe(0);
});

test("a free image's panel shows Free, no tick, and the terms note whose link opens the terms", async ({ page }) => {
  await expect(tile(page, A1)).toContainText("Free");
  await tile(page, A1).click();
  const panel = page.getByRole("region", { name: A1 });
  await expect(panel.locator(".panel-file")).toHaveText("Free to download");
  await expect(panel.locator(".own-tick")).toHaveCount(0);
  const licence = panel.getByRole("region", { name: "Licence" });
  await expect(licence.locator(".price")).toHaveText("Free");
  await expect(licence.getByText("Free for you. The first download records a free licence.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Download" })).not.toHaveAttribute("aria-disabled", "true");
  await expect(panel.getByText("Downloading accepts the licence terms.")).toBeVisible();
  // The terms link lives in the download note only, never also in the licence card.
  await expect(panel.getByRole("button", { name: "Read the licence terms" })).toHaveCount(0);
  const readTerms = panel.getByRole("button", { name: "Read the terms" });
  await readTerms.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /^Licence terms: / })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(readTerms).toBeFocused();
});

test("every image has an alt attribute: alt text, else title, never empty", async ({ page }) => {
  const alts = await page.getByRole("list", { name: "Images" }).locator("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("alt") ?? ""));
  expect(alts.length).toBeGreaterThan(0);
  expect(alts.filter((alt) => !alt.trim())).toEqual([]);
  // A5 has alt text, so its tile and panel use it rather than the title.
  const tileAlt = await tile(page, A5).locator("img").getAttribute("alt");
  expect(tileAlt?.trim()).toBeTruthy();
  expect(tileAlt).not.toBe(A5);
  await tile(page, A5).click();
  const panelAlt = await page.getByRole("region", { name: A5 }).locator(".panel-loupe img").getAttribute("alt");
  expect(panelAlt?.trim()).toBeTruthy();
  expect(panelAlt).not.toBe(A5);
});

test("an image the client may not see, or no image at all, gives the Not found page", async ({ page }) => {
  const response = await page.goto(`/find-images?image=${crypto.randomUUID()}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
  await expect(page.getByText("We could not find what you asked for.")).toBeVisible();
  expect((await page.goto("/find-images?image=not-a-uuid"))?.status()).toBe(404);
});

// Search and filters (Story 4.4, FR-29). Other tests upload and publish images meanwhile, so these use
// words and filters the sample library answers the same way whatever else is there.
test.describe("search and filters", () => {
  const chips = (page: Page) => page.getByRole("list", { name: "Active filters" });
  const filters = (page: Page) => page.getByRole("complementary", { name: "Filters" });
  const noMatch = (page: Page) => page.getByText("No images match your search and filters.");

  test("filters apply at once, each shows as a chip, and removing one keeps the others", async ({ page }) => {
    const search = page.getByRole("searchbox", { name: "Search images" });
    await search.fill("jellyfish");
    await search.press("Enter");
    await expect(page).toHaveURL(/\/find-images\?q=jellyfish$/);
    await expect(tile(page, A1)).toBeVisible();

    // The header search is a full page load, and a click before React has hydrated the filters changes only the
    // native checkbox. Each try starts unchecked and checks once, so a lost click is retried and a working one kept.
    const free = filters(page).getByRole("checkbox", { name: "Free" });
    await expect(async () => {
      await free.setChecked(false);
      await free.setChecked(true);
      await expect(page).toHaveURL(/\/find-images\?q=jellyfish&price=free$/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(chips(page).getByRole("link", { name: "Remove filter: Free" })).toBeVisible();
    await expect(tile(page, A1)).toBeVisible();

    // The seed images have no date taken, so a date filter matches none of them.
    await filters(page).getByLabel("From").fill("2025-01-01");
    await expect(page).toHaveURL(/\/find-images\?q=jellyfish&price=free&from=2025-01-01$/);
    await expect(noMatch(page)).toBeVisible();
    await expect(filters(page).getByRole("checkbox", { name: "Free" })).toBeChecked();

    // A new header search on Find images keeps the filters.
    await search.fill("moon jellyfish");
    await search.press("Enter");
    await expect(page).toHaveURL(/\/find-images\?q=moon\+jellyfish&price=free&from=2025-01-01$/);
    await expect(chips(page).getByRole("link", { name: "Remove filter: Search: moon jellyfish" })).toBeVisible();
    await expect(noMatch(page)).toBeVisible();

    // Removing the date chip clears that filter alone.
    await chips(page).getByRole("link", { name: "Remove filter: Taken from 1 Jan 2025" }).click();
    await expect(page).toHaveURL(/\/find-images\?q=moon\+jellyfish&price=free$/);
    await expect(tile(page, A1)).toBeVisible();

    // The search chip removes the search alone.
    await chips(page).getByRole("link", { name: "Remove filter: Search: moon jellyfish" }).click();
    await expect(page).toHaveURL(/\/find-images\?price=free$/);
    await expect(search).toHaveValue("");
    await expect(tile(page, A2)).toHaveCount(0);
  });

  test("a search and filters that match nothing offer Clear filters, which leads to the plain page", async ({ page }) => {
    await page.goto("/find-images?q=jellyfish&price=paid&to=2020-12-31");
    await expect(noMatch(page)).toBeVisible();
    await expect(chips(page).getByRole("link")).toHaveText(["Search: jellyfish", "Paid", "Taken until 31 Dec 2020"]);
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/find-images$/);
    await expect(chips(page)).toHaveCount(0);
    await expect(page.getByText(/^\d+ images, newest first$/)).toBeVisible();
  });

  test("bad params are ignored, never an error", async ({ page }) => {
    const response = await page.goto("/find-images?price=bogus&from=2025-99-99&to=0000-01-01&own=yes&page=x&q=");
    expect(response?.status()).toBe(200);
    await expect(page.getByText(/^\d+ images, newest first$/)).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
  });
});
