import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { addContact, createClientWithContact, loginAs, publishImage } from "./helpers.ts";

// The client's Licences tab (Story 5.4). A fresh client takes a free image published here, so the seeded
// access rows and the seeded client's licences stay as the other tests expect them.

// The cells of the row for `title`: Image, Licence, Price, Date, Contact, Terms.
function rowFor(page: Page, title: string) {
  return page.getByRole("table").getByRole("row").filter({ hasText: title });
}

test("contacts of one client see its licences, with the terms accepted, and a row outlives the image's archiving", async ({ browser, page }) => {
  const contact = await createClientWithContact(browser, "History");
  const own = contact.page;

  // A fresh client: the tab is current and the empty state links to Find images.
  await own.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Licences" }).click();
  await expect(own).toHaveURL(/\/licence-history$/);
  await expect(own.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Licences" })).toHaveAttribute("aria-current", "page");
  await expect(own.getByRole("heading", { level: 1, name: "Licences" })).toBeVisible();
  const main = own.getByRole("main");
  await expect(main.getByText("No licences yet. You get one when you download a free image or check out.")).toBeVisible();
  await expect(main.getByRole("link", { name: "Find images" })).toHaveAttribute("href", "/find-images");
  await expect(main.getByRole("table")).toHaveCount(0);

  // A free first download records a free licence.
  const title = `History fjord ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-licence-history.png", { title, visibility: "Public", price: "Free" });
  await own.goto(`/find-images?image=${imageId}`);
  const panel = own.getByRole("region", { name: title });
  await Promise.all([own.waitForEvent("download"), panel.getByRole("button", { name: "Download" }).click()]);
  await expect(panel.locator(".panel-file")).toHaveText("Your image");

  await own.goto("/licence-history");
  const row = rowFor(own, title);
  await expect(row).toHaveCount(1);
  const cells = row.getByRole("cell");
  await expect(cells.nth(0).getByRole("link", { name: title })).toHaveAttribute("href", `/find-images?image=${imageId}`);
  await expect(cells.nth(1)).toHaveText("Standard commercial use");
  await expect(cells.nth(2)).toHaveText("Free");
  await expect(cells.nth(3)).toHaveText(/^\d{1,2} \w+ \d{4}, \d{2}:\d{2}$/);
  await expect(cells.nth(4)).toHaveText(contact.contactName);

  // The terms open in the version accepted, from a button named for the image.
  await cells.nth(5).getByRole("button", { name: `Read the terms for ${title}` }).click();
  const dialog = own.getByRole("dialog", { name: "Licence terms: Standard commercial use" });
  await expect(dialog).toContainText("The client may use the image");
  await own.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // A second contact of the same client sees the same row, with the first contact's name.
  const secondName = `History Second ${crypto.randomUUID().slice(0, 8)}`;
  const ida = await browser.newPage();
  await loginAs(ida, fixtureUsers.ida);
  await ida.goto(contact.clientUrl);
  const link = await addContact(ida, secondName, `second-${crypto.randomUUID().slice(0, 8)}@factory.example`);
  await ida.close();
  const secondContext = await browser.newContext();
  const second = await secondContext.newPage();
  await second.goto(link);
  await second.getByLabel("New password").fill(`factory-password-${crypto.randomUUID().slice(0, 8)}`);
  await second.getByRole("button", { name: "Set password" }).click();
  await expect(second).toHaveURL(/\/my-images$/);
  await second.goto("/licence-history");
  const secondRow = rowFor(second, title);
  await expect(secondRow).toHaveCount(1);
  await expect(secondRow.getByRole("cell").nth(4)).toHaveText(contact.contactName);
  await secondContext.close();

  // Ida archives the image. The row stays with the same facts; the licence keeps the image the client's own
  // (S3), so the title still links to it. A row whose image the client can no longer see shows the title
  // as text, which needs a revoke (Story 5.7) and is proven at module level.
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const details = page.locator(".details-panel");
  await details.getByRole("button", { name: "More actions: archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(details.getByRole("status")).toHaveText("Image archived");

  await own.reload();
  await expect(rowFor(own, title)).toHaveCount(1);
  await expect(rowFor(own, title).getByRole("cell").nth(2)).toHaveText("Free");
  await expect(rowFor(own, title).getByRole("cell").nth(4)).toHaveText(contact.contactName);
  await expect(rowFor(own, title).getByRole("link", { name: title })).toHaveAttribute("href", `/find-images?image=${imageId}`);
  await contact.context.close();
});

test("a seeded purchase shows its paid price, not Free", async ({ page }) => {
  // The seed licenses A8 to Fjordkaffe as a purchase by Jonas at 9000 minor units. Its title is the mock AI's
  // (src/modules/ai/providers/mock-fixtures.ts, which the e2e container does not hold).
  const title = "King crab at the glass";
  await loginAs(page, fixtureUsers.jonas);
  await page.goto("/licence-history");
  const price = rowFor(page, title).getByRole("cell").nth(2);
  await expect(price).toHaveText("90 USD");
  await expect(price).not.toHaveText("Free");
});

test("a staff user on the client Licences tab gets 403", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  const response = await page.goto("/licence-history");
  expect(response?.status()).toBe(403);
  await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
});
