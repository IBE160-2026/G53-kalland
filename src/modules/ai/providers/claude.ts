import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  PermissionDeniedError,
  RateLimitError,
  type ClientOptions,
} from "@anthropic-ai/sdk";
import type { Message, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { AiError, type AiInput, type AiProvider, type ProviderConfig, type ProviderReply } from "../port";
import { OUTPUT_SCHEMA, SYSTEM_PROMPT } from "../prompt";

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const DEFAULT_EFFORT = "medium";
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export const TIMEOUT_MS = 30_000;
// Room for the model's thinking and the JSON answer at any effort: the pilot's v2 answers used about 700
// tokens at medium, but thinking at high, xhigh or max can take several thousand.
export const MAX_TOKENS = 16_000;

// The part of the SDK client the adapter uses, so tests can pass a fake one.
export type ClaudeClient = { messages: { create(params: MessageCreateParamsNonStreaming): Promise<Message> } };
export type ClaudeClientOptions = Required<Pick<ClientOptions, "apiKey" | "timeout" | "maxRetries">>;

// A known effort, or DEFAULT_EFFORT for anything else (an empty, unknown or differently cased value).
export function effortOf(value: string | undefined): Effort {
  return EFFORTS.find((effort) => effort === value) ?? DEFAULT_EFFORT;
}

export function buildRequest(input: AiInput, config: ProviderConfig): MessageCreateParamsNonStreaming {
  return {
    model: config.model || DEFAULT_MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    output_config: { effort: effortOf(config.effort), format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
    // The filename is never sent: it is not metadata the model should get (AiInput.filename).
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.image.toString("base64") } },
          { type: "text", text: `Output language: ${input.outputLanguage}.\n\n${input.metadataText}` },
        ],
      },
    ],
  };
}

// Every SDK failure becomes one AiError category. The message names only the status and error type, and
// the SDK error is never the cause, so nothing that held the request (or the key) reaches the logs.
function toAiError(error: unknown): AiError {
  if (error instanceof APIConnectionTimeoutError) return new AiError("timeout", `Claude did not answer within ${TIMEOUT_MS / 1000} s.`);
  if (error instanceof APIConnectionError) return new AiError("unavailable", "Claude could not be reached (connection error).");
  if (error instanceof APIError) {
    const what = `Claude answered ${error.status ?? "without a status"}${error.type ? ` (${error.type})` : ""}.`;
    if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) return new AiError("auth", what);
    if (error instanceof RateLimitError) return new AiError("rate_limit", what);
    return new AiError("unavailable", what);
  }
  return new AiError("unavailable", `The Claude request failed unexpectedly (${error instanceof Error ? error.name : typeof error}).`);
}

function toReply(message: Message): ProviderReply {
  const texts = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  const text = texts.length > 0 ? texts.join("") : null;
  if (message.stop_reason === "refusal") {
    // Without text, the refusal's details are what the generation record keeps.
    throw new AiError("refused", "Claude declined to describe the image.", text ?? JSON.stringify(message.stop_details ?? null));
  }
  if (message.stop_reason !== "end_turn") {
    throw new AiError("invalid_output", `Claude stopped early (${message.stop_reason ?? "no stop reason"}).`, text);
  }
  if (text === null) throw new AiError("invalid_output", "Claude's answer has no text.");
  return { rawOutput: text, usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens } };
}

// The Claude adapter (AD-21): sends prompt v3 and OUTPUT_SCHEMA as structured output with the AI image,
// and returns the model's text for the app to parse. Model, effort and key come with each call, resolved
// from the staff's settings and then the environment (Story 6.3), so a change takes effect at once.
// No SDK retries (FR-16a retries are the app's).
export function createClaudeProvider(options: { createClient: (clientOptions: ClaudeClientOptions) => ClaudeClient }): AiProvider {
  const { createClient } = options;
  return {
    name: "claude",
    async generate(input, config) {
      const apiKey = config.apiKey?.trim();
      if (!apiKey) throw new AiError("auth", "No Anthropic API key is set.");
      let message: Message;
      try {
        const client = createClient({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
        message = await client.messages.create(buildRequest(input, config));
      } catch (error) {
        throw toAiError(error);
      }
      return toReply(message);
    },
  };
}
