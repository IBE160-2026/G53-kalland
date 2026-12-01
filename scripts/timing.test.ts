import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InputError, median, minutes, readInput, seconds, summariseAiBatch, type AiRun } from "./timing";

const ok = (latencyMs: number): AiRun => ({ latencyMs, outcome: "success", errorCategory: null });
const failed = (latencyMs: number, errorCategory: string | null): AiRun => ({ latencyMs, outcome: "error", errorCategory });

describe("median", () => {
  it("takes the middle value of an odd count, in any order", () => {
    expect(median([30, 10, 20])).toBe(20);
  });

  it("averages the two middle values of an even count", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("refuses an empty list", () => {
    expect(() => median([])).toThrow("No values");
  });
});

describe("summariseAiBatch", () => {
  it("meets every target for a fast batch of 100", () => {
    const summary = summariseAiBatch({ images: 100, runs: Array.from({ length: 100 }, (_, i) => ok(5000 + i)), rejected: [], batchMs: 9 * 60_000 });
    expect(summary).toMatchObject({ images: 100, runs: 100, successes: 100, failures: {}, rejected: {}, medianMs: 5049.5, slowestMs: 5099 });
    expect(summary.batchLimitMs).toBe(15 * 60_000);
    expect(summary.missed).toEqual([]);
  });

  it("counts failed runs in the timing and groups them by category", () => {
    const summary = summariseAiBatch({
      images: 4,
      runs: [ok(4000), failed(30_000, "timeout"), failed(200, "rate_limit"), failed(300, null)],
      rejected: ["duplicate", "duplicate", "unsupported"],
      batchMs: 60_000,
    });
    expect(summary.successes).toBe(1);
    expect(summary.slowestMs).toBe(30_000);
    expect(summary.failures).toEqual({ timeout: 1, rate_limit: 1, unknown: 1 });
    expect(summary.rejected).toEqual({ duplicate: 2, unsupported: 1 });
  });

  it("flags a median of 10 s or more", () => {
    expect(summariseAiBatch({ images: 10, runs: [ok(10_000), ok(10_000)], rejected: [], batchMs: 15_000 }).missed).toEqual([
      "median 10.0 s is not under 10.0 s",
    ]);
  });

  it("flags an image over the 30 s timeout, but not one at exactly 30 s", () => {
    expect(summariseAiBatch({ images: 10, runs: [ok(1000), ok(1000), ok(30_000)], rejected: [], batchMs: 20_000 }).missed).toEqual([]);
    expect(summariseAiBatch({ images: 10, runs: [ok(1000), ok(1000), ok(30_001)], rejected: [], batchMs: 20_000 }).missed).toEqual([
      "slowest 30.0 s is over the 30.0 s timeout",
    ]);
  });

  it("scales the 15-minute batch target to the batch size", () => {
    const summary = summariseAiBatch({ images: 10, runs: Array.from({ length: 10 }, () => ok(5000)), rejected: [], batchMs: 91_000 });
    expect(summary.batchLimitMs).toBe(90_000);
    expect(summary.missed).toEqual(["batch 1 min 31 s is over 1 min 30 s for 10 images"]);
  });

  it("bases the batch target on the files that reached the provider, not the rejected ones", () => {
    const summary = summariseAiBatch({ images: 12, runs: Array.from({ length: 10 }, () => ok(5000)), rejected: ["duplicate", "notImage"], batchMs: 91_000 });
    expect(summary.batchLimitMs).toBe(90_000);
    expect(summary.missed).toEqual(["batch 1 min 31 s is over 1 min 30 s for 10 images"]);
  });

  it("never passes a batch where every image failed, however fast", () => {
    expect(summariseAiBatch({ images: 2, runs: [failed(100, "auth"), failed(100, "auth")], rejected: [], batchMs: 300 }).missed).toEqual([
      "no image got metadata (2 failed)",
    ]);
  });

  it("refuses a batch where no image reached the provider", () => {
    expect(() => summariseAiBatch({ images: 3, runs: [], rejected: ["duplicate"], batchMs: 100 })).toThrow("nothing to time");
  });
});

describe("formatting", () => {
  it("writes seconds with one decimal and minutes with padded seconds", () => {
    expect(seconds(5949)).toBe("5.9 s");
    expect(minutes(605_400)).toBe("10 min 05 s");
  });
});

describe("readInput", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "ai-timing-input-"));
    for (const name of ["b.JPG", "a.jpeg", "c.png", "notes.txt", "d.gif"]) await writeFile(path.join(dir, name), "x");
    await mkdir(path.join(dir, "e.jpg"));
    await mkdir(path.join(dir, "empty"));
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("takes the JPEG and PNG files by name, never other files or folders", async () => {
    expect(await readInput([dir])).toEqual({ folder: dir, files: ["a.jpeg", "b.JPG", "c.png"] });
  });

  it("takes only the first files when a count is given", async () => {
    expect((await readInput([dir, "2"])).files).toEqual(["a.jpeg", "b.JPG"]);
  });

  it.each([
    [[], "Give the folder"],
    [["/no/such/folder"], "There is no folder at /no/such/folder"],
    [["EMPTY"], "has no JPEG or PNG files"],
    [["DIR", "0"], 'not "0"'],
    [["DIR", "2.5"], 'not "2.5"'],
    [["DIR", "many"], 'not "many"'],
    [["DIR", "1e2"], 'not "1e2"'],
    [["DIR", " 5 "], 'not " 5 "'],
  ])("refuses %j with a plain message", async (args, message) => {
    const resolved = args.map((arg) => (arg === "DIR" ? dir : arg === "EMPTY" ? path.join(dir, "empty") : arg));
    const error = await readInput(resolved).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InputError);
    expect((error as Error).message).toContain(message);
  });
});
