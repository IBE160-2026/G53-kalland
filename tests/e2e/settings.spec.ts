import { expect, test } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { breakSavedAiKey } from "./db.ts";
import { firstName, get, loginAs } from "./helpers.ts";
import { message } from "./messages.ts";

// Settings → AI (Story 6.3, FR-39, SC-12): the saved key never reaches the browser; the page holds only its
// last 4 characters. Only the key is saved here, never the provider, so the mock stays in use for the
// other tests that upload at the same time. Runs in the "app" project.

const KEY = `sk-ant-e2e-${crypto.randomUUID()}-QRST`;

test("staff save a key from the account menu, and the page and the save response hold only its last 4 characters", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.getByRole("button", { name: firstName(fixtureUsers.ida), exact: true }).click();
  await page.getByRole("link", { name: message("settings.title") }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(message("settings.title"));
  await expect(page.getByRole("radio", { name: message("settings.ai.environmentDefault", { value: message("settings.ai.provider.options.mock") }) })).toBeChecked();

  const key = page.getByLabel(message("settings.ai.key.label"));
  await expect(key).toHaveAttribute("type", "password");
  await key.fill(KEY);
  const saveResponse = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/settings");
  await page.getByRole("button", { name: message("settings.ai.save") }).click();
  const body = await (await saveResponse).text();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(message("settings.ai.savedKey", { last4: "QRST" }));
  await expect(page.getByText(message("settings.ai.key.saved", { last4: "QRST" }))).toBeVisible();
  await expect(key).toHaveValue("");
  expect(body).not.toContain(KEY);
  expect(body).not.toContain(KEY.slice(0, -4));

  const html = await (await get(page.request, "/settings")).text();
  expect(html).toContain("QRST");
  expect(html).not.toContain(KEY);
  expect(html).not.toContain(KEY.slice(0, -4));

  await page.getByRole("button", { name: message("settings.ai.key.remove") }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(message("settings.ai.keyRemoved"));
  await expect(page.getByRole("button", { name: message("settings.ai.key.remove") })).toBeHidden();
  // The e2e app has no environment key.
  await expect(page.getByText(message("settings.ai.key.none"))).toBeVisible();
});

test("a saved key that no longer decrypts is shown as unreadable, never as in use, until it is removed", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  await page.getByLabel(message("settings.ai.key.label")).fill(KEY);
  await page.getByRole("button", { name: message("settings.ai.save") }).click();
  await expect(page.getByText(message("settings.ai.key.saved", { last4: "QRST" }))).toBeVisible();

  await breakSavedAiKey();
  await page.reload();
  await expect(page.getByText(message("settings.ai.key.unreadable"))).toBeVisible();
  await expect(page.getByText(message("settings.ai.key.saved", { last4: "QRST" }))).toHaveCount(0);

  await page.getByRole("button", { name: message("settings.ai.key.remove") }).click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(message("settings.ai.keyRemoved"));
  await expect(page.getByText(message("settings.ai.key.none"))).toBeVisible();
});

test("staff save a model and an effort, which are still chosen after a reload, then reset both to the environment default", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const model = page.getByLabel(message("settings.ai.model.label"));
  const effort = page.getByLabel(message("settings.ai.effort.label"));
  const save = page.getByRole("button", { name: message("settings.ai.save") });
  const status = page.getByRole("main").getByRole("status");

  // The provider is left alone, so the mock stays in use for the tests that upload at the same time.
  await model.selectOption({ label: message("settings.ai.model.options.claude-sonnet-5-5") });
  await effort.selectOption({ label: message("settings.ai.effort.options.high") });
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));

  await page.reload();
  await expect(model).toHaveValue("claude-sonnet-5-5");
  await expect(effort).toHaveValue("high");

  await model.selectOption({ value: "" });
  await effort.selectOption({ value: "" });
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));
  await page.reload();
  await expect(model).toHaveValue("");
  await expect(effort).toHaveValue("");
});

test("a contact gets 403 on Settings with no settings data, and has no Settings link", async ({ page }) => {
  await loginAs(page, fixtureUsers.jonas);
  const response = await get(page.request, "/settings");
  expect(response.status()).toBe(403);
  const html = await response.text();
  expect(html).toContain("No access");
  // Data names of the settings view (UI strings are in every page, so they prove nothing).
  for (const name of ["envHasKey", "canStoreKey", "keyUnreadable"]) expect(html).not.toContain(name);
  await page.getByRole("button", { name: firstName(fixtureUsers.jonas), exact: true }).click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await expect(page.getByRole("link", { name: message("settings.title") })).toHaveCount(0);
});
