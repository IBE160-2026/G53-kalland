import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { createClientWithContact, loginAs, publishImage, publishPaidImage } from "./helpers.ts";

// The staff Licences filters (Story 5.5). A fresh client buys one image and downloads a free one, both
// published here, so the seeded access rows and licences stay as the other tests expect them.

const TERMS = "I accept the licence terms for this image on behalf of my organisation";

function tableRows(page: Page) {
  return page.getByRole("table").getByRole("row").filter({ has: page.getByRole("cell") });
}

test("staff filter the log by client and Paid only, the filters live in the URL, and Clear filters resets them", async ({ browser, page }) => {
  const contact = await createClientWithContact(browser, "Log");
  const paidTitle = `Log pier ${crypto.randomUUID()}`;
  const freeTitle = `Log fjord ${crypto.randomUUID()}`;
  const paidId = await publishPaidImage(browser, "fail-licence-log-paid.png", paidTitle);
  const freeId = await publishImage(browser, "fail-licence-log-free.png", { title: freeTitle, visibility: "Public", price: "Free" });

  // One licence by checkout, one by a free first download.
  const own = contact.page;
  await own.goto(`/checkout?image=${paidId}`);
  await own.getByLabel(TERMS).check();
  await own.getByRole("button", { name: "Check out" }).click();
  await expect(own).toHaveURL(/\/checkout\/confirmation\?licence=/);
  await own.goto(`/find-images?image=${freeId}`);
  const panel = own.getByRole("region", { name: freeTitle });
  await Promise.all([own.waitForEvent("download"), panel.getByRole("button", { name: "Download" }).click()]);
  await expect(panel.locator(".panel-file")).toHaveText("Your image");
  await contact.context.close();

  await loginAs(page, fixtureUsers.ida);
  await page.goto("/licences");
  const filters = page.getByRole("search", { name: "Filter licences" });
  await expect(filters.getByRole("link", { name: "Clear filters" })).toHaveCount(0);
  await expect(page.getByText(/^Showing 1–\d+ of \d+$/)).toBeVisible();

  // The client filter: both licences, with their source.
  await filters.getByLabel("Client").selectOption({ label: contact.clientName });
  await expect(page).toHaveURL(/\/licences\?client=[0-9a-f-]{36}$/);
  await expect(tableRows(page)).toHaveCount(2);
  const paidCells = tableRows(page).filter({ hasText: paidTitle }).getByRole("cell");
  await expect(paidCells.nth(0)).toHaveText(contact.clientName);
  await expect(paidCells.nth(1)).toHaveText(contact.contactName);
  await expect(paidCells.nth(3)).toHaveText("Standard commercial use");
  await expect(paidCells.nth(4)).toHaveText("90 USD");
  await expect(paidCells.nth(5)).toHaveText("Purchase");
  const freeCells = tableRows(page).filter({ hasText: freeTitle }).getByRole("cell");
  await expect(freeCells.nth(4)).toHaveText("Free");
  await expect(freeCells.nth(5)).toHaveText("Free download");
  await expect(page.getByText("Showing 1–2 of 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);

  // Paid only: just the purchase; the URL keeps both filters and survives a reload.
  await filters.getByLabel("Paid only").check();
  await expect(page).toHaveURL(/\/licences\?client=[0-9a-f-]{36}&paid=1$/);
  await expect(tableRows(page)).toHaveCount(1);
  await expect(tableRows(page)).toContainText(paidTitle);
  await page.reload();
  await expect(tableRows(page)).toHaveCount(1);
  await expect(filters.getByLabel("Paid only")).toBeChecked();
  await expect(filters.getByLabel("Client")).toHaveValue(/^[0-9a-f-]{36}$/);

  // A date range with no licences: the filtered empty state with Clear filters.
  await filters.getByLabel("From").fill("2099-01-01");
  await expect(page).toHaveURL(/&from=2099-01-01&paid=1$/);
  await expect(page.getByText("No licences match these filters.")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);

  // A start after the end: the range is not applied, and To says so.
  await filters.getByLabel("To").fill("2000-01-01");
  await expect(page.getByText("The start date is after the end date, so the date range is not applied. Change one of the dates.")).toBeVisible();
  await expect(tableRows(page)).toHaveCount(1);

  await filters.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/licences$/);
  await expect(filters.getByLabel("Paid only")).not.toBeChecked();
  await expect(filters.getByRole("link", { name: "Clear filters" })).toHaveCount(0);
});

test("bad filter values are dropped and a page past the end shows the last page", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/licences?client=${crypto.randomUUID()}&from=not-a-day&paid=yes&page=99`);
  await expect(page.getByRole("heading", { level: 1, name: "Licences" })).toBeVisible();
  await expect(page.getByRole("search", { name: "Filter licences" }).getByRole("link", { name: "Clear filters" })).toHaveCount(0);
  await expect(tableRows(page).first()).toBeVisible();
  await expect(page.getByText(/^Showing \d+–\d+ of \d+$/)).toBeVisible();
});
