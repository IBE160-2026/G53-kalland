import { expect, test, type Page } from "@playwright/test";
import { fixtureClients, fixtureUsers } from "../../src/db/seed/fixture.ts";
import { createClientWithContact, fillLogin, loginAs } from "./helpers.ts";

// The client Overview (Story 4.8, FR-38a, UX-DR-38): the contact's landing page with New, Your images and
// Licences; selecting an image opens the client Details panel in place, selecting it again closes it.
// Which images count as new is proven with a controlled clock in src/modules/access/overview-access.test.ts:
// here every seeded image was published when the run's database was seeded, so all of them are new.

const CLIENT = fixtureClients.fjordkaffe.name;

function main(page: Page) {
  return page.getByRole("main");
}

function section(page: Page, heading: string) {
  return main(page).getByRole("region", { name: heading });
}

function ownTiles(page: Page) {
  return page.getByRole("list", { name: "Your newest images" }).getByRole("button");
}

function panel(page: Page) {
  return page.locator(".overview .details-panel");
}

async function noHorizontalScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
}

test("Jonas lands on the Overview with New, Your images and Licences, and the links to the other tabs", async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1, name: /^Welcome( back)?, Jonas$/ })).toBeVisible();
  await expect(main(page).getByText(new RegExp(`^${CLIENT}\\.( Your last login was \\d{1,2} \\w+ \\d{4}\\.)?$`))).toBeVisible();
  await expect(main(page).getByRole("link", { name: "My images", exact: true })).toHaveAttribute("href", "/my-images");
  await expect(main(page).getByRole("link", { name: "Find images", exact: true })).toHaveAttribute("href", "/find-images");

  const fresh = section(page, `New for ${CLIENT}`);
  await expect(fresh.getByText(/images? made available to you (since your last login|in the last 30 days)$/)).toBeVisible();
  await expect(fresh.getByRole("list", { name: "New images" }).getByRole("button").first()).toBeVisible();

  const own = section(page, "Your images");
  await expect(own.getByText(new RegExp(`images? ${CLIENT} can download as often as it needs$`))).toBeVisible();
  expect(await ownTiles(page).count()).toBeGreaterThan(0);
  expect(await ownTiles(page).count()).toBeLessThanOrEqual(12);
  await expect(own.getByRole("link", { name: "See all in My images" })).toHaveAttribute("href", "/my-images");

  const licences = section(page, "Licences");
  await expect(licences.getByText(new RegExp(`licences? for ${CLIENT}$`))).toBeVisible();
  const rows = licences.getByRole("listitem");
  expect(await rows.count()).toBeGreaterThan(0);
  expect(await rows.count()).toBeLessThanOrEqual(5);
  // Jonas's licences are all active, so no row is marked as removed.
  await expect(licences.getByText("Removed by the agency")).toHaveCount(0);
  await expect(licences.getByRole("link", { name: "See all licences" })).toHaveAttribute("href", "/licence-history");
});

test("above 1240 px a tile opens the panel beside the sections, and selecting it again closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAs(page, fixtureUsers.jonas);
  const tile = ownTiles(page).first();
  const imageId = (await tile.getAttribute("data-image-id"))!;
  await tile.click();
  await expect(page).toHaveURL(new RegExp(`/overview\\?image=${imageId}$`));
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toBeVisible();
  await expect(page.locator(".overview[data-panel='open']")).toBeVisible();
  const sections = (await page.locator(".overview-sections").boundingBox())!;
  expect((await panel(page).boundingBox())!.x).toBeGreaterThanOrEqual(sections.x + sections.width);
  await expect(page.getByRole("link", { name: "Close details" })).toHaveCount(0);

  await tile.click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(tile).toHaveAttribute("aria-pressed", "false");
});

test("a licence title opens its image's panel and closes it again", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginAs(page, fixtureUsers.jonas);
  const title = section(page, "Licences").getByRole("button").first();
  await title.click();
  await expect(page).toHaveURL(/\/overview\?image=[0-9a-f-]{36}$/);
  await expect(title).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toBeVisible();
  await title.click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(panel(page)).toHaveCount(0);

  // Space works like Enter on the toggle.
  await title.focus();
  await page.keyboard.press(" ");
  await expect(page).toHaveURL(/\/overview\?image=[0-9a-f-]{36}$/);
  await expect(title).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page)).toBeVisible();
  await title.focus();
  await page.keyboard.press(" ");
  await expect(page).toHaveURL(/\/overview$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(title).toHaveAttribute("aria-pressed", "false");
});

test("at 1024 px the panel goes below the page and is scrolled into view; Close details closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await loginAs(page, fixtureUsers.jonas);
  const tile = ownTiles(page).first();
  await tile.click();
  await expect(panel(page)).toBeInViewport();
  const sections = (await page.locator(".overview-sections").boundingBox())!;
  expect((await panel(page).boundingBox())!.y).toBeGreaterThanOrEqual(sections.y + sections.height);

  await tile.click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(panel(page)).toHaveCount(0);

  await tile.click();
  await expect(panel(page)).toBeInViewport();
  await page.getByRole("link", { name: "Close details" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(panel(page)).toHaveCount(0);
});

test("an image the client may not see, or a bad id, is Not found", async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
  for (const image of ["00000000-0000-7000-8000-000000000000", "not-an-id"]) {
    const response = await page.goto(`/overview?image=${image}`);
    expect(response?.status()).toBe(404);
  }
});

test("a new client's contact sees the empty states of Your images and Licences, and every link stays", async ({ browser }) => {
  const contact = await createClientWithContact(browser, "Overview");
  const { page } = contact;
  await expect(page.getByRole("heading", { level: 1, name: `Welcome, ${contact.contactName.split(" ")[0]}` })).toBeVisible();
  await expect(main(page).getByText(`${contact.clientName}.`, { exact: true })).toBeVisible();
  // Public images the seed published count as new for every client, so New is not empty in this run.
  await expect(section(page, "Your images").getByText("You have no images of your own yet.")).toBeVisible();
  await expect(ownTiles(page)).toHaveCount(0);
  await expect(section(page, "Licences").getByText("No licences yet.")).toBeVisible();
  for (const name of ["My images", "Find images", "See all in My images", "See all licences"]) {
    await expect(main(page).getByRole("link", { name, exact: true })).toBeVisible();
  }
  await contact.context.close();
});

test("a returning contact is welcomed back with the date of their last login, in Oslo time", async ({ browser }) => {
  const osloDay = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", day: "numeric", month: "short", year: "numeric" }).format(new Date());
  const before = osloDay();
  const contact = await createClientWithContact(browser, "Overview again");
  const after = osloDay();
  await contact.context.close();

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await fillLogin(page, contact.email, contact.password);
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Welcome back, ${contact.contactName.split(" ")[0]}`);
  // The first login (setting the password) was on one of these days, if the run crossed midnight.
  const sub = await main(page).locator(".overview-sub").textContent();
  expect([before, after].map((day) => `${contact.clientName}. Your last login was ${day}.`)).toContain(sub);
  await context.close();
});

test("at 360 px the Overview, with the panel open too, does not scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, fixtureUsers.jonas);
  await expect(ownTiles(page).first()).toBeVisible();
  await noHorizontalScroll(page);
  await ownTiles(page).first().click();
  await expect(panel(page)).toBeInViewport();
  await noHorizontalScroll(page);
});
