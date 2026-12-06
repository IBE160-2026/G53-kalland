import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { aiSettings, licenceTexts, licenceTypes, tenants } from "@/db/schema";
import { fixtureUsers, type FixtureUser } from "@/db/seed/fixture";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { loginAs } from "@/test/login-as";
import { removeAiKeyAction, saveAiSettingsAction, saveLicenceSettingsAction } from "./actions";

// A tenant of its own, so a row saved here never reaches the generations of other test files (as in
// src/modules/ai/settings.test.ts), and a licence price saved here never reaches their prices.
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

let licenceTypeId: string;

async function licenceState() {
  const [type] = await getDb().select({ priceMinor: licenceTypes.priceMinor }).from(licenceTypes).where(eq(licenceTypes.id, licenceTypeId));
  const texts = await getDb().select({ body: licenceTexts.body }).from(licenceTexts).where(eq(licenceTexts.licenceTypeId, licenceTypeId));
  return { priceMinor: type.priceMinor, texts: texts.map((text) => text.body).sort() };
}

beforeAll(async () => {
  await getDb().insert(tenants).values({ id: tenant.id, name: "Settings action test tenant" }).onConflictDoNothing();
  // This tenant's licence type, as the seed makes it for the default tenant.
  const [type] = await getDb()
    .insert(licenceTypes)
    .values({ tenantId: tenant.id, name: "Standard commercial use", priceMinor: 9000, currency: "USD" })
    .returning({ id: licenceTypes.id });
  licenceTypeId = type.id;
  await getDb().insert(licenceTexts).values({ licenceTypeId, version: 1, body: "Action test terms." });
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

describe("saveLicenceSettingsAction", () => {
  function licenceForm(price: string, text: string): FormData {
    const data = new FormData();
    data.set("price", price);
    data.set("text", text);
    return data;
  }

  it("shows a price of 0 and an empty text as both fields' inline errors, and saves nothing", async () => {
    const before = await licenceState();
    expect(await saveLicenceSettingsAction({}, licenceForm("0", ""))).toEqual({
      fieldErrors: { price: "settings.licence.errors.price", text: "settings.licence.errors.text" },
    });
    expect(await licenceState()).toEqual(before);
  });

  it("saves a valid price and text and answers saved", async () => {
    const text = `New action terms ${crypto.randomUUID()}.`;
    expect(await saveLicenceSettingsAction({}, licenceForm("95.50", text))).toEqual({ saved: true });
    const after = await licenceState();
    expect(after.priceMinor).toBe(9550);
    expect(after.texts).toContain(text);
  });

  it("is forbidden for a contact, who saves nothing", async () => {
    const before = await licenceState();
    await signIn(fixtureUsers.jonas);
    await expect(saveLicenceSettingsAction({}, licenceForm("120", "Contact terms."))).rejects.toThrow("forbidden");
    expect(await licenceState()).toEqual(before);
  });
});
