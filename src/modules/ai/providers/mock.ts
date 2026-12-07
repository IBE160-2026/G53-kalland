import { AiError, KEYWORD_CATEGORIES, type AiInput, type AiOutput, type AiProvider, type ProviderConfig, type ProviderReply } from "../port";

// Clearly labelled, so nobody mistakes it for a real description (AD-22).
export const PLACEHOLDER_OUTPUT: AiOutput = {
  title: "Placeholder title from the mock AI",
  description: "Placeholder description from the mock AI provider. Set AI_PROVIDER to use a real model.",
  altText: "Placeholder alt text from the mock AI provider.",
  keywords: KEYWORD_CATEGORIES.map((category) => ({ term: `mock ${category}`, category })),
};

// Test hook (Story 3.3, DW-16): a file name starting with `hold-<token>` stays generating until the mock has
// generated a file whose name starts with `release-<token>`, so e2e tests see a draft while it is still
// generating however slow the runner is. A token is letters and digits. After the mock delay, a hold never
// lasts longer than this: half the generation lease (LEASE_MS, 60 s), so a test that dies never leaves a
// lease to run out.
export const HOLD_MAX_MS = 30_000;

// At the start of the name only, so names such as "threshold-2.png" are never held.
const HOLD = /^hold-([a-z0-9]+)/i;
const RELEASE = /^release-([a-z0-9]+)/i;

// How many releases that came before their hold the mock remembers; older ones are dropped.
const EARLY_RELEASE_LIMIT = 10;

// How many inputs the mock keeps for tests to inspect (SC-13); older ones are dropped.
const RECEIVED_LIMIT = 10;

// The mock ignores the settings, so tests may call it without a config.
export type MockProvider = AiProvider & { readonly model: string; readonly received: AiInput[]; generate(input: AiInput, config?: ProviderConfig): Promise<ProviderReply> };

// The mock provider (AD-22): fixture metadata for a known file name, placeholder metadata otherwise,
// after `delayMs` (and after its release when the file name holds, see HOLD_MAX_MS). It fails as
// `unavailable` when `fail()` is true or the file name contains "fail".
// The options are read on every call, so a changed environment takes effect at once.
export function createMockProvider(options: {
  fixtures: Record<string, AiOutput>;
  delayMs: () => number;
  fail: () => boolean;
}): MockProvider {
  const received: AiInput[] = [];
  // Held calls waiting for their token, and tokens released while nothing held them, newest last.
  const held = new Map<string, (() => void)[]>();
  const released: string[] = [];

  // Resumes the calls holding the token; with none, the next hold of the token passes at once.
  function release(token: string) {
    const waiting = held.get(token);
    if (waiting) {
      held.delete(token);
      for (const resume of waiting) resume();
      return;
    }
    released.push(token);
    if (released.length > EARLY_RELEASE_LIMIT) released.shift();
  }

  function hold(token: string): Promise<void> {
    const early = released.indexOf(token);
    if (early !== -1) {
      released.splice(early, 1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const resume = () => {
        clearTimeout(cap);
        resolve();
      };
      // The global timer, so tests can advance it with fake timers. At the cap the call stops waiting.
      const cap = setTimeout(() => {
        const rest = (held.get(token) ?? []).filter((waiting) => waiting !== resume);
        if (rest.length > 0) held.set(token, rest);
        else held.delete(token);
        resolve();
      }, HOLD_MAX_MS);
      held.set(token, [...(held.get(token) ?? []), resume]);
    });
  }

  return {
    name: "mock",
    model: "mock",
    received,
    async generate(input) {
      received.push(input);
      if (received.length > RECEIVED_LIMIT) received.shift();
      const delay = options.delayMs();
      // The global timer, so tests can advance it with fake timers.
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      const releasing = RELEASE.exec(input.filename)?.[1];
      if (releasing) release(releasing.toLowerCase());
      const holding = HOLD.exec(input.filename)?.[1];
      if (holding) await hold(holding.toLowerCase());
      if (options.fail() || input.filename.toLowerCase().includes("fail")) {
        throw new AiError("unavailable", "The mock provider was told to fail.");
      }
      const output = Object.hasOwn(options.fixtures, input.filename) ? options.fixtures[input.filename] : PLACEHOLDER_OUTPUT;
      return { rawOutput: JSON.stringify(output), usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
}
