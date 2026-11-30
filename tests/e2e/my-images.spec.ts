import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { loginAs } from "./helpers.ts";

// My images and "Only my images" (Story 4.4, FR-28, UX-DR-39). Runs in the "seeded library" project, before
// any test licenses or publishes images, so Fjordkaffe owns exactly its nine seeded rows.

// Titles from the mock AI fixtures of Fjordkaffe's own seed images: A3, A6, A8, A10 and A12 (paid and
// licensed), A4 (free, restricted to Fjordkaffe) and the three location files (free, licensed as free
// downloads, Story 5.2).
const OWN_PAID = ["Coastline from a plane window", "Birch-lined path in the thaw", "King crab at the glass", "Seal swimming past the window", "Starfish and sea anemone"];
const OWN_FREE = ["Venison dinner with red wine", "Tromsø harbour reflections", "Tabby cat at the window", "Moon jellyfish in blue light"];
const OWN = [...OWN_PAID, ...OWN_FREE];

function wall(page: Page) {
  return page.getByRole("list", { name: "Images" });
}

async function tileTitles(page: Page): Promise<string[]> {
  return (await wall(page).locator(".wall-tile-title").allTextContents()).toSorted();
}

function filters(page: Page) {
  return page.getByRole("complementary", { name: "Filters" });
}

test.beforeEach(async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
});

test("My images lists exactly the client's own images, each with the tick and Yours to download", async ({ page }) => {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My images" }).click();
  await expect(page).toHaveURL(/\/my-images$/);
  await expect(page.getByRole("link", { name: "My images" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: "My images" })).toBeAttached();
  await expect(page.getByText("9 images, newest first")).toBeVisible();
  expect(await tileTitles(page)).toEqual(OWN.toSorted());
  const tiles = wall(page).getByRole("button");
  for (let i = 0; i < OWN.length; i += 1) {
    await expect(tiles.nth(i)).toContainText("Yours to download");
    await expect(tiles.nth(i).locator(".own-tick")).toBeVisible();
  }

  // The sidebar has Price and Date taken, no "Only my images", and notes the own-image count.
  await expect(filters(page).getByText("9 images are yours to download.")).toBeVisible();
  await expect(filters(page).getByRole("checkbox", { name: "Paid" })).toBeVisible();
  await expect(filters(page).getByLabel("From")).toBeVisible();
  await expect(filters(page).getByRole("checkbox", { name: "Only my images" })).toHaveCount(0);
});

test("Only my images on Find images gives the same set as My images, and its chip removes it", async ({ page }) => {
  await page.goto("/find-images");
  await expect(filters(page).getByText("9 images are yours to download.")).toBeVisible();
  await filters(page).getByRole("checkbox", { name: "Only my images" }).check();
  await expect(page).toHaveURL(/\/find-images\?own=1$/);
  await expect(page.getByText("9 images, newest first")).toBeVisible();
  expect(await tileTitles(page)).toEqual(OWN.toSorted());

  const chips = page.getByRole("list", { name: "Active filters" });
  await chips.getByRole("link", { name: "Remove filter: Only my images" }).click();
  await expect(page).toHaveURL(/\/find-images$/);
  await expect(filters(page).getByRole("checkbox", { name: "Only my images" })).not.toBeChecked();
  await expect(chips).toHaveCount(0);
});

test("Price on My images filters by tier: own paid images are Paid", async ({ page }) => {
  await page.goto("/my-images");
  await filters(page).getByRole("checkbox", { name: "Paid" }).check();
  await expect(page).toHaveURL(/\/my-images\?price=paid$/);
  await expect(page.getByText("5 images, newest first")).toBeVisible();
  expect(await tileTitles(page)).toEqual(OWN_PAID.toSorted());

  await filters(page).getByRole("checkbox", { name: "Paid" }).uncheck();
  await filters(page).getByRole("checkbox", { name: "Free" }).check();
  await expect(page).toHaveURL(/\/my-images\?price=free$/);
  await expect(page.getByText("4 images, newest first")).toBeVisible();
  expect(await tileTitles(page)).toEqual(OWN_FREE.toSorted());

  // Selecting keeps the filter.
  const first = (await wall(page).locator(".wall-tile-title").first().textContent()) ?? "";
  await wall(page).getByRole("button").first().click();
  await expect(page).toHaveURL(/\/my-images\?price=free&image=[0-9a-f-]{36}&page=1$/);
  await expect(page.getByRole("region", { name: first })).toBeVisible();
});

test("a visible image that is not own gives Not found on My images", async ({ page }) => {
  await page.goto("/find-images?q=jellyfish");
  const href = await wall(page).getByRole("button").filter({ hasText: "Moon jellyfish close up" }).getAttribute("href");
  const imageId = new URL(href ?? "", "http://x").searchParams.get("image");
  expect((await page.goto(`/find-images?image=${imageId}`))?.status()).toBe(200);
  expect((await page.goto(`/my-images?image=${imageId}`))?.status()).toBe(404);
});

test("Emil's My images holds Nordlys's own image only", async ({ browser }) => {
  const page = await browser.newPage();
  await loginAs(page, fixtureUsers.emil);
  await page.goto("/my-images");
  await expect(page.getByText("1 image, newest first")).toBeVisible();
  expect(await tileTitles(page)).toEqual(["Snowy path on a grey day"]);
  await expect(filters(page).getByText("1 image is yours to download.")).toBeVisible();
  await page.close();
});
