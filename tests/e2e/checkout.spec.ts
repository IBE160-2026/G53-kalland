import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { zipEntries } from "../../src/test/zip-entries.ts";
import { setCartLinePrice } from "./db.ts";
import {
  addToCart,
  buyThroughCart,
  CART_TERMS,
  chooseOption,
  createClientWithContact,
  fillLogin,
  loginAs,
  publishImage,
  publishPaidImage,
  type FactoryContact,
} from "./helpers.ts";
import { message } from "./messages.ts";

// The cart and its checkout (Story 5.6). Each test buys as a fresh client's contact and licenses images it
// publishes itself, so no other test's cart or the seeded access rows change.

const REASON = "Accept the licence terms to continue.";

function wallTile(page: Page, title: string) {
  return page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: title });
}

function licenceRows(page: Page, title: string) {
  return page.getByRole("table").getByRole("row").filter({ hasText: title });
}

// The top bar's Cart link, by the number of images its name gives.
function cartLink(page: Page, count: number) {
  return page.getByRole("banner").getByRole("link", { name: `Cart, ${count} ${count === 1 ? "image" : "images"}`, exact: true });
}

function cartLines(page: Page) {
  return page.getByRole("list", { name: "Images in your cart" }).getByRole("listitem");
}

const opened: FactoryContact[] = [];
test.afterAll(async () => {
  for (const contact of opened) await contact.context.close();
});

test("a contact collects images in the cart, keeps it across logins, and checks out once for one licence per image", async ({ browser }) => {
  test.setTimeout(120_000);
  const contact = await createClientWithContact(browser, "Cart");
  opened.push(contact);
  const first = { title: `Cart fjord ${crypto.randomUUID()}`, id: "" };
  const second = { title: `Cart quay ${crypto.randomUUID()}`, id: "" };
  first.id = await publishPaidImage(browser, "fail-cart-first.png", first.title);
  second.id = await publishPaidImage(browser, "fail-cart-second.png", second.title);
  const own = contact.page;

  // Add to cart updates the panel and the badge without a full reload.
  await own.goto(`/find-images?image=${first.id}`);
  await expect(cartLink(own, 0)).toBeVisible();
  await expect(cartLink(own, 0).locator(".ds-badge")).toHaveCount(0);
  const panel = own.getByRole("region", { name: first.title });
  await own.evaluate(() => Object.assign(window, { notReloaded: true }));
  await panel.getByRole("button", { name: "Add to cart" }).click();
  await expect(panel.getByText("In cart", { exact: true })).toBeVisible();
  await expect(panel.getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
  await expect(panel.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
  await expect(panel).toContainText("Cart: 1 image, 90 USD");
  await expect(panel.getByRole("link", { name: "Go to checkout" })).toHaveAttribute("href", "/checkout");
  await expect(cartLink(own, 1).locator(".ds-badge")).toHaveAttribute("data-count", "1");
  expect(await own.evaluate(() => "notReloaded" in window)).toBe(true);

  // A second image: the summary and badge count both; the tiles say In cart instead of the price.
  await own.goto(`/find-images?image=${second.id}`);
  await own.getByRole("region", { name: second.title }).getByRole("button", { name: "Add to cart" }).click();
  await expect(own.getByRole("region", { name: second.title })).toContainText("Cart: 2 images, 180 USD");
  await expect(cartLink(own, 2).locator(".ds-badge")).toHaveAttribute("data-count", "2");
  for (const image of [first, second]) {
    await own.goto(`/find-images?q=${encodeURIComponent(image.title)}`);
    await expect(wallTile(own, image.title)).toContainText("In cart");
    await expect(wallTile(own, image.title)).not.toContainText("90 USD");
  }

  // The cart page: the lines and the summary; removing the last line leaves the empty state.
  await cartLink(own, 2).click();
  await expect(own).toHaveURL(/\/cart$/);
  await expect(own.getByRole("heading", { level: 1, name: "Cart" })).toBeVisible();
  await expect(cartLines(own)).toHaveCount(2);
  for (const text of [first.title, second.title, "Standard commercial use", "90 USD"])
    await expect(cartLines(own).filter({ hasText: text }).first()).toBeVisible();
  const summary = own.getByRole("region", { name: "Summary" });
  for (const text of ["Images", "2", "Licence", "Standard commercial use", "Total ex VAT", "180 USD"]) await expect(summary).toContainText(text);
  await own.getByRole("button", { name: `Remove ${second.title} from the cart` }).click();
  await expect(cartLines(own)).toHaveCount(1);
  await expect(cartLink(own, 1)).toBeVisible();
  await own.getByRole("button", { name: `Remove ${first.title} from the cart` }).click();
  await expect(own.getByText("Your cart is empty.", { exact: true })).toBeVisible();
  await expect(own.getByRole("main").getByRole("link", { name: "Find images" })).toHaveAttribute("href", "/find-images");
  await expect(own.getByRole("link", { name: "Go to checkout" })).toHaveCount(0);
  await expect(cartLink(own, 0)).toBeVisible();

  // The cart survives logging out and in again.
  await addToCart(own, first.id);
  await own.getByRole("button", { name: contact.contactName.split(" ")[0], exact: true }).click();
  await own.getByRole("button", { name: "Log out" }).click();
  await expect(own).toHaveURL(/\/login/);
  await fillLogin(own, contact.email, contact.password);
  await expect(own).toHaveURL(/\/overview$/);
  await expect(cartLink(own, 1)).toBeVisible();

  // Another contact never sees this cart.
  const emil = await browser.newPage();
  await loginAs(emil, fixtureUsers.emil);
  await emil.goto("/cart");
  await expect(emil.getByRole("heading", { level: 1, name: "Cart" })).toBeVisible();
  await expect(emil.getByRole("main")).not.toContainText(first.title);
  await emil.close();

  // Checkout: both lines; Check out stays disabled with its reason until the terms are ticked.
  await addToCart(own, second.id);
  await own.goto("/cart");
  await own.getByRole("link", { name: "Go to checkout" }).click();
  await expect(own).toHaveURL(/\/checkout$/);
  await expect(own.getByRole("heading", { level: 1, name: "Check out" })).toBeVisible();
  const lines = own.getByRole("list", { name: "Images to license" }).getByRole("listitem");
  await expect(lines).toHaveCount(2);
  for (const image of [first, second]) await expect(lines.filter({ hasText: image.title })).toContainText("90 USD");
  await expect(own.getByRole("main")).toContainText("180 USD");
  await expect(own.getByRole("button", { name: "Read the licence terms" })).toBeVisible();
  const checkOut = own.getByRole("button", { name: "Check out" });
  await expect(checkOut).toBeDisabled();
  await expect(own.getByText(REASON, { exact: true })).toBeVisible();
  await own.getByLabel(CART_TERMS).check();
  await expect(checkOut).toBeEnabled();
  await expect(own.getByText(REASON, { exact: true })).toHaveCount(0);

  // A double submit records one licence per image.
  await checkOut.dblclick();
  await expect(own).toHaveURL(/\/checkout\/confirmation\?licence=[0-9a-f-]{36}&licence=[0-9a-f-]{36}$/);
  await expect(own.getByRole("heading", { level: 1, name: "Licences recorded" })).toBeVisible();
  const licensed = own.getByRole("list", { name: "Licensed images" }).getByRole("listitem");
  await expect(licensed).toHaveCount(2);
  for (const image of [first, second])
    await expect(licensed.filter({ hasText: image.title }).getByRole("button", { name: "Download" })).toBeVisible();
  await expect(cartLink(own, 0)).toBeVisible();
  const download = own.waitForEvent("download");
  await licensed.filter({ hasText: first.title }).getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);

  // Both images are now the client's own.
  await own.goto(`/find-images?q=${encodeURIComponent(first.title)}`);
  await expect(wallTile(own, first.title)).toContainText("Yours to download");

  const ida = await browser.newPage();
  await loginAs(ida, fixtureUsers.ida);
  await ida.goto("/licences");
  for (const image of [first, second]) {
    const row = licenceRows(ida, image.title);
    await expect(row).toHaveCount(1);
    for (const text of [contact.clientName, contact.contactName, "Standard commercial use", "90 USD"]) await expect(row).toContainText(text);
  }
  await ida.close();
});

test("a changed price records nothing and shows the NFR-7 message; confirming records the licence at the new price", async ({ browser }) => {
  const contact = await createClientWithContact(browser, "Price");
  opened.push(contact);
  const title = `Price quay ${crypto.randomUUID()}`;
  const imageId = await publishPaidImage(browser, "fail-cart-price.png", title);
  const own = contact.page;
  await addToCart(own, imageId);
  // The price the contact saw: as if the agency lowered it from 120 USD after the image went in the cart.
  await setCartLinePrice(imageId, 12000);

  await own.goto("/checkout");
  await expect(own.getByRole("list", { name: "Images to license" })).toContainText("120 USD");
  await own.getByLabel(CART_TERMS).check();
  await own.getByRole("button", { name: "Check out" }).click();

  await expect(own.getByRole("main").getByRole("alert")).toHaveText(message("checkout.priceChanged", { title, oldPrice: 120, newPrice: 90 }));
  await expect(own).toHaveURL(/\/checkout$/);
  await expect(own.getByRole("list", { name: "Images to license" })).toContainText("90 USD");
  await expect(own.getByRole("button", { name: "Check out" })).toHaveCount(0);
  await own.getByRole("button", { name: "Confirm new price" }).click();
  await expect(own).toHaveURL(/\/checkout\/confirmation\?licence=[0-9a-f-]{36}$/);
  await expect(own.getByRole("list", { name: "Licensed images" })).toContainText("90 USD");
});

test("a line that is no longer for sale is removed with the NFR-7 message, and nothing is recorded", async ({ browser, page }) => {
  const contact = await createClientWithContact(browser, "Removed");
  opened.push(contact);
  const title = `Removed pier ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-cart-removed.png", { title, visibility: "Public", price: "Paid" });
  const own = contact.page;
  await addToCart(own, imageId);
  await own.goto("/checkout");
  await own.getByLabel(CART_TERMS).check();

  // Meanwhile Ida makes it free.
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = page.locator(".details-panel");
  await panel.getByRole("button", { name: "Edit" }).click();
  await chooseOption(panel, "Free");
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");

  await own.getByRole("button", { name: "Check out" }).click();
  await expect(own.getByRole("main").getByRole("alert")).toHaveText(message("checkout.removed", { title }));
  await expect(own.getByText("Your cart is empty.", { exact: true })).toBeVisible();
  await expect(own.getByRole("button", { name: "Check out" })).toHaveCount(0);
  await expect(cartLink(own, 0)).toBeVisible();

  await page.goto("/licences");
  await expect(licenceRows(page, title)).toHaveCount(0);
});

test("a confirmation of no licence of the client's is Not found, and Licences is staff only", async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
  expect((await page.goto(`/checkout/confirmation?licence=${crypto.randomUUID()}`))?.status()).toBe(404);
  expect((await page.goto("/checkout/confirmation"))?.status()).toBe(404);
  expect((await page.goto("/licences"))?.status()).toBe(403);
  await expect(page.getByRole("heading", { level: 1, name: "No access" })).toBeVisible();
});

test("another client's contact gets Not found for a confirmation", async ({ browser, page }) => {
  const contact = await createClientWithContact(browser, "Confirm");
  opened.push(contact);
  const imageId = await publishPaidImage(browser, "fail-cart-confirm.png", `Confirm ${crypto.randomUUID()}`);
  const confirmation = await buyThroughCart(contact.page, imageId);
  expect((await contact.page.goto(confirmation))?.status()).toBe(200);
  // One image: no ZIP (Story 5.8).
  await expect(contact.page.getByRole("button", { name: /as ZIP$/ })).toHaveCount(0);

  await loginAs(page, fixtureUsers.emil);
  expect((await page.goto(confirmation))?.status()).toBe(404);
});

// The entry names of a downloaded ZIP (Story 5.8).
async function zipNames(download: Download): Promise<string[]> {
  return zipEntries(await readFile(await download.path())).map((entry) => entry.name);
}

test("a contact downloads both bought images as one ZIP, and ticked ones from the Licences tab (Story 5.8)", async ({ browser }) => {
  test.setTimeout(120_000);
  const contact = await createClientWithContact(browser, "Zip");
  opened.push(contact);
  // Two images uploaded under the same file name (SC-12).
  const first = { title: `Zip fjord ${crypto.randomUUID()}`, id: "" };
  const second = { title: `Zip quay ${crypto.randomUUID()}`, id: "" };
  first.id = await publishPaidImage(browser, "fail-zip-same.png", first.title);
  second.id = await publishPaidImage(browser, "fail-zip-same.png", second.title);
  const own = contact.page;
  await addToCart(own, first.id);
  await buyThroughCart(own, second.id);

  // The confirmation: one ZIP of both, with distinct entry names, and the status line.
  await expect(own.getByRole("list", { name: "Licensed images" }).getByRole("listitem")).toHaveCount(2);
  const both = own.getByRole("button", { name: "Download both as ZIP" });
  const [zip] = await Promise.all([own.waitForEvent("download"), both.click()]);
  expect(zip.suggestedFilename()).toBe("images.zip");
  expect((await zipNames(zip)).sort()).toEqual(["fail-zip-same (2).png", "fail-zip-same.png"]);
  await expect(own.getByRole("status").filter({ hasText: "Downloading 2 images as one ZIP." })).toBeVisible();
  await expect(own.getByRole("main").getByRole("alert")).toHaveCount(0);

  // A failed ZIP saves nothing and shows its plain message: Not found, busy (another download or checkout of
  // the client is running, AD-19), then any other failure.
  const confirmation = own.url();
  for (const [status, key] of [
    [404, "findImages.download.zipNotFound"],
    [409, "findImages.download.zipBusy"],
    [500, "findImages.download.zipFailed"],
  ] as const) {
    await own.route("**/api/images/zip", (route) => route.fulfill({ status, contentType: "application/json", body: "{}" }));
    await own.goto(confirmation);
    await own.getByRole("button", { name: "Download both as ZIP" }).click();
    await expect(own.getByRole("main").getByRole("alert")).toHaveText(message(key));
    await expect(own.getByRole("status").filter({ hasText: "as one ZIP." })).toHaveCount(0);
    await own.unroute("**/api/images/zip");
  }

  // The Licences tab: the button stays disabled, with its reason, until two rows are ticked.
  await own.goto("/licence-history");
  const reason = "Tick at least two images to download them as one ZIP.";
  const none = own.getByRole("button", { name: "Download 0 selected as ZIP" });
  await expect(none).toBeDisabled();
  await expect(none).toHaveAccessibleDescription(reason);
  await own.getByRole("checkbox", { name: `Select ${first.title} for the ZIP` }).check();
  await expect(own.getByRole("button", { name: "Download 1 selected as ZIP" })).toBeDisabled();
  await expect(own.getByText(reason, { exact: true })).toBeVisible();
  await own.getByRole("checkbox", { name: `Select ${second.title} for the ZIP` }).check();
  const selected = own.getByRole("button", { name: "Download 2 selected as ZIP" });
  await expect(selected).toBeEnabled();
  await expect(own.getByText(reason, { exact: true })).toHaveCount(0);
  const [picked] = await Promise.all([own.waitForEvent("download"), selected.click()]);
  expect(picked.suggestedFilename()).toBe("images.zip");
  expect(await zipNames(picked)).toHaveLength(2);
  await expect(own.getByRole("status").filter({ hasText: "Downloading 2 images as one ZIP." })).toBeVisible();
  // A changed selection clears the status line, which described the earlier selection.
  await own.getByRole("checkbox", { name: `Select ${second.title} for the ZIP` }).uncheck();
  await expect(own.getByRole("status").filter({ hasText: "as one ZIP." })).toHaveCount(0);

  // After Back the browser restores no ticks, so the boxes and the count agree (DW-18): both empty. This
  // Chromium reloads the page on Back (no back/forward cache). A restore can land after these checks pass,
  // so the attribute that prevents it is checked too.
  await own.getByRole("checkbox", { name: `Select ${second.title} for the ZIP` }).check();
  await expect(own.getByRole("button", { name: "Download 2 selected as ZIP" })).toBeEnabled();
  await own.goto("/find-images");
  await own.goBack();
  await expect(own).toHaveURL(/\/licence-history$/);
  await expect(own.getByRole("checkbox", { name: `Select ${first.title} for the ZIP` })).not.toBeChecked();
  await expect(own.getByRole("checkbox", { name: `Select ${second.title} for the ZIP` })).not.toBeChecked();
  await expect(own.getByRole("button", { name: "Download 0 selected as ZIP" })).toBeDisabled();
  for (const image of [first, second]) {
    await expect(own.getByRole("checkbox", { name: `Select ${image.title} for the ZIP` })).toHaveAttribute("autocomplete", "off");
  }
});

test("staff see the seeded licences in Licences, newest first", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/licences");
  const headers = page.getByRole("table").getByRole("columnheader");
  await expect(headers).toHaveText(["Client", "Contact", "Image", "Licence", "Price", "Source", "Date", "Status"]);
  for (const title of [
    "Coastline from a plane window",
    "Birch-lined path in the thaw",
    "King crab at the glass",
    "Seal swimming past the window",
    "Starfish and sea anemone",
  ]) {
    await expect(licenceRows(page, title)).toContainText("Jonas Fjell");
  }
});
