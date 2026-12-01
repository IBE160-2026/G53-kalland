// The AI timing check (Story 7.2, NFR-4): uploads the JPEG and PNG files of a folder (the first 100 by
// name, or the count given) as Ida, in one batch and one at a time, through `createUploadRows` and
// `completeUpload`: the Upload page's path, which generates each image's metadata before the next file
// is sent. It works in the separate database `crm_dam_ai_timing` (dropped and made again on each run) and
// a temporary file folder, so the app's own data and files are never touched. Then it prints the median
// and slowest provider time per image from `metadata_generations`, the batch time and any NFR-4 target
// missed; it exits 1 if one is. It uses AI_PROVIDER as the app does (from `.env` unless given with -e).
//
//   docker compose run --rm --build -e AI_PROVIDER=mock -v /path/to/photos:/photos:ro app npm run ai-timing -- /photos [count]
//   docker compose run --rm --build -e AI_PROVIDER=claude -v /path/to/photos:/photos:ro app npm run ai-timing -- /photos
import "./app-loader.ts";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { AI_TARGETS, InputError, minutes, readInput, seconds, summariseAiBatch, type AiRun } from "./timing.ts";

const TIMING_DB = "crm_dam_ai_timing";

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
  const { folder, files } = await readInput(process.argv.slice(2));
  const { requireEnv } = await import("../src/db/client.ts");
  const { runMigrations } = await import("../src/db/migrate.ts");
  const baseUrl = requireEnv("DATABASE_URL");
  const timingUrl = Object.assign(new URL(baseUrl), { pathname: `/${TIMING_DB}` }).toString();
  console.log(`Making ${TIMING_DB} (dropped and made again)...`);
  await admin(baseUrl, `drop database if exists ${TIMING_DB} with (force)`);
  await admin(baseUrl, `create database ${TIMING_DB}`);
  await runMigrations(timingUrl);
  // From here on, in this process only, the app's code talks to the timing database and stores its
  // files in a temporary folder.
  process.env.DATABASE_URL = timingUrl;
  const fileDir = await mkdtemp(path.join(tmpdir(), "crm-dam-ai-timing-"));
  process.env.FILE_STORE_DIR = fileDir;
  try {
    return await timeBatch(folder, files);
  } finally {
    await rm(fileDir, { recursive: true, force: true });
  }
}

// Uploads and times the batch; true if every NFR-4 AI target is met.
async function timeBatch(folder: string, files: string[]): Promise<boolean> {
  const { eq, inArray } = await import("drizzle-orm");
  const { getDb, getPool } = await import("@/db/client");
  const schema = await import("@/db/schema");
  const { seedIfEmpty } = await import("@/db/seed/seed");
  const { fixtureUsers } = await import("@/db/seed/fixture");
  const { completeUpload, createUploadRows, UploadRejected } = await import("@/modules/images");
  const db = getDb();

  try {
    await seedIfEmpty(db);
    const [ida] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, fixtureUsers.ida.email));
    const actor = { userId: ida.id, role: "staff" as const };
    const provider = process.env.AI_PROVIDER || "mock";
    const effort = provider === "claude" ? `, effort ${process.env.AI_EFFORT || "medium"}` : "";
    console.log(`Uploading ${files.length} files from ${folder} one at a time, AI provider ${provider}${effort}.\n`);

    const { images } = await createUploadRows(db, actor, { filenames: files });
    const rejected: string[] = [];
    const started = performance.now();
    for (const [i, { id, filename }] of images.entries()) {
      const fileStarted = performance.now();
      const file = path.join(folder, filename);
      let state: string;
      try {
        const { size } = await stat(file);
        state = (await completeUpload(actor, id, createReadStream(file), size)).processingState;
      } catch (error) {
        if (!(error instanceof UploadRejected)) throw error;
        rejected.push(error.reason);
        state = `rejected (${error.reason})`;
      }
      console.log(`${String(i + 1).padStart(4)}/${images.length}  ${state.padEnd(22)}${seconds(performance.now() - fileStarted).padStart(8)}  ${filename}`);
    }
    const batchMs = performance.now() - started;

    const runs = await db
      .select({
        latencyMs: schema.metadataGenerations.latencyMs,
        outcome: schema.metadataGenerations.outcome,
        errorCategory: schema.metadataGenerations.errorCategory,
        provider: schema.metadataGenerations.provider,
        model: schema.metadataGenerations.model,
      })
      .from(schema.metadataGenerations)
      .where(
        inArray(
          schema.metadataGenerations.imageId,
          images.map((image) => image.id),
        ),
      );
    if (runs.length === 0) {
      throw new InputError(
        rejected.length > 0 ? `No file reached the AI provider; rejected on upload: ${rejected.join(", ")}.` : "No file reached the AI provider; see the log above.",
      );
    }
    const summary = summariseAiBatch({ images: images.length, runs: runs satisfies AiRun[], rejected, batchMs });
    const models = [...new Set(runs.map((run) => `${run.provider} ${run.model}`))].join(", ");
    const counts = (record: Record<string, number>) =>
      Object.keys(record).length === 0 ? "none" : Object.entries(record).map(([key, n]) => `${n} ${key}`).join(", ");

    console.log(`
Provider and model:   ${models}
Files:                ${summary.images} (${summary.runs} sent to the provider, ${summary.successes} with metadata)
Failed at the AI:     ${counts(summary.failures)}
Rejected on upload:   ${counts(summary.rejected)}
Median per image:     ${seconds(summary.medianMs)} (target under ${seconds(AI_TARGETS.medianMs)})
Slowest image:        ${seconds(summary.slowestMs)} (timeout ${seconds(AI_TARGETS.timeoutMs)})
Batch, upload to last metadata: ${minutes(summary.batchMs)} (target ${minutes(summary.batchLimitMs)} for the ${summary.runs} files sent)
`);
    console.log(summary.missed.length === 0 ? "Every NFR-4 AI target is met." : `Missed: ${summary.missed.join("; ")}.`);
    return summary.missed.length === 0;
  } finally {
    await getPool().end();
  }
}

try {
  process.exit((await main()) ? 0 : 1);
} catch (error) {
  if (error instanceof InputError) console.error(error.message);
  else console.error(`AI timing failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  process.exit(1);
}
