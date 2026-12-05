import { Writable } from "node:stream";
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import type { Message, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { desc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { metadataGenerations } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { createUploadRows } from "@/modules/images";
import { createLogger, log } from "@/modules/shared/log";
import { loginAs } from "@/test/login-as";
import { generate } from "../generate";
import { AI_ERROR_CATEGORIES, AiError, type AiInput, type AiOutput, type AiProvider } from "../port";
import { OUTPUT_SCHEMA, parseOutput, PROMPT_VERSION, SYSTEM_PROMPT } from "../prompt";
import { createClaudeProvider, type ClaudeClient, type ClaudeClientOptions } from "./claude";
import { mockProvider } from ".";
import { createMockProvider } from "./mock";
import maxTokensRecording from "./recorded/max-tokens.json";
import refusalRecording from "./recorded/refusal.json";
import successRecording from "./recorded/success.json";

// The registry's Claude client, replaced so no test reaches Anthropic. The SDK's error classes stay real.
const sdk = vi.hoisted(() => ({ create: vi.fn(), clientOptions: [] as unknown[] }));
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    messages = { create: sdk.create };
    constructor(options: unknown) {
      sdk.clientOptions.push(options);
    }
  }
  return { ...actual, default: FakeAnthropic };
});

const KEY = "sk-ant-test-0123456789-secret";
const success = successRecording as unknown as Message;
const refusal = refusalRecording as unknown as Message;
const maxTokens = maxTokensRecording as unknown as Message;

function input(filename = "harbour-secret-name.jpg"): AiInput {
  return {
    image: Buffer.from("ai image bytes"),
    mediaType: "image/jpeg",
    metadataText: "Coordinates rule.\n\nThe file has no embedded metadata.",
    outputLanguage: "en",
    filename,
  };
}

function apiError(status: number, type: string): APIError {
  return APIError.generate(status, { type: "error", error: { type, message: `rejected key ${KEY}` } }, undefined, new Headers());
}

// A Claude provider on a fake client that answers with `answer` (a recorded response or an SDK error).
function claude(answer: Message | Error, env: Record<string, string | undefined> = { ANTHROPIC_API_KEY: KEY }) {
  const requests: MessageCreateParamsNonStreaming[] = [];
  const clientOptions: ClaudeClientOptions[] = [];
  const createClient = vi.fn((options: ClaudeClientOptions): ClaudeClient => {
    clientOptions.push(options);
    return {
      messages: {
        async create(params) {
          requests.push(params);
          if (answer instanceof Error) throw answer;
          return answer;
        },
      },
    };
  });
  return { provider: createClaudeProvider({ env, createClient }), requests, clientOptions, createClient };
}

function withText(text: string): Message {
  return { ...success, content: [{ type: "text", text, citations: null }] } as Message;
}

async function failure(promise: Promise<unknown>): Promise<AiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AiError);
  return error as AiError;
}

// The contract every provider keeps (AD-21): a success parses with the app's schema, and every failure is
// an AiError with one of the port's categories.
const contract: { name: string; succeeding: () => AiProvider; failing: [string, () => AiProvider][] }[] = [
  {
    name: "mock",
    succeeding: () => createMockProvider({ fixtures: {}, delayMs: () => 0, fail: () => false }),
    failing: [["told to fail", () => createMockProvider({ fixtures: {}, delayMs: () => 0, fail: () => true })]],
  },
  {
    name: "claude",
    succeeding: () => claude(success).provider,
    failing: [
      ["no key", () => claude(success, {}).provider],
      ["401", () => claude(apiError(401, "authentication_error")).provider],
      ["429", () => claude(apiError(429, "rate_limit_error")).provider],
      ["timeout", () => claude(new APIConnectionTimeoutError()).provider],
      ["529", () => claude(apiError(529, "overloaded_error")).provider],
      ["refusal", () => claude(refusal).provider],
      ["max_tokens", () => claude(maxTokens).provider],
    ],
  },
];

describe.each(contract)("the $name provider keeps the provider contract", ({ succeeding, failing }) => {
  it("answers with output that parses with the app's schema, and with usage", async () => {
    const reply = await succeeding().generate(input());
    expect(() => parseOutput(reply.rawOutput)).not.toThrow();
    expect(reply.usage).toEqual({ inputTokens: expect.any(Number), outputTokens: expect.any(Number) });
  });

  it.each(failing)("fails with an AiError category (%s)", async (_name, provider) => {
    const error = await failure(provider().generate(input()));
    expect(AI_ERROR_CATEGORIES).toContain(error.category);
  });
});

describe("the Claude provider", () => {
  it("sends prompt v3, the schema, the effort, the AI image and the metadata text, never the filename", async () => {
    const { provider, requests } = claude(success);
    await provider.generate(input());
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 16_000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: Buffer.from("ai image bytes").toString("base64") } },
            { type: "text", text: "Output language: en.\n\nCoordinates rule.\n\nThe file has no embedded metadata." },
          ],
        },
      ],
    });
    expect(PROMPT_VERSION).toBe("v3");
    expect(request).not.toHaveProperty("thinking");
    expect(request).not.toHaveProperty("stream");
    expect(JSON.stringify(request)).not.toContain("harbour-secret-name");
  });

  it("creates the client with the key passed explicitly, a 30 s timeout and no SDK retries", async () => {
    const { provider, clientOptions } = claude(success);
    await provider.generate(input());
    expect(clientOptions).toEqual([{ apiKey: KEY, timeout: 30_000, maxRetries: 0 }]);
  });

  it("returns the model's text unparsed, with its token usage", async () => {
    const reply = await claude(success).provider.generate(input());
    const text = success.content.find((block) => block.type === "text");
    expect(reply).toEqual({ rawOutput: text?.type === "text" ? text.text : null, usage: { inputTokens: 2401, outputTokens: 1085 } });
  });

  it("reads AI_MODEL and AI_EFFORT on every call, falling back to the defaults", async () => {
    const env: Record<string, string | undefined> = { ANTHROPIC_API_KEY: KEY };
    const { provider, requests } = claude(success, env);
    expect(provider).toMatchObject({ name: "claude", model: "claude-haiku-5-5" });

    env.AI_MODEL = "claude-sonnet-5-5";
    env.AI_EFFORT = "high";
    expect(provider.model).toBe("claude-sonnet-5-5");
    await provider.generate(input());
    expect(requests.at(-1)).toMatchObject({ model: "claude-sonnet-5-5", output_config: { effort: "high" } });

    for (const effort of ["xhigh", "max", "low"]) {
      env.AI_EFFORT = effort;
      await provider.generate(input());
      expect(requests.at(-1)?.output_config?.effort).toBe(effort);
    }
    for (const effort of ["", "extreme", "HIGH", undefined]) {
      env.AI_EFFORT = effort;
      await provider.generate(input());
      expect(requests.at(-1)?.output_config?.effort).toBe("medium");
    }
    env.AI_MODEL = "";
    expect(provider.model).toBe("claude-haiku-5-5");
  });

  it.each([["an empty key", ""], ["a key of only whitespace", "  \t "]])("fails as auth with %s, and makes no request", async (_name, key) => {
    const { provider, createClient } = claude(success, { ANTHROPIC_API_KEY: key });
    expect((await failure(provider.generate(input()))).category).toBe("auth");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("sends the key trimmed", async () => {
    const { provider, clientOptions } = claude(success, { ANTHROPIC_API_KEY: ` ${KEY}\n` });
    await provider.generate(input());
    expect(clientOptions[0]?.apiKey).toBe(KEY);
  });

  it("maps a client that cannot be created to unavailable, without the SDK error as cause", async () => {
    const provider = createClaudeProvider({
      env: { ANTHROPIC_API_KEY: KEY },
      createClient: () => {
        throw new Error(`bad client options ${KEY}`);
      },
    });
    const error = await failure(provider.generate(input()));
    expect(error.category).toBe("unavailable");
    expect(error.cause).toBeUndefined();
    expect(`${error.message} ${error.stack}`).not.toContain(KEY);
  });

  it.each([
    ["401", () => apiError(401, "authentication_error"), "auth"],
    ["403", () => apiError(403, "permission_error"), "auth"],
    ["429", () => apiError(429, "rate_limit_error"), "rate_limit"],
    ["a timeout", () => new APIConnectionTimeoutError(), "timeout"],
    ["500", () => apiError(500, "api_error"), "unavailable"],
    ["503", () => apiError(503, "api_error"), "unavailable"],
    ["529", () => apiError(529, "overloaded_error"), "unavailable"],
    ["a connection error", () => new APIConnectionError({ message: `fetch failed for ${KEY}`, cause: new Error(KEY) }), "unavailable"],
    ["400", () => apiError(400, "invalid_request_error"), "unavailable"],
    ["404", () => apiError(404, "not_found_error"), "unavailable"],
    ["a non-SDK error", () => new TypeError(`broken ${KEY}`), "unavailable"],
  ])("maps %s to %s, naming only the status and type", async (_name, makeError, category) => {
    const error = await failure(claude(makeError()).provider.generate(input()));
    expect(error.category).toBe(category);
    expect(error.cause).toBeUndefined();
    expect(error.rawOutput).toBeNull();
    expect(`${error.message} ${error.stack}`).not.toContain(KEY);
  });

  it("maps a refusal to refused, keeping its stop details when there is no text", async () => {
    const error = await failure(claude(refusal).provider.generate(input()));
    expect(error.category).toBe("refused");
    expect(error.rawOutput).toBe(JSON.stringify(refusal.stop_details));
  });

  it("maps any other stop reason to invalid_output, keeping the raw text", async () => {
    const paused = { ...withText('{"title":"Boats"'), stop_reason: "pause_turn" } as Message;
    expect(await failure(claude(paused).provider.generate(input()))).toMatchObject({ category: "invalid_output", rawOutput: '{"title":"Boats"' });
  });

  it("maps a cut-off answer to invalid_output, keeping the raw text", async () => {
    const error = await failure(claude(maxTokens).provider.generate(input()));
    expect(error).toMatchObject({ category: "invalid_output", rawOutput: expect.stringContaining('{"title":"Fishing boats') });
  });

  it("maps an answer with no text block to invalid_output", async () => {
    const thinkingOnly = { ...success, content: success.content.filter((block) => block.type !== "text") } as Message;
    expect(await failure(claude(thinkingOnly).provider.generate(input()))).toMatchObject({ category: "invalid_output", rawOutput: null });
  });

  it("leaves text outside the schema to parseOutput, which refuses it as invalid_output", async () => {
    const reply = await claude(withText("Here are the boats")).provider.generate(input());
    expect(reply.rawOutput).toBe("Here are the boats");
    expect(() => parseOutput(reply.rawOutput)).toThrow(AiError);
  });
});

describe("generate with AI_PROVIDER=claude", () => {
  const savedEnv = { ...process.env };
  let imageId: string;
  beforeAll(async () => {
    const { actor } = await loginAs(fixtureUsers.ida);
    const { images } = await createUploadRows(getDb(), actor, { filenames: ["claude-contract.jpg"] });
    imageId = images[0].id;
  });
  afterEach(() => {
    for (const name of ["AI_PROVIDER", "ANTHROPIC_API_KEY", "AI_MODEL", "AI_EFFORT"]) {
      if (savedEnv[name] === undefined) delete process.env[name];
      else process.env[name] = savedEnv[name];
    }
    sdk.create.mockReset();
    sdk.clientOptions.length = 0;
    vi.restoreAllMocks();
  });

  async function latestRun() {
    const [row] = await getDb()
      .select()
      .from(metadataGenerations)
      .where(eq(metadataGenerations.imageId, imageId))
      .orderBy(desc(metadataGenerations.createdAt), desc(metadataGenerations.id))
      .limit(1);
    return row;
  }

  // The real logger's output, written to a string instead of stdout.
  function captureLogs(): string[] {
    const lines: string[] = [];
    const logger = createLogger(new Writable({ write: (chunk, _encoding, done) => (lines.push(String(chunk)), done()) }));
    vi.spyOn(log, "error").mockImplementation((...args: Parameters<typeof log.error>) => logger.error(...args));
    return lines;
  }

  it("records a success with provider claude, the model, prompt v3 and token usage", async () => {
    process.env.AI_PROVIDER = "claude";
    process.env.ANTHROPIC_API_KEY = KEY;
    process.env.AI_MODEL = "claude-haiku-5-5";
    process.env.AI_EFFORT = "high";
    sdk.create.mockResolvedValue(success);

    const result = await generate(imageId, input());
    expect(result).toMatchObject({ ok: true, output: { title: "Oslo Opera House illuminated at dusk over the water", usage: { inputTokens: 2401, outputTokens: 1085 } } });
    expect(sdk.clientOptions).toEqual([{ apiKey: KEY, timeout: 30_000, maxRetries: 0 }]);
    expect(sdk.create).toHaveBeenCalledTimes(1);
    const [request] = sdk.create.mock.calls[0];
    expect(request).toMatchObject({ model: "claude-haiku-5-5", output_config: { effort: "high" } });
    expect(JSON.stringify(request)).not.toContain("harbour-secret-name");
    expect(await latestRun()).toMatchObject({
      provider: "claude",
      model: "claude-haiku-5-5",
      promptVersion: PROMPT_VERSION,
      outcome: "success",
      inputTokens: 2401,
      outputTokens: 1085,
    });
  });

  it("applies the same output checks as the mock: 20 keywords become the same 15 (Story 3.8)", async () => {
    const overflow: AiOutput = {
      title: "Boats at dusk",
      description: "Fishing boats in the harbour of Oslo at dusk.",
      altText: "Fishing boats moored in a calm harbour.",
      keywords: [
        { term: "Oslo", category: "place" },
        { term: "Harbour", category: "place" },
        ...Array.from({ length: 18 }, (_, i) => ({ term: `keyword ${i + 1}`, category: "object" as const })),
      ],
    };
    const rawOutput = JSON.stringify(overflow);

    delete process.env.AI_PROVIDER;
    vi.spyOn(mockProvider, "generate").mockResolvedValueOnce({ rawOutput, usage: { inputTokens: 0, outputTokens: 0 } });
    const fromMock = await generate(imageId, input());

    process.env.AI_PROVIDER = "claude";
    process.env.ANTHROPIC_API_KEY = KEY;
    process.env.AI_MODEL = "claude-haiku-5-5";
    sdk.create.mockResolvedValue(withText(rawOutput));
    const fromClaude = await generate(imageId, input());

    expect(fromMock).toMatchObject({ ok: true });
    expect(fromClaude).toMatchObject({ ok: true });
    if (!fromClaude.ok || !fromMock.ok) return;
    // The same checked output; only the usage differs (the recorded answer's tokens).
    expect(fromClaude.output).toEqual({ ...fromMock.output, usage: fromClaude.output.usage });
    expect(fromClaude.output.keywords).toHaveLength(15);
    expect(fromClaude.output.keywords.slice(0, 2).map((k) => k.term)).toEqual(["Oslo", "harbour"]);
    expect(await latestRun()).toMatchObject({
      provider: "claude",
      model: "claude-haiku-5-5",
      promptVersion: "v3",
      outcome: "success",
      rawOutput,
    });
  });

  it("records a cut-off answer as invalid_output, with its raw text", async () => {
    process.env.AI_PROVIDER = "claude";
    process.env.ANTHROPIC_API_KEY = KEY;
    sdk.create.mockResolvedValue(maxTokens);

    expect(await generate(imageId, input())).toEqual({ ok: false, category: "invalid_output" });
    const run = await latestRun();
    expect(run).toMatchObject({ provider: "claude", outcome: "error", errorCategory: "invalid_output" });
    expect(run.rawOutput).toContain('{"title":"Fishing boats');
  });

  it.each([
    ["a rejected key", () => apiError(401, "authentication_error"), "auth"],
    ["a connection error", () => new APIConnectionError({ message: `fetch failed for ${KEY}`, cause: new Error(KEY) }), "unavailable"],
  ])("fails %s as %s without the key in the error, the logs or the record", async (_name, makeError, category) => {
    process.env.AI_PROVIDER = "claude";
    process.env.ANTHROPIC_API_KEY = KEY;
    sdk.create.mockRejectedValue(makeError());
    const lines = captureLogs();

    expect(await generate(imageId, input())).toEqual({ ok: false, category });
    expect(lines.join("")).toContain("AI generation failed.");
    expect(lines.join("")).not.toContain(KEY);
    const run = await latestRun();
    expect(run).toMatchObject({ provider: "claude", outcome: "error", errorCategory: category });
    expect(JSON.stringify(run)).not.toContain(KEY);
  });
});
