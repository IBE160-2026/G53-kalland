// The scale check (Story 4.1, SC-9's 1 s target): builds the separate database `crm_dam_scale` (dropped and
// made again on each run), fills it with 10 clients and 500 images with keywords, place names and dates
// from a fixed-seed generator, then runs a fixed set of staff Library searches 5 times each through
// `listLibrary` and prints the median and worst time of each. Exits 1 if any worst time is 1 s or more.
// The scale database is local only and never committed; DATABASE_URL itself is never written to.
//
//   docker compose run --rm --build app node scripts/generate-scale-data.ts
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import ts from "typescript";

const SRC_URL = new URL("../src/", import.meta.url).href;
const SRC = fileURLToPath(SRC_URL);
const SCALE_DB = "crm_dam_scale";
const IMAGE_COUNT = 500;
const CLIENT_COUNT = 10;
const RUNS = 5;
const LIMIT_MS = 1000;

// The app's code is written for Next and Vitest: `@/` imports, imports without a file extension, JSON
// imports without `with { type: "json" }` and TypeScript that Node's type stripping does not cover
// (parameter properties). These hooks resolve and compile it for plain Node, so the script measures the
// real `listLibrary`.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith(SRC_URL) || !/\.tsx?$/.test(url)) return nextLoad(url, context);
    const fileName = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const source = outputText.replace(/(from\s+["'][^"']+\.json["'])/g, '$1 with { type: "json" }');
    return { format: "module", source, shortCircuit: true };
  },
  resolve(specifier, context, nextResolve) {
    const aliased = specifier.startsWith("@/") ? pathToFileURL(SRC + specifier.slice(2)).href : specifier;
    try {
      return nextResolve(aliased, context);
    } catch (error) {
      const base = aliased.startsWith(".") || aliased.startsWith("file:") ? new URL(aliased, context.parentURL) : null;
      for (const suffix of [".ts", ".tsx", "/index.ts", ".js"]) {
        if (base && existsSync(fileURLToPath(base) + suffix)) return nextResolve(base.href + suffix, context);
        if (!base && !aliased.startsWith("node:")) {
          try {
            return nextResolve(aliased + suffix, context);
          } catch {
            // Try the next suffix.
          }
        }
      }
      throw error;
    }
  },
});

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

const SEARCHES: { label: string; q: string; filters?: Record<string, unknown>; page?: number }[] = [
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

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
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

  const { eq, sql } = await import("drizzle-orm");
  const { getDb, getPool } = await import("@/db/client");
  const schema = await import("@/db/schema");
  const { seedIfEmpty } = await import("@/db/seed/seed");
  const { fixtureUsers } = await import("@/db/seed/fixture");
  const { createClient } = await import("@/modules/accounts");
  const { createUploadRows, listLibrary, NO_LIBRARY_FILTERS } = await import("@/modules/images");
  const db = getDb();

  try {
    // The demo users and their three clients, then seven more clients.
    await seedIfEmpty(db);
    for (let i = 1; i <= CLIENT_COUNT - 3; i++) await createClient(db, { name: `Scale Client ${i} AS` });
    const clientIds = (await db.select({ id: schema.clients.id }).from(schema.clients).orderBy(schema.clients.name)).map((c) => c.id);
    const [ida] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, fixtureUsers.ida.email));
    const actor = { userId: ida.id, role: "staff" as const };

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
    await db.execute(sql`analyze`);
    console.log(`${IMAGE_COUNT} images, ${keywordRows.length} keywords, ${clientIds.length} clients, ${clientRows.length} restricted-list rows.\n`);

    let ok = true;
    console.log(`${"search".padEnd(24)}${"q".padEnd(24)}${"total".padStart(6)}${"median ms".padStart(11)}${"worst ms".padStart(10)}`);
    for (const search of SEARCHES) {
      const filters = { ...NO_LIBRARY_FILTERS, ...search.filters, ...(search.filters?.client ? { client: clientIds[0] } : {}) };
      const times: number[] = [];
      let total = 0;
      for (let run = 0; run < RUNS; run++) {
        const start = performance.now();
        total = (await listLibrary(actor, { page: search.page ?? 1, q: search.q, filters })).total;
        times.push(performance.now() - start);
      }
      const worst = Math.max(...times);
      if (worst >= LIMIT_MS) ok = false;
      console.log(
        `${search.label.padEnd(24)}${JSON.stringify(search.q).padEnd(24)}${String(total).padStart(6)}${median(times).toFixed(1).padStart(11)}${worst.toFixed(1).padStart(10)}`,
      );
    }
    console.log(ok ? `\nEvery search's worst time is under ${LIMIT_MS} ms.` : `\nA search took ${LIMIT_MS} ms or more.`);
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
