import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { breakSavedAiKey } from "./db.ts";
import { firstName, get, loginAs } from "./helpers.ts";
import { message } from "./messages.ts";

// Settings → AI (Story 6.3, FR-39, SC-12): the saved key never reaches the browser; the page holds only its
// last 4 characters. Only the key is saved here, never the provider, so the mock stays in use for the
// other tests that upload at the same time. Runs in the "app" project.

const KEY = `sk-ant-e2e-${crypto.randomUUID()}-QRST`;

// Each Settings section has its own status line.
const aiStatus = (page: Page) => page.getByRole("region", { name: message("settings.ai.title") }).getByRole("status");

// The ids in a control's aria-describedby, sorted, so a repeated id shows up as a second entry.
async function describedBy(control: Locator): Promise<string[]> {
  return ((await control.getAttribute("aria-describedby")) ?? "").split(/\s+/).filter(Boolean).sort();
}

// Designsystemet's <ds-field> writes aria-describedby in the browser only, after the DOM changes, so it is
// polled: the control is described by exactly these elements (its hint, and its error if refused), each once.
async function expectDescribedBy(control: Locator, ...descriptions: Locator[]) {
  for (const description of descriptions) await expect(description).toHaveAttribute("id", /\S/);
  const ids = await Promise.all(descriptions.map(async (description) => (await description.getAttribute("id")) ?? ""));
  await expect.poll(() => describedBy(control)).toEqual(ids.sort());
}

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
  await expect(aiStatus(page)).toHaveText(message("settings.ai.savedKey", { last4: "QRST" }));
  await expect(page.getByText(message("settings.ai.key.saved", { last4: "QRST" }))).toBeVisible();
  await expect(key).toHaveValue("");
  expect(body).not.toContain(KEY);
  expect(body).not.toContain(KEY.slice(0, -4));

  const html = await (await get(page.request, "/settings")).text();
  expect(html).toContain("QRST");
  expect(html).not.toContain(KEY);
  expect(html).not.toContain(KEY.slice(0, -4));

  // Typing in the key field after the save hides the saved message, even when the field is emptied again (DW-15).
  await key.fill("sk-ant-unsaved");
  await expect(aiStatus(page)).toHaveText("");
  await key.fill("");
  await expect(aiStatus(page)).toHaveText("");

  await page.getByRole("button", { name: message("settings.ai.key.remove") }).click();
  await expect(aiStatus(page)).toHaveText(message("settings.ai.keyRemoved"));
  await expect(page.getByRole("button", { name: message("settings.ai.key.remove") })).toBeHidden();
  // The e2e app has no environment key.
  await expect(page.getByText(message("settings.ai.key.none"))).toBeVisible();
  // An edit does not undo the removal, so "Key removed." stays.
  await key.fill("sk-ant-unsaved");
  await expect(aiStatus(page)).toHaveText(message("settings.ai.keyRemoved"));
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
  await expect(aiStatus(page)).toHaveText(message("settings.ai.keyRemoved"));
  await expect(page.getByText(message("settings.ai.key.none"))).toBeVisible();
});

test("staff save a model and an effort, which are still chosen after a reload, then reset both to the environment default; the saved status hides once a choice is edited", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const model = page.getByLabel(message("settings.ai.model.label"));
  const effort = page.getByLabel(message("settings.ai.effort.label"));
  const save = page.getByRole("button", { name: message("settings.ai.save") });
  const status = aiStatus(page);

  // The provider is left alone, so the mock stays in use for the tests that upload at the same time.
  await model.selectOption({ label: message("settings.ai.model.options.claude-sonnet-5-5") });
  await effort.selectOption({ label: message("settings.ai.effort.options.high") });
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));

  // An edit after the save hides the message at once, even when the edit is undone (DW-15). Each choice is
  // put back before the next save, so only the values above are saved and the provider stays unsaved.
  await model.selectOption({ label: message("settings.ai.model.options.claude-haiku-5-5") });
  await expect(status).toHaveText("");
  await model.selectOption("claude-sonnet-5-5");
  await expect(status).toHaveText("");
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));

  await effort.selectOption({ label: message("settings.ai.effort.options.low") });
  await expect(status).toHaveText("");
  await effort.selectOption("high");
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));

  const envDefault = page.getByRole("radio", { name: message("settings.ai.environmentDefault", { value: message("settings.ai.provider.options.mock") }) });
  await page.getByRole("radio", { name: message("settings.ai.provider.options.mock"), exact: true }).check();
  await expect(status).toHaveText("");
  await envDefault.check();
  await expect(status).toHaveText("");
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));

  await page.reload();
  await expect(model).toHaveValue("claude-sonnet-5-5");
  await expect(effort).toHaveValue("high");
  await expect(envDefault).toBeChecked();

  await model.selectOption({ value: "" });
  await effort.selectOption({ value: "" });
  await save.click();
  await expect(status).toHaveText(message("settings.ai.saved"));
  await page.reload();
  await expect(model).toHaveValue("");
  await expect(effort).toHaveValue("");
});

// A refused key gets an inline error that the key input is described by, next to its hint (DW-4). The key
// is 1 character too long, so nothing is saved.
test("staff who save a key of 501 characters see an inline error, the key input is described by its hint and the error, and nothing is saved", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: message("settings.ai.title") });
  const key = section.getByLabel(message("settings.ai.key.label"));
  const hint = section.getByText(message("settings.ai.key.hint"));
  await expectDescribedBy(key, hint);
  await expect(key).not.toHaveAttribute("aria-invalid");

  const tooLong = `${"k".repeat(497)}WXYZ`;
  expect(tooLong).toHaveLength(501);
  await key.fill(tooLong);
  await section.getByRole("button", { name: message("settings.ai.save") }).click();
  const error = section.getByText(message("settings.ai.errors.apiKey", { max: 500 }));
  await expect(error).toBeVisible();
  await expect(key).toHaveAttribute("aria-invalid", "true");
  await expectDescribedBy(key, hint, error);
  await expect(key).toHaveValue(tooLong);
  await expect(aiStatus(page)).toHaveText("");

  await page.reload();
  // The reloaded form has rendered, so the absence below is checked against the real page.
  await expect(key).toBeVisible();
  await expect(page.getByText(message("settings.ai.key.saved", { last4: "WXYZ" }))).toHaveCount(0);
});

// Settings → Licence (Story 6.2, FR-40): a refused price and a refused text each get an inline error, and
// nothing is saved. No test here saves a licence price: the other e2e tests assume 90 USD.
test("staff who save a price of 0 and an empty licence text see both inline errors, and nothing changes", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: message("settings.licence.title") });
  const price = section.getByLabel(message("settings.licence.price.label", { currency: "USD" }));
  const text = section.getByLabel(message("settings.licence.text.label"));
  await expect(price).toHaveValue("90");
  const savedText = await text.inputValue();
  expect(savedText.length).toBeGreaterThan(0);
  const priceHint = section.getByText(message("settings.licence.price.hint"));
  const note = section.getByText(message("settings.licence.note"));
  await expect(note).toBeVisible();
  // Before a save, each field is described by its hint only.
  await expectDescribedBy(price, priceHint);
  await expectDescribedBy(text, note);
  await expect(price).not.toHaveAttribute("aria-invalid");

  await price.fill("0");
  await text.fill("   ");
  await section.getByRole("button", { name: message("settings.licence.save") }).click();
  const priceError = section.getByText(message("settings.licence.errors.price", { max: "1000000" }));
  const textError = section.getByText(message("settings.licence.errors.text", { max: "20,000" }));
  await expect(priceError).toBeVisible();
  await expect(textError).toBeVisible();
  await expect(price).toHaveAttribute("aria-invalid", "true");
  await expect(text).toHaveAttribute("aria-invalid", "true");
  // A screen reader hears the hint and the error once each (DW-4).
  await expectDescribedBy(price, priceHint, priceError);
  await expectDescribedBy(text, note, textError);
  await expect(price).toBeFocused();
  await expect(section.getByRole("status")).toHaveText("");

  await page.reload();
  await expect(price).toHaveValue("90");
  await expect(text).toHaveValue(savedText);
});

test("staff who save the licence settings see the saved status, which hides once a field is edited and shows again on the next save", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: message("settings.licence.title") });
  const price = section.getByLabel(message("settings.licence.price.label", { currency: "USD" }));
  const text = section.getByLabel(message("settings.licence.text.label"));
  await expect(price).toHaveValue("90");
  const savedText = await text.inputValue();
  const save = section.getByRole("button", { name: message("settings.licence.save") });
  const status = section.getByRole("status");
  // Nothing changed, so nothing is written: the other tests' 90 USD stays.
  await save.click();
  await expect(status).toHaveText(message("settings.licence.saved"));

  // An edit after the save hides the message at once, even when the edit is undone (DW-10).
  await price.fill("91");
  await expect(status).toHaveText("");
  await price.fill("90");
  await expect(status).toHaveText("");
  // The next save shows it again; the values are the saved ones, so nothing is written.
  await save.click();
  await expect(status).toHaveText(message("settings.licence.saved"));

  await text.fill(`${savedText} edited`);
  await expect(status).toHaveText("");
  await text.fill(savedText);
  await expect(status).toHaveText("");
  await save.click();
  await expect(status).toHaveText(message("settings.licence.saved"));

  await page.reload();
  await expect(price).toHaveValue("90");
  await expect(text).toHaveValue(savedText);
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
