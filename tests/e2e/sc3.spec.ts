import { expect, test } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { CART_TERMS, createClientWithContact, loginAs, publishPaidImage } from "./helpers.ts";

// The mock provider's labelled placeholder metadata (src/modules/ai/providers/mock.ts).
const PLACEHOLDER_TITLE = "Placeholder title from the mock AI";
const PLACEHOLDER_DESCRIPTION = "Placeholder description from the mock AI provider.";

// SC-3, the Epic 1 checkpoint (2026-11-30): in mock mode, with the seed data and no API key, staff upload
// an image that gets mock metadata, make it public and paid and publish it; a contact finds it, adds it to
// the cart and checks out; the licence appears in the staff Licences tab. The contact is a fresh client's,
// so no other test's cart is checked out with it.
test("SC-3: upload, mock metadata, publish public and paid, a contact checks it out, staff see the licence", async ({ browser, page }) => {
  // Ida: upload (the mock succeeds), public, paid, publish.
  const imageId = await publishPaidImage(browser, `sc3-${crypto.randomUUID()}.png`);

  // The contact: finds the tile by its image id (the placeholder title is not unique), sees the mock metadata.
  const contact = await createClientWithContact(browser, "SC3");
  const own = contact.page;
  await own.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Find images" }).click();
  const tile = own.getByRole("list", { name: "Images" }).locator(`a[href*="image=${imageId}"]`);
  await expect(tile).toContainText("90 USD");
  await tile.click();
  const panel = own.getByRole("region", { name: PLACEHOLDER_TITLE });
  await expect(panel).toContainText(PLACEHOLDER_DESCRIPTION);
  await panel.getByRole("button", { name: "Add to cart" }).click();
  await expect(panel.getByText("In cart", { exact: true })).toBeVisible();

  // Checks it out.
  await own.goto("/checkout");
  await own.getByLabel(CART_TERMS).check();
  await own.getByRole("button", { name: "Check out" }).click();
  await expect(own.getByRole("heading", { level: 1, name: "Licences recorded" })).toBeVisible();
  await expect(own.getByRole("list", { name: "Licensed images" })).toContainText(PLACEHOLDER_TITLE);
  await own.getByRole("link", { name: "Back to Find images" }).click();
  await expect(own.getByRole("list", { name: "Images" }).locator(`a[href*="image=${imageId}"]`)).toContainText("Yours to download");
  await contact.context.close();

  // Ida: the licence is in Licences.
  await loginAs(page, fixtureUsers.ida);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Licences" }).click();
  const row = page.getByRole("table").getByRole("row").filter({ hasText: PLACEHOLDER_TITLE }).filter({ hasText: contact.contactName });
  await expect(row).toHaveCount(1);
  for (const text of [contact.clientName, "Standard commercial use", "90 USD"]) await expect(row).toContainText(text);
});
