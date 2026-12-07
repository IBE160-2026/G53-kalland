import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { zipEntries } from "../../src/test/zip-entries.ts";
import { addToCart, buyThroughCart, createClientWithContact, get, loginAs, post, publishImage, publishPaidImage } from "./helpers.ts";

// Staff revoke a licence (Story 5.7, FR-25, SC-1 S11–S13). A fresh client buys an image restricted to it and
// published here, so the seeded access rows and licences stay as the other tests expect them.

test("staff revoke a client's licence with a reason; the log shows it and the client gets Not found", async ({ browser, page }) => {
  test.setTimeout(120_000);
  const contact = await createClientWithContact(browser, "Revoke");
  const title = `Revoke harbour ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-revoke.png", { title, visibility: "Restricted", clients: [contact.clientName], price: "Paid" });
  const own = contact.page;
  await buyThroughCart(own, imageId);

  // The image page's more-actions menu offers Revoke licences, since the image has an active licence.
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library/${imageId}`);
  const details = page.locator(".details-panel");
  await details.getByRole("button", { name: "More actions: archive, revoke licences" }).click();
  await page.getByRole("button", { name: "Revoke licences", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Revoke licences?" });
  await expect(dialog).toBeVisible();
  const licence = dialog.getByRole("checkbox", { name: new RegExp(`^${contact.clientName}, 90 USD, \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}$`) });
  await expect(licence).toBeChecked();
  await expect(dialog).toContainText("These clients are removed from the image's client list and can no longer see it.");
  await expect(dialog).toContainText("Paid licences are flagged for a possible credit.");

  // The confirm stays disabled, with its reason shown, until a reason is entered (S11).
  const confirm = dialog.getByRole("button", { name: "Revoke licences" });
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByText("Enter a reason to revoke.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("   ");
  await expect(confirm).toBeDisabled();
  // Escape is Go back: nothing is revoked.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await details.getByRole("button", { name: "More actions: archive, revoke licences" }).click();
  await page.getByRole("button", { name: "Revoke licences", exact: true }).click();
  await expect(dialog.getByLabel("Reason")).toHaveValue("");
  await dialog.getByLabel("Reason").fill("The client asked us to withdraw it.");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(details.getByRole("status")).toHaveText("1 licence revoked");
  // No active licence is left, so the menu no longer offers Revoke.
  await expect(details.getByRole("button", { name: "More actions: archive" })).toBeVisible();
  await expect(details.getByText(contact.clientName)).toHaveCount(0);

  // The staff log keeps the row, with Revoked, Credit flagged, who, when and why (S13).
  await page.goto(`/licences?client=${contact.clientUrl.split("/").pop()}`);
  const row = page.getByRole("table").getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  const status = row.getByRole("cell").nth(7);
  await expect(status).toContainText("Revoked");
  await expect(status).toContainText("Credit flagged");
  await expect(status).toContainText(new RegExp(`By ${fixtureUsers.ida.name} on \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}: The client asked us to withdraw it\\.`));

  // The client card shows the same marking in its licence history (Story 2.5).
  await page.goto(contact.clientUrl);
  const cardRow = page.getByRole("table", { name: "Licences of this client, newest first" }).getByRole("row").filter({ hasText: title });
  await expect(cardRow).toHaveCount(1);
  await expect(cardRow).toContainText("Revoked");
  await expect(cardRow).toContainText("Credit flagged");
  await expect(cardRow).toContainText(new RegExp(`By ${fixtureUsers.ida.name} on \\d{1,2} \\w+ \\d{4}, \\d{2}:\\d{2}: The client asked us to withdraw it\\.`));

  // The contact has no other access: Not found for the image page and its download (S12).
  expect((await get(own.request, `/find-images?image=${imageId}`)).status()).toBe(404);
  expect((await post(own.request, `/api/images/${imageId}/client-copy`)).status()).toBe(404);

  // The client's history keeps the row, marked, and no longer links to the image.
  await own.goto("/licence-history");
  const history = own.getByRole("table").getByRole("row").filter({ hasText: title });
  await expect(history).toHaveCount(1);
  await expect(history.getByRole("cell").nth(1)).toContainText("Removed by the agency");
  // A revoked row cannot be ticked for a ZIP (Story 5.8).
  await expect(history.getByRole("checkbox")).toHaveCount(0);
  await expect(history.getByRole("link", { name: title })).toHaveCount(0);

  // The Overview's Licences section marks the row the same way, and its title no longer opens the panel.
  await own.goto("/overview");
  const recent = own.getByRole("main").getByRole("region", { name: "Licences" }).getByRole("listitem").filter({ hasText: title });
  await expect(recent).toHaveCount(1);
  await expect(recent).toContainText("Removed by the agency");
  await expect(recent.getByRole("button", { name: title })).toHaveCount(0);
  await contact.context.close();
});

test("staff revoke only the ticked licence: the other client keeps its licence and the image", async ({ browser, page }) => {
  test.setTimeout(120_000);
  const a = await createClientWithContact(browser, "Revoke A");
  const b = await createClientWithContact(browser, "Revoke B");
  const title = `Revoke one ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-revoke-one.png", { title, visibility: "Restricted", clients: [a.clientName, b.clientName], price: "Paid" });
  await buyThroughCart(a.page, imageId);
  await buyThroughCart(b.page, imageId);

  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library/${imageId}`);
  const details = page.locator(".details-panel");
  await details.getByRole("button", { name: "More actions: archive, revoke licences" }).click();
  await page.getByRole("button", { name: "Revoke licences", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Revoke licences?" });
  const licenceOf = (clientName: string) => dialog.getByRole("checkbox", { name: new RegExp(`^${clientName}, 90 USD, `) });
  const confirm = dialog.getByRole("button", { name: "Revoke licences" });
  await dialog.getByLabel("Reason").fill("Only A's licence is withdrawn.");

  // Nothing ticked: the confirm is disabled with its reason.
  await licenceOf(a.clientName).uncheck();
  await licenceOf(b.clientName).uncheck();
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByText("Tick at least one licence to revoke.")).toBeVisible();

  // Only A ticked.
  await licenceOf(a.clientName).check();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(details.getByRole("status")).toHaveText("1 licence revoked");

  await page.goto("/licences");
  const rows = page.getByRole("table").getByRole("row").filter({ hasText: title });
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: a.clientName }).getByRole("cell").nth(7)).toContainText("Revoked");
  await expect(rows.filter({ hasText: b.clientName }).getByRole("cell").nth(7)).toHaveText("Active");

  // B keeps the image; A no longer sees it.
  expect((await get(b.page.request, `/find-images?image=${imageId}`)).status()).toBe(200);
  expect((await get(a.page.request, `/find-images?image=${imageId}`)).status()).toBe(404);
  await a.context.close();
  await b.context.close();
});

// As staff: revokes every active licence of one image from its page's more-actions menu.
async function revokeAll(page: Page, imageId: string) {
  await page.goto(`/library/${imageId}`);
  const details = page.locator(".details-panel");
  await details.getByRole("button", { name: "More actions: archive, revoke licences" }).click();
  await page.getByRole("button", { name: "Revoke licences", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Revoke licences?" });
  await dialog.getByLabel("Reason").fill("Withdrawn for the ZIP test.");
  await dialog.getByRole("button", { name: "Revoke licences" }).click();
  await expect(details.getByRole("status")).toHaveText("1 licence revoked");
}

// A Public image stays visible after its licence is revoked, so only the revoked check keeps its checkbox away.
test("a revoked licence of a Public image keeps its title link on the Licences tab but cannot be ticked for a ZIP (Story 5.8)", async ({ browser, page }) => {
  test.setTimeout(120_000);
  const contact = await createClientWithContact(browser, "Revoke public");
  const own = contact.page;
  const title = `Revoke public ${crypto.randomUUID()}`;
  const imageId = await publishPaidImage(browser, "fail-revoke-public.png", title);
  await buyThroughCart(own, imageId);

  // Before the revoke, the active licence of a visible image can be ticked.
  await own.goto("/licence-history");
  const history = own.getByRole("table").getByRole("row").filter({ hasText: title });
  await expect(history).toHaveCount(1);
  await expect(history.getByRole("checkbox")).toHaveCount(1);

  await loginAs(page, fixtureUsers.ida);
  await revokeAll(page, imageId);

  await own.goto("/licence-history");
  await expect(history).toHaveCount(1);
  await expect(history.getByRole("cell").nth(1)).toContainText("Removed by the agency");
  await expect(history.getByRole("link", { name: title })).toBeVisible();
  await expect(history.getByRole("checkbox")).toHaveCount(0);
  await contact.context.close();
});

test("the checkout confirmation's ZIP and Download buttons leave out revoked licences, and the ZIP goes when fewer than two remain (Story 5.8)", async ({ browser, page }) => {
  test.setTimeout(180_000);
  const contact = await createClientWithContact(browser, "Zip revoke");
  const own = contact.page;
  const imageIds: string[] = [];
  const titles: string[] = [];
  for (const name of ["one", "two", "three"]) {
    const title = `Zip revoke ${name} ${crypto.randomUUID()}`;
    titles.push(title);
    imageIds.push(await publishImage(browser, `fail-zip-revoke-${name}.png`, { title, visibility: "Restricted", clients: [contact.clientName], price: "Paid" }));
  }
  await addToCart(own, imageIds[0]);
  await addToCart(own, imageIds[1]);
  const confirmation = await buyThroughCart(own, imageIds[2]);
  await expect(own.getByRole("button", { name: "Download all 3 as ZIP" })).toBeVisible();
  const lines = own.getByRole("list", { name: "Licensed images" });
  const line = (title: string) => lines.getByRole("listitem").filter({ hasText: title });
  await expect(lines.getByRole("button", { name: "Download", exact: true })).toHaveCount(3);

  await loginAs(page, fixtureUsers.ida);
  await revokeAll(page, imageIds[0]);
  await own.goto(confirmation);
  await expect(own.getByRole("button", { name: /as ZIP$/ })).toHaveCount(1);
  // The revoked licence's row says so and offers no Download; the other rows keep theirs.
  await expect(line(titles[0])).toContainText("Removed by the agency");
  await expect(line(titles[0]).getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
  await expect(line(titles[1]).getByRole("button", { name: "Download", exact: true })).toBeVisible();
  await expect(line(titles[2])).not.toContainText("Removed by the agency");
  const both = own.getByRole("button", { name: "Download both as ZIP" });
  const [zip] = await Promise.all([own.waitForEvent("download"), both.click()]);
  expect(zipEntries(await readFile(await zip.path())).map((entry) => entry.name).sort()).toEqual([
    "fail-zip-revoke-three.png",
    "fail-zip-revoke-two.png",
  ]);

  await revokeAll(page, imageIds[1]);
  await own.goto(confirmation);
  await expect(lines.getByRole("listitem")).toHaveCount(3);
  await expect(own.getByRole("button", { name: /as ZIP$/ })).toHaveCount(0);
  await expect(lines.getByRole("button", { name: "Download", exact: true })).toHaveCount(1);
  await expect(line(titles[2]).getByRole("button", { name: "Download", exact: true })).toBeVisible();
  await contact.context.close();
});
