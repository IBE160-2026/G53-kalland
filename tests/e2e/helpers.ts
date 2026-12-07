import { expect, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { DEMO_PASSWORD, fixtureUsers, type FixtureUser } from "../../src/db/seed/fixture.ts";
import { makePng } from "./png.ts";

// The ids in a control's aria-describedby, sorted, so a repeated id shows up as a second entry.
async function describedBy(control: Locator): Promise<string[]> {
  return ((await control.getAttribute("aria-describedby")) ?? "").split(/\s+/).filter(Boolean).sort();
}

// Designsystemet's <ds-field> writes aria-describedby in the browser only, after the DOM changes, so it is
// polled: the control is described by exactly these elements (its hint, and its error if refused), each once.
export async function expectDescribedBy(control: Locator, ...descriptions: Locator[]) {
  for (const description of descriptions) await expect(description).toHaveAttribute("id", /\S/);
  const ids = await Promise.all(descriptions.map(async (description) => (await description.getAttribute("id")) ?? ""));
  await expect.poll(() => describedBy(control)).toEqual(ids.sort());
}

export async function fillLogin(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

// Logs a fixture user in through the real Login form (AD-7).
export async function loginAs(page: Page, user: FixtureUser) {
  await page.goto("/login");
  await fillLogin(page, user.email, DEMO_PASSWORD);
  await expect(page).toHaveURL(user.role === "staff" ? /\/library$/ : /\/overview$/);
}

// Logs out through the account menu in the top bar (avatar and first name).
export async function logOutVia(page: Page, user: FixtureUser) {
  await page.getByRole("button", { name: firstName(user), exact: true }).click();
  await page.getByRole("button", { name: "Log out" }).click();
}

// The mock keeps a file named `hold-<token>…` generating until it has generated `release-<token>…` (DW-16),
// so a test sees "Generating" however slow the runner is. A fresh token per test, so tests never release
// each other's files.
export function holdToken(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

// Releases the held file: a new batch, in a tab of the page's (staff) context, uploads `release-<token>.png`,
// which the mock answers at once. The held file's generation then finishes.
export async function releaseHold(page: Page, token: string) {
  const tab = await page.context().newPage();
  await tab.goto("/upload");
  await tab.getByLabel("Choose files").setInputFiles({ name: `release-${token}.png`, mimeType: "image/png", buffer: makePng() });
  const row = tab.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: `release-${token}.png` });
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  await tab.close();
}

export function firstName(user: FixtureUser): string {
  return user.name.split(/\s+/)[0];
}

// A GET as the logged-in user of `request`, with the app's Origin and without following redirects, so a
// test sees the status a route answers (Not found, a redirect to Login) rather than where it leads.
export async function get(request: APIRequestContext, path: string) {
  return request.get(path, { headers: { Origin: process.env.APP_ORIGIN ?? "http://localhost:3000" }, maxRedirects: 0 });
}

// A POST as the logged-in user of `request`, with the app's Origin and without following redirects.
export async function post(request: APIRequestContext, path: string) {
  return request.post(path, { headers: { Origin: process.env.APP_ORIGIN ?? "http://localhost:3000" }, maxRedirects: 0 });
}

// Toggle group items are radios inside their labels; the label takes the click.
export async function chooseOption(panel: Locator, option: string) {
  await panel.locator("label", { hasText: new RegExp(`^${option}$`) }).click();
  await expect(panel.getByRole("radio", { name: option })).toBeChecked();
}

// Fixture factories (AD-7): tests that change state make their own clients, contacts and images, never
// touching the seeded access-table rows or the seeded clients.

// As staff, on any page: adds a client and leaves the page on its client page.
export async function addClient(page: Page, name: string) {
  await page.goto("/clients/new");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Billing email").fill("faktura@contacts.example");
  await page.getByLabel("Account manager").selectOption({ label: fixtureUsers.ida.name });
  await page.getByRole("button", { name: "Save client" }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
}

// As staff, on a client page: adds a contact and returns their setup link.
export async function addContact(page: Page, contactName: string, email: string): Promise<string> {
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Add contact" }).click();
  await page.getByLabel("Name").fill(contactName);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Save contact" }).click();
  await expect(main.getByText("Contact added")).toBeVisible();
  const panel = main.getByRole("group", { name: `Setup link for ${contactName}` });
  await expect(panel).toContainText("the app sends no email");
  return panel.getByLabel("Setup link", { exact: true }).inputValue();
}

export type FactoryContact = {
  clientName: string;
  clientUrl: string;
  contactName: string;
  // To log the contact in again elsewhere, e.g. as another device.
  email: string;
  password: string;
  // The contact's own browser context, logged in on Overview. The caller closes it.
  context: BrowserContext;
  page: Page;
};

// As Ida, in a page of its own: adds a new active client with one contact, who sets a password from the
// setup link in a browser context of their own and is left logged in.
export async function createClientWithContact(browser: Browser, prefix: string): Promise<FactoryContact> {
  const unique = crypto.randomUUID().slice(0, 8);
  const clientName = `${prefix} ${unique} AS`;
  const contactName = `${prefix} Contact ${unique}`;
  const ida = await browser.newPage();
  await loginAs(ida, fixtureUsers.ida);
  await addClient(ida, clientName);
  const clientUrl = new URL(ida.url()).pathname;
  const email = `contact-${unique}@factory.example`;
  const password = `factory-password-${unique}`;
  const link = await addContact(ida, contactName, email);
  await ida.close();

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await page.getByLabel("New password").fill(password);
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  return { clientName, clientUrl, contactName, email, password, context, page };
}

export type ImageAccess = {
  title?: string;
  visibility: "Internal" | "Restricted" | "Public";
  // Client names for Restricted.
  clients?: string[];
  price: "Free" | "Paid";
};

// As Ida, in a page of its own: uploads one PNG, gives it the visibility, clients and price, publishes it
// (confirming the missing-metadata dialog when it shows) and returns the image id, read from the file
// row's thumbnail. A `fail-` file name keeps the embedded title, so a unique title finds the tile;
// otherwise the mock succeeds and the title is its placeholder.
export async function publishImage(
  browser: Browser,
  filename: string,
  access: ImageAccess,
  buffer: Buffer = makePng({ title: access.title }),
): Promise<string> {
  const page = await browser.newPage();
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/upload");
  await page.getByLabel("Choose files").setInputFiles({ name: filename, mimeType: "image/png", buffer });
  const row = page.getByRole("list", { name: "Files in this batch" }).getByRole("listitem").filter({ hasText: filename });
  await expect(row.getByText(/^(Ready|Failed)$/)).toBeVisible();
  const src = (await row.locator("img").getAttribute("src")) ?? "";
  const imageId = /\/api\/images\/([0-9a-f-]{36})\/thumbnail/.exec(src)?.[1];
  if (!imageId) throw new Error(`No image id in the thumbnail URL ${src}.`);

  await page.goto(`/library?image=${imageId}`);
  const panel = page.locator(".details-panel");
  await panel.getByRole("button", { name: "Edit" }).click();
  await chooseOption(panel, access.visibility);
  for (const client of access.clients ?? []) {
    await panel.getByLabel("Add client").selectOption({ label: client });
    await expect(panel.getByRole("button", { name: `Remove ${client}` })).toBeVisible();
  }
  await chooseOption(panel, access.price);
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(panel.getByRole("status")).toHaveText("Changes saved");
  await panel.getByRole("button", { name: "Publish this image" }).click();
  const dialog = page.getByRole("dialog");
  const published = panel.getByText("Published", { exact: true });
  await expect(dialog.or(published)).toBeVisible();
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(published).toBeVisible();
  await page.close();
  return imageId;
}

// A public, paid image (see publishImage).
export async function publishPaidImage(browser: Browser, filename: string, title?: string, buffer?: Buffer): Promise<string> {
  return publishImage(browser, filename, { title, visibility: "Public", price: "Paid" }, buffer);
}

// The checkout's terms checkbox (Story 5.6).
export const CART_TERMS = "I accept the licence terms for these images on behalf of my organisation";

// As a logged-in contact: adds a buyable image to their cart from its Details panel, and waits until the
// panel says it is in the cart.
export async function addToCart(page: Page, imageId: string) {
  await page.goto(`/find-images?image=${imageId}`);
  const panel = page.locator(".details-panel");
  await panel.getByRole("button", { name: "Add to cart" }).click();
  await expect(panel.getByRole("link", { name: "View cart" })).toBeVisible();
}

// As a logged-in contact: buys a paid image through the cart (adds it, accepts the terms and checks the
// cart out) and returns the confirmation URL. Checking out takes every line in the contact's cart, and a
// fixture contact's cart is shared by tests running in parallel, so tests buy as a fresh contact
// (createClientWithContact) unless they need a fixture contact.
export async function buyThroughCart(page: Page, imageId: string): Promise<string> {
  await addToCart(page, imageId);
  await page.goto("/checkout");
  await page.getByLabel(CART_TERMS).check();
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/checkout\/confirmation\?licence=[0-9a-f-]{36}/);
  return page.url();
}
