import { expect, test, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { createClientWithContact, fillLogin, loginAs } from "./helpers.ts";
import { makePng } from "./png.ts";

// Story 4.7: walls adapt to the screen and the viewer (UX-DR-11, -13, -17, -19, -49, -50). Captions are
// only switched for factory contacts: the choice is stored with the account, and other tests read the
// seeded users' walls.

const NARROW = { width: 1024, height: 900 };

function wall(page: Page) {
  return page.getByRole("list", { name: "Images" });
}

function tiles(page: Page) {
  return wall(page).getByRole("button");
}

// The wall's first tile, pinned by its image id: other tests publish images in parallel, so a later
// render can put a new image first.
async function firstTile(page: Page) {
  const imageId = (await tiles(page).first().getAttribute("data-image-id"))!;
  return wall(page).locator(`[data-image-id="${imageId}"]`);
}

// The list item right after the selected tile's item, and the one after that.
async function itemsAfter(page: Page, imageId: string): Promise<{ next: string | null; afterNext: string | null }> {
  return page.locator(`[data-image-id="${imageId}"]`).evaluate((link) => {
    const next = link.closest("li")?.nextElementSibling ?? null;
    return { next: next?.className ?? null, afterNext: next?.nextElementSibling?.className ?? null };
  });
}

async function noHorizontalScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
}

test("at 1024 px a selected Library tile takes a full row, its details open under it, and Close details returns focus to it", async ({ page }) => {
  await page.setViewportSize(NARROW);
  await loginAs(page, fixtureUsers.ida);
  // Two seeded images match, so the second continues below the details; other tests' uploads stay out.
  await page.goto("/library?q=jellyfish");
  const first = tiles(page).first();
  const imageId = (await first.getAttribute("data-image-id"))!;
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await first.click();

  await expect(page).toHaveURL(new RegExp(`image=${imageId}`));
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(first.locator("img")).toHaveAttribute("src", `/api/images/${imageId}/preview`);
  const details = wall(page).locator(".wall-details");
  await expect(details.getByRole("heading", { name: "Who can see it" })).toBeVisible();
  // Directly under the tile, with the other images continuing below; no panel beside the wall.
  expect(await itemsAfter(page, imageId)).toEqual({ next: "wall-details", afterNext: "wall-tile" });
  await expect(page.locator(".library[data-panel]")).toHaveCount(0);
  await expect(details.locator(".panel-loupe")).toBeHidden();
  const tileBox = (await first.boundingBox())!;
  const listBox = (await wall(page).boundingBox())!;
  expect(tileBox.width).toBeGreaterThan(listBox.width - 2);
  // The image is capped at min(60vh, 520px): 520 px at this height; the caption comes below it.
  const imageBox = (await first.locator(".wall-tile-image").boundingBox())!;
  expect(imageBox.height).toBeLessThanOrEqual(520.5);
  // At its own ratio, centred in the row.
  expect(Math.abs(imageBox.x + imageBox.width / 2 - (listBox.x + listBox.width / 2))).toBeLessThan(2);

  await details.getByRole("link", { name: "Close details" }).click();
  await expect(page).not.toHaveURL(/image=/);
  await expect(details).toHaveCount(0);
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(first).toHaveAttribute("aria-expanded", "false");
});

test("at 1024 px a Library tile that the full row pushes down is scrolled back into view and keeps focus", async ({ page }) => {
  await page.setViewportSize(NARROW);
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/library");
  // The last tile wholly on screen that does not start its row: expanded, it drops below the rest of its row.
  const imageId = await wall(page).evaluate((list) => {
    const left = list.getBoundingClientRect().left;
    const fits = [...list.querySelectorAll<HTMLElement>("[data-image-id]")].filter((link) => {
      const box = link.getBoundingClientRect();
      return box.bottom <= innerHeight && box.left > left + 1;
    });
    return fits.at(-1)!.dataset.imageId!;
  });
  const tile = page.locator(`[data-image-id="${imageId}"]`);
  await tile.focus();
  await page.keyboard.press("Enter");

  await expect(tile).toHaveAttribute("aria-expanded", "true");
  await expect(tile).toBeInViewport({ ratio: 1 });
  await expect(tile).toBeFocused();
});

test("at 1024 px a contact's tile opens with Enter and closes with Space on the same tile", async ({ page }) => {
  await page.setViewportSize(NARROW);
  await loginAs(page, fixtureUsers.jonas);
  await page.goto("/find-images");
  // Pinned by its image id, like firstTile: an image another test publishes meanwhile shifts the tiles, and
  // nth(1) would then name another one (DW-17).
  const imageId = (await tiles(page).nth(1).getAttribute("data-image-id"))!;
  const second = wall(page).locator(`[data-image-id="${imageId}"]`);
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`image=${imageId}`));
  await expect(second).toHaveAttribute("aria-expanded", "true");
  await expect(wall(page).locator(".wall-details .details-panel")).toBeVisible();
  expect((await itemsAfter(page, imageId)).next).toBe("wall-details");

  await second.focus();
  await page.keyboard.press(" ");
  await expect(page).not.toHaveURL(/image=/);
  await expect(wall(page).locator(".wall-details")).toHaveCount(0);
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute("aria-expanded", "false");
});

test("above 1240 px the panel stays beside the wall, with no aria-expanded and no Close details", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await loginAs(page, fixtureUsers.jonas);
  await page.goto("/find-images");
  const first = await firstTile(page);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(first).not.toHaveAttribute("aria-expanded");
  await expect(page.locator(".library[data-panel='open'] > .details-panel")).toBeVisible();
  await expect(page.getByRole("link", { name: "Close details" })).toHaveCount(0);
});

test("at 1024 px Close details with unsaved Library edits opens the Unsaved dialog, and Discard returns focus to the tile", async ({ page }) => {
  const title = `Inline ${crypto.randomUUID()}`;
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: "fail-inline.png", mimeType: "image/png", buffer: makePng({ title }) });
  await expect(page.getByRole("list", { name: "Files in this batch" }).getByText("Failed", { exact: true })).toBeVisible();
  await page.setViewportSize(NARROW);
  await page.goto(`/library?q=${encodeURIComponent(title)}`);
  const tile = tiles(page).filter({ hasText: title });
  await tile.click();
  const details = wall(page).locator(".wall-details");
  await details.getByRole("button", { name: "Edit" }).click();
  await details.getByLabel("Description").fill("Changed inline.");
  await details.getByRole("link", { name: "Close details" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "You have unsaved changes" })).toBeVisible();
  await expect(page).toHaveURL(/image=/);
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog).toBeHidden();

  // The selected tile itself closes the details too, so it is guarded the same way.
  await tile.click();
  await expect(dialog.getByRole("heading", { name: "You have unsaved changes" })).toBeVisible();
  await expect(page).toHaveURL(/image=/);
  await dialog.getByRole("button", { name: "Discard" }).click();
  await expect(page).not.toHaveURL(/image=/);
  await expect(tile).toBeFocused();
});

test("a contact turns off Show captions: captions are hidden visually only, and the choice holds on another device", async ({ browser }) => {
  const contact = await createClientWithContact(browser, "Captions");
  const page = contact.page;
  await page.goto("/find-images");
  const captionsSwitch = page.getByRole("switch", { name: "Show captions" });
  await expect(captionsSwitch).toBeChecked();
  const first = await firstTile(page);
  const title = (await first.locator(".wall-tile-title").textContent())!;
  const gapOn = await wall(page).evaluate((list) => getComputedStyle(list).rowGap);

  const saved = page.waitForResponse((response) => response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  await captionsSwitch.uncheck();
  await saved;
  await expect(page.locator(".wall[data-captions='off']")).toBeVisible();
  const caption = await first.locator(".wall-tile-caption").boundingBox();
  expect(caption!.width).toBeLessThanOrEqual(1);
  await expect(first).toHaveAccessibleName(new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  expect(gapOn).toBe("28px");
  expect(await wall(page).evaluate((list) => getComputedStyle(list).rowGap)).toBe("16px");

  await page.reload();
  await expect(page.getByRole("switch", { name: "Show captions" })).not.toBeChecked();

  // Another device: a fresh browser context and a new login.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/login");
  await fillLogin(otherPage, contact.email, contact.password);
  await expect(otherPage).toHaveURL(/\/overview$/);
  await otherPage.goto("/find-images");
  await expect(otherPage.getByRole("switch", { name: "Show captions" })).not.toBeChecked();
  await expect(otherPage.locator(".wall[data-captions='off']")).toBeVisible();
  await other.close();
  await contact.context.close();
});

test("when the captions choice cannot be saved, the switch goes back and says so", async ({ browser }) => {
  const contact = await createClientWithContact(browser, "Captions fail");
  const page = contact.page;
  await page.goto("/find-images");
  await page.route("**/find-images", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue(),
  );
  const captionsSwitch = page.getByRole("switch", { name: "Show captions" });
  // A click, not uncheck(): the failed save turns the switch back before uncheck() could see it change.
  await captionsSwitch.click();
  await expect(page.getByText("Your caption choice was not saved. Try again.")).toBeVisible();
  await expect(captionsSwitch).toBeChecked();
  await expect(page.locator(".wall[data-captions='off']")).toHaveCount(0);
  await contact.context.close();
});

for (const width of [560, 360]) {
  test(`at ${width} px the walls use the compact rows, the captions switch has its own line, and nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginAs(page, fixtureUsers.jonas);
    for (const path of ["/find-images", "/my-images"]) {
      await page.goto(path);
      await expect(tiles(page).first()).toBeVisible();
      expect(await wall(page).evaluate((list) => getComputedStyle(list).rowGap)).toBe("16px");
      expect(await page.locator(".wall").evaluate((element) => getComputedStyle(element).getPropertyValue("--wall-row-height").trim())).toBe("120px");
      const count = (await page.locator(".wall-count").boundingBox())!;
      const captionsSwitch = (await page.locator(".wall-captions").boundingBox())!;
      expect(captionsSwitch.y).toBeGreaterThanOrEqual(count.y + count.height);
      await noHorizontalScroll(page);
      // With inline details open too.
      await tiles(page).first().click();
      await expect(wall(page).locator(".wall-details")).toBeVisible();
      await noHorizontalScroll(page);
    }
  });
}

test("at 360 px the Library with inline details does not scroll sideways", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/library?q=jellyfish");
  await tiles(page).first().click();
  await expect(wall(page).locator(".wall-details").getByRole("heading", { name: "Who can see it" })).toBeVisible();
  await noHorizontalScroll(page);
});
