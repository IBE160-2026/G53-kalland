// The scale check (Story 4.1, measured for NFR-4 in Story 7.2): builds the separate database `crm_dam_scale`
// (dropped and made again on each run), fills it with 10 clients and 500 images with keywords, place names
// and dates from a fixed-seed generator, and gives Fjordkaffe AS free licences for some of them. Then it
// runs a fixed set of staff Library searches through `listLibrary` (as Ida) and of client searches through
// `listClientImages` (as Jonas, Fjordkaffe AS), 5 times each, and prints the median and worst time of each.
// Exits 1 if any worst time is 1 s or more. The scale database is local only and never committed;
// DATABASE_URL itself is never written to.
//
//   docker compose run --rm --build app npm run scale
import "./app-loader.ts";
import pg from "pg";
import { median } from "./timing.ts";

const SCALE_DB = "crm_dam_scale";
const IMAGE_COUNT = 500;
const CLIENT_COUNT = 10;
const RUNS = 5;
const LIMIT_MS = 1000;

// mulberry32: the same data on every run.
function generator(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  const some = <T>(list: readonly T[], n: number): T[] => [...new Set(Array.from({ length: n }, () => pick(list)))];
  return { next, pick, some };
}

const VOCABULARY = {
  place: ["Tromsø", "Bergen", "Oslo", "Lofoten", "Geiranger", "Ålesund", "Trondheim", "Stavanger", "harbour", "fjord", "city", "mountain", "beach", "forest", "studio", "office", "café", "street"],
  weather: ["winter", "summer", "spring", "autumn", "snow", "rain", "fog", "overcast", "sunny", "frosty", "midnight sun", "northern lights"],
  emotion: ["calm", "joy", "nostalgia", "wonder", "determined", "peaceful", "playful", "festive", "quiet", "hopeful"],
  colour: ["golden", "turquoise", "grey", "emerald", "pastel", "deep blue", "wine red", "silvery", "bright", "muted"],
  activity: ["walking", "cycling", "skiing", "dining", "meeting", "working", "sailing", "hiking", "coffee break", "presenting"],
  object: ["drone", "bicycle", "coffee cup", "laptop", "boat", "bridge", "lighthouse", "signpost", "cabin", "tram"],
  perspective: ["aerial view", "close-up", "wide shot", "leading lines", "symmetry", "flat lay", "low angle", "reflection", "silhouette"],
} as const;

const OWN_LICENCES = 20;

type Search = { label: string; q: string; filters?: Record<string, unknown>; page?: number };

const STAFF_SEARCHES: Search[] = [
  { label: "one term", q: "fjord" },
  { label: "partial word", q: "win" },
  { label: "three terms", q: "drone city winter" },
  { label: "place name", q: "Tromsø" },
  { label: "no match", q: "zzzz-no-such-word" },
  { label: "ten terms", q: "a e i o n r s t l d" },
  { label: "filters only", q: "", filters: { status: ["published"], price: ["paid"] } },
  { label: "search + client", q: "harbour", filters: { client: "first" } },
  { label: "search + date range", q: "calm", filters: { from: "2021-01-01", to: "2024-12-31" } },
  { label: "no search, last page", q: "", page: 11 },
];

// The client's search matches title, description, alt text and keywords, never the place name.
const CLIENT_SEARCHES: Search[] = [
  { label: "one term", q: "fjord" },
  { label: "partial word", q: "win" },
  { label: "three terms", q: "drone city winter" },
  { label: "no match", q: "zzzz-no-such-word" },
  { label: "ten terms", q: "a e i o n r s t l d" },
  { label: "paid only", q: "", filters: { price: ["paid"] } },
  { label: "search + own images", q: "calm", filters: { own: true } },
  { label: "search + date range", q: "calm", filters: { from: "2021-01-01", to: "2024-12-31" } },
  { label: "no search, last page", q: "", page: 11 },
];

// Runs one search RUNS times and prints its row; true if its worst time is under LIMIT_MS.
async function timeSearch(search: Search, run: () => Promise<number>): Promise<boolean> {
  const times: number[] = [];
  let total = 0;
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    total = await run();
    times.push(performance.now() - start);
  }
  const worst = Math.max(...times);
  console.log(
    `${search.label.padEnd(24)}${JSON.stringify(search.q).padEnd(24)}${String(total).padStart(6)}${median(times).toFixed(1).padStart(11)}${worst.toFixed(1).padStart(10)}${worst < LIMIT_MS ? "" : "  <- 1 s or more"}`,
  );
  return worst < LIMIT_MS;
}

function header(title: string): void {
  console.log(`\n${title}`);
  console.log(`${"search".padEnd(24)}${"q".padEnd(24)}${"total".padStart(6)}${"median ms".padStart(11)}${"worst ms".padStart(10)}`);
}

async function admin(url: string, query: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(query);
  } finally {
    await client.end();
  }
}

async function main(): Promise<boolean> {
  const { requireEnv } = await import("../src/db/client.ts");
  const { runMigrations } = await import("../src/db/migrate.ts");
  const baseUrl = requireEnv("DATABASE_URL");
  const scaleUrl = Object.assign(new URL(baseUrl), { pathname: `/${SCALE_DB}` }).toString();
  console.log(`Making ${SCALE_DB} (dropped and made again)...`);
  await admin(baseUrl, `drop database if exists ${SCALE_DB} with (force)`);
  await admin(baseUrl, `create database ${SCALE_DB}`);
  await runMigrations(scaleUrl);
  // From here on, the app's own getDb() talks to the scale database, in this process only.
  process.env.DATABASE_URL = scaleUrl;

  const { and, asc, eq, inArray, sql } = await import("drizzle-orm");
  const { getDb, getPool } = await import("@/db/client");
  const schema = await import("@/db/schema");
  const { seedIfEmpty } = await import("@/db/seed/seed");
  const { fixtureUsers } = await import("@/db/seed/fixture");
  const { createClient } = await import("@/modules/accounts");
  const { createUploadRows, listLibrary, NO_LIBRARY_FILTERS } = await import("@/modules/images");
  const { listClientImages, NO_CLIENT_FILTERS } = await import("@/modules/access");
  const { grantFreeLicence } = await import("@/modules/licences");
  const db = getDb();

  try {
    // The demo users and their three clients, then seven more clients.
    await seedIfEmpty(db);
    for (let i = 1; i <= CLIENT_COUNT - 3; i++) await createClient(db, { name: `Scale Client ${i} AS` });
    const clientIds = (await db.select({ id: schema.clients.id }).from(schema.clients).orderBy(schema.clients.name)).map((c) => c.id);
    const [ida] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, fixtureUsers.ida.email));
    const actor = { userId: ida.id, role: "staff" as const };
    const [jonas] = await db
      .select({ id: schema.users.id, clientId: schema.users.clientId })
      .from(schema.users)
      .where(eq(schema.users.email, fixtureUsers.jonas.email));
    if (!jonas?.clientId) throw new Error("The seeded contact Jonas is missing or has no client.");
    const contact = { userId: jonas.id, role: "contact" as const, clientId: jonas.clientId };

    console.log(`Inserting ${IMAGE_COUNT} images...`);
    const { images: rows } = await createUploadRows(db, actor, { filenames: Array.from({ length: IMAGE_COUNT }, (_, i) => `scale-${i}.jpg`) });
    const random = generator(4_1_2026);
    const keywordRows: (typeof schema.imageKeywords.$inferInsert)[] = [];
    const clientRows: (typeof schema.imageClients.$inferInsert)[] = [];
    const fileRows: (typeof schema.fileVersions.$inferInsert)[] = [];
    await db.transaction(async (tx) => {
      for (const [i, row] of rows.entries()) {
        const place = random.pick(VOCABULARY.place);
        const object = random.pick(VOCABULARY.object);
        const colour = random.pick(VOCABULARY.colour);
        const weather = random.pick(VOCABULARY.weather);
        const activity = random.pick(VOCABULARY.activity);
        const visibility = random.pick(["internal", "restricted", "public", "public"] as const);
        const year = 2019 + Math.floor(random.next() * 8);
        const month = String(1 + Math.floor(random.next() * 12)).padStart(2, "0");
        const day = String(1 + Math.floor(random.next() * 28)).padStart(2, "0");
        await tx
          .update(schema.images)
          .set({
            title: random.next() < 0.95 ? `${colour} ${object} in ${place}` : null,
            description: `A ${weather} scene: ${activity} near a ${object}, ${colour} light over ${place}.`,
            altText: `A ${object} in ${place}.`,
            placeName: random.next() < 0.7 ? random.pick(VOCABULARY.place.slice(0, 8)) : null,
            dateTaken: random.next() < 0.9 ? `${year}-${month}-${day} 12:00:00` : null,
            status: random.pick(["draft", "published", "published", "published", "archived"] as const),
            processingState: random.next() < 0.95 ? "ready" : random.pick(["queued", "generating", "failed"] as const),
            visibility,
            priceTier: random.pick(["free", "paid"] as const),
            // Spread over the last 500 hours, so the order is by time, not only by id.
            createdAt: sql`now() - make_interval(hours => ${IMAGE_COUNT - i})`,
          })
          .where(eq(schema.images.id, row.id));
        const terms = new Set([
          place,
          weather,
          object,
          colour,
          activity,
          random.pick(VOCABULARY.emotion),
          random.pick(VOCABULARY.perspective),
          ...random.some(Object.values(VOCABULARY).flat(), 2),
        ]);
        const unique = [...new Map([...terms].map((term) => [term.toLowerCase(), term])).values()];
        keywordRows.push(...unique.map((keyword) => ({ imageId: row.id, keyword, source: "ai" as const })));
        if (visibility === "restricted") {
          for (const clientId of random.some(clientIds, 1 + Math.floor(random.next() * 3))) clientRows.push({ imageId: row.id, clientId });
        }
        fileRows.push({ imageId: row.id, hash: `scale-${row.id}`, mediaType: "image/jpeg", byteSize: 1, width: 1200 + (i % 7) * 100, height: 800 });
      }
      for (let i = 0; i < keywordRows.length; i += 1000) await tx.insert(schema.imageKeywords).values(keywordRows.slice(i, i + 1000));
      await tx.insert(schema.imageClients).values(clientRows);
      await tx.insert(schema.fileVersions).values(fileRows);
    });
    // Free licences for the oldest published, public, free images, so "own images" has hits.
    const owned = await db
      .select({ id: schema.images.id })
      .from(schema.images)
      .where(
        and(
          eq(schema.images.status, "published"),
          eq(schema.images.visibility, "public"),
          eq(schema.images.priceTier, "free"),
          inArray(
            schema.images.id,
            rows.map((row) => row.id),
          ),
        ),
      )
      .orderBy(asc(schema.images.createdAt))
      .limit(OWN_LICENCES);
    await db.transaction(async (tx) => {
      for (const { id } of owned) await grantFreeLicence(tx, contact, id);
    });
    await db.execute(sql`analyze`);
    console.log(
      `${IMAGE_COUNT} images, ${keywordRows.length} keywords, ${clientIds.length} clients, ${clientRows.length} restricted-list rows, ${owned.length} licences for Fjordkaffe AS.`,
    );

    let ok = true;
    header("Staff search (Library, as Ida)");
    for (const search of STAFF_SEARCHES) {
      const filters = { ...NO_LIBRARY_FILTERS, ...search.filters, ...(search.filters?.client ? { client: clientIds[0] } : {}) };
      ok = (await timeSearch(search, async () => (await listLibrary(actor, { page: search.page ?? 1, q: search.q, filters })).total)) && ok;
    }
    header("Client search (Find images, as Jonas, Fjordkaffe AS)");
    for (const search of CLIENT_SEARCHES) {
      const filters = { ...NO_CLIENT_FILTERS, ...search.filters };
      ok = (await timeSearch(search, async () => (await listClientImages(contact, { page: search.page ?? 1, q: search.q, filters })).total)) && ok;
    }
    console.log(ok ? `\nEvery search's worst time is under ${LIMIT_MS} ms.` : `\nA search marked above took ${LIMIT_MS} ms or more.`);
    return ok;
  } finally {
    await getPool().end();
  }
}

try {
  process.exit((await main()) ? 0 : 1);
} catch (error) {
  console.error(`Scale check failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exit(1);
}
