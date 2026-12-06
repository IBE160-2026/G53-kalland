import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { aiSettings, tenants } from "@/db/schema";
import { fixtureUsers, type FixtureUser } from "@/db/seed/fixture";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { loginAs } from "@/test/login-as";
import { removeAiKeyAction, saveAiSettingsAction } from "./actions";

// A tenant of its own, so a row saved here never reaches the generations of other test files (as in
// src/modules/ai/settings.test.ts).
const tenant = vi.hoisted(() => ({ id: "019ab0c0-0000-7000-8000-00000000e604" }));
vi.mock("@/db/tenant", () => ({ DEFAULT_TENANT_ID: tenant.id }));

// The request the guard sees, as in clients/actions.test.ts.
const request = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const KEY = "sk-ant-api03-action-test-secretWXYZ";
const savedEncryptionKey = process.env.APP_ENCRYPTION_KEY;

async function signIn(user: FixtureUser) {
  const session = await loginAs(user);
  request.cookies.set(SESSION_COOKIE, session.token);
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({ provider: "", model: "", effort: "", apiKey: "", ...fields })) data.set(name, value);
  return data;
}

async function row() {
  const [found] = await getDb().select().from(aiSettings).where(eq(aiSettings.tenantId, tenant.id));
  return found;
}

beforeAll(async () => {
  await getDb().insert(tenants).values({ id: tenant.id, name: "Settings action test tenant" }).onConflictDoNothing();
});

beforeEach(async () => {
  await getDb().delete(aiSettings).where(eq(aiSettings.tenantId, tenant.id));
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  await signIn(fixtureUsers.ida);
});

afterEach(() => {
  if (savedEncryptionKey === undefined) delete process.env.APP_ENCRYPTION_KEY;
  else process.env.APP_ENCRYPTION_KEY = savedEncryptionKey;
});

describe("saveAiSettingsAction", () => {
  it("saves the settings and the key, and its response holds no part of the key", async () => {
    const state = await saveAiSettingsAction({}, form({ provider: "claude", model: "claude-opus-5-5", effort: "low", apiKey: KEY }));
    expect(state).toEqual({ saved: "key" });
    expect(JSON.stringify(state)).not.toContain(KEY);
    expect(JSON.stringify(state)).not.toContain("WXYZ");
    expect(await row()).toMatchObject({ provider: "claude", model: "claude-opus-5-5", effort: "low", keyLast4: "WXYZ" });
  });

  it("answers Saved for a save without a key", async () => {
    expect(await saveAiSettingsAction({}, form({ provider: "mock" }))).toEqual({ saved: "settings" });
  });

  it("shows a refused key as the key field's inline error, without the key, and saves nothing", async () => {
    const state = await saveAiSettingsAction({}, form({ provider: "claude", apiKey: `${KEY} trailing` }));
    expect(state).toEqual({ fieldErrors: { apiKey: "settings.ai.errors.apiKey" } });
    expect(JSON.stringify(state)).not.toContain(KEY);
    expect(await row()).toBeUndefined();
  });

  it("shows a missing APP_ENCRYPTION_KEY on the key field and saves nothing", async () => {
    delete process.env.APP_ENCRYPTION_KEY;
    const state = await saveAiSettingsAction({}, form({ provider: "claude", apiKey: KEY }));
    expect(state).toEqual({ fieldErrors: { apiKey: "settings.ai.errors.noEncryptionKey" } });
    expect(await row()).toBeUndefined();
  });

  it("shows an unknown provider on the provider field", async () => {
    expect(await saveAiSettingsAction({}, form({ provider: "openai" }))).toEqual({ fieldErrors: { provider: "settings.ai.errors.provider" } });
  });

  it("shows an unknown model on the model field and an unknown effort on the effort field", async () => {
    expect(await saveAiSettingsAction({}, form({ model: "claude-haiku-4" }))).toEqual({ fieldErrors: { model: "settings.ai.errors.model" } });
    expect(await saveAiSettingsAction({}, form({ effort: "extreme" }))).toEqual({ fieldErrors: { effort: "settings.ai.errors.effort" } });
    expect(await row()).toBeUndefined();
  });

  it("is forbidden for a contact, who saves nothing", async () => {
    await signIn(fixtureUsers.jonas);
    await expect(saveAiSettingsAction({}, form({ provider: "claude", apiKey: KEY }))).rejects.toThrow("forbidden");
    expect(await row()).toBeUndefined();
  });
});

describe("removeAiKeyAction", () => {
  it("clears the saved key and answers with no key data", async () => {
    await saveAiSettingsAction({}, form({ apiKey: KEY }));
    const state = await removeAiKeyAction();
    expect(state).toEqual({ saved: "keyRemoved" });
    expect(await row()).toMatchObject({ keyCiphertext: null, keyLast4: null });
  });

  it("is forbidden for a contact, who removes nothing", async () => {
    await saveAiSettingsAction({}, form({ apiKey: KEY }));
    await signIn(fixtureUsers.jonas);
    await expect(removeAiKeyAction()).rejects.toThrow("forbidden");
    expect((await row()).keyLast4).toBe("WXYZ");
  });
});
