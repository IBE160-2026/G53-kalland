import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { fixtureClients, fixtureUsers } from "../../src/db/seed/fixture.ts";
import { buyThroughCart, loginAs, publishPaidImage } from "./helpers.ts";
import { clientPages, fill, segmentNames, staffPages, staffRouteHandlers } from "./route-tree.ts";

// Contacts never reach staff routes or data (FR-6, NFR-2a, AD-5, AD-7, S6, Story 2.4). The staff pages,
// staff Route Handlers and client pages are discovered from src/app (route-tree.ts), never listed by hand.
// Runs in the "app" project: it publishes and licenses images of its own.

const KNOWN_STAFF_PAGES = ["/library", "/library/[imageId]", "/upload", "/licences", "/clients", "/settings"];

// What a contact must never see: other clients, their contact, staff, and every client's staff notes.
const LEAKS = [
  fixtureClients.nordlys.name,
  fixtureClients.gammelKunde.name,
  fixtureUsers.emil.email,
  fixtureUsers.ida.name,
  ...Object.values(fixtureClients).map((client) => client.staffNotes),
];

// Staff data names. UI strings (the messages file, with keys such as "staffNotes") are in every page, so
// a page may hold each name only as often as the public Login page does.
const DATA_NAMES = ["staffNotes", "accountManager", "clientNames", "visibility"];

const origin = () => process.env.APP_ORIGIN ?? "http://localhost:3000";

// Test values for dynamic segments: real ids of another client (Nordlys Sykkel AS), its contact (Emil
// Strand), a staff user (Per Lund) and the image Emil licenses, so a leak would show real data. A new
// segment fails the tests by name until it is added here.
const segments: Record<string, string> = {};

// One URL for each client page, by pattern; a new client page fails the HTML test by name until added.
const clientUrls: Record<string, string> = {};

let emilConfirmation: string;
let emilImageTitle: string;
let jonasContext: BrowserContext;
let jonasPage: Page;

function expectNoLeak(body: string, where: string) {
  for (const leak of LEAKS) expect(body, `${where} holds ${leak}`).not.toContain(leak);
}

function count(text: string, word: string): number {
  return text.split(word).length - 1;
}

async function send(request: APIRequestContext, method: string, url: string) {
  const data = ["GET", "HEAD", "DELETE", "OPTIONS"].includes(method) ? undefined : Buffer.from("role-separation");
  return request.fetch(url, { method, headers: { Origin: origin() }, data, maxRedirects: 0 });
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  // Nordlys's and Emil's ids, read from Ida's Clients pages.
  const ida = await browser.newPage();
  await loginAs(ida, fixtureUsers.ida);
  await ida.goto("/clients");
  await ida.getByRole("link", { name: fixtureClients.nordlys.name }).click();
  await expect(ida).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  segments.id = new URL(ida.url()).pathname.split("/")[2];
  const edit = await ida.getByRole("link", { name: `Edit ${fixtureUsers.emil.name}` }).getAttribute("href");
  const contactId = /\/contacts\/([0-9a-f-]{36})\/edit$/.exec(edit ?? "")?.[1];
  if (!contactId) throw new Error(`No contact id in Emil's edit link ${edit}.`);
  segments.contactId = contactId;
  // Per Lund's id, from his Edit link under Settings → Staff users.
  await ida.goto("/settings");
  const editPer = await ida.getByRole("link", { name: `Edit ${fixtureUsers.per.name}` }).getAttribute("href");
  const perId = /\/settings\/staff\/([0-9a-f-]{36})\/edit$/.exec(editPer ?? "")?.[1];
  if (!perId) throw new Error(`No staff user id in Per's edit link ${editPer}.`);
  segments.userId = perId;
  await ida.close();

  const buyableTitle = `Role buyable ${crypto.randomUUID()}`;
  const buyable = await publishPaidImage(browser, "fail-role-buyable.png", buyableTitle);
  const jonasImage = await publishPaidImage(browser, "fail-role-jonas.png", `Role Jonas ${crypto.randomUUID()}`);
  emilImageTitle = `Role Emil ${crypto.randomUUID()}`;
  const emilImage = await publishPaidImage(browser, "fail-role-emil.png", emilImageTitle);
  segments.imageId = emilImage;

  const emil = await browser.newPage();
  await loginAs(emil, fixtureUsers.emil);
  const confirmation = new URL(await buyThroughCart(emil, emilImage));
  emilConfirmation = `${confirmation.pathname}${confirmation.search}`;
  await emil.close();

  jonasContext = await browser.newContext();
  jonasPage = await jonasContext.newPage();
  await loginAs(jonasPage, fixtureUsers.jonas);
  const jonasConfirmation = new URL(await buyThroughCart(jonasPage, jonasImage));

  clientUrls["/overview"] = "/overview";
  clientUrls["/my-images"] = "/my-images";
  clientUrls["/find-images"] = `/find-images?image=${buyable}`;
  clientUrls["/cart"] = "/cart";
  clientUrls["/checkout"] = "/checkout";
  clientUrls["/checkout/confirmation"] = `${jonasConfirmation.pathname}${jonasConfirmation.search}`;
  clientUrls["/licence-history"] = "/licence-history";
});

test.afterAll(async () => {
  await jonasContext?.close();
});

test("the route tree holds every known staff page and a staff Route Handler", () => {
  const patterns = staffPages().map((page) => page.pattern);
  for (const known of KNOWN_STAFF_PAGES) expect(patterns).toContain(known);
  expect(staffRouteHandlers().map((route) => route.pattern)).toContain("/api/images/[id]/file");
  expect(clientPages().length).toBeGreaterThanOrEqual(4);
});

test("every staff page answers a contact 403 with no staff data (S6)", async () => {
  for (const page of staffPages()) {
    const url = fill(page.pattern, segments);
    const response = await send(jonasPage.request, "GET", url);
    expect(response.status(), `${page.file} as Jonas`).toBe(403);
    const html = await response.text();
    expect(html, url).toContain("No access");
    expect(html, url).not.toContain(emilImageTitle);
    expectNoLeak(html, url);
  }
});

test("every staff Route Handler answers a contact 403 with no data, for each method it exports (S6)", async () => {
  for (const route of staffRouteHandlers()) {
    expect(route.methods.length, `${route.file} exports no HTTP method`).toBeGreaterThan(0);
    const url = fill(route.pattern, segments);
    for (const method of route.methods) {
      const response = await send(jonasPage.request, method, url);
      expect(response.status(), `${method} ${url} as Jonas`).toBe(403);
      expectNoLeak(await response.text(), `${method} ${url}`);
    }
  }
});

// The control for the two tests above: the same URLs give staff the data the leak checks look for.
test("the same staff pages give Ida 200 and the data a contact must not see", async ({ browser }) => {
  const ida = await browser.newPage();
  await loginAs(ida, fixtureUsers.ida);
  for (const page of staffPages()) {
    const response = await send(ida.request, "GET", fill(page.pattern, segments));
    expect(response.status(), `${page.file} as Ida`).toBe(200);
  }
  // A staff Route Handler must let staff past its guard, or its 403 to a contact proves nothing.
  for (const route of staffRouteHandlers()) {
    for (const method of route.methods) {
      const response = await send(ida.request, method, fill(route.pattern, segments));
      expect(response.status(), `${method} ${route.file} as Ida`).not.toBe(403);
    }
  }
  const client = await (await send(ida.request, "GET", fill("/clients/[id]", segments))).text();
  for (const shown of [fixtureClients.nordlys.name, fixtureClients.nordlys.staffNotes, fixtureUsers.emil.email, fixtureUsers.ida.name]) {
    expect(client).toContain(shown);
  }
  const image = await (await send(ida.request, "GET", fill("/library/[imageId]", segments))).text();
  expect(image).toContain(emilImageTitle);
  await ida.close();
});

test("a new dynamic segment without a test value fails by name", () => {
  for (const page of [...staffPages(), ...staffRouteHandlers()]) {
    for (const name of segmentNames(page.pattern)) expect(segments, `[${name}] in ${page.file}`).toHaveProperty(name);
  }
  expect(() => fill("/clients/[newSegment]", segments)).toThrow("[newSegment]");
});

test("every client page holds no other client, staff user, staff notes or staff data names", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const loginResponse = await anonymous.request.get("/login", { maxRedirects: 0 });
  expect(loginResponse.status()).toBe(200);
  const login = await loginResponse.text();
  await anonymous.close();
  for (const page of clientPages()) {
    const url = clientUrls[page.pattern];
    expect(url, `${page.file} has no URL in the role-separation test: add one to clientUrls`).toBeDefined();
    const response = await send(jonasPage.request, "GET", url);
    expect(response.status(), url).toBe(200);
    const html = await response.text();
    expectNoLeak(html, url);
    for (const name of DATA_NAMES) {
      expect(count(html, name), `${url} holds the data name ${name}`).toBeLessThanOrEqual(count(login, name));
    }
  }
});

test("another client's licence confirmation is Not found for a contact, with no data", async () => {
  const response = await send(jonasPage.request, "GET", emilConfirmation);
  expect(response.status()).toBe(404);
  const html = await response.text();
  expect(html).not.toContain(emilImageTitle);
  expectNoLeak(html, "Emil's confirmation");
});
