import { expect, test } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { createClientWithContact, loginAs, publishImage } from "./helpers.ts";

// A free first download records a free licence (Story 5.3). A fresh client downloads an image published
// here, so the seeded access rows stay as the other tests expect them.
test("a contact's first download of a free image saves the file, makes it theirs and records one free licence", async ({ browser, page }) => {
  const title = `Free fjord ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-free-download.png", { title, visibility: "Public", price: "Free" });
  const contact = await createClientWithContact(browser, "Free download");

  await contact.page.goto(`/find-images?image=${imageId}`);
  const panel = contact.page.getByRole("region", { name: title });
  await expect(panel.locator(".panel-file")).toHaveText("Free to download");
  await expect(panel.locator(".own-tick")).toHaveCount(0);
  await expect(panel.getByText("Downloading accepts the licence terms.")).toBeVisible();

  const download = panel.getByRole("button", { name: "Download" });
  const [file] = await Promise.all([contact.page.waitForEvent("download"), download.click()]);
  expect(file.suggestedFilename()).toBe("fail-free-download.png");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  // The page reloads its data after the download: the image is the client's own, with its free licence.
  await expect(panel.locator(".panel-file")).toHaveText("Your image");
  await expect(panel.locator(".panel-loupe .own-tick")).toBeVisible();
  await expect(panel.getByText(/^Licensed to you on \d{1,2} \w+ \d{4}\./)).toBeVisible();
  await expect(panel.getByText("Downloading accepts the licence terms.")).toHaveCount(0);

  // A second download works and records nothing more.
  const [again] = await Promise.all([contact.page.waitForEvent("download"), panel.getByRole("button", { name: "Download" }).click()]);
  expect(again.suggestedFilename()).toBe("fail-free-download.png");
  await contact.context.close();

  await loginAs(page, fixtureUsers.ida);
  await page.goto("/licences");
  const rows = page.getByRole("table").getByRole("row").filter({ hasText: title });
  await expect(rows).toHaveCount(1);
  for (const text of [contact.clientName, contact.contactName, "Standard commercial use"]) await expect(rows).toContainText(text);
  // The Price cell itself (Client, Contact, Image, Licence, Price, Source, Date): the title and client name also say "Free".
  await expect(rows.getByRole("cell").nth(4)).toHaveText("Free");
});
