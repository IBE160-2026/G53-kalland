import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Browser } from "@playwright/test";
import { exiftool } from "exiftool-vendored";
import {
  fixtureClients,
  fixtureImages,
  fixtureUsers,
  SEED_IMAGE_COUNT,
  type FixtureClientKey,
  type FixtureImage,
  type FixtureImageKey,
} from "../../src/db/seed/fixture.ts";
import { IDENTIFYING_TAG, LOCATION_TAG } from "../../src/modules/media/location-check.ts";
import { countClientLicences } from "./db.ts";
import { get, loginAs, post } from "./helpers.ts";

// The access table through the real routes (AD-7, Stories 1.8 and 4.6): every row, as a contact of each
// client, through the image page, cart offer, thumbnail, preview, client copy, My images, Find images, counts
// and search.
// Runs in the "seeded library" project, while the test database holds only the sample library, so the
// counts are exact.

// The mock AI titles of the seed images (src/modules/ai/providers/mock-fixtures.ts), which the e2e
// container does not hold.
const TITLES = {
  a1: "Moon jellyfish close up",
  a2: "Low tide in a quiet bay",
  a3: "Coastline from a plane window",
  a4: "Venison dinner with red wine",
  a5: "Painting of a mountain farm",
  a6: "Birch-lined path in the thaw",
  a7: "Snowy path on a grey day",
  a8: "King crab at the glass",
  a9: "Wrap film colour samples",
  a10: "Seal swimming past the window",
  a11: "First birthday by the window",
  a12: "Starfish and sea anemone",
  a13: "Clearing an overgrown garden",
  s4: "Corner of a gilded frame",
  gpsJpeg: "Tromsø harbour reflections",
  thumbnailJpeg: "Tabby cat at the window",
  locationPng: "Moon jellyfish in blue light",
} as const satisfies Partial<Record<FixtureImageKey, string>>;

const ROWS = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12", "a13", "s4"] as const;
const CONTACTS = [fixtureUsers.jonas, fixtureUsers.emil] as const;
// The embedded location of the two location files (GPS, City and Country), which no client response may hold.
const LOCATION_LEAKS = ["69.64", "18.95", "18.94", "Norway", "tromso-harbour-gps", "jellyfish-polaria-location"];
// A coordinate as a data field (`"latitude":` in JSON, or `\"latitude\":` inside the page's flight data). The
// bare word is not a leak: staff UI strings such as "Enter both latitude and longitude, or neither." are in
// every page's messages (Story 3.3).
const LOCATION_FIELDS = [/latitude\\?"\s*:/, /longitude\\?"\s*:/];

// Own (AD-6): free and restricted to a list with the client (A4, A7), or licensed to the client (A3, A6,
// A8, A10, A12), whatever its status or visibility.
function ownedBy(image: FixtureImage, client: FixtureClientKey): boolean {
  const listed = (image.clients as readonly string[]).includes(client);
  return (
    (image.status === "published" && image.priceTier === "free" && image.visibility === "restricted" && listed) ||
    (image.licensedTo ?? []).includes(client)
  );
}

function visibleTo(image: FixtureImage, client: FixtureClientKey): boolean {
  return (
    (image.status === "published" &&
      (image.visibility === "public" || (image.visibility === "restricted" && (image.clients as readonly string[]).includes(client)))) ||
    ownedBy(image, client)
  );
}

// Seed files that no fixture row names are published, public and free, so every client sees them.
function expectedCount(client: FixtureClientKey): number {
  const rows = Object.values(fixtureImages) as FixtureImage[];
  return SEED_IMAGE_COUNT - rows.length + rows.filter((image) => visibleTo(image, client)).length;
}

const ids = new Map<string, string>();

// Reads the seed images' ids from Ida's Library, by title.
async function readIds(browser: Browser) {
  const page = await browser.newPage();
  await loginAs(page, fixtureUsers.ida);
  const tiles = await page
    .getByRole("list", { name: "Images" })
    .getByRole("button")
    .evaluateAll((links) =>
      links.map((link) => ({
        title: link.querySelector(".wall-tile-title")?.textContent ?? "",
        id: new URL((link as HTMLAnchorElement).href).searchParams.get("image") ?? "",
      })),
    );
  for (const [key, title] of Object.entries(TITLES)) {
    const tile = tiles.find((candidate) => candidate.title === title);
    if (!tile) throw new Error(`No Library tile is titled ${title}.`);
    ids.set(key, tile.id);
  }
  await page.close();
}

test.beforeAll(async ({ browser }) => {
  await readIds(browser);
});

for (const user of CONTACTS) {
  test.describe(`as ${user.name} (${fixtureClients[user.client].name})`, () => {
    test.beforeEach(async ({ page }) => {
      await loginAs(page, user);
    });

    for (const key of ROWS) {
      const image: FixtureImage = fixtureImages[key];
      const visible = visibleTo(image, user.client);
      const own = visible && ownedBy(image, user.client);
      const canBuy = visible && !own && image.priceTier === "paid";
      // A free image the client holds no licence for (A1, A4, A7): its first download records one (Story 5.3).
      const grantsLicence = visible && image.priceTier === "free" && !(image.licensedTo ?? []).includes(user.client);
      const state = !visible ? "404 and absent" : own ? "own" : canBuy ? "buyable" : "visible";
      test(`${image.row} is ${state}: image page, cart offer, thumbnail, preview, client copy, My images and Find images`, async ({ page }) => {
        const id = ids.get(key)!;
        const imagePage = await get(page.request, `/find-images?image=${id}`);
        expect(imagePage.status()).toBe(visible ? 200 : 404);
        const html = await imagePage.text();
        if (!visible) expect(html).toContain("Not found");
        // Only a buyable image offers the cart (Add to cart, Story 5.6); an own one shows Yours to download.
        expect(html.includes('class="panel-cart"'), "Add to cart").toBe(canBuy);

        for (const kind of ["thumbnail", "preview"]) {
          const file = await get(page.request, `/api/images/${id}/${kind}`);
          expect(file.status(), kind).toBe(visible ? 200 : 404);
          expect(file.headers()["cache-control"]).toBe("private, no-store");
          if (visible) expect(file.headers()["content-type"]).toBe("image/webp");
        }

        // An image the client may download gives its client copy; any other is Not found, never forbidden
        // (Story 5.2). A download that would record a licence is left out: it would change the seeded rows the
        // other tests expect. free-download.spec.ts downloads such images on rows it publishes itself.
        if (!grantsLicence) {
          const copy = await post(page.request, `/api/images/${id}/client-copy`);
          expect(copy.status(), "client copy").toBe(own ? 200 : 404);
          expect(copy.headers()["cache-control"]).toBe("private, no-store");
          if (own) expect(copy.headers()["content-disposition"]).toContain(`filename="${image.file}"`);
        }

        // My images lists exactly the own images (Story 4.4).
        const mine = await (await get(page.request, "/my-images")).text();
        expect(mine.includes(TITLES[key]), "My images").toBe(own);
        if (!visible) expect(mine).not.toContain(id);
        // The My images deep link opens own images only (Story 4.4).
        expect((await get(page.request, `/my-images?image=${id}`)).status(), "My images page").toBe(own ? 200 : 404);

        // Search on both walls. The query is the full title, so every term is in a client search field and
        // a visible row must match. The page echoes the query in the search box, so the tile is found by id.
        const q = encodeURIComponent(TITLES[key]);
        for (const [path, shown] of [["/find-images", visible], ["/my-images", own]] as const) {
          const found = await get(page.request, `${path}?q=${q}`);
          expect(found.status(), `${path} search`).toBe(200);
          expect((await found.text()).includes(id), `${path} search`).toBe(shown);
        }

        // The panel layout per access row (Story 4.5, UX-DR-34). UI strings are in every page's messages, so
        // the layout is checked in the rendered panel, not the raw HTML.
        if (visible) {
          await page.goto(`/find-images?image=${id}`);
          const panel = page.getByRole("region", { name: TITLES[key] });
          const status = own ? "Your image" : canBuy ? "Preview, up to 800 px" : "Free to download";
          await expect(panel.locator(".panel-file")).toHaveText(status);
          await expect(panel.locator(".panel-loupe .own-tick")).toHaveCount(own ? 1 : 0);
          await expect(panel.getByRole("button", { name: "Add to cart" })).toHaveCount(canBuy ? 1 : 0);
          await expect(panel.getByRole("button", { name: "Download" })).toHaveCount(canBuy ? 0 : 1);
          await expect(panel.getByText("Downloading accepts the licence terms.")).toHaveCount(grantsLicence ? 1 : 0);
          if (!own && !canBuy) await expect(panel.locator(".licence-option .price")).toHaveText("Free");
          const alt = await panel.locator(".panel-loupe img").getAttribute("alt");
          expect(alt?.trim(), "panel alt").toBeTruthy();
        }

        const wall = await (await get(page.request, "/find-images")).text();
        if (visible) {
          expect(wall).toContain(TITLES[key]);
          await page.goto("/find-images");
          const tile = page.getByRole("list", { name: "Images" }).getByRole("button").filter({ hasText: TITLES[key] });
          await expect(tile.getByText("Yours to download")).toHaveCount(own ? 1 : 0);
        } else {
          expect(wall).not.toContain(TITLES[key]);
          expect(wall).not.toContain(id);
        }
      });
    }

    test("the count is exactly the images the client may see", async ({ page }) => {
      const wall = await (await get(page.request, "/find-images")).text();
      expect(wall).toContain(`${expectedCount(user.client)} images, newest first`);
      await page.goto("/find-images");
      await expect(page.getByRole("list", { name: "Images" }).getByRole("button")).toHaveCount(expectedCount(user.client));
      // Every tile image has an alt attribute (alt text → title → "Untitled image"), never empty (NFR-5a).
      const alts = await page.getByRole("list", { name: "Images" }).locator("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("alt") ?? ""));
      expect(alts.length).toBeGreaterThan(0);
      expect(alts.filter((alt) => !alt.trim())).toEqual([]);
    });

    test("My images counts exactly the client's own images", async ({ page }) => {
      const own = (Object.values(fixtureImages) as FixtureImage[]).filter((image) => ownedBy(image, user.client)).length;
      const mine = await (await get(page.request, "/my-images")).text();
      // Anchored: "6 images, newest first" is also a substring of "16 images, newest first".
      expect(mine).toMatch(new RegExp(`(?<!\\d)${own} ${own === 1 ? "image" : "images"}, newest first`));
    });

    test("no client response holds a location, another client's name or staff fields", async ({ page }) => {
      const others = Object.entries(fixtureClients)
        .filter(([key]) => key !== user.client)
        .map(([, client]) => client.name);
      const paths = ["/find-images", `/find-images?image=${ids.get("gpsJpeg")}`, `/find-images?image=${ids.get("locationPng")}`];
      for (const path of paths) {
        const response = await get(page.request, path);
        expect(response.status(), path).toBe(200);
        const html = await response.text();
        // UI strings are in every page (the messages file), so staff fields are checked by their data names.
        for (const leak of [...LOCATION_LEAKS, ...others, "priceTier", "clientNames", "filename", "processingState"]) {
          expect(html, `${path} holds ${leak}`).not.toContain(leak);
        }
        for (const field of LOCATION_FIELDS) expect(html, `${path} holds ${field}`).not.toMatch(field);
      }
    });
  });
}

// Story 2.5: the staff client card shows exactly the images the client sees (the same count as its Find
// images) and all its licences; a contact gets 403 and no data for the card's address.
test("Ida's card of Fjordkaffe AS shows its contacts, exactly its visible images and all its licences", async ({ page, browser }) => {
  await loginAs(page, fixtureUsers.ida);
  await page.goto("/clients");
  await page.getByRole("complementary", { name: "Client list" }).getByRole("link", { name: /Fjordkaffe AS/ }).click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
  const clientPath = new URL(page.url()).pathname;
  const main = page.getByRole("main");

  const contacts = main.getByRole("region", { name: "Contacts" });
  for (const contact of [fixtureUsers.jonas, fixtureUsers.kari]) await expect(contacts.getByText(contact.name, { exact: true })).toBeVisible();

  const count = expectedCount("fjordkaffe");
  await expect(main.getByText(`${count} images visible`, { exact: true })).toBeVisible();
  const grid = main.getByRole("list", { name: "Images visible to this client" });
  await expect(grid.getByRole("listitem")).toHaveCount(Math.min(count, 48));
  for (const key of ROWS) {
    const shown = visibleTo(fixtureImages[key], "fjordkaffe");
    await expect(grid.getByRole("link").filter({ hasText: TITLES[key] }), `${fixtureImages[key].row}`).toHaveCount(shown ? 1 : 0);
    if (shown) {
      const link = grid.getByRole("link").filter({ hasText: TITLES[key] });
      await expect(link).toHaveAttribute("href", `/library/${ids.get(key)}`);
      await expect(link.getByText("Client's own", { exact: true }), `${fixtureImages[key].row} own tag`).toHaveCount(
        ownedBy(fixtureImages[key], "fjordkaffe") ? 1 : 0,
      );
    }
  }

  const licences = main.getByRole("table", { name: "Licences of this client, newest first" });
  await expect(licences.locator("tbody tr")).toHaveCount(await countClientLicences(fixtureClients.fjordkaffe.name));

  // As Jonas, the card's address is forbidden and holds none of its data.
  const jonas = await browser.newPage();
  await loginAs(jonas, fixtureUsers.jonas);
  const response = await get(jonas.request, clientPath);
  expect(response.status()).toBe(403);
  expect(await response.text()).not.toContain(fixtureClients.fjordkaffe.staffNotes);
  await jonas.close();
});

// Where location and identity hide in a file (metadata research § C): the same patterns media's client-copy
// check uses, so a checklist change reaches this test too.
const isLeak = (key: string) => LOCATION_TAG.test(key) || IDENTIFYING_TAG.test(key);

test.describe("client copies of the seed location files (SC-6)", () => {
  let workDir: string;
  test.beforeAll(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), "client-copy-"));
  });
  test.afterAll(async () => {
    await exiftool.end();
    await rm(workDir, { recursive: true, force: true });
  });

  // Every tag of the bytes that may not reach a client, with the values ExifTool reads.
  async function leaks(bytes: Buffer, name: string): Promise<{ tags: string[]; values: string }> {
    const file = path.join(workDir, name);
    await writeFile(file, bytes);
    const tags: Record<string, unknown> = await exiftool.readRaw(file, { readArgs: ["-a", "-G0:1", "-u"] });
    const keys = Object.keys(tags).filter((key) => key.includes(":"));
    return { tags: keys.filter(isLeak), values: JSON.stringify(keys.map((key) => tags[key])) };
  }

  for (const key of ["gpsJpeg", "thumbnailJpeg", "locationPng"] as const) {
    const image: FixtureImage = fixtureImages[key];
    test(`Jonas downloads ${image.file} with no location, thumbnail, maker note, serial or owner, and its preview and thumbnail are clean`, async ({
      page,
    }) => {
      await loginAs(page, fixtureUsers.jonas);
      const id = ids.get(key)!;
      const copy = await post(page.request, `/api/images/${id}/client-copy`);
      expect(copy.status()).toBe(200);
      expect(copy.headers()["content-disposition"]).toContain(`filename="${image.file}"`);
      const bytes = await copy.body();
      const found = await leaks(bytes, `${key}-copy`);
      expect(found.tags).toEqual([]);
      for (const leak of ["69.64", "18.95", "18.94", "Norway"]) expect(found.values, leak).not.toContain(leak);
      // The current agency title is in the copy: a place name staff (or the AI) wrote into a field stays.
      expect(found.values).toContain(TITLES[key]);

      for (const kind of ["thumbnail", "preview"]) {
        const derived = await get(page.request, `/api/images/${id}/${kind}`);
        expect(derived.status(), kind).toBe(200);
        expect((await leaks(await derived.body(), `${key}-${kind}.webp`)).tags, kind).toEqual([]);
      }
    });
  }
});
