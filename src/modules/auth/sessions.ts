import { eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { clients, credentials, sessions, users } from "@/db/schema";
import { normaliseEmail } from "@/modules/shared/email";
import { Forbidden, Locked, Validation } from "@/modules/shared/errors";
import { log } from "@/modules/shared/log";
import type { Actor } from "./actor";
import { clearLoginAttempts, releaseLoginAttempt, reserveLoginAttempt } from "./login-attempts";
import { getDummyHash, hashPassword, verifyPassword } from "./password";
import { hashToken, newToken } from "./tokens";

export const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
export const LAST_SEEN_THROTTLE_MS = 60 * 1000;

export type SessionResult =
  | { status: "none" }
  | { status: "expired" }
  | { status: "inactive" }
  | { status: "active"; actor: Actor };

// Sets (or replaces) a user's password and ends all their sessions in the same transaction (AD-5).
export async function setPassword(tx: Tx, userId: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  // A transaction of its own, or a savepoint inside the caller's.
  await tx.transaction(async (inner) => {
    await inner
      .insert(credentials)
      .values({ userId, passwordHash })
      .onConflictDoUpdate({ target: credentials.userId, set: { passwordHash } });
    await inner.delete(sessions).where(eq(sessions.userId, userId));
  });
}

// Ends all of a user's sessions in the caller's transaction, e.g. when staff deactivate the user (FR-5).
// Auth alone writes sessions, so accounts calls this rather than deleting the rows itself.
export async function endUserSessions(tx: Tx, userId: string): Promise<void> {
  await tx.delete(sessions).where(eq(sessions.userId, userId));
}

export function toActor(row: { userId: string; role: "staff" | "contact"; clientId: string | null }): Actor {
  if (row.role === "staff") return { userId: row.userId, role: "staff" };
  if (!row.clientId) throw new Error("A contact without a client.");
  return { userId: row.userId, role: "contact", clientId: row.clientId };
}

export function isActive(row: { userStatus: string; clientStatus: string | null }): boolean {
  return row.userStatus === "active" && (row.clientStatus === null || row.clientStatus === "active");
}

export const accountColumns = {
  userId: users.id,
  role: users.role,
  clientId: users.clientId,
  userStatus: users.status,
  clientStatus: clients.status,
};

// Checks email and password and starts a session. Unknown emails and wrong passwords cost the same
// argon2 work and give the same error; the inactive message is shown only after a correct password.
// The login delay (NFR-2b) is checked first, before any lookup or argon2 work, alike for every email:
// a reserved attempt stays as the failure record only for a wrong password. It is released for an
// inactive account and for any error that is not a wrong password (a database or argon2 failure), and a
// successful login clears all of the email's failures with the new session.
export async function login(email: string, password: string, now = new Date()): Promise<{ token: string; actor: Actor }> {
  const attemptId = await reserveLoginAttempt(email, now);
  if (!attemptId) throw new Locked("login.tooMany");
  try {
    return await checkAndStartSession(email, password, now);
  } catch (error) {
    if (!(error instanceof Validation)) await releaseAfterError(attemptId);
    throw error;
  }
}

async function checkAndStartSession(email: string, password: string, now: Date): Promise<{ token: string; actor: Actor }> {
  const db = getDb();
  const [row] = await db
    .select({ ...accountColumns, passwordHash: credentials.passwordHash })
    .from(users)
    .leftJoin(clients, eq(clients.id, users.clientId))
    .leftJoin(credentials, eq(credentials.userId, users.id))
    .where(eq(sql`lower(${users.email})`, normaliseEmail(email)));

  const passwordHash = row?.passwordHash ?? (await getDummyHash());
  const passwordOk = await verifyPassword(passwordHash, password);
  if (!row?.passwordHash || !passwordOk) throw new Validation("login.incorrect");
  if (!isActive(row)) throw new Forbidden("login.inactive");

  const token = await db.transaction(async (tx) => {
    await clearLoginAttempts(tx, email);
    return startSession(tx, row.userId, now);
  });
  return { token, actor: toActor(row) };
}

// The login's own error is the one to throw; if the release fails too, the attempt stays counted as a
// failure, which errs on the safe side, and the release error is logged.
async function releaseAfterError(attemptId: string): Promise<void> {
  try {
    await releaseLoginAttempt(attemptId);
  } catch (error) {
    log.error({ err: error }, "A reserved login attempt could not be released.");
  }
}

// Starts a session for a user whose password was just checked or set, and records the login time.
// Returns the cookie token; only its hash is stored.
export async function startSession(tx: Tx, userId: string, now: Date): Promise<string> {
  const token = newToken();
  await tx.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: now, lastSeenAt: now });
  await tx
    .update(credentials)
    .set({ previousLoginAt: sql`${credentials.lastLoginAt}`, lastLoginAt: now })
    .where(eq(credentials.userId, userId));
  return token;
}

// The user's login before the current one (startSession moves lastLoginAt into previousLoginAt at every
// login), or null on a first login. The Overview shows it as "Your last login" and counts what is new since.
export async function getPreviousLoginAt(userId: string): Promise<Date | null> {
  const [row] = await getDb()
    .select({ previousLoginAt: credentials.previousLoginAt })
    .from(credentials)
    .where(eq(credentials.userId, userId));
  return row?.previousLoginAt ?? null;
}

// Looks up the session for a cookie token at time `now`. Refused sessions (idle, or user or client
// inactive) are deleted, so the stale cookie matches nothing afterwards. lastSeenAt is written at
// most once per LAST_SEEN_THROTTLE_MS.
export async function resolveSession(token: string | undefined, now: Date): Promise<SessionResult> {
  if (!token) return { status: "none" };
  const db = getDb();
  const [row] = await db
    .select({ ...accountColumns, sessionId: sessions.id, lastSeenAt: sessions.lastSeenAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(clients, eq(clients.id, users.clientId))
    .where(eq(sessions.tokenHash, hashToken(token)));
  if (!row) return { status: "none" };

  const idleMs = now.getTime() - row.lastSeenAt.getTime();
  if (idleMs > IDLE_TIMEOUT_MS || !isActive(row)) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return { status: idleMs > IDLE_TIMEOUT_MS ? "expired" : "inactive" };
  }
  if (idleMs >= LAST_SEEN_THROTTLE_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
  }
  return { status: "active", actor: toActor(row) };
}

// Deletes the session server-side. A missing or unknown token is a no-op.
export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  await getDb().delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
