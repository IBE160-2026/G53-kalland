import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";
import { fixtureUsers } from "../../src/db/seed/fixture.ts";
import { createClientWithContact, get, loginAs, publishImage, type FactoryContact } from "./helpers.ts";

// The edge rules of the access table and SC-1, through real routes (Story 4.6, FR-22, NFR-2a, AD-7).
// Runs in the "app" project: every test makes its own clients, contacts and images with the fixture
// factories, so the seeded rows, clients and contacts stay as the access table says (SC-1 reads as Jonas only).
//
// Where each rule is proven:
// - S1 deactivated contact refused on the next request: "S1 ..." below.
// - S2 inactive client refuses its contacts: "S2 ..." below, with one logged-in contact (the guard checks the
//   client's status for every contact's session alike).
// - S3 archived image kept by licence holders, gone for others: "S3 ..." below, and rows A11/A12 in
//   client-access.spec.ts.
// - S4 restricted with an empty list behaves as internal only: row S4 in client-access.spec.ts.
// - S6 a contact on a staff route gets 403 and no data: role-separation.spec.ts.
// - SC-1 no client sees another client's restricted image: "SC-1 ..." below, and row A7 (and A4–A6 as
//   Emil) in client-access.spec.ts.

const NO_MATCH = "No images match your search and filters.";

// An image's page and files.
function imageSurfaces(imageId: string): string[] {
  return [`/find-images?image=${imageId}`, `/api/images/${imageId}/thumbnail`, `/api/images/${imageId}/preview`];
}

// Every client surface for one image: its pages (Find images, My images, checkout), its files and both walls.
function surfaces(imageId: string): string[] {
  return [...imageSurfaces(imageId), `/my-images?image=${imageId}`, `/checkout?image=${imageId}`, "/find-images", "/my-images"];
}

// The first request after the change sends the contact to Login with the inactive message and ends the
// session (sessions.ts deletes a refused session), so every later surface sends them to plain Login. No
// response holds the image. `first` picks which surface meets the inactive check.
async function expectRefusedAsInactive(request: APIRequestContext, imageId: string, title: string, first: string) {
  const paths = [first, ...surfaces(imageId).filter((path) => path !== first)];
  for (const [index, path] of paths.entries()) {
    const response = await get(request, path);
    expect(response.status(), path).toBeGreaterThanOrEqual(300);
    expect(response.status(), path).toBeLessThan(400);
    expect(response.headers().location, path).toMatch(index === 0 ? /\/login\?reason=inactive$/ : /\/login(\?|$)/);
    // The redirect shell repeats the request URL, so the id is looked for only where the URL lacks it.
    const body = await response.text();
    expect(body, path).not.toContain(title);
    if (!path.includes(imageId)) expect(body, path).not.toContain(imageId);
  }
}

async function expectVisible(request: APIRequestContext, imageId: string) {
  for (const path of imageSurfaces(imageId)) expect((await get(request, path)).status(), path).toBe(200);
  expect(await (await get(request, "/find-images")).text()).toContain(`image=${imageId}`);
}

// A new client whose logged-in contact owns one image (restricted to the client and free, as A4).
async function clientWithOwnImage(browser: Browser, prefix: string) {
  const contact = await createClientWithContact(browser, prefix);
  const title = `${prefix} ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, `fail-${prefix.toLowerCase()}.png`, {
    title,
    visibility: "Restricted",
    clients: [contact.clientName],
    price: "Free",
  });
  await expectVisible(contact.page.request, imageId);
  expect(await (await get(contact.page.request, "/my-images")).text()).toContain(`image=${imageId}`);
  // The contact lands on the My images wall, whose prefetches and lazy thumbnails could meet the inactive
  // check before the test's own first request does. The tests use only `contact.page.request`, so the page
  // is parked on a blank page.
  await contact.page.goto("about:blank");
  return { contact, imageId, title };
}

let opened: FactoryContact[] = [];

test.afterEach(async () => {
  for (const contact of opened) await contact.context.close();
  opened = [];
});

test("S1: a contact deactivated mid-session is refused on the next request to any client page or file", async ({ browser, page }) => {
  const { contact, imageId, title } = await clientWithOwnImage(browser, "Deactivated");
  opened.push(contact);

  await loginAs(page, fixtureUsers.ida);
  await page.goto(contact.clientUrl);
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: contact.contactName });
  await row.getByRole("button", { name: `Deactivate ${contact.contactName}` }).click();
  await expect(row.getByText("Inactive", { exact: true })).toBeVisible();

  await expectRefusedAsInactive(contact.page.request, imageId, title, `/api/images/${imageId}/thumbnail`);
});

test("S2: setting a client inactive refuses its logged-in contact on any client page or file", async ({ browser, page }) => {
  const { contact, imageId, title } = await clientWithOwnImage(browser, "Paused");
  opened.push(contact);

  await loginAs(page, fixtureUsers.ida);
  await page.goto(contact.clientUrl);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Set inactive" }).click();
  await expect(main.getByText("Inactive", { exact: true })).toBeVisible();

  await expectRefusedAsInactive(contact.page.request, imageId, title, `/find-images?image=${imageId}`);
});

test("S3: an archived image stays with the client that licensed it and is Not found for every other client", async ({ browser, page }) => {
  const holder = await createClientWithContact(browser, "Holder");
  const other = await createClientWithContact(browser, "Other");
  opened.push(holder, other);
  const title = `Archived licence ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-archived-licence.png", { title, visibility: "Public", price: "Paid" });

  // Before archiving, the other client sees it and may buy it: the control for its Not found below.
  await expectVisible(other.page.request, imageId);
  expect((await get(other.page.request, `/checkout?image=${imageId}`)).status()).toBe(200);

  // The holder licenses it.
  await holder.page.goto(`/checkout?image=${imageId}`);
  await holder.page.getByLabel("I accept the licence terms for this image on behalf of my organisation").check();
  await holder.page.getByRole("button", { name: "Check out" }).click();
  await expect(holder.page.getByRole("heading", { level: 1, name: "Licence recorded" })).toBeVisible();

  // Ida archives it.
  await loginAs(page, fixtureUsers.ida);
  await page.goto(`/library?image=${imageId}`);
  const panel = page.locator(".details-panel");
  await panel.getByRole("button", { name: "More actions: archive" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveText("Image archived");

  // The holder keeps it: page, files, My images (list and page) and search.
  await expectVisible(holder.page.request, imageId);
  expect((await get(holder.page.request, `/my-images?image=${imageId}`)).status()).toBe(200);
  expect(await (await get(holder.page.request, "/my-images")).text()).toContain(`image=${imageId}`);
  expect(await (await get(holder.page.request, `/find-images?q=${encodeURIComponent(title)}`)).text()).toContain(`image=${imageId}`);

  // The other client now gets Not found everywhere, and search finds nothing.
  for (const path of [...imageSurfaces(imageId), `/my-images?image=${imageId}`, `/checkout?image=${imageId}`]) {
    expect((await get(other.page.request, path)).status(), path).toBe(404);
  }
  for (const wall of ["/find-images", "/my-images"]) {
    const search = await (await get(other.page.request, `${wall}?q=${encodeURIComponent(title)}`)).text();
    expect(search, wall).toContain(NO_MATCH);
    expect(search, wall).not.toContain(imageId);
  }
});

test("SC-1: an image restricted to client B is Not found for client A by page, file and search, and B sees it", async ({ browser }) => {
  const clientB = await createClientWithContact(browser, "Client B");
  opened.push(clientB);
  const title = `Only for B ${crypto.randomUUID()}`;
  const imageId = await publishImage(browser, "fail-only-for-b.png", {
    title,
    visibility: "Restricted",
    clients: [clientB.clientName],
    price: "Paid",
  });

  // B sees it, may license it, and finds it by search: the control for A's Not found.
  await expectVisible(clientB.page.request, imageId);
  expect((await get(clientB.page.request, `/checkout?image=${imageId}`)).status()).toBe(200);
  expect(await (await get(clientB.page.request, `/find-images?q=${encodeURIComponent(title)}`)).text()).toContain(`image=${imageId}`);

  // A: Jonas of Fjordkaffe.
  const jonas = await browser.newPage();
  await loginAs(jonas, fixtureUsers.jonas);
  for (const path of [...imageSurfaces(imageId), `/checkout?image=${imageId}`, `/my-images?image=${imageId}`]) {
    const response = await get(jonas.request, path);
    expect(response.status(), path).toBe(404);
    const body = await response.text();
    expect(body, path).not.toContain(title);
    expect(body, path).not.toContain(clientB.clientName);
  }
  for (const wall of ["/find-images", "/my-images"]) {
    const search = await (await get(jonas.request, `${wall}?q=${encodeURIComponent(title)}`)).text();
    expect(search, wall).toContain(NO_MATCH);
    expect(search, wall).not.toContain(imageId);
    const all = await (await get(jonas.request, wall)).text();
    expect(all, wall).not.toContain(imageId);
  }
  await jonas.close();
});
