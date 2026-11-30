import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { imageClients } from "@/db/schema";
import { fixtureImages, fixtureUsers } from "@/db/seed/fixture";
import { MOCK_FIXTURES } from "@/modules/ai/providers/mock-fixtures";
import type { Actor } from "@/modules/auth";
import { createTestClient } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { listLibrary, NO_LIBRARY_FILTERS } from ".";

// SC-9: a fixed set of staff searches over the sample library's metadata (the mock's fixture metadata,
// as the seed writes it) returns exactly the expected images, at least one search per keyword category.
// The images are made here from MOCK_FIXTURES and put on a fresh client's restricted list; the client
// filter scopes the shared test database to them. The fail file is left out: the seed has no metadata
// for it.
const SEARCHES: { category: string; q: string; expected: string[] }[] = [
  { category: "place", q: "Tromsø", expected: ["jellyfish-polaria-location.png", "tromso-harbour-gps.jpg"] },
  {
    category: "place",
    q: "aquarium",
    expected: ["jellyfish-polaria-location.png", "jellyfish-tank.jpg", "king-crab-claw.jpg", "seal-pool-window.jpg", "starfish-aquarium.jpg"],
  },
  { category: "weather/season", q: "winter", expected: ["birch-path-thaw.jpg", "snowy-path-overcast.jpg", "winter-crosswalk-morning.jpg"] },
  { category: "weather/season", q: "overcast", expected: ["garden-clearing-trimmer.jpg", "snowy-path-overcast.jpg", "tabby-cat-terrace-thumbnail.jpg"] },
  { category: "emotion", q: "nostalgia", expected: ["gilded-frame-corner.jpg", "mountain-farm-painting.jpg"] },
  { category: "emotion", q: "peaceful", expected: ["low-tide-beach.jpg", "sunset-footpath.jpg"] },
  { category: "colour/adjective", q: "turquoise", expected: ["aerial-coast-plane-window.jpg", "wrap-film-samples.jpg"] },
  { category: "activity", q: "walking", expected: ["birch-path-thaw.jpg", "pram-walk-pavement.jpg", "snowy-path-overcast.jpg"] },
  { category: "object", q: "jellyfish", expected: ["jellyfish-polaria-location.png", "jellyfish-tank.jpg"] },
  { category: "perspective/composition", q: "close-up", expected: ["gilded-frame-corner.jpg", "jellyfish-tank.jpg", "king-crab-claw.jpg"] },
  {
    category: "perspective/composition",
    q: "leading lines",
    expected: ["birch-path-thaw.jpg", "pram-walk-pavement.jpg", "snowy-path-overcast.jpg", "sunset-footpath.jpg", "winter-crosswalk-morning.jpg"],
  },
  // Several categories at once: every term must match.
  { category: "place + season + emotion", q: "aquarium summer curiosity", expected: ["starfish-aquarium.jpg"] },
  { category: "case", q: "WINTER", expected: ["birch-path-thaw.jpg", "snowy-path-overcast.jpg", "winter-crosswalk-morning.jpg"] },
  // Only in the alt text, which staff search does not cover.
  { category: "alt text only", q: "ornate", expected: [] },
];

const fileById = new Map<string, string>();
let ida: Actor;
let clientId: string;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  clientId = await createTestClient(`Search Quality ${crypto.randomUUID()}`);
  for (const [file, metadata] of Object.entries(MOCK_FIXTURES)) {
    if (file === fixtureImages.fail.file) continue;
    const id = await createLibraryImage(ida, {
      title: metadata.title,
      description: metadata.description,
      altText: metadata.altText,
      keywords: metadata.keywords.map((keyword) => keyword.term),
    });
    fileById.set(id, file);
  }
  await getDb()
    .insert(imageClients)
    .values([...fileById.keys()].map((imageId) => ({ imageId, clientId })));
});

describe("SC-9 search quality", () => {
  it("covers all seven keyword categories", () => {
    const categories = new Set(Object.values(MOCK_FIXTURES).flatMap((fixture) => fixture.keywords.map((keyword) => keyword.category)));
    expect(categories.size).toBe(7);
    const searched = new Set(SEARCHES.map((search) => search.category));
    for (const category of ["place", "weather/season", "emotion", "colour/adjective", "activity", "object", "perspective/composition"]) {
      expect(searched, category).toContain(category);
    }
  });

  it.each(SEARCHES)("$category: $q", async ({ q, expected }) => {
    const result = await listLibrary(ida, { page: 1, q, filters: { ...NO_LIBRARY_FILTERS, client: clientId } });
    expect(result.items.map((item) => fileById.get(item.id)).sort()).toEqual(expected);
    expect(result.total).toBe(expected.length);
  });
});
