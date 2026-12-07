import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { tenants, users } from "@/db/schema";
import { fixtureUsers, type FixtureUser } from "@/db/seed/fixture";
import { getStaffUserForStaff, getUser } from "@/modules/accounts";
import { isSetupLinkValid, type Actor } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { createTestContact, createTestStaff } from "@/test/factories";
import { loginAs } from "@/test/login-as";
import { createStaffUserAction, newStaffSetupLinkAction, setStaffStatusAction, updateStaffUserAction } from "./staff-actions";

// Settings → Staff users (Story 2.6): the actions parse the form, map module errors to fields, and refuse a
// contact. The request the guard sees, as in contact-actions.test.ts.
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

const db = getDb();
let ida: Actor;

async function signIn(user: FixtureUser): Promise<Actor> {
  const session = await loginAs(user);
  request.cookies.set(SESSION_COOKIE, session.token);
  return session.actor;
}

beforeEach(async () => {
  ida = await signIn(fixtureUsers.ida);
});

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function validFields(change: Record<string, string> = {}): Record<string, string> {
  return { name: "Mia Berg", email: `mia-${crypto.randomUUID()}@staff.example`, phone: "", ...change };
}

const SETUP_URL = /^https?:\/\/[^/]+\/setup\/[A-Za-z0-9_-]{43}$/;

function tokenOf(url: string): string {
  return url.slice(url.lastIndexOf("/") + 1);
}

async function usersWithEmail(email: string) {
  return db.select({ id: users.id, role: users.role }).from(users).where(eq(users.email, email.trim().toLowerCase()));
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  const match = error instanceof Error ? /^redirect:(.*)$/.exec(error.message) : null;
  if (!match) throw new Error(`Expected a redirect, got ${String(error)}`);
  return match[1];
}

describe("createStaffUserAction", () => {
  it("creates an active staff user and shows the setup link", async () => {
    const fields = validFields();
    const state = await createStaffUserAction({}, form(fields));
    expect(state).toEqual({ created: { name: "Mia Berg", link: { url: expect.stringMatching(SETUP_URL), expires: expect.any(String) } } });
    const [row] = await usersWithEmail(fields.email);
    expect(row.role).toBe("staff");
    expect((await getUser(row.id)).status).toBe("active");
    expect(await isSetupLinkValid(tokenOf(state.created!.link.url))).toBe(true);
  });

  it("gives each invalid field its own error and saves nothing", async () => {
    const state = await createStaffUserAction({}, form({ name: "  ", email: "foo@", phone: "abc" }));
    expect(state).toEqual({ fieldErrors: { name: "staffUsers.errors.name", email: "staffUsers.errors.email", phone: "staffUsers.errors.phone" } });
  });

  it("shows any user's email, in another case, as a duplicate on the email field and creates nothing", async () => {
    const state = await createStaffUserAction({}, form(validFields({ email: ` ${fixtureUsers.jonas.email.toUpperCase()} ` })));
    expect(state).toEqual({ fieldErrors: { email: "staffUsers.errors.emailTaken" } });
    expect(await usersWithEmail(fixtureUsers.jonas.email)).toHaveLength(1);
  });

  it("is forbidden for a contact, who creates nothing", async () => {
    await signIn(fixtureUsers.jonas);
    const fields = validFields();
    await expect(createStaffUserAction({}, form(fields))).rejects.toThrow("forbidden");
    expect(await usersWithEmail(fields.email)).toEqual([]);
  });
});

describe("updateStaffUserAction", () => {
  it("saves the new values and redirects to Settings", async () => {
    const userId = await createTestStaff();
    const fields = validFields({ name: "Renamed", phone: "+47 912 34 567" });
    expect(await redirectOf(updateStaffUserAction(userId, {}, form(fields)))).toBe("/settings");
    expect(await getStaffUserForStaff(ida, userId)).toMatchObject({ name: "Renamed", email: fields.email, phone: "+47 912 34 567" });
  });

  it("answers a contact's id or a malformed id with the not-found message", async () => {
    const contact = await createTestContact();
    expect(await updateStaffUserAction(contact.userId, {}, form(validFields()))).toEqual({ error: "errors.notFound" });
    expect(await updateStaffUserAction("not-a-uuid", {}, form(validFields()))).toEqual({ error: "errors.notFound" });
  });

  it("is forbidden for a contact", async () => {
    const userId = await createTestStaff("Unchanged Staff");
    await signIn(fixtureUsers.jonas);
    await expect(updateStaffUserAction(userId, {}, form(validFields()))).rejects.toThrow("forbidden");
    expect((await getUser(userId)).name).toBe("Unchanged Staff");
  });
});

describe("setStaffStatusAction", () => {
  it("deactivates a staff user and reactivates them", async () => {
    const userId = await createTestStaff();
    expect(await setStaffStatusAction({}, form({ userId, status: "inactive" }))).toEqual({});
    expect((await getUser(userId)).status).toBe("inactive");
    expect(await setStaffStatusAction({}, form({ userId, status: "active" }))).toEqual({});
    expect((await getUser(userId)).status).toBe("active");
  });

  it("answers deactivating the last active staff user of a tenant with the plain message", async () => {
    // A tenant of its own with two staff users, so the seeded staff stay active.
    const [tenant] = await db.insert(tenants).values({ name: `Last Tenant ${crypto.randomUUID()}` }).returning({ id: tenants.id });
    const [a, b] = await db
      .insert(users)
      .values(["Last A", "Last B"].map((name) => ({ tenantId: tenant.id, role: "staff" as const, name, email: `last-${crypto.randomUUID()}@staff.example` })))
      .returning({ id: users.id });
    expect(await setStaffStatusAction({}, form({ userId: a.id, status: "inactive" }))).toEqual({});
    expect(await setStaffStatusAction({}, form({ userId: b.id, status: "inactive" }))).toEqual({ error: "staffUsers.errors.lastActive" });
    expect((await getUser(b.id)).status).toBe("active");
  });

  it("answers deactivating yourself with the plain message and changes nothing", async () => {
    expect(await setStaffStatusAction({}, form({ userId: ida.userId, status: "inactive" }))).toEqual({ error: "staffUsers.errors.self" });
    expect((await getUser(ida.userId)).status).toBe("active");
  });

  it("refuses an unknown status, and a contact's id is not found", async () => {
    const contact = await createTestContact();
    const userId = await createTestStaff();
    expect(await setStaffStatusAction({}, form({ userId, status: "deleted" }))).toEqual({ error: "errors.validation" });
    expect(await setStaffStatusAction({}, form({ userId: contact.userId, status: "inactive" }))).toEqual({ error: "errors.notFound" });
    expect((await getUser(contact.userId)).status).toBe("active");
  });

  it("is forbidden for a contact", async () => {
    const userId = await createTestStaff();
    await signIn(fixtureUsers.jonas);
    await expect(setStaffStatusAction({}, form({ userId, status: "inactive" }))).rejects.toThrow("forbidden");
    expect((await getUser(userId)).status).toBe("active");
  });
});

describe("newStaffSetupLinkAction", () => {
  it("shows a new link that cancels the earlier one", async () => {
    const userId = await createTestStaff("Linked Staff");
    const first = await newStaffSetupLinkAction({}, form({ userId }));
    const second = await newStaffSetupLinkAction({}, form({ userId }));
    expect(await isSetupLinkValid(tokenOf(first.link!.url))).toBe(false);
    expect(await isSetupLinkValid(tokenOf(second.link!.url))).toBe(true);
  });

  it("answers a contact's id with the not-found message and a malformed id as invalid", async () => {
    const contact = await createTestContact();
    expect(await newStaffSetupLinkAction({}, form({ userId: contact.userId }))).toEqual({ error: "errors.notFound" });
    expect(await newStaffSetupLinkAction({}, form({ userId: "not-a-uuid" }))).toEqual({ error: "errors.validation" });
  });

  it("is forbidden for a contact", async () => {
    const userId = await createTestStaff();
    await signIn(fixtureUsers.jonas);
    await expect(newStaffSetupLinkAction({}, form({ userId }))).rejects.toThrow("forbidden");
  });
});
