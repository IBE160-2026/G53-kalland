import { asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { loginAttempts, sessions } from "@/db/schema";
import { DEMO_PASSWORD, fixtureUsers } from "@/db/seed/fixture";
import { createUser, setContactStatus } from "@/modules/accounts";
import { normaliseEmail } from "@/modules/shared/email";
import { Forbidden, Locked, Validation } from "@/modules/shared/errors";
import { createTestClient, createTestContact, FACTORY_PASSWORD } from "@/test/factories";
import { loginAs } from "@/test/login-as";
import messages from "../../../messages/en.json";
import { LOGIN_ATTEMPT_LIMIT, LOGIN_ATTEMPT_WINDOW_MS } from "./login-attempts";
import { verifyPassword } from "./password";
import { login } from "./sessions";

// Pass-through spy, so the tests can see whether a login attempt did any argon2 work.
vi.mock("./password", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./password")>();
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) };
});

const db = getDb();
const t0 = new Date("2026-11-23T08:00:00Z");
const later = (ms: number) => new Date(t0.getTime() + ms);
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const INCORRECT = new Validation("login.incorrect");
const TOO_MANY = new Locked("login.tooMany");

// Each test uses its own factory contact or unknown email, so counts never leak between tests or files.
function unknownEmail(): string {
  return `nobody-${crypto.randomUUID()}@unknown.example`;
}

// `times` wrong-password logins for the email, one second apart from `start`.
async function failTimes(email: string, times: number, start = t0): Promise<void> {
  for (let i = 0; i < times; i++) {
    await expect(login(email, "wrong password", new Date(start.getTime() + i * SECOND))).rejects.toEqual(INCORRECT);
  }
}

async function attemptRows(email: string) {
  return db
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.email, normaliseEmail(email)))
    .orderBy(asc(loginAttempts.attemptedAt));
}

async function sessionCount(userId: string): Promise<number> {
  return (await db.select().from(sessions).where(eq(sessions.userId, userId))).length;
}

describe("login delay message", () => {
  it("is word for word", () => {
    expect(messages.login.tooMany).toBe("Too many failed logins. Wait a few minutes and try again.");
  });
});

describe("login delay (NFR-2b)", () => {
  it("allows 10 failures in 15 minutes", () => {
    expect(LOGIN_ATTEMPT_LIMIT).toBe(10);
    expect(LOGIN_ATTEMPT_WINDOW_MS).toBe(15 * MINUTE);
  });

  it("lets a correct password in under the limit and clears the email's failures", async () => {
    const contact = await createTestContact();
    await failTimes(contact.email, 9);
    expect(await attemptRows(contact.email)).toHaveLength(9);
    await login(contact.email, FACTORY_PASSWORD, later(10 * SECOND));
    expect(await attemptRows(contact.email)).toHaveLength(0);
    // The count starts over: 10 more failures are allowed.
    await failTimes(contact.email, 10, later(11 * SECOND));
  });

  it("refuses the 11th attempt even with the correct password, and starts no session", async () => {
    const contact = await createTestContact();
    await failTimes(contact.email, 10);
    const before = await sessionCount(contact.userId);
    await expect(login(contact.email, FACTORY_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
    await expect(login(contact.email, "wrong password", later(11 * SECOND))).rejects.toEqual(TOO_MANY);
    expect(await sessionCount(contact.userId)).toBe(before);
  });

  it("refuses until the window has passed, then lets the correct password in", async () => {
    const contact = await createTestContact();
    await failTimes(contact.email, 10);
    await expect(login(contact.email, FACTORY_PASSWORD, later(14 * MINUTE + 59 * SECOND))).rejects.toEqual(TOO_MANY);
    await login(contact.email, FACTORY_PASSWORD, later(15 * MINUTE + 10 * SECOND));
    expect(await attemptRows(contact.email)).toHaveLength(0);
  });

  it("slides: at exactly 15 minutes after the oldest failure one more guess is allowed, then it locks again", async () => {
    const contact = await createTestContact();
    await failTimes(contact.email, 10);
    const edge = later(LOGIN_ATTEMPT_WINDOW_MS);
    await expect(login(contact.email, "wrong password", edge)).rejects.toEqual(INCORRECT);
    await expect(login(contact.email, FACTORY_PASSWORD, edge)).rejects.toEqual(TOO_MANY);
  });

  it("does not count an attempt that fails with an error other than a wrong password", async () => {
    const email = unknownEmail();
    await failTimes(email, LOGIN_ATTEMPT_LIMIT - 1);
    const blip = new Error("database unavailable");
    vi.mocked(verifyPassword).mockRejectedValueOnce(blip);
    await expect(login(email, "wrong password", later(30 * SECOND))).rejects.toBe(blip);
    expect(await attemptRows(email)).toHaveLength(LOGIN_ATTEMPT_LIMIT - 1);
    await expect(login(email, "wrong password", later(31 * SECOND))).rejects.toEqual(INCORRECT);
    await expect(login(email, "wrong password", later(32 * SECOND))).rejects.toEqual(TOO_MANY);
  });

  it("delays an unknown email the same way", async () => {
    const email = unknownEmail();
    await failTimes(email, 10);
    await expect(login(email, DEMO_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
  });

  it("counts a user without a password like any other failure", async () => {
    const clientId = await createTestClient();
    const email = `no-password-${crypto.randomUUID()}@factory.example`;
    await createUser(db, { role: "contact", clientId, name: "No Password", email });
    await failTimes(email, 10);
    await expect(login(email, DEMO_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
  });

  it("does not affect another email", async () => {
    const locked = await createTestContact();
    const other = await createTestContact();
    await failTimes(locked.email, 10);
    await expect(login(locked.email, FACTORY_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
    const { actor } = await login(other.email, FACTORY_PASSWORD, later(10 * SECOND));
    expect(actor.userId).toBe(other.userId);
  });

  it("counts an email with other case and spaces as the same email", async () => {
    const contact = await createTestContact();
    const shouted = contact.email.toUpperCase();
    await failTimes(shouted, 10);
    expect(await attemptRows(contact.email)).toHaveLength(10);
    await expect(login(`  ${contact.email} `, FACTORY_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
  });

  it("does not count or clear on a correct password for an inactive account", async () => {
    const contact = await createTestContact();
    const { actor: staff } = await loginAs(fixtureUsers.per);
    await setContactStatus(db, staff, contact.userId, "inactive");
    await failTimes(contact.email, 3);
    await expect(login(contact.email, FACTORY_PASSWORD, later(3 * SECOND))).rejects.toEqual(new Forbidden("login.inactive"));
    expect(await attemptRows(contact.email)).toHaveLength(3);
  });

  it("does no argon2 work and records nothing for a locked attempt", async () => {
    const email = unknownEmail();
    await failTimes(email, 10);
    const verify = vi.mocked(verifyPassword);
    verify.mockClear();
    await expect(login(email, DEMO_PASSWORD, later(10 * SECOND))).rejects.toEqual(TOO_MANY);
    expect(verify).not.toHaveBeenCalled();
    expect(await attemptRows(email)).toHaveLength(10);
  });

  it("deletes the email's failures older than the window when it records a new one", async () => {
    const email = unknownEmail();
    await failTimes(email, 5);
    await expect(login(email, "wrong password", later(LOGIN_ATTEMPT_WINDOW_MS + 2 * SECOND))).rejects.toEqual(INCORRECT);
    const rows = await attemptRows(email);
    expect(rows.map((row) => row.attemptedAt)).toEqual([later(3 * SECOND), later(4 * SECOND), later(LOGIN_ATTEMPT_WINDOW_MS + 2 * SECOND)]);
  });

  it("lets at most 10 of many simultaneous failing logins reach the password check", async () => {
    const email = unknownEmail();
    const verify = vi.mocked(verifyPassword);
    verify.mockClear();
    const results = await Promise.allSettled(Array.from({ length: 15 }, () => login(email, "wrong password", t0)));
    const reasons = results.map((result) => (result.status === "rejected" ? (result.reason as Error).message : "logged in"));
    expect(reasons.filter((reason) => reason === "login.incorrect")).toHaveLength(10);
    expect(reasons.filter((reason) => reason === "login.tooMany")).toHaveLength(5);
    expect(verify).toHaveBeenCalledTimes(10);
    expect(await attemptRows(email)).toHaveLength(10);
  });
});
