import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { DEMO_PASSWORD, fixtureUsers, type FixtureUser } from "../../src/db/seed/fixture.ts";
import {
  chooseOption,
  expectDescribedBy,
  fillLogin,
  firstName,
  holdToken,
  loginAs,
  logOutVia,
  publishPaidImage,
  releaseHold,
} from "./helpers.ts";
import { message } from "./messages.ts";
import { makeDamagedPng, makePng, makePngClaimingSize } from "./png.ts";

// The mock provider's labelled placeholder title (src/modules/ai/providers/mock.ts).
const PLACEHOLDER_TITLE = "Placeholder title from the mock AI";
// The mock fails a file named `fail…` as `unavailable` (Story 3.2).
const UNAVAILABLE = message("upload.failure.message", { reason: message("upload.failure.reason.unavailable") });

type UploadFile = { name: string; mimeType: string; buffer: Buffer };

function png(name: string, buffer = makePng()): UploadFile {
  return { name, mimeType: "image/png", buffer };
}

function fileRow(page: Page, name: string) {
  return page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: name });
}

// Ready and published files fold into one group row after the files that need the user (Story 3.6).
// Shows them, so their rows can be checked.
async function showGroup(page: Page) {
  const group = page.getByRole("list", { name: "Files in this batch" }).locator(".file-group button");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "true");
}

async function noHorizontalScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
}

// Files as payloads, or as paths (Playwright refuses payloads over 50 MB; one call cannot mix the two).
async function startBatch(page: Page, files: UploadFile[] | string[], user: FixtureUser = fixtureUsers.ida) {
  await loginAs(page, user);
  await page.goto("/upload");
  await expect(page.getByRole("heading", { level: 1, name: "New batch" })).toBeVisible();
  await expect(page.getByText("Drop JPEG or PNG files here, up to 50 MB each")).toBeVisible();
  await page.getByLabel("Choose files").setInputFiles(files);
}

test("a new batch stores a PNG, replaces its embedded title with the mock AI title, and keeps it on reload", async ({ page }) => {
  await startBatch(page, [png("harbour.png", makePng({ title: "Harbour at dawn" }))]);

  const row = fileRow(page, "harbour.png");
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  await expect(row.getByText(PLACEHOLDER_TITLE, { exact: true })).toBeVisible();
  const thumb = row.locator("img");
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(32);

  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  await expect(page.getByLabel("Add more files")).toBeAttached();
  await expect(page.getByText("or drop JPEG or PNG files anywhere on this page, up to 50 MB each")).toBeVisible();

  await page.reload();
  await expect(fileRow(page, "harbour.png").getByText(PLACEHOLDER_TITLE, { exact: true })).toBeVisible();
  await expect(fileRow(page, "harbour.png").getByText("Ready", { exact: true })).toBeVisible();
});

test("a failed generation shows Failed with its reason and the embedded title, escaped, and the next file ends Ready", async ({ page }) => {
  const title = "Harbour <b>at dawn</b>";
  await startBatch(page, [png("fail-harbour.png", makePng({ title })), png("next.png")]);

  const failed = fileRow(page, "fail-harbour.png");
  await expect(failed.getByText("Failed", { exact: true })).toBeVisible();
  await expect(failed.getByText(title, { exact: true })).toBeVisible();
  await expect(failed.getByText(UNAVAILABLE, { exact: true })).toBeVisible();
  await expect(failed.locator("b")).toHaveCount(0);
  await showGroup(page);
  await expect(fileRow(page, "next.png").getByText("Ready", { exact: true })).toBeVisible();

  // After a reload the reason comes from the stored failure reason (Story 3.2).
  await page.reload();
  const reloaded = fileRow(page, "fail-harbour.png");
  await expect(reloaded.getByText("Failed", { exact: true })).toBeVisible();
  await expect(reloaded.getByText(title, { exact: true })).toBeVisible();
  await expect(reloaded.getByText(UNAVAILABLE, { exact: true })).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "next.png").getByText("Ready", { exact: true })).toBeVisible();

  // The panel says the same, and the failed draft can still be published (FR-16a).
  await reloaded.getByRole("link").click();
  const panel = page.locator(".details-panel");
  await expect(panel.getByText(UNAVAILABLE, { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Publish this image" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await expect(reloaded.getByText("Published", { exact: true })).toBeVisible();
});

test("a failed file can be tried again from its row, and the to-do list offers the batch retry (Story 3.9)", async ({ page }) => {
  await startBatch(page, [png("fail-retry.png")]);

  const failed = fileRow(page, "fail-retry.png");
  await expect(failed.getByText("Failed", { exact: true })).toBeVisible();
  await expect(sidebar(page).getByRole("button", { name: "Try the failed file again" })).toBeVisible();

  // The mock fails the file again: the row ends Failed with the same reason once the retry is done.
  const retry = failed.getByRole("button", { name: "Try again" });
  await retry.click();
  await expect(failed.getByRole("button", { name: "Trying again – up to 30 seconds per image" })).toHaveCount(0);
  await expect(retry).toBeEnabled();
  await expect(failed.getByText("Failed", { exact: true })).toBeVisible();
  await expect(failed.getByText(UNAVAILABLE, { exact: true })).toBeVisible();
});

test("a failed PNG without metadata is an Untitled image with its file name below", async ({ page }) => {
  await startBatch(page, [png("fail-plain.png")]);
  const row = fileRow(page, "fail-plain.png");
  await expect(row.getByText("Failed", { exact: true })).toBeVisible();
  await expect(row.getByText("Untitled image", { exact: true })).toBeVisible();
  await expect(row.getByText("fail-plain.png", { exact: true })).toBeVisible();
});

test("a text file renamed to .jpg is not added", async ({ page }) => {
  await startBatch(page, [{ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("notes.txt, not an image\n") }]);
  const row = fileRow(page, "x.jpg");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(row.getByText("Not added", { exact: true })).toBeVisible();
  await expect(row.getByText(message("upload.rejected.notImage", { name: "x.jpg" }), { exact: true })).toBeVisible();
});

test("a damaged PNG is not added", async ({ page }) => {
  await startBatch(page, [png("broken.png", makeDamagedPng())]);
  const row = fileRow(page, "broken.png");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(row.getByText(message("upload.rejected.damaged", { name: "broken.png" }), { exact: true })).toBeVisible();
});

test("a file row's thumbnail is named by its file, and the Details panel image by its title when it has no alt text (NFR-5a)", async ({ page }) => {
  const title = `Alt ${crypto.randomUUID()}`;
  await startBatch(page, [png("fail-alt.png", makePng({ title }))]);
  const row = fileRow(page, "fail-alt.png");
  await expect(row.getByText("Failed", { exact: true })).toBeVisible();
  await expect(row.locator("img")).toHaveAttribute("alt", "fail-alt.png");
  await row.locator("a.file-row-body").click();
  await expect(page.locator(".details-panel .panel-loupe img")).toHaveAttribute("alt", title);
});

test("the same bytes again are already in the library, with a link to and a card of the existing image", async ({ page }) => {
  // A failed file keeps its embedded title, so the existing image has a title no other test uses.
  const title = `Original ${crypto.randomUUID()}`;
  const bytes = makePng({ title });
  await startBatch(page, [png("fail-original.png", bytes)]);
  await expect(fileRow(page, "fail-original.png").getByText("Failed", { exact: true })).toBeVisible();
  const batchUrl = page.url();

  await page.getByLabel("Add more files").setInputFiles([png("again.png", bytes)]);
  const row = fileRow(page, "again.png");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(row.getByText(message("upload.rejected.duplicate", { name: "again.png" }), { exact: true })).toBeVisible();
  const open = row.getByRole("link", { name: "Open the existing image" });
  await expect(open).toHaveAttribute("href", /^\/library\?image=[0-9a-f-]{36}$/);
  const libraryHref = (await open.getAttribute("href"))!;
  expect(await legendCount(page, "not added")).toBe("1");

  // Selecting the row opens the context alert with a card of the existing image (UX-DR-32).
  await row.locator("a.file-row-body").click();
  await expect(page).toHaveURL(/&duplicate=[\w-]+$/);
  const panel = page.getByRole("region", { name: "again.png" });
  await expect(panel.getByText("again.png is already in the library.", { exact: true })).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open the existing image" })).toHaveAttribute("href", libraryHref);
  const card = panel.locator(".existing-card");
  await expect(card.getByText(title, { exact: true })).toBeVisible();
  await expect(card.getByText("Draft", { exact: true })).toBeVisible();
  await expect(card.getByText("Internal only", { exact: true })).toBeVisible();
  await expect(card.getByText("Free", { exact: true })).toBeVisible();
  await expect.poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(32);
  // The twin has no alt text (a failed file), so the card thumbnail's alt is its title (NFR-5a).
  await expect(card.locator("img")).toHaveAttribute("alt", title);

  // Remove from this list: the row leaves the list and the counts, and the panel closes.
  await panel.getByRole("button", { name: "Remove from this list" }).click();
  await expect(row).toHaveCount(0);
  await expect(page).toHaveURL(batchUrl);
  await expect(page.locator(".details-panel")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Batch progress" }).getByText("not added")).toHaveCount(0);

  // The link opens the existing image in the Library.
  await page.goto(libraryHref);
  await expect(page.getByRole("region", { name: title }).getByText("fail-original.png")).toBeVisible();
});

test("the card of a duplicate shows a published paid twin with its status, visibility and price per licence", async ({ browser, page }) => {
  const title = `Paid twin ${crypto.randomUUID()}`;
  const bytes = makePng({ title });
  await publishPaidImage(browser, "fail-paid-twin.png", title, bytes);
  await startBatch(page, [png("paid-again.png", bytes)]);
  const row = fileRow(page, "paid-again.png");
  await expect(row.getByText("paid-again.png is already in the library.", { exact: true })).toBeVisible();
  await row.locator("a.file-row-body").click();
  const card = page.getByRole("region", { name: "paid-again.png" }).locator(".existing-card");
  await expect(card.getByText(title, { exact: true })).toBeVisible();
  await expect(card.getByText("Published", { exact: true })).toBeVisible();
  await expect(card.getByText("Public", { exact: true })).toBeVisible();
  await expect(card.getByText("90 USD per licence, ex VAT", { exact: true })).toBeVisible();
});

test("at 360 px the card of a paid duplicate fits, so the page does not scroll sideways", async ({ browser, page }) => {
  const title = `Narrow twin ${crypto.randomUUID()}`;
  const bytes = makePng({ title });
  await publishPaidImage(browser, "fail-narrow-twin.png", title, bytes);
  await page.setViewportSize({ width: 360, height: 800 });
  await startBatch(page, [png("narrow-again.png", bytes)]);
  await fileRow(page, "narrow-again.png").locator("a.file-row-body").click();
  const card = page.getByRole("region", { name: "narrow-again.png" }).locator(".existing-card");
  await expect(card.getByText("90 USD per licence, ex VAT", { exact: true })).toBeVisible();
  await noHorizontalScroll(page);
});

test("of two identical files in one batch, exactly one is stored and the other points to it", async ({ page }) => {
  const title = `Twin ${crypto.randomUUID()}`;
  const bytes = makePng({ title });
  await startBatch(page, [png("fail-twin-1.png", bytes), png("fail-twin-2.png", bytes)]);
  await expect(fileRow(page, "fail-twin-1.png").getByText("Failed", { exact: true })).toBeVisible();
  const second = fileRow(page, "fail-twin-2.png");
  await expect(second.getByText("fail-twin-2.png is already in the library.", { exact: true })).toBeVisible();
  await second.locator("a.file-row-body").click();
  await expect(page.getByRole("region", { name: "fail-twin-2.png" }).locator(".existing-card").getByText(title, { exact: true })).toBeVisible();
});

test("rejected files never stop the other files in the batch", async ({ page }) => {
  await startBatch(page, [
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") },
    png("corrupt.png", makeDamagedPng()),
    png("good.png"),
  ]);
  await expect(page.getByRole("list", { name: "Files in this batch" }).locator(".file-row")).toHaveCount(3);
  await expect(fileRow(page, "notes.jpg").getByText("Rejected", { exact: true })).toBeVisible();
  await expect(fileRow(page, "corrupt.png").getByText("Rejected", { exact: true })).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "good.png").getByText("Ready", { exact: true })).toBeVisible();

  // Choosing "not added" focuses the first of those rows, which is not a link (Story 3.6).
  await sidebar(page).getByRole("button", { name: /not added/ }).click();
  await expect(fileRow(page, "notes.jpg").locator(".file-row-body")).toBeFocused();
});

test("the upload route refuses a foreign Origin", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  const response = await page.request.put("/api/images/019ab0c0-0000-7000-8000-00000000dead/file", {
    data: makePng(),
    headers: { origin: "http://evil.example", "content-type": "application/octet-stream" },
  });
  expect(response.status()).toBe(403);
});

test("each file shows a row with the Uploading tag at once, before its upload completes", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/images/*/file", async (route: Route) => {
    await held;
    await route.continue();
  });
  await startBatch(page, [png("held.png")]);
  const row = fileRow(page, "held.png");
  await expect(row.getByText("Uploading", { exact: true })).toBeVisible();
  await expect(page.getByText("Keep this page open until the last file has uploaded.", { exact: true })).toBeVisible();
  release();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  await expect(page.getByText("Keep this page open until the last file has uploaded.")).toHaveCount(0);
});

test("a file over 50 MB is not added, and the other files still upload", async ({ page }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "big-"));
  const big = path.join(dir, "big.png");
  const small = path.join(dir, "small.png");
  try {
    await writeFile(big, Buffer.concat([makePng().subarray(0, 8), Buffer.alloc(51 * 1024 * 1024)]));
    await writeFile(small, makePng());
    await startBatch(page, [big, small]);
    const row = fileRow(page, "big.png");
    await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
    await expect(row.getByText("Not added", { exact: true })).toBeVisible();
    await expect(row.getByText(message("upload.rejected.tooLarge", { name: "big.png" }), { exact: true })).toBeVisible();
    await showGroup(page);
    await expect(fileRow(page, "small.png").getByText("Ready", { exact: true })).toBeVisible();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a file over 100 megapixels is not added, and the other files still upload", async ({ page }) => {
  await startBatch(page, [png("huge.png", makePngClaimingSize(20_000, 20_000)), png("fine.png")]);
  const row = fileRow(page, "huge.png");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(row.getByText("Not added", { exact: true })).toBeVisible();
  await expect(row.getByText(message("upload.rejected.tooManyPixels", { name: "huge.png" }), { exact: true })).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "fine.png").getByText("Ready", { exact: true })).toBeVisible();
});

test("an upload whose connection drops says so, and the other files still upload", async ({ page }) => {
  let first = true;
  await page.route("**/api/images/*/file", async (route: Route) => {
    if (first) {
      first = false;
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await startBatch(page, [png("dropped.png"), png("fine.png")]);
  const row = fileRow(page, "dropped.png");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(
    row.getByText("dropped.png was not uploaded: the connection was lost. Add the file again.", { exact: true }),
  ).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "fine.png").getByText("Ready", { exact: true })).toBeVisible();
});

test("a PNG over 10 MB uploads, so the proxy body cap does not apply to the upload route", async ({ page }) => {
  const bytes = makePng({ width: 2000, height: 2000 });
  expect(bytes.length).toBeGreaterThan(10 * 1024 * 1024);
  await startBatch(page, [png("large.png", bytes)]);
  await expect(fileRow(page, "large.png").getByText("Ready", { exact: true })).toBeVisible({ timeout: 30_000 });
});

test("after a reload, a row whose upload never finished says the connection was lost", async ({ page }) => {
  await page.route("**/api/images/*/file", () => {
    // Held: never answered, as when the tab is closed mid-upload.
  });
  await startBatch(page, [png("unfinished.png")]);
  await expect(fileRow(page, "unfinished.png").getByText("Uploading", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Leaving while a file uploads asks first; accept, as closing the tab would.
  page.on("dialog", (dialog) => dialog.accept());
  await page.reload();
  const row = fileRow(page, "unfinished.png");
  await expect(row.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(
    row.getByText("unfinished.png was not uploaded: the connection was lost. Add the file again.", { exact: true }),
  ).toBeVisible();
});

test("a batch id that is not a UUID or does not exist gives a fresh page", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  for (const url of ["/upload?batch=not-a-uuid", "/upload?batch=019ab0c0-0000-7000-8000-00000000dead"]) {
    const response = await page.goto(url);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "New batch" })).toBeVisible();
    await expect(page.getByText("Drop JPEG or PNG files here, up to 50 MB each")).toBeVisible();
  }
});

// Dispatches a drop of one generated PNG on the element, as a file dragged from the desktop would.
async function dropPng(page: Page, selector: string, name: string) {
  const bytes = [...makePng()];
  const dataTransfer = await page.evaluateHandle(
    ({ bytes, name }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: "image/png" }));
      return transfer;
    },
    { bytes, name },
  );
  await page.locator(selector).first().dispatchEvent("dragover", { dataTransfer });
  await page.locator(selector).first().dispatchEvent("drop", { dataTransfer });
}

// A real drop on the drop zone lands on the native file input, which covers the zone and fires
// `change` (covered by every setInputFiles test). A script cannot trigger that native handling, so this
// checks the two halves: the input covers the zone, and the zone adds nothing on its own (a drop
// handler there once added every dropped file twice).
test("the drop zone leaves dropped files to its file input, so each is added once", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");

  // The input fills the zone inside its 2 px dashed border.
  const zone = (await page.locator(".drop-zone").boundingBox())!;
  const input = (await page.locator(".drop-zone input[type=file]").boundingBox())!;
  expect(input.width).toBeGreaterThanOrEqual(zone.width - 4);
  expect(input.height).toBeGreaterThanOrEqual(zone.height - 4);

  await dropPng(page, ".drop-zone input[type=file]", "dropped-on-zone.png");
  await dropPng(page, ".drop-zone", "dropped-on-zone.png");
  await expect(page.getByText("dropped-on-zone.png")).toHaveCount(0);
});

test("once the batch has rows, a file dropped anywhere on the page is uploaded once", async ({ page }) => {
  await startBatch(page, [png("first.png")]);
  await expect(fileRow(page, "first.png").getByText("Ready", { exact: true })).toBeVisible();

  await dropPng(page, "h1", "dropped-on-page.png");
  await expect(fileRow(page, "dropped-on-page.png").getByText("Ready", { exact: true })).toBeVisible();
  await expect(fileRow(page, "dropped-on-page.png")).toHaveCount(1);
});

// Story 3.1: the batch list, the to-do list and progress, other staff's batches, publishing from Upload.

function sidebar(page: Page) {
  return page.getByRole("complementary", { name: "Batches and to-do" });
}

// The count before a to-do label, and the count before the same words in the progress legend.
async function todoCount(page: Page, label: string): Promise<string> {
  const item = sidebar(page).locator(".todo-list li").filter({ hasText: label });
  return (await item.locator(".todo-number").textContent()) ?? "";
}
async function legendCount(page: Page, label: string): Promise<string> {
  const item = page.getByRole("list", { name: "Batch progress" }).getByRole("listitem").filter({ hasText: label });
  return (await item.locator("b").textContent()) ?? "";
}

test("the batch shows in Your batches, and its to-do counts match the progress legend", async ({ page }) => {
  await startBatch(page, [
    png("ok.png"),
    png("fail-one.png"),
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") },
  ]);
  await expect(fileRow(page, "fail-one.png").getByText("Failed", { exact: true })).toBeVisible();
  await expect(fileRow(page, "notes.jpg").getByText("Rejected", { exact: true })).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "ok.png").getByText("Ready", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: /^Batch from \d{1,2} \w{3,4}, \d{2}:\d{2}$/ })).toBeVisible();

  for (const [label, n] of [["failed", "1"], ["ready to publish", "1"], ["not added", "1"]]) {
    expect(await todoCount(page, label)).toBe(n);
    expect(await legendCount(page, label)).toBe(n);
  }

  const own = sidebar(page).locator("section").filter({ has: page.getByRole("heading", { name: "Your batches" }) });
  const current = own.locator(`a[href="${new URL(page.url()).pathname}${new URL(page.url()).search}"]`);
  await expect(current).toHaveAttribute("aria-current", "page");
  // Stored: the ready and the failed file; the rejected one was never stored.
  await expect(current).toContainText(/Today, 1 needs you/);
  await expect(current).toContainText("2 files");
  await expect(sidebar(page).getByRole("link", { name: "New batch" })).toBeVisible();
});

test("another staff user opens the batch without the drop bar, and publishes a file from it", async ({ browser, page }) => {
  await startBatch(page, [png("for-per.png"), png("fail-for-per.png")]);
  await expect(fileRow(page, "fail-for-per.png").getByText("Failed", { exact: true })).toBeVisible();
  await showGroup(page);
  await expect(fileRow(page, "for-per.png").getByText("Ready", { exact: true })).toBeVisible();
  const batchUrl = page.url();

  const per = await browser.newPage();
  await loginAs(per, fixtureUsers.per);
  await per.goto(batchUrl);
  await expect(per.getByRole("heading", { level: 1, name: /^Ida Berg: Batch from / })).toBeVisible();
  await expect(per.getByText("Only Ida Berg can add files to this batch.")).toBeVisible();
  await expect(per.getByLabel("Add more files")).toHaveCount(0);
  await expect(per.getByLabel("Choose files")).toHaveCount(0);
  await showGroup(per);
  await expect(fileRow(per, "for-per.png").getByText("Ready", { exact: true })).toBeVisible();
  const other = sidebar(per).locator("section").filter({ has: per.getByRole("heading", { name: "Other staff" }) });
  const batchHref = new URL(batchUrl).pathname + new URL(batchUrl).search;
  await expect(other.locator(`a[href="${batchHref}"]`)).toContainText(/^Ida Berg: Batch from /);

  // A failed draft lacks metadata: the missing-metadata dialog first, then Published (FR-19a).
  await fileRow(per, "fail-for-per.png").getByRole("link").click();
  await expect(per).toHaveURL(/&image=[0-9a-f-]{36}$/);
  const panel = per.getByRole("region", { name: "Untitled image" });
  await expect(panel.getByText("fail-for-per.png", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Publish this image" }).click();
  const dialog = per.getByRole("dialog");
  await expect(dialog.getByText(/This image is missing: .*alt text/)).toBeVisible();
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(fileRow(per, "fail-for-per.png").getByText("Published", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Publish this image" })).toHaveCount(0);
  expect(await legendCount(per, "published")).toBe("1");

  // Clicking the selected row again deselects it.
  await fileRow(per, "fail-for-per.png").getByRole("link").click();
  await expect(per).toHaveURL(batchUrl);
  await expect(per.getByRole("button", { name: "Publish this image" })).toHaveCount(0);
  await per.close();
});

test("a complete ready draft publishes from Upload without a dialog", async ({ page }) => {
  await startBatch(page, [png("complete.png")]);
  const row = fileRow(page, "complete.png");
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  await row.getByRole("link").click();
  await expect(row.getByRole("link")).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Publish this image" }).click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a batch whose only file was not added opens with the full drop zone", async ({ page }) => {
  await startBatch(page, [{ name: "only.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") }]);
  await expect(fileRow(page, "only.jpg").getByText("Rejected", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: /^Batch from / })).toBeVisible();
  await expect(page.getByText("Drop JPEG or PNG files here, up to 50 MB each")).toBeVisible();
  await expect(page.getByText("Nothing to do yet. Add JPEG or PNG files to start.")).toBeVisible();
});

test("uploads keep going while staff visit the Library, and the uploader sees a percentage", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/images/*/file", async (route: Route) => {
    await held;
    await route.continue();
  });
  await startBatch(page, [png("kept-going.png")]);
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const batchHref = new URL(page.url()).pathname + new URL(page.url()).search;
  const row = fileRow(page, "kept-going.png");
  await expect(row.getByText("Uploading", { exact: true })).toBeVisible();
  // While Playwright holds the route, Chromium reports no upload progress, so the row stays at 0%; the
  // pure merge test covers the percentage itself.
  await expect(row.getByText(/^\d{1,3}% uploaded$/)).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Upload" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New batch" })).toBeVisible();
  await sidebar(page).locator(`a[href="${batchHref}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${batchHref.replace("?", "\\?")}$`));
  await expect(row.getByText("Uploading", { exact: true })).toBeVisible();
  await expect(row.getByText("Rejected", { exact: true })).toHaveCount(0);

  release();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
});

test("closing or reloading the tab while a file uploads asks first", async ({ page }) => {
  await page.route("**/api/images/*/file", () => {
    // Held: never answered.
  });
  await startBatch(page, [png("leaving.png")]);
  await expect(fileRow(page, "leaving.png").getByText("Uploading", { exact: true })).toBeVisible();
  // Browsers ask only on a page the user has interacted with.
  await page.getByRole("heading", { level: 1 }).click();
  const asked = new Promise<string>((resolve) => {
    page.once("dialog", async (dialog) => {
      resolve(dialog.type());
      await dialog.accept();
    });
  });
  await page.reload();
  expect(await asked).toBe("beforeunload");
});

test("Log out while files upload asks first: Stay keeps them going, Log out anyway stops them and ends the session (D-128)", async ({ page }) => {
  let release!: () => void;
  let held = new Promise<void>((resolve) => (release = resolve));
  let fileRequests = 0;
  await page.route("**/api/images/*/file", async (route: Route) => {
    fileRequests += 1;
    await held;
    await route.continue();
  });
  const ida = fixtureUsers.ida;
  const ask = page.getByRole("dialog", { name: message("session.logoutWhileUploading.title") });
  const stay = ask.getByRole("button", { name: message("session.logoutWhileUploading.stay") });
  const trigger = page.getByRole("button", { name: firstName(ida), exact: true });

  await startBatch(page, [png("logout-held.png")]);
  const row = fileRow(page, "logout-held.png");
  await expect(row.getByText("Uploading", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const batchUrl = page.url();

  // Log out opens the dialog instead: still logged in, the safe choice focused.
  await logOutVia(page, ida);
  await expect(ask).toBeVisible();
  const singular = "1 file has not finished uploading. If you log out now, it is not added to the batch.";
  await expect(ask.getByText(singular, { exact: true })).toBeVisible();
  await expect(ask).toHaveAccessibleDescription(singular);
  await expect(stay).toBeFocused();
  expect(page.url()).toBe(batchUrl);

  // Stay closes it with focus back on the account menu; so does Escape. The upload goes on to Ready.
  await stay.click();
  await expect(ask).toBeHidden();
  await expect(trigger).toBeFocused();
  await logOutVia(page, ida);
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(page.url()).toBe(batchUrl);
  await expect(row.getByText("Uploading", { exact: true })).toBeVisible();
  release();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();

  // Nothing uploading: Log out goes at once.
  await logOutVia(page, ida);
  await expect(page).toHaveURL(/\/login$/);

  // A file fully sent and still generating (the mock holds hold- files) is not uploading: no dialog either.
  const token = holdToken();
  const generating = `hold-${token}-logout.png`;
  held = Promise.resolve();
  await startBatch(page, [png(generating)]);
  await expect(fileRow(page, generating).getByText("Generating", { exact: true })).toBeVisible();
  await logOutVia(page, ida);
  await expect(page).toHaveURL(/\/login$/);
  await expect(ask).toBeHidden();
  await loginAs(page, ida);
  await releaseHold(page, token);

  // The last file finishing while the dialog asks closes it as Stay: still logged in, focus on the menu.
  held = new Promise<void>((resolve) => (release = resolve));
  await startBatch(page, [png("logout-ends.png")]);
  const ends = fileRow(page, "logout-ends.png");
  await expect(ends.getByText("Uploading", { exact: true })).toBeVisible();
  await logOutVia(page, ida);
  await expect(ask).toBeVisible();
  release();
  await expect(ask).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(ends.getByText("Ready", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);

  // Two files, one sending and one waiting (held: never answered). Log out anyway aborts the one sending,
  // drops the other and ends the session.
  held = new Promise<void>(() => {});
  const sentBefore = fileRequests;
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles([png("logout-one.png"), png("logout-two.png")]);
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const cancelledBatchUrl = page.url();
  await expect.poll(() => fileRequests).toBe(sentBefore + 1);
  await logOutVia(page, ida);
  await expect(ask.getByText("2 files have not finished uploading. If you log out now, they are not added to the batch.", { exact: true })).toBeVisible();
  const aborted = page.waitForEvent("requestfailed", (request) => /\/api\/images\/[^/]+\/file$/.test(request.url()));
  await ask.getByRole("button", { name: message("session.logoutWhileUploading.confirm") }).click();
  await aborted;
  await expect(page).toHaveURL(/\/login$/);

  // Logged in again on the same page (a queue still running would now send the waiting file), nothing
  // more was sent and the batch shows both files as not added.
  await fillLogin(page, ida.email, DEMO_PASSWORD);
  await expect(page).toHaveURL(/\/library$/);
  await page.goto(cancelledBatchUrl);
  for (const name of ["logout-one.png", "logout-two.png"]) {
    await expect(fileRow(page, name).getByText("Not added", { exact: true })).toBeVisible();
  }
  expect(fileRequests).toBe(sentBefore + 1);
});

// Story 3.3: staff check and correct drafts with autosave.

function details(page: Page) {
  return page.locator(".details-panel");
}

async function selectRow(page: Page, name: string, state = "Ready") {
  const row = fileRow(page, name);
  await expect(row.getByText(state, { exact: true })).toBeVisible();
  await row.locator("a.file-row-body").click();
  await expect(details(page).getByRole("heading", { name: "Check and correct — Changes save as you type" })).toBeVisible();
  return row;
}

test("a title typed in the editor is saved, updates the row, and is there after a reload", async ({ page }) => {
  await startBatch(page, [png("edit-title.png")]);
  const row = await selectRow(page, "edit-title.png");
  const panel = details(page);
  await expect(panel.getByLabel("Title", { exact: true })).toHaveValue(PLACEHOLDER_TITLE);

  await panel.getByLabel("Title", { exact: true }).fill("Boats at dawn");
  await expect(panel.getByRole("status")).toHaveText("Saved");
  await expect(row.getByText("Boats at dawn", { exact: true })).toBeVisible();
  await panel.getByLabel("Place name").fill("Bergen harbour");
  await expect(panel.getByText("Staff only. Clients never see the place.")).toBeVisible();
  await panel.getByLabel("Date taken").fill("2025-06-14");
  await panel.getByLabel("Latitude").fill("60.39");
  await panel.getByLabel("Longitude").fill("5.32");
  await panel.getByLabel("Longitude").blur();
  await expect(panel.getByRole("status")).toHaveText("Saved");

  await page.reload();
  const reloaded = details(page);
  await expect(reloaded.getByLabel("Title", { exact: true })).toHaveValue("Boats at dawn");
  await expect(reloaded.getByLabel("Place name")).toHaveValue("Bergen harbour");
  await expect(reloaded.getByLabel("Date taken")).toHaveValue("2025-06-14");
  await expect(reloaded.getByLabel("Latitude")).toHaveValue("60.39");
  await expect(reloaded.getByLabel("Longitude")).toHaveValue("5.32");
  await expect(reloaded.getByRole("heading", { name: "Camera" })).toBeVisible();
});

test("invalid alt text, dates and positions are refused inline, keep the typed text and are not saved", async ({ page }) => {
  await startBatch(page, [png("edit-invalid.png")]);
  await selectRow(page, "edit-invalid.png");
  const panel = details(page);
  const altText = panel.getByLabel("Alt text", { exact: true });
  const tooLong = "a".repeat(251);
  await altText.fill(tooLong);
  await altText.blur();
  await expect(panel.getByText("Alt text can be at most 250 characters.", { exact: true })).toBeVisible();
  await expect(altText).toHaveValue(tooLong);
  await expect(altText).toHaveAttribute("aria-invalid", "true");
  await expectDescribedBy(
    altText,
    panel.getByText("Describe the image for someone who cannot see it. At most 250 characters.", { exact: true }),
    panel.getByText("Alt text can be at most 250 characters.", { exact: true }),
  );

  await panel.getByLabel("Date taken").fill("2026-02-30");
  await panel.getByLabel("Date taken").blur();
  await expect(panel.getByText("Enter a real date that is not in the future.", { exact: true })).toBeVisible();

  await panel.getByLabel("Latitude").fill("91");
  await panel.getByLabel("Longitude").fill("10");
  await panel.getByLabel("Longitude").blur();
  await expect(panel.getByText("Latitude must be between -90 and 90.", { exact: true })).toBeVisible();
  await panel.getByLabel("Latitude").fill("45");
  await panel.getByLabel("Longitude").fill("");
  await panel.getByLabel("Longitude").blur();
  await expect(panel.getByText("Enter both latitude and longitude, or neither.", { exact: true })).toBeVisible();

  await page.reload();
  const reloaded = details(page);
  await expect(reloaded.getByLabel("Alt text", { exact: true })).toHaveValue("Placeholder alt text from the mock AI provider.");
  await expect(reloaded.getByLabel("Date taken")).toHaveValue("");
  await expect(reloaded.getByLabel("Latitude")).toHaveValue("");
});

test("a failed draft is filled in by hand, stays Failed, and publishes", async ({ page }) => {
  await startBatch(page, [png("fail-by-hand.png")]);
  const row = await selectRow(page, "fail-by-hand.png", "Failed");
  const panel = details(page);
  await panel.getByLabel("Title", { exact: true }).fill("Filled by hand");
  await expect(row.getByText("Filled by hand", { exact: true })).toBeVisible();
  await panel.getByLabel("Description").fill("Written by staff.");
  await panel.getByLabel("Alt text", { exact: true }).fill("A harbour at dawn");
  await panel.getByLabel("New keyword").fill("harbour");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await expect(panel.getByRole("button", { name: "Remove keyword harbour" })).toBeVisible();
  await expect(panel.getByRole("status")).toHaveText("Saved");
  await expect(row.getByText("Failed", { exact: true })).toBeVisible();

  // Every agency field is filled, so it publishes without the missing-metadata dialog.
  await panel.getByRole("button", { name: "Publish this image" }).click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(panel.getByText("Published images are changed in the Library.")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open in the Library" })).toHaveAttribute("href", /^\/library\?image=[0-9a-f-]{36}$/);
  await expect(panel.getByLabel("Title", { exact: true })).toHaveCount(0);
});

test("AI keywords are grouped by category, a duplicate in another letter case is refused with a message, and a chip is removed", async ({ page }) => {
  await startBatch(page, [png("edit-keywords.png")]);
  await selectRow(page, "edit-keywords.png");
  const panel = details(page);
  const keywords = panel.getByRole("group", { name: /^Keywords/ });
  await expect(keywords).toContainText("Keywords (7 of 15)");
  await expect(keywords.getByRole("list", { name: "Place" }).getByText("mock place")).toBeVisible();

  await panel.getByLabel("New keyword").fill("Harbour");
  await panel.getByLabel("New keyword").press("Enter");
  await expect(keywords.getByRole("list", { name: "Other" }).getByText("Harbour", { exact: true })).toBeVisible();
  await panel.getByLabel("New keyword").fill("harbour");
  await panel.getByRole("button", { name: "Add keyword" }).click();
  await expect(panel.getByRole("button", { name: /^Remove keyword harbour$/i })).toHaveCount(1);
  await expect(panel.getByLabel("New keyword")).toHaveValue("harbour");
  await expect(panel.getByLabel("New keyword")).toHaveAccessibleDescription("The keyword Harbour is already in the list.");
  await panel.getByLabel("New keyword").fill("");

  await panel.getByRole("button", { name: "Remove keyword mock place" }).click();
  await expect(panel.getByRole("button", { name: "Remove keyword mock place" })).toHaveCount(0);
  await expect(keywords).toContainText("Keywords (6 of 15)");
  await page.reload();
  await expect(details(page).getByRole("button", { name: "Remove keyword mock place" })).toHaveCount(0);
  await expect(details(page).getByRole("button", { name: "Remove keyword Harbour" })).toBeVisible();
});

test("at 360 px a long keyword chip fits in Upload and in Library edit mode, with its full text in the button name", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await startBatch(page, [png("narrow-keywords.png")]);
  const row = await selectRow(page, "narrow-keywords.png");
  const chip = "Remove keyword mock perspective_composition";
  await expect(details(page).getByRole("button", { name: chip })).toBeVisible();
  await noHorizontalScroll(page);

  const imageId = /\/api\/images\/([0-9a-f-]{36})\/thumbnail/.exec((await row.locator("img").getAttribute("src")) ?? "")?.[1];
  await page.goto(`/library?image=${imageId}`);
  await details(page).getByRole("button", { name: "Edit" }).click();
  await expect(details(page).getByRole("button", { name: chip })).toBeVisible();
  await noHorizontalScroll(page);
});

test("Next image sends the pending save first, selects the next row, and is disabled on the last", async ({ page }) => {
  await startBatch(page, [png("next-1.png"), png("next-2.png")]);
  await expect(fileRow(page, "next-2.png").getByText("Ready", { exact: true })).toBeVisible();
  const first = await selectRow(page, "next-1.png");
  await details(page).getByLabel("Title", { exact: true }).fill("Typed just before Next");
  await details(page).getByRole("button", { name: "Next image" }).click();

  const second = fileRow(page, "next-2.png");
  await expect(second.getByRole("link")).toHaveAttribute("aria-current", "true");
  await expect(details(page).getByText("next-2.png", { exact: true })).toBeVisible();
  await expect(first.getByText("Typed just before Next", { exact: true })).toBeVisible();
  await expect(details(page).getByRole("button", { name: "Next image" })).toBeDisabled();
});

test("at 1000 px the selected row opens as an accordion under it, and Close details closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await startBatch(page, [png("narrow-1.png"), png("narrow-2.png")]);
  await expect(fileRow(page, "narrow-2.png").getByText("Ready", { exact: true })).toBeVisible();
  await selectRow(page, "narrow-1.png");
  const list = page.getByRole("list", { name: "Files in this batch" });
  await expect(page.locator(".details-panel")).toHaveCount(1);
  await expect(list.locator(".details-panel")).toBeVisible();
  // The panel sits between the selected row and the next one.
  const order = await list.locator(":scope > li").evaluateAll((items) =>
    items.map((item) => (item.classList.contains("file-row-details") ? "panel" : (item.textContent ?? "").includes("narrow-1") ? "1" : "2")),
  );
  expect(order).toEqual(["1", "panel", "2"]);
  await expect(page.locator(".panel-loupe")).toHaveCount(0);

  await details(page).getByRole("link", { name: "Close details" }).click();
  await expect(page.locator(".details-panel")).toHaveCount(0);
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
});

test("a save on a stale version says it was not saved, keeps the typed text, and the next try succeeds", async ({ page }) => {
  await startBatch(page, [png("stale-version.png")]);
  const row = await selectRow(page, "stale-version.png");
  // Page B: the same user and draft in a second tab, which moves the version on.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await details(other).getByLabel("Title", { exact: true }).fill("Saved in the other tab");
  await expect(details(other).getByRole("status")).toHaveText("Saved");

  const title = details(page).getByLabel("Title", { exact: true });
  await title.fill("Typed on a stale page");
  await expect(details(page).getByRole("status")).toHaveText("Your change was not saved. Try again.");
  await expect(title).toHaveValue("Typed on a stale page");
  // The refresh brings the other tab's save, and with it the current version.
  await expect(row.getByText("Saved in the other tab", { exact: true })).toBeVisible();
  await expect(title).toHaveValue("Typed on a stale page");

  await title.fill("Typed after the refresh");
  await expect(details(page).getByRole("status")).toHaveText("Saved");
  await expect(row.getByText("Typed after the refresh", { exact: true })).toBeVisible();
  await other.close();
});

test("a draft that is still generating is read-only until its metadata is ready", async ({ page }) => {
  // The mock holds a hold- file in generating until the test releases it.
  const token = holdToken();
  const name = `hold-${token}-generating.png`;
  await startBatch(page, [png(name)]);
  await expect(fileRow(page, name).getByText("Generating", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);

  // Page B (the same user) opens the batch while the file is generating and selects it. Page A shows
  // Generating once the file is sent; the server stores it a moment later, so B reloads until its
  // server-rendered row is generating too (DW-16).
  const other = await page.context().newPage();
  const row = fileRow(other, name);
  await expect(async () => {
    await other.goto(page.url());
    await expect(row.getByText("Generating", { exact: true })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await row.locator("a.file-row-body").click();
  const panel = details(other);
  await expect(panel.getByText("You can check and correct it when the metadata is ready.", { exact: true })).toBeVisible();
  await expect(panel.getByLabel("Title", { exact: true })).toHaveAttribute("readonly", "");
  await expect(panel.getByLabel("Alt text", { exact: true })).toHaveAttribute("readonly", "");
  await expect(panel.getByRole("button", { name: "Add keyword" })).toHaveCount(0);
  await expect(panel.getByLabel("New keyword")).toHaveCount(0);
  await other.close();
  await releaseHold(page, token);
  await expect(fileRow(page, name).getByText("Ready", { exact: true })).toBeVisible();
});

test("Publish right after typing saves the typed title first, so the published image has it", async ({ page }) => {
  await startBatch(page, [png("publish-at-once.png")]);
  const row = await selectRow(page, "publish-at-once.png");
  await details(page).getByLabel("Title", { exact: true }).fill("Typed right before Publish");
  await details(page).getByRole("button", { name: "Publish this image" }).click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row.getByText("Typed right before Publish", { exact: true })).toBeVisible();
  await page.reload();
  await expect(fileRow(page, "publish-at-once.png").getByText("Typed right before Publish", { exact: true })).toBeVisible();
  await expect(fileRow(page, "publish-at-once.png").getByText("Published", { exact: true })).toBeVisible();
});

test("Next image right after a refused value stays on the same row and shows the error", async ({ page }) => {
  await startBatch(page, [png("refused-next-1.png"), png("refused-next-2.png")]);
  await expect(fileRow(page, "refused-next-2.png").getByText("Ready", { exact: true })).toBeVisible();
  const row = await selectRow(page, "refused-next-1.png");
  const altText = details(page).getByLabel("Alt text", { exact: true });
  await altText.fill("a".repeat(251));
  await details(page).getByRole("button", { name: "Next image" }).click();
  await expect(details(page).getByText("Alt text can be at most 250 characters.", { exact: true })).toBeVisible();
  await expect(row.getByRole("link")).toHaveAttribute("aria-current", "true");
  await expect(altText).toHaveValue("a".repeat(251));
  await expect(details(page).getByRole("button", { name: "Next image" })).toBeEnabled();
});

// Story 3.6: files that need you come first.

test("a failed file comes before the folded ready group, and choosing ready to publish opens it and focuses its first row", async ({ page }) => {
  await startBatch(page, [png("order-ready.png"), png("fail-order.png")]);
  await expect(fileRow(page, "fail-order.png").getByText("Failed", { exact: true })).toBeVisible();
  const list = page.getByRole("list", { name: "Files in this batch" });
  const group = list.locator(".file-group button");
  await expect(group).toHaveText(/^1 ready to publish\s*Show$/);
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("2 files, files that need you first", { exact: true })).toBeVisible();
  // The failed file leads; the ready file follows the group row, hidden.
  const order = await list.locator(":scope > li").evaluateAll((items) =>
    items.map((item) => (item.classList.contains("file-group") ? "group" : `${item.getAttribute("data-kind")}${item.hasAttribute("hidden") ? " hidden" : ""}`)),
  );
  expect(order).toEqual(["failed", "group", "ready hidden"]);

  // Keyboard: Enter shows, Space hides, and focus stays on the group row.
  await group.focus();
  await page.keyboard.press("Enter");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(group).toBeFocused();
  await expect(fileRow(page, "order-ready.png").getByText("Ready", { exact: true })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(group).toBeFocused();
  await expect(fileRow(page, "order-ready.png")).toHaveCount(0);

  // Choosing "ready to publish" puts the group first, open, and focuses the ready row.
  const readyItem = sidebar(page).getByRole("button", { name: /ready to publish/ });
  await readyItem.click();
  await expect(readyItem).toHaveAttribute("aria-pressed", "true");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("2 files. At the top: 1 ready to publish", { exact: true })).toBeVisible();
  await expect(fileRow(page, "order-ready.png").locator(".file-row-body")).toBeFocused();
  const chosen = await list.locator(":scope > li").evaluateAll((items) => items.map((item) => item.getAttribute("data-kind") ?? "group"));
  expect(chosen).toEqual(["group", "ready", "failed"]);

  // Back to the usual order folds the group again.
  await page.getByRole("button", { name: "Back to the usual order" }).click();
  await expect(page.locator(".file-list-head p")).toBeFocused();
  await expect(readyItem).toHaveAttribute("aria-pressed", "false");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("2 files, files that need you first", { exact: true })).toBeVisible();
});

// A batch with one ready and one failed file, once both are done; returns the group row's button.
async function readyAndFailed(page: Page, ready: string, failed: string) {
  await startBatch(page, [png(ready), png(failed)]);
  await expect(fileRow(page, failed).getByText("Failed", { exact: true })).toBeVisible();
  const group = page.getByRole("list", { name: "Files in this batch" }).locator(".file-group button");
  await expect(group).toHaveText(/^1 ready to publish\s*Show$/);
  return group;
}

async function rowKinds(page: Page): Promise<string[]> {
  return page
    .getByRole("list", { name: "Files in this batch" })
    .locator(":scope > li")
    .evaluateAll((items) =>
      items.map((item) => (item.classList.contains("file-row-details") ? "details" : (item.getAttribute("data-kind") ?? "group"))),
    );
}

test("choosing the current to-do item again gives the usual order back", async ({ page }) => {
  const group = await readyAndFailed(page, "again-ready.png", "fail-again.png");
  const readyItem = sidebar(page).getByRole("button", { name: /ready to publish/ });
  await readyItem.click();
  await expect(readyItem).toHaveAttribute("aria-pressed", "true");
  expect(await rowKinds(page)).toEqual(["group", "ready", "failed"]);

  await readyItem.click();
  await expect(readyItem).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("2 files, files that need you first", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to the usual order" })).toHaveCount(0);
  await expect(group).toHaveAttribute("aria-expanded", "false");
  expect(await rowKinds(page)).toEqual(["failed", "group", "ready"]);
});

test("Hide with a file inside the group selected deselects it and keeps focus on the group row", async ({ page }) => {
  const group = await readyAndFailed(page, "hide-ready.png", "fail-hide.png");
  const batchUrl = page.url();
  await group.click();
  await fileRow(page, "hide-ready.png").locator("a.file-row-body").click();
  await expect(page).toHaveURL(/&image=[0-9a-f-]{36}$/);
  await expect(details(page)).toHaveCount(1);
  await expect(group).toHaveText(/Hide$/);

  await group.click();
  await expect(page).toHaveURL(batchUrl);
  await expect(details(page)).toHaveCount(0);
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(group).toBeFocused();
  await expect(fileRow(page, "hide-ready.png")).toHaveCount(0);
});

test("Hide while ready to publish is chosen folds the group and gives the usual order back", async ({ page }) => {
  const group = await readyAndFailed(page, "chosen-ready.png", "fail-chosen.png");
  const readyItem = sidebar(page).getByRole("button", { name: /ready to publish/ });
  await readyItem.click();
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("2 files. At the top: 1 ready to publish", { exact: true })).toBeVisible();

  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(readyItem).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("2 files, files that need you first", { exact: true })).toBeVisible();
  await expect(group).toBeFocused();
  expect(await rowKinds(page)).toEqual(["failed", "group", "ready"]);
});

test("a chosen to-do item whose files are all gone leaves the list, and the usual order comes back", async ({ page }) => {
  await readyAndFailed(page, "gone-ready.png", "fail-gone.png");
  const failedItem = sidebar(page).getByRole("button", { name: /^1 failed/ });
  await failedItem.click();
  await expect(failedItem).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("2 files. At the top: 1 failed", { exact: true })).toBeVisible();

  await fileRow(page, "fail-gone.png").locator("a.file-row-body").click();
  await details(page).getByRole("button", { name: "Publish this image" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await expect(fileRow(page, "fail-gone.png").getByText("Published", { exact: true })).toBeVisible();

  await expect(sidebar(page).locator(".todo-list li").filter({ hasText: /failed/ })).toHaveCount(0);
  await expect(page.getByText("2 files, files that need you first", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to the usual order" })).toHaveCount(0);
});

test("a row keeps its place while it is selected, and moves into the group once the user is idle", async ({ page }) => {
  // At 1000 px the panel is an accordion with "Close details".
  await page.setViewportSize({ width: 1000, height: 900 });
  await readyAndFailed(page, "busy-ready.png", "fail-busy.png");
  await fileRow(page, "fail-busy.png").locator("a.file-row-body").click();
  await expect(details(page)).toHaveCount(1);
  await details(page).getByRole("button", { name: "Publish this image" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  // The row itself, not the accordion panel under it, which names the file too.
  await expect(page.locator(".file-row", { hasText: "fail-busy.png" }).getByText("Published", { exact: true })).toBeVisible();
  // Still selected: the published row stays first, before the group row.
  expect(await rowKinds(page)).toEqual(["published", "details", "group", "ready"]);

  await details(page).getByRole("link", { name: "Close details" }).click();
  await expect(details(page)).toHaveCount(0);
  await page.getByRole("heading", { level: 1 }).click();
  // Idle: nothing needs the user any more, so both files are in the open group, in upload order.
  await expect.poll(() => rowKinds(page)).toEqual(["ready", "published"]);
  await expect(page.locator(".file-list-head p")).toHaveText("2 files");
});

// Story 3.7: the new-batch settings are copied onto each image; edited settings overwrite the drafts after
// the confirm dialog, where Escape saves nothing and returns focus to Save.
test("batch settings: a Restricted batch with a keyword reaches its image, and an edited price overwrites the draft", async ({ page, browser }) => {
  const keyword = `shoot-${crypto.randomUUID().slice(0, 8)}`;
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  const form = page.getByRole("region", { name: "Batch settings" });
  await expect(form.getByRole("radio", { name: "Internal" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "Free" })).toBeChecked();
  await expect(form.getByRole("radio", { name: "AI", exact: true })).toBeChecked();
  await expect(form.getByRole("checkbox", { name: "Send place names and positions to the AI" })).toBeChecked();
  await expect(page.getByText("Drop JPEG or PNG files here, up to 50 MB each")).toBeVisible();

  await chooseOption(form, "Restricted");
  await form.getByLabel("Add client").selectOption({ label: "Fjordkaffe AS" });
  await form.getByLabel("New keyword").fill(keyword);
  await form.getByRole("button", { name: "Add keyword" }).click();
  await expect(form.getByRole("button", { name: `Remove keyword ${keyword}` })).toBeVisible();
  await page.getByLabel("Choose files").setInputFiles([png("settings.png")]);

  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const summary = page.locator(".batch-settings-summary");
  await expect(summary).toContainText(`Restricted: Fjordkaffe AS · Free · AI metadata · Place names on · Keywords: ${keyword}`);
  await selectRow(page, "settings.png");
  const panel = details(page);
  await expect(panel.getByText("Fjordkaffe AS", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: `Remove keyword ${keyword}` })).toBeVisible();
  await expect(panel.getByText("Free", { exact: true })).toBeVisible();

  await summary.getByRole("button", { name: "Edit batch settings" }).click();
  const editor = page.getByRole("region", { name: "Batch settings" });
  await chooseOption(editor, "Paid");
  const save = editor.getByRole("button", { name: "Save", exact: true });
  await save.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Overwrite the drafts in this batch?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(save).toBeFocused();
  await expect(panel.getByText("Free", { exact: true })).toBeVisible();

  await save.click();
  await dialog.getByRole("button", { name: "Overwrite drafts" }).click();
  await expect(summary).toContainText("Restricted: Fjordkaffe AS · Paid · AI metadata");
  await expect(panel.getByText(/per licence, ex VAT$/)).toBeVisible();
  await expect(panel.getByText("Fjordkaffe AS", { exact: true })).toBeVisible();

  // Not the owner: another staff user sees the summary, without the edit action.
  const batchUrl = page.url().replace(/&.*$/, "");
  const other = await browser.newContext();
  const perPage = await other.newPage();
  await loginAs(perPage, fixtureUsers.per);
  await perPage.goto(batchUrl);
  await expect(perPage.locator(".batch-settings-summary")).toContainText("Restricted: Fjordkaffe AS · Paid");
  await expect(perPage.getByRole("button", { name: "Edit batch settings" })).toHaveCount(0);
  await other.close();
});

// Story 3.7: place names off and Manual metadata through the form. AI and place names alone never change
// the drafts, so saving them asks nothing.
test("batch settings: place names off reach the summary, and Manual saves without the confirm dialog", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  const form = page.getByRole("region", { name: "Batch settings" });
  await form.getByRole("checkbox", { name: "Send place names and positions to the AI" }).uncheck();
  await page.getByLabel("Choose files").setInputFiles([png("no-places.png")]);

  await expect(page).toHaveURL(/\/upload\?batch=[0-9a-f-]{36}$/);
  const summary = page.locator(".batch-settings-summary");
  await expect(summary).toContainText("Place names off");

  await summary.getByRole("button", { name: "Edit batch settings" }).click();
  const editor = page.getByRole("region", { name: "Batch settings" });
  await chooseOption(editor, "Manual");
  await expect(editor.getByRole("checkbox", { name: "Send place names and positions to the AI" })).toBeDisabled();
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(summary).toContainText("Manual metadata");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
