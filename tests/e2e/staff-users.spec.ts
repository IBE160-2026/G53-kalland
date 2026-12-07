import { expect, test } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { fillLogin, loginAs } from "./helpers.ts";
import { message } from "./messages.ts";

// Settings → Staff users (Story 2.6, FR-3, FR-4, FR-5): staff add a colleague, who sets a password from the
// copied setup link and lands on the staff pages; deactivating refuses the colleague's next request, and
// reactivating lets them log in. Never deactivates the seeded Ida or Per, whom other tests log in as. The
// last-active rule (S9) and the refusal to deactivate yourself are tested in the accounts module, the
// last-active rule on a tenant of its own. Runs in the "app" project.

test("staff add a colleague who sets a password from the link; deactivating refuses them and reactivating lets them back in", async ({ page, browser }) => {
  // The test origin is not a secure context, so the browser has no Clipboard API; stand in for it.
  await page.addInitScript(() => {
    const written: string[] = [];
    Object.defineProperty(window, "copiedTexts", { value: written });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void written.push(text) } });
  });
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  const main = page.getByRole("main");
  const section = main.getByRole("region", { name: message("staffUsers.title") });
  await expect(section.getByText(message("staffUsers.you", { name: fixtureUsers.ida.name }))).toBeVisible();
  // Nobody deactivates themselves: Ida's own row offers no Deactivate, Per's does.
  await expect(section.getByRole("button", { name: message("staffUsers.deactivateLabel", { name: fixtureUsers.ida.name }) })).toHaveCount(0);
  await expect(section.getByRole("button", { name: message("staffUsers.deactivateLabel", { name: fixtureUsers.per.name }) })).toBeVisible();

  await section.getByRole("link", { name: message("staffUsers.add") }).click();
  await expect(page).toHaveURL(/\/settings\/staff\/new$/);
  const name = "Mia Berg";
  const email = `mia-${Date.now()}@agency.example`;
  await page.getByLabel(message("staffUsers.form.name")).fill(name);
  await page.getByLabel(message("staffUsers.form.email")).fill(email);
  await page.getByRole("button", { name: message("staffUsers.form.save") }).click();
  await expect(main.getByText(message("staffUsers.added"))).toBeVisible();
  const link = await main.getByLabel(message("staffUsers.setupLink.label"), { exact: true }).inputValue();
  expect(link).toMatch(/\/setup\/[A-Za-z0-9_-]{43}$/);
  await main.getByRole("button", { name: message("staffUsers.setupLink.copy") }).click();
  await expect(main.getByRole("status")).toHaveText(message("staffUsers.setupLink.copied"));
  expect(await page.evaluate(() => (window as unknown as { copiedTexts: string[] }).copiedTexts)).toEqual([link]);

  // The same email again is refused on the email field, in any letter case.
  await page.goto("/settings/staff/new");
  await page.getByLabel(message("staffUsers.form.name")).fill("Mia Copy");
  await page.getByLabel(message("staffUsers.form.email")).fill(email.toUpperCase());
  await page.getByRole("button", { name: message("staffUsers.form.save") }).click();
  await expect(page.getByText(message("staffUsers.errors.emailTaken"))).toBeVisible();

  // The colleague, in a browser of their own, sets a password and lands on the staff Library.
  const colleagueContext = await browser.newContext();
  const colleague = await colleagueContext.newPage();
  await colleague.goto(link);
  const password = "mia-sets-a-long-password";
  await colleague.getByLabel("New password").fill(password);
  await colleague.getByRole("button", { name: "Set password" }).click();
  await expect(colleague).toHaveURL(/\/library$/);

  await page.goto("/settings");
  const row = section.getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: message("staffUsers.deactivateLabel", { name }) }).click();
  await expect(row.getByText(message("staffUsers.status.inactive"), { exact: true })).toBeVisible();
  // Deactivating ended the colleague's sessions, so their next request goes to Login, and logging in is refused.
  await colleague.reload();
  await expect(colleague).toHaveURL(/\/login\?returnTo=%2Flibrary$/);
  await fillLogin(colleague, email, password);
  await expect(colleague.getByText(message("login.inactive"))).toBeVisible();

  await row.getByRole("button", { name: message("staffUsers.reactivateLabel", { name }) }).click();
  await expect(row.getByText(message("staffUsers.status.active"), { exact: true })).toBeVisible();
  await fillLogin(colleague, email, password);
  await expect(colleague).toHaveURL(/\/library$/);
  await colleagueContext.close();

  // A new setup link from the colleague's row, for a password reset.
  await row.getByRole("button", { name: message("staffUsers.newSetupLinkLabel", { name }) }).click();
  const panel = row.getByRole("group", { name: message("staffUsers.setupLink.title", { name }) });
  const reset = await panel.getByLabel(message("staffUsers.setupLink.label"), { exact: true }).inputValue();
  expect(reset).toMatch(/\/setup\/[A-Za-z0-9_-]{43}$/);
  expect(reset).not.toBe(link);
});

test("staff edit a colleague from Settings; an unknown or malformed id is Not found", async ({ page }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/settings");
  await page.getByRole("link", { name: message("staffUsers.editLabel", { name: fixtureUsers.per.name }) }).click();
  await expect(page).toHaveURL(/\/settings\/staff\/[0-9a-f-]{36}\/edit$/);
  await expect(page.getByLabel(message("staffUsers.form.email"))).toHaveValue(fixtureUsers.per.email);
  await page.getByRole("link", { name: message("staffUsers.form.cancel") }).click();
  await expect(page).toHaveURL(/\/settings$/);

  for (const path of [`/settings/staff/${crypto.randomUUID()}/edit`, "/settings/staff/not-a-uuid/edit"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});
