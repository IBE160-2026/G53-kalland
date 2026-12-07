import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { aiSettings } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { record } from "@/modules/activity";
import { assertStaff, type Actor } from "@/modules/auth";
import { Validation } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import { decryptKey, encryptionKey, encryptKey } from "./crypto";
import type { ProviderConfig } from "./port";
import { DEFAULT_PROVIDER, PROVIDERS } from "./providers";
import { DEFAULT_MODEL, EFFORTS, effortOf } from "./providers/claude";

// The staff's AI settings (Story 6.3, FR-39): one ai_settings row that overrides the environment one field
// at a time. A null column means the environment value, and no row means the app behaves as before (mock,
// environment key). The API key is encrypted and decrypted only here; what leaves this file for a page is
// whether a key is saved and its last 4 characters.

export const AI_PROVIDERS: readonly string[] = Object.keys(PROVIDERS);
export const AI_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"] as const;
export const AI_EFFORTS = EFFORTS;

// Printable ASCII only, as the key goes into an HTTP header. Shorter keys are refused, so the last 4 characters shown never come close to the whole key.
export const AI_KEY_MIN = 8;
export const AI_KEY_MAX = 500;

export type AiSettingsField = "provider" | "model" | "effort" | "apiKey";

// The message key of each refusal, and the field it is shown on.
export const AI_SETTINGS_ERRORS = {
  provider: "settings.ai.errors.provider",
  model: "settings.ai.errors.model",
  effort: "settings.ai.errors.effort",
  apiKey: "settings.ai.errors.apiKey",
  noEncryptionKey: "settings.ai.errors.noEncryptionKey",
} as const;

export const AI_SETTINGS_ERROR_FIELDS: Readonly<Record<string, AiSettingsField>> = {
  [AI_SETTINGS_ERRORS.provider]: "provider",
  [AI_SETTINGS_ERRORS.model]: "model",
  [AI_SETTINGS_ERRORS.effort]: "effort",
  [AI_SETTINGS_ERRORS.apiKey]: "apiKey",
  [AI_SETTINGS_ERRORS.noEncryptionKey]: "apiKey",
};

type Row = typeof aiSettings.$inferSelect;

type SavedKey = { state: "none" } | { state: "readable"; apiKey: string } | { state: "unreadable" };

function envDefaults() {
  return {
    provider: process.env.AI_PROVIDER || DEFAULT_PROVIDER,
    model: process.env.AI_MODEL || DEFAULT_MODEL,
    effort: effortOf(process.env.AI_EFFORT),
  };
}

async function readRow(): Promise<Row | undefined> {
  const [row] = await getDb().select().from(aiSettings).where(eq(aiSettings.tenantId, DEFAULT_TENANT_ID)).limit(1);
  return row;
}

// The saved key, decrypted. A key that will not decrypt (APP_ENCRYPTION_KEY changed or unset, or the
// stored values changed) is unreadable.
function savedKey(row: Row | undefined): SavedKey {
  if (!row?.keyCiphertext || !row.keyIv || !row.keyTag) return { state: "none" };
  const key = encryptionKey();
  if (!key) return { state: "unreadable" };
  try {
    return { state: "readable", apiKey: decryptKey({ ciphertext: row.keyCiphertext, iv: row.keyIv, tag: row.keyTag }, key) };
  } catch {
    return { state: "unreadable" };
  }
}

export type ResolvedSettings = { provider: string; config: ProviderConfig };

// The settings one generation runs with, read on every call so a change applies to the next image with
// no restart: each field from the row, else the environment. A saved key that cannot be read counts as
// no key, so Claude fails with `auth` rather than quietly falling back to the environment key.
export async function resolveSettings(): Promise<ResolvedSettings> {
  const row = await readRow();
  const env = envDefaults();
  const key = savedKey(row);
  if (key.state === "unreadable") log.warn("The saved AI API key cannot be decrypted, so generation runs without a key.");
  const apiKey = key.state === "readable" ? key.apiKey : key.state === "none" ? process.env.ANTHROPIC_API_KEY?.trim() || undefined : undefined;
  return {
    provider: row?.provider ?? env.provider,
    config: { model: row?.model ?? env.model, effort: row?.effort ?? env.effort, apiKey },
  };
}

export type AiSetting = { value: string; source: "saved" | "env"; envDefault: string };

// What the Settings page gets. No key material besides the last 4 characters of a saved key.
export type AiSettingsView = {
  providers: readonly string[];
  models: readonly string[];
  efforts: readonly string[];
  provider: AiSetting;
  model: AiSetting;
  effort: AiSetting;
  hasKey: boolean;
  last4: string | null;
  keyUnreadable: boolean;
  envHasKey: boolean;
  canStoreKey: boolean;
};

function setting(saved: string | null | undefined, envDefault: string): AiSetting {
  return saved == null ? { value: envDefault, source: "env", envDefault } : { value: saved, source: "saved", envDefault };
}

export async function getAiSettingsView(actor: Actor): Promise<AiSettingsView> {
  assertStaff(actor);
  const row = await readRow();
  const env = envDefaults();
  const key = savedKey(row);
  return {
    providers: AI_PROVIDERS,
    models: AI_MODELS,
    efforts: AI_EFFORTS,
    provider: setting(row?.provider, env.provider),
    model: setting(row?.model, env.model),
    effort: setting(row?.effort, env.effort),
    hasKey: key.state !== "none",
    last4: key.state === "none" ? null : (row?.keyLast4 ?? null),
    keyUnreadable: key.state === "unreadable",
    envHasKey: !!process.env.ANTHROPIC_API_KEY?.trim(),
    canStoreKey: encryptionKey() !== null,
  };
}

// The form's values: "" for a choice means "use the environment default", and an empty key keeps the saved one.
export type AiSettingsInput = { provider: string; model: string; effort: string; apiKey: string };

const choice = (allowed: readonly string[]) => z.enum(["", ...allowed] as [string, ...string[]]);

const inputSchema = z.object({
  provider: choice(AI_PROVIDERS),
  model: choice(AI_MODELS),
  effort: choice(AI_EFFORTS),
  apiKey: z.union([z.literal(""), z.string().min(AI_KEY_MIN).max(AI_KEY_MAX).regex(/^[\x21-\x7E]+$/)]),
});

// Saves provider, model and effort, and the key when one is entered. Throws Validation with the first
// refused field's message key; nothing is saved then. A key needs APP_ENCRYPTION_KEY, but a save
// without a key works without it. With no key entered and the choices equal to the saved ones (or no row
// and every choice empty, so the environment defaults apply), the save changes nothing and records nothing (D-129). An
// entered key always counts as a change: comparing it would mean decrypting the saved one. A save is
// recorded in the action log in the same transaction, with no key material in the entry.
export async function saveAiSettings(actor: Actor, input: AiSettingsInput): Promise<{ keySaved: boolean }> {
  assertStaff(actor);
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as AiSettingsField | undefined;
    throw new Validation(field ? AI_SETTINGS_ERRORS[field] : undefined);
  }
  const { provider, model, effort, apiKey } = parsed.data;
  let keyColumns = {};
  if (apiKey) {
    const key = encryptionKey();
    if (!key) throw new Validation(AI_SETTINGS_ERRORS.noEncryptionKey);
    const encrypted = encryptKey(apiKey, key);
    keyColumns = { keyCiphertext: encrypted.ciphertext, keyIv: encrypted.iv, keyTag: encrypted.tag, keyLast4: apiKey.slice(-4) };
  }
  const values = {
    provider: provider || null,
    model: model || null,
    effort: effort || null,
    updatedAt: new Date(),
    updatedBy: actor.userId,
    ...keyColumns,
  };
  await getDb().transaction(async (tx) => {
    if (!apiKey) {
      const [current] = await tx
        .select({ provider: aiSettings.provider, model: aiSettings.model, effort: aiSettings.effort })
        .from(aiSettings)
        .where(eq(aiSettings.tenantId, DEFAULT_TENANT_ID))
        .for("update");
      const stored = current ?? { provider: null, model: null, effort: null };
      if (stored.provider === values.provider && stored.model === values.model && stored.effort === values.effort) return;
    }
    await tx
      .insert(aiSettings)
      .values({ tenantId: DEFAULT_TENANT_ID, ...values })
      .onConflictDoUpdate({ target: aiSettings.tenantId, set: values });
    await recordSettingsAction(tx, actor, "settings.ai_update");
  });
  return { keySaved: !!apiKey };
}

// Clears the saved key, so the environment key applies again. The other settings stay. Recorded in the action
// log in the same transaction when there was a saved key to clear; with none, nothing is written.
export async function removeAiKey(actor: Actor): Promise<void> {
  assertStaff(actor);
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(aiSettings)
      .set({ keyCiphertext: null, keyIv: null, keyTag: null, keyLast4: null, updatedAt: new Date(), updatedBy: actor.userId })
      .where(and(eq(aiSettings.tenantId, DEFAULT_TENANT_ID), isNotNull(aiSettings.keyCiphertext)))
      .returning({ tenantId: aiSettings.tenantId });
    if (updated.length > 0) await recordSettingsAction(tx, actor, "settings.ai_key_remove");
  });
}

// The settings' subject is the tenant, whose one ai_settings row was written.
async function recordSettingsAction(tx: Tx, actor: Actor, action: "settings.ai_update" | "settings.ai_key_remove"): Promise<void> {
  await record(tx, { actorId: actor.userId, action, subjectType: "settings", subjectId: DEFAULT_TENANT_ID, label: "AI settings" });
}
