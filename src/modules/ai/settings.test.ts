import { randomBytes } from "node:crypto";
import { Writable } from "node:stream";
import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { and, desc, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { actionLog, aiSettings, metadataGenerations, tenants } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { createUploadRows } from "@/modules/images";
import { createTestStaff } from "@/test/factories";
import { Forbidden, Validation } from "@/modules/shared/errors";
import { createLogger, log } from "@/modules/shared/log";
import { loginAs } from "@/test/login-as";
import { decryptKey, encryptionKey, encryptKey } from "./crypto";
import { generate } from "./generate";
import type { AiInput } from "./port";
import successRecording from "./providers/recorded/success.json";
import { AI_SETTINGS_ERRORS, getAiSettingsView, removeAiKey, resolveSettings, saveAiSettings, type AiSettingsInput } from "./settings";

// The settings row is one per tenant and every generation reads it, so these tests use a tenant of their
// own: a row saved here never reaches the other test files' generations, which run at the same time.
const tenant = vi.hoisted(() => ({ id: "019ab0c0-0000-7000-8000-00000000e603" }));
vi.mock("@/db/tenant", () => ({ DEFAULT_TENANT_ID: tenant.id }));

// No test reaches Anthropic: the SDK client is a fake that records the key it was made with.
const sdk = vi.hoisted(() => ({ create: vi.fn(), clientOptions: [] as { apiKey?: string }[] }));
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    messages = { create: sdk.create };
    constructor(options: { apiKey?: string }) {
      sdk.clientOptions.push(options);
    }
  }
  return { ...actual, default: FakeAnthropic };
});

const KEY = "sk-ant-api03-settings-test-secretWXYZ";
const ENV_KEY = "sk-ant-env-key-secret-ABCD";
const ENV_NAMES = ["AI_PROVIDER", "AI_MODEL", "AI_EFFORT", "ANTHROPIC_API_KEY", "APP_ENCRYPTION_KEY"] as const;
const savedEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]));

const NOTHING: AiSettingsInput = { provider: "", model: "", effort: "", apiKey: "" };

let ida: Actor;
let jonas: Actor;
let imageId: string;

function input(): AiInput {
  return { image: Buffer.from("ai image bytes"), mediaType: "image/jpeg", metadataText: "No metadata.", outputLanguage: "en", filename: "settings.jpg" };
}

async function row() {
  const [found] = await getDb().select().from(aiSettings).where(eq(aiSettings.tenantId, tenant.id));
  return found;
}

async function latestRun() {
  const [found] = await getDb()
    .select()
    .from(metadataGenerations)
    .where(eq(metadataGenerations.imageId, imageId))
    .orderBy(desc(metadataGenerations.createdAt), desc(metadataGenerations.id))
    .limit(1);
  return found;
}

async function validationOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(Validation);
  return (error as Validation).messageKey;
}

// The real logger's output for warn and error, written to a string instead of stdout.
function captureLogs(): string[] {
  const lines: string[] = [];
  const logger = createLogger(new Writable({ write: (chunk, _encoding, done) => (lines.push(String(chunk)), done()) }));
  vi.spyOn(log, "warn").mockImplementation((...args: Parameters<typeof log.warn>) => logger.warn(...args));
  vi.spyOn(log, "error").mockImplementation((...args: Parameters<typeof log.error>) => logger.error(...args));
  return lines;
}

beforeAll(async () => {
  await getDb().insert(tenants).values({ id: tenant.id, name: "Settings test tenant" }).onConflictDoNothing();
  ida = (await loginAs(fixtureUsers.ida)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
  const { images } = await createUploadRows(getDb(), ida, { filenames: ["settings.jpg"] });
  imageId = images[0].id;
});

beforeEach(async () => {
  await getDb().delete(aiSettings).where(eq(aiSettings.tenantId, tenant.id));
  for (const name of ["AI_PROVIDER", "AI_MODEL", "AI_EFFORT", "ANTHROPIC_API_KEY"]) delete process.env[name];
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

afterEach(() => {
  for (const name of ENV_NAMES) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
  sdk.create.mockReset();
  sdk.clientOptions.length = 0;
  vi.restoreAllMocks();
});

describe("key encryption", () => {
  const key = randomBytes(32);

  it("decrypts what it encrypted, with a new IV each time and no plaintext in the stored values", () => {
    const first = encryptKey(KEY, key);
    const second = encryptKey(KEY, key);
    expect(decryptKey(first, key)).toBe(KEY);
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
    expect(Buffer.from(first.iv, "base64")).toHaveLength(12);
    expect(Buffer.from(first.tag, "base64")).toHaveLength(16);
    expect(JSON.stringify(first)).not.toContain(KEY);
  });

  it("refuses a changed tag, a changed ciphertext and another key", () => {
    const encrypted = encryptKey(KEY, key);
    const flip = (base64: string) => {
      const bytes = Buffer.from(base64, "base64");
      bytes[0] ^= 1;
      return bytes.toString("base64");
    };
    expect(() => decryptKey({ ...encrypted, tag: flip(encrypted.tag) }, key)).toThrow();
    expect(() => decryptKey({ ...encrypted, ciphertext: flip(encrypted.ciphertext) }, key)).toThrow();
    expect(() => decryptKey(encrypted, randomBytes(32))).toThrow();
  });

  it("reads APP_ENCRYPTION_KEY only as exactly 32 bytes of base64", () => {
    expect(encryptionKey({ APP_ENCRYPTION_KEY: key.toString("base64") })).toEqual(key);
    expect(encryptionKey({})).toBeNull();
    expect(encryptionKey({ APP_ENCRYPTION_KEY: "" })).toBeNull();
    expect(encryptionKey({ APP_ENCRYPTION_KEY: randomBytes(16).toString("base64") })).toBeNull();
    expect(encryptionKey({ APP_ENCRYPTION_KEY: "not base64 at all!" })).toBeNull();
  });
});

describe("resolveSettings", () => {
  it("with nothing saved, gives the environment values, and the mock with no key by default", async () => {
    expect(await resolveSettings()).toEqual({ provider: "mock", config: { model: "claude-haiku-5-5", effort: "medium", apiKey: undefined } });
    Object.assign(process.env, { AI_PROVIDER: "claude", AI_MODEL: "claude-opus-5-5", AI_EFFORT: "max", ANTHROPIC_API_KEY: ` ${ENV_KEY} ` });
    expect(await resolveSettings()).toEqual({ provider: "claude", config: { model: "claude-opus-5-5", effort: "max", apiKey: ENV_KEY } });
    process.env.AI_EFFORT = "extreme";
    expect((await resolveSettings()).config.effort).toBe("medium");
  });

  it("takes each saved field over the environment one, and the environment for each field left as default", async () => {
    Object.assign(process.env, { AI_PROVIDER: "mock", AI_MODEL: "claude-opus-5-5", AI_EFFORT: "low", ANTHROPIC_API_KEY: ENV_KEY });
    await saveAiSettings(ida, { ...NOTHING, provider: "claude" });
    expect(await resolveSettings()).toEqual({ provider: "claude", config: { model: "claude-opus-5-5", effort: "low", apiKey: ENV_KEY } });
    await saveAiSettings(ida, { ...NOTHING, model: "claude-sonnet-5-5" });
    expect(await resolveSettings()).toEqual({ provider: "mock", config: { model: "claude-sonnet-5-5", effort: "low", apiKey: ENV_KEY } });
    await saveAiSettings(ida, { ...NOTHING, effort: "xhigh" });
    expect(await resolveSettings()).toEqual({ provider: "mock", config: { model: "claude-opus-5-5", effort: "xhigh", apiKey: ENV_KEY } });
    await saveAiSettings(ida, { ...NOTHING, apiKey: KEY });
    expect(await resolveSettings()).toEqual({ provider: "mock", config: { model: "claude-opus-5-5", effort: "low", apiKey: KEY } });
  });
});

describe("saving the settings", () => {
  it("saves provider, model and effort and keeps the saved key when the key field is empty", async () => {
    await saveAiSettings(ida, { ...NOTHING, apiKey: KEY });
    const before = await row();
    expect(await saveAiSettings(ida, { provider: "claude", model: "claude-sonnet-5-5", effort: "high", apiKey: "" })).toEqual({ keySaved: false });
    const after = await row();
    expect(after).toMatchObject({ provider: "claude", model: "claude-sonnet-5-5", effort: "high", updatedBy: ida.userId });
    expect(after).toMatchObject({ keyCiphertext: before.keyCiphertext, keyIv: before.keyIv, keyTag: before.keyTag, keyLast4: "WXYZ" });
    expect(await getAiSettingsView(ida)).toMatchObject({
      provider: { value: "claude", source: "saved", envDefault: "mock" },
      model: { value: "claude-sonnet-5-5", source: "saved", envDefault: "claude-haiku-5-5" },
      effort: { value: "high", source: "saved", envDefault: "medium" },
      hasKey: true,
      last4: "WXYZ",
    });
  });

  it("stores a key only encrypted, and the view gives only that it exists and its last 4 characters", async () => {
    expect(await saveAiSettings(ida, { ...NOTHING, apiKey: KEY })).toEqual({ keySaved: true });
    const saved = await row();
    expect(saved.keyCiphertext).toBeTruthy();
    expect(JSON.stringify(saved)).not.toContain(KEY);
    expect(saved.keyLast4).toBe("WXYZ");
    const view = await getAiSettingsView(ida);
    expect(view).toMatchObject({ hasKey: true, last4: "WXYZ", keyUnreadable: false, canStoreKey: true });
    expect(JSON.stringify(view)).not.toContain(KEY);
    expect(JSON.stringify(view)).not.toContain(saved.keyCiphertext);
  });

  it("removes the saved key, so the environment key applies again, and keeps the other settings", async () => {
    process.env.ANTHROPIC_API_KEY = ENV_KEY;
    await saveAiSettings(ida, { ...NOTHING, provider: "claude", apiKey: KEY });
    await removeAiKey(ida);
    expect(await row()).toMatchObject({ provider: "claude", keyCiphertext: null, keyIv: null, keyTag: null, keyLast4: null });
    expect((await resolveSettings()).config.apiKey).toBe(ENV_KEY);
    expect(await getAiSettingsView(ida)).toMatchObject({ hasKey: false, last4: null, envHasKey: true });
  });

  it.each([
    ["unset", undefined],
    ["16 bytes", randomBytes(16).toString("base64")],
    ["not base64", "this-is-not-a-key"],
  ])("refuses a key when APP_ENCRYPTION_KEY is %s, saving nothing, but still saves a change without a key", async (_name, value) => {
    if (value === undefined) delete process.env.APP_ENCRYPTION_KEY;
    else process.env.APP_ENCRYPTION_KEY = value;
    expect((await getAiSettingsView(ida)).canStoreKey).toBe(false);
    expect(await validationOf(saveAiSettings(ida, { provider: "claude", model: "", effort: "", apiKey: KEY }))).toBe(AI_SETTINGS_ERRORS.noEncryptionKey);
    expect(await row()).toBeUndefined();
    await saveAiSettings(ida, { ...NOTHING, provider: "claude", model: "claude-opus-5-5" });
    expect(await row()).toMatchObject({ provider: "claude", model: "claude-opus-5-5", keyCiphertext: null });
  });

  it.each([
    ["an unknown provider", { provider: "openai" }, AI_SETTINGS_ERRORS.provider],
    ["an unknown model", { model: "claude-haiku-4" }, AI_SETTINGS_ERRORS.model],
    ["an unknown effort", { effort: "extreme" }, AI_SETTINGS_ERRORS.effort],
    ["a key with a space", { apiKey: "sk-ant-api03 secret-key" }, AI_SETTINGS_ERRORS.apiKey],
    ["a key with a line break", { apiKey: "sk-ant-api03-secret\n" }, AI_SETTINGS_ERRORS.apiKey],
    ["a key of 501 characters", { apiKey: "k".repeat(501) }, AI_SETTINGS_ERRORS.apiKey],
    ["a key of 7 characters", { apiKey: "sk-1234" }, AI_SETTINGS_ERRORS.apiKey],
    ["a key with a non-ASCII character", { apiKey: "sk-ant-api03-clé-secret" }, AI_SETTINGS_ERRORS.apiKey],
  ])("refuses %s with that field's error and saves nothing", async (_name, change, messageKey) => {
    expect(await validationOf(saveAiSettings(ida, { ...NOTHING, provider: "claude", ...change }))).toBe(messageKey);
    expect(await row()).toBeUndefined();
  });

  it("accepts a key of 500 characters", async () => {
    await saveAiSettings(ida, { ...NOTHING, apiKey: `${"k".repeat(496)}WXYZ` });
    expect((await row()).keyLast4).toBe("WXYZ");
  });

  it("is for staff only: a contact gets Forbidden and nothing is saved or read", async () => {
    await expect(getAiSettingsView(jonas)).rejects.toBeInstanceOf(Forbidden);
    await expect(saveAiSettings(jonas, { ...NOTHING, provider: "claude", apiKey: KEY })).rejects.toBeInstanceOf(Forbidden);
    await expect(removeAiKey(jonas)).rejects.toBeInstanceOf(Forbidden);
    expect(await row()).toBeUndefined();
  });
});

describe("generate with saved settings", () => {
  it("uses the saved provider, model, effort and key on the next image with no restart, and records the model", async () => {
    process.env.ANTHROPIC_API_KEY = ENV_KEY;
    sdk.create.mockResolvedValue(successRecording as unknown as Message);
    const lines = captureLogs();

    await saveAiSettings(ida, { provider: "claude", model: "claude-sonnet-5-5", effort: "high", apiKey: KEY });
    expect(await generate(imageId, input())).toMatchObject({ ok: true });

    expect(sdk.clientOptions).toEqual([{ apiKey: KEY, timeout: 30_000, maxRetries: 0 }]);
    expect(sdk.create.mock.calls[0][0]).toMatchObject({ model: "claude-sonnet-5-5", output_config: { effort: "high" } });
    expect(await latestRun()).toMatchObject({ provider: "claude", model: "claude-sonnet-5-5", outcome: "success" });
    expect(lines.join("")).not.toContain(KEY);
  });

  it("fails each image with auth when Claude is chosen and there is no saved or environment key", async () => {
    await saveAiSettings(ida, { ...NOTHING, provider: "claude" });
    expect(await generate(imageId, input())).toEqual({ ok: false, category: "auth" });
    expect(sdk.clientOptions).toEqual([]);
    expect(await latestRun()).toMatchObject({ provider: "claude", model: "claude-haiku-5-5", outcome: "error", errorCategory: "auth" });
  });

  it("treats a saved key that cannot be decrypted as no key: auth, a warning naming no key, and the page asks for it again", async () => {
    process.env.ANTHROPIC_API_KEY = ENV_KEY;
    await saveAiSettings(ida, { ...NOTHING, provider: "claude", apiKey: KEY });
    const ciphertext = (await row()).keyCiphertext!;
    process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const lines = captureLogs();

    expect((await resolveSettings()).config.apiKey).toBeUndefined();
    expect(await generate(imageId, input())).toEqual({ ok: false, category: "auth" });
    expect(sdk.clientOptions).toEqual([]);
    const logged = lines.join("");
    expect(logged).toContain("cannot be decrypted");
    for (const secret of [KEY, ENV_KEY, ciphertext, "WXYZ"]) expect(logged).not.toContain(secret);
    expect(await getAiSettingsView(ida)).toMatchObject({ hasKey: true, keyUnreadable: true });
  });

  it("with nothing saved, runs the mock as before", async () => {
    expect(await generate(imageId, input())).toMatchObject({ ok: true });
    expect(await latestRun()).toMatchObject({ provider: "mock", model: "mock", outcome: "success" });
    expect(sdk.clientOptions).toEqual([]);
  });
});

// Story 6.1 (FR-42a): settings changes are recorded in the action log, here under this file's own tenant.
describe("the action log", () => {
  let staff: Actor;

  beforeAll(async () => {
    staff = { userId: await createTestStaff("Settings Log Staff"), role: "staff" };
  });

  async function entries() {
    return getDb()
      .select()
      .from(actionLog)
      .where(and(eq(actionLog.tenantId, tenant.id), eq(actionLog.actorId, staff.userId)));
  }

  it("records a save and a key removal, with no key material in the entry", async () => {
    await saveAiSettings(staff, { ...NOTHING, provider: "claude", apiKey: KEY });
    await removeAiKey(staff);
    const found = await entries();
    expect(found.map((entry) => entry.action).sort()).toEqual(["settings.ai_key_remove", "settings.ai_update"]);
    for (const entry of found) {
      expect(entry).toMatchObject({ subjectType: "settings", subjectId: tenant.id, label: "AI settings", clientId: null, imageId: null });
      expect(JSON.stringify(entry)).not.toContain("WXYZ");
    }
  });

  it("records nothing for a refused save, or a key removal with no settings saved", async () => {
    const before = (await entries()).length;
    await expect(saveAiSettings(staff, { ...NOTHING, provider: "unknown" })).rejects.toThrow(Validation);
    await removeAiKey(staff);
    expect(await entries()).toHaveLength(before);
  });

  it("writes and records nothing for a re-save with the same choices and no key, or all defaults with nothing saved (D-129)", async () => {
    const before = (await entries()).length;
    expect(await saveAiSettings(staff, NOTHING)).toEqual({ keySaved: false });
    expect(await row()).toBeUndefined();
    const choices = { provider: "claude", model: "claude-sonnet-5-5", effort: "high" };
    await saveAiSettings(staff, { ...choices, apiKey: KEY });
    const saved = await row();
    expect(await entries()).toHaveLength(before + 1);
    expect(await saveAiSettings(staff, { ...choices, apiKey: "" })).toEqual({ keySaved: false });
    expect(await row()).toEqual(saved);
    expect(await entries()).toHaveLength(before + 1);
    await expect(saveAiSettings(staff, { ...choices, effort: "extreme", apiKey: "" })).rejects.toThrow(Validation);
  });

  it("writes and records a save that changes one choice over a saved row", async () => {
    const choices = { provider: "claude", model: "claude-sonnet-5-5", effort: "high", apiKey: "" };
    await saveAiSettings(staff, choices);
    const before = (await entries()).filter((entry) => entry.action === "settings.ai_update").length;
    await saveAiSettings(staff, { ...choices, effort: "low" });
    expect(await row()).toMatchObject({ provider: "claude", model: "claude-sonnet-5-5", effort: "low" });
    expect((await entries()).filter((entry) => entry.action === "settings.ai_update")).toHaveLength(before + 1);
  });

  it("records a save with an entered key, even the same key and choices as saved", async () => {
    const choices = { provider: "claude", model: "claude-sonnet-5-5", effort: "high", apiKey: KEY };
    await saveAiSettings(staff, choices);
    const before = (await entries()).length;
    expect(await saveAiSettings(staff, choices)).toEqual({ keySaved: true });
    expect(await entries()).toHaveLength(before + 1);
  });

  it("records nothing for a key removal when the settings were saved without a key", async () => {
    await saveAiSettings(staff, { ...NOTHING, provider: "claude" });
    const before = (await entries()).length;
    await removeAiKey(staff);
    expect(await entries()).toHaveLength(before);
  });
});
