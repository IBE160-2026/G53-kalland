// The testable parts of the measurement scripts (Story 7.2, NFR-4), kept apart from the scripts' database
// work so Vitest can test them.
import { readdir, stat } from "node:fs/promises";

const DEFAULT_COUNT = 100;
const IMAGE_FILE = /\.(jpe?g|png)$/i;

// A wrong command line or folder: the script prints the message alone and exits 1.
export class InputError extends Error {}

// The folder and count from the command line; an InputError says what is wrong.
export async function readInput(args: string[]): Promise<{ folder: string; files: string[] }> {
  const [folder, countArg] = args;
  if (!folder) throw new InputError("Give the folder of photos to upload, for example: npm run ai-timing -- /photos");
  const count = countArg === undefined ? DEFAULT_COUNT : /^\d+$/.test(countArg) ? Number(countArg) : NaN;
  if (!(count >= 1)) throw new InputError(`The count must be a whole number of 1 or more, not "${countArg}".`);
  const info = await stat(folder).catch(() => null);
  if (!info?.isDirectory()) throw new InputError(`There is no folder at ${folder}. Is it mounted into the container with -v?`);
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && IMAGE_FILE.test(entry.name))
    .map((entry) => entry.name)
    // By code point, not locale, so the same folder gives the same files everywhere.
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, count);
  if (files.length === 0) throw new InputError(`${folder} has no JPEG or PNG files.`);
  return { folder, files };
}

export function median(values: number[]): number {
  if (values.length === 0) throw new Error("No values to take the median of.");
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// NFR-4's AI targets: a median under 10 s per image, none over the provider timeout of 30 s, and a batch
// of 100 within 15 minutes. A batch of another size gets the same time per image (9 s), counting only the
// files that reached the provider; files rejected on upload do not raise the limit.
export const AI_TARGETS = { medianMs: 10_000, timeoutMs: 30_000, batchMsPer100: 15 * 60_000 } as const;

export type AiRun = { latencyMs: number; outcome: "success" | "error"; errorCategory: string | null };

export type AiSummary = {
  images: number;
  runs: number;
  successes: number;
  failures: Record<string, number>;
  rejected: Record<string, number>;
  medianMs: number;
  slowestMs: number;
  batchMs: number;
  batchLimitMs: number;
  missed: string[];
};

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

// One batch's numbers: every provider run counts towards the median and the slowest, failed ones too
// (a timeout is the slowest kind). `missed` names each NFR-4 target the batch did not meet, and a batch
// where no image got metadata (a wrong key, say) is never a pass.
export function summariseAiBatch(input: { images: number; runs: AiRun[]; rejected: string[]; batchMs: number }): AiSummary {
  if (input.runs.length === 0) throw new Error("No image reached the AI provider, so there is nothing to time.");
  const latencies = input.runs.map((run) => run.latencyMs);
  const medianMs = median(latencies);
  const slowestMs = Math.max(...latencies);
  const batchLimitMs = (AI_TARGETS.batchMsPer100 * input.runs.length) / 100;
  const failed = input.runs.filter((run) => run.outcome === "error");
  const missed: string[] = [];
  if (failed.length === input.runs.length) missed.push(`no image got metadata (${failed.length} failed)`);
  if (medianMs >= AI_TARGETS.medianMs) missed.push(`median ${seconds(medianMs)} is not under ${seconds(AI_TARGETS.medianMs)}`);
  if (slowestMs > AI_TARGETS.timeoutMs) missed.push(`slowest ${seconds(slowestMs)} is over the ${seconds(AI_TARGETS.timeoutMs)} timeout`);
  if (input.batchMs > batchLimitMs) missed.push(`batch ${minutes(input.batchMs)} is over ${minutes(batchLimitMs)} for ${input.runs.length} images`);
  return {
    images: input.images,
    runs: input.runs.length,
    successes: input.runs.length - failed.length,
    failures: countBy(failed.map((run) => run.errorCategory ?? "unknown")),
    rejected: countBy(input.rejected),
    medianMs,
    slowestMs,
    batchMs: input.batchMs,
    batchLimitMs,
    missed,
  };
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function minutes(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`;
}
