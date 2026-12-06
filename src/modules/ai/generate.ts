import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { metadataGenerations } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { assertStaff, type Actor } from "@/modules/auth";
import { log } from "@/modules/shared/log";
import { checkOutput } from "./checks";
import { AiError, type AiErrorCategory, type AiInput, type AiResult, type ProviderReply } from "./port";
import { parseOutput, PROMPT_VERSION } from "./prompt";
import { PROVIDERS } from "./providers";
import { resolveSettings } from "./settings";

export type GenerateResult = { ok: true; output: AiResult } | { ok: false; category: AiErrorCategory };

type Run = {
  provider: string;
  model: string;
  latencyMs: number;
  reply?: ProviderReply;
  result?: AiResult;
  error?: AiError;
};

async function record(imageId: string, run: Run): Promise<void> {
  await getDb()
    .insert(metadataGenerations)
    .values({
      tenantId: DEFAULT_TENANT_ID,
      imageId,
      provider: run.provider,
      model: run.model,
      promptVersion: PROMPT_VERSION,
      outcome: run.result ? "success" : "error",
      errorCategory: run.error?.category ?? null,
      inputTokens: run.reply?.usage.inputTokens ?? null,
      outputTokens: run.reply?.usage.outputTokens ?? null,
      latencyMs: run.latencyMs,
      rawOutput: run.reply?.rawOutput ?? run.error?.rawOutput ?? null,
    });
}

// Runs the provider from the resolved settings (the Settings page, then AI_PROVIDER; default mock) on one
// image's input with the resolved model, effort and key, parses its answer with the app's schema, applies
// the shared output checks (FR-14: keyword cap and case, alt text length) and records the run in
// metadata_generations, success or error (AD-21). An unknown provider is `unavailable`; an unexpected
// error from an adapter is logged and `unavailable` too.
export async function generate(imageId: string, input: AiInput): Promise<GenerateResult> {
  const { provider: name, config } = await resolveSettings();
  const provider = Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : undefined;
  const started = performance.now();
  // The effective model is recorded: the mock's own, else the resolved one.
  const run: Run = { provider: name, model: provider ? (provider.model ?? config.model) : "unknown", latencyMs: 0 };
  let outcome: GenerateResult;
  try {
    if (!provider) throw new AiError("unavailable", `Unknown AI provider "${name}".`);
    run.reply = await provider.generate(input, config);
    run.result = { ...checkOutput(parseOutput(run.reply.rawOutput), run.reply.rawOutput), usage: run.reply.usage };
    outcome = { ok: true, output: run.result };
  } catch (error) {
    run.error = error instanceof AiError ? error : new AiError("unavailable", "The provider failed unexpectedly.", null, { cause: error });
    log.error({ err: run.error, imageId, provider: name, category: run.error.category }, "AI generation failed.");
    outcome = { ok: false, category: run.error.category };
  }
  run.latencyMs = Math.round(performance.now() - started);
  await record(imageId, run);
  return outcome;
}

// The provider and prompt version of an image's latest successful run, for "How the metadata was made"
// in the Library Details panel (Story 3.4); null when no run succeeded. Staff only.
export async function latestSuccessfulRun(actor: Actor, imageId: string): Promise<{ provider: string; promptVersion: string } | null> {
  assertStaff(actor);
  const [row] = await getDb()
    .select({ provider: metadataGenerations.provider, promptVersion: metadataGenerations.promptVersion })
    .from(metadataGenerations)
    .where(and(eq(metadataGenerations.imageId, imageId), eq(metadataGenerations.outcome, "success")))
    .orderBy(desc(metadataGenerations.createdAt), desc(metadataGenerations.id))
    .limit(1);
  return row ?? null;
}
