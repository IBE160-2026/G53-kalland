import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureUsers } from "@/db/seed/fixture";
import { resolveSession } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { createTestContact, FACTORY_PASSWORD } from "@/test/factories";
import { loginAs } from "@/test/login-as";
import { logIn } from "./actions";

// The browser's cookies as the action sees and changes them.
const request = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
    set: (name: string, value: string) => request.cookies.set(name, value),
    delete: (name: string) => request.cookies.delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

beforeEach(() => {
  request.cookies.clear();
});

function form(email: string, returnTo?: string, password = FACTORY_PASSWORD): FormData {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  if (returnTo !== undefined) data.set("returnTo", returnTo);
  return data;
}

describe("logIn", () => {
  it("ends the session the browser held before and sets a new one for the contact", async () => {
    const contact = await createTestContact();
    const earlier = await loginAs(fixtureUsers.ida);
    request.cookies.set(SESSION_COOKIE, earlier.token);

    await expect(logIn({}, form(contact.email))).rejects.toThrow(/^redirect:\/overview$/);
    const cookie = request.cookies.get(SESSION_COOKIE);
    expect(cookie).not.toBe(earlier.token);
    expect(await resolveSession(cookie, new Date())).toMatchObject({ status: "active", actor: { userId: contact.userId } });
    expect(await resolveSession(earlier.token, new Date())).toEqual({ status: "none" });
  });

  it("leaves the earlier session alone when the password is wrong", async () => {
    const contact = await createTestContact();
    const earlier = await loginAs(fixtureUsers.ida);
    request.cookies.set(SESSION_COOKIE, earlier.token);

    expect(await logIn({}, form(contact.email, undefined, "not the password"))).toEqual({ error: "login.incorrect", email: contact.email });
    expect(request.cookies.get(SESSION_COOKIE)).toBe(earlier.token);
    expect(await resolveSession(earlier.token, new Date())).toMatchObject({ status: "active" });
  });

  it("returns to a safe path on this site", async () => {
    const contact = await createTestContact();
    await expect(logIn({}, form(contact.email, "/find-images?image=x"))).rejects.toThrow(/^redirect:\/find-images\?image=x$/);
  });

  it.each(["//evil.example", "https://evil.example"])("falls back to /overview for the off-site return-to %s", async (returnTo) => {
    const contact = await createTestContact();
    await expect(logIn({}, form(contact.email, returnTo))).rejects.toThrow(/^redirect:\/overview$/);
  });
});
