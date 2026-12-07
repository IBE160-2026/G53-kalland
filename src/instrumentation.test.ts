import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getDb, type Tx } from "@/db/client";
import { images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { createUploadRows, STALE_UPLOAD_MS } from "@/modules/images";
import { log } from "@/modules/shared/log";
import { useTempFileStore } from "@/test/images";
import { loginAs } from "@/test/login-as";
import { onRequestError, register } from "./instrumentation";

// register() runs against the database every test file shares, and the real failInterruptedGenerations
// fails every queued and generating image, other files' too. generation.test.ts proves what it does, in a
// transaction that is rolled back; here only the call is checked.
const failInterruptedGenerations = vi.hoisted(() => vi.fn<(tx: Tx, now: Date) => Promise<number>>(async () => 0));
vi.mock("@/modules/images", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/images")>()),
  failInterruptedGenerations,
}));

let storeDir: string;
const saved = { runtime: process.env.NEXT_RUNTIME, seed: process.env.SEED_ON_START };

beforeAll(async () => {
  storeDir = await useTempFileStore();
  process.env.NEXT_RUNTIME = "nodejs";
  delete process.env.SEED_ON_START;
});
afterAll(async () => {
  for (const [name, value] of [["NEXT_RUNTIME", saved.runtime], ["SEED_ON_START", saved.seed]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await rm(storeDir, { recursive: true, force: true });
});

it("at startup calls failInterruptedGenerations with the database and the start time (AD-12, DW-19)", async () => {
  failInterruptedGenerations.mockClear();
  const before = Date.now();

  await register();

  expect(failInterruptedGenerations).toHaveBeenCalledOnce();
  const [tx, now] = failInterruptedGenerations.mock.calls[0];
  expect(tx).toHaveProperty("update");
  expect(now.getTime()).toBeGreaterThanOrEqual(before);
  expect(now.getTime()).toBeLessThanOrEqual(Date.now());
});

it("at startup deletes stale uploading rows and empties tmp/ (AD-11)", async () => {
  const db = getDb();
  const { actor } = await loginAs(fixtureUsers.ida);
  const { images: rows } = await createUploadRows(db, actor, { filenames: ["stale.jpg"] });
  await db
    .update(images)
    .set({ updatedAt: sql`now() - make_interval(secs => ${(STALE_UPLOAD_MS + 60_000) / 1000})` })
    .where(eq(images.id, rows[0].id));
  await mkdir(path.join(storeDir, "tmp"), { recursive: true });
  await writeFile(path.join(storeDir, "tmp", "left-over"), "x");

  await register();

  expect(await db.select().from(images).where(eq(images.id, rows[0].id))).toEqual([]);
  expect(await readdir(path.join(storeDir, "tmp")).catch(() => [])).toEqual([]);
});

it("logs a server render error with the route pattern and the digest, never the real path (UX-DR-48)", async () => {
  const logged = vi.spyOn(log, "error").mockImplementation(() => undefined);
  try {
    const error = Object.assign(new Error("Render failed"), { digest: "1234567890" });
    await onRequestError(
      error,
      { path: "/setup/secret-token-value?x=1", method: "GET", headers: { cookie: "session=abc" } },
      {
        routerKind: "App Router",
        routePath: "/setup/[token]",
        routeType: "render",
        renderSource: "react-server-components",
        revalidateReason: undefined,
      },
    );
    expect(logged).toHaveBeenCalledOnce();
    const [fields] = logged.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(fields).toEqual({ err: error, digest: "1234567890", routePath: "/setup/[token]", routeType: "render" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-token-value");
  } finally {
    logged.mockRestore();
  }
});
