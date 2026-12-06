import { and, count, eq, gt, lte, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { loginAttempts } from "@/db/schema";
import { normaliseEmail } from "@/modules/shared/email";

// The login delay (NFR-2b): at most LOGIN_ATTEMPT_LIMIT failed logins per email in any sliding
// LOGIN_ATTEMPT_WINDOW_MS. Known and unknown emails are counted alike.
export const LOGIN_ATTEMPT_LIMIT = 10;
export const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
// The class of the two-key advisory lock taken per email: a key space apart from the one-key locks
// (seed, licence types, checkout, client copy), so an email's hash never collides with them.
const LOGIN_ATTEMPT_LOCK_CLASS = 53_000_107;

// Reserves one attempt for the email at time `now`, before the password is checked. Returns the
// reserved row's id, or null when the email already has LOGIN_ATTEMPT_LIMIT failures in the window
// (then nothing is recorded). Count and insert run under a per-email advisory lock, so parallel
// requests for one email queue and at most LOGIN_ATTEMPT_LIMIT of them get a row. The row stands
// as the failure record unless the caller releases or clears it.
export async function reserveLoginAttempt(email: string, now: Date): Promise<string | null> {
  const key = normaliseEmail(email);
  const windowStart = new Date(now.getTime() - LOGIN_ATTEMPT_WINDOW_MS);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOGIN_ATTEMPT_LOCK_CLASS}::int4, hashtext(${key}))`);
    await tx.delete(loginAttempts).where(and(eq(loginAttempts.email, key), lte(loginAttempts.attemptedAt, windowStart)));
    const [{ failures }] = await tx
      .select({ failures: count() })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.email, key), gt(loginAttempts.attemptedAt, windowStart), lte(loginAttempts.attemptedAt, now)));
    if (failures >= LOGIN_ATTEMPT_LIMIT) return null;
    const [row] = await tx.insert(loginAttempts).values({ email: key, attemptedAt: now }).returning({ id: loginAttempts.id });
    return row.id;
  });
}

// Deletes a reserved attempt that turned out not to be a failure: a correct password for an inactive
// account, or an error that was not a wrong password.
export async function releaseLoginAttempt(id: string): Promise<void> {
  await getDb().delete(loginAttempts).where(eq(loginAttempts.id, id));
}

// Deletes all of the email's recorded failures, after a successful login.
export async function clearLoginAttempts(tx: Tx, email: string): Promise<void> {
  await tx.delete(loginAttempts).where(eq(loginAttempts.email, normaliseEmail(email)));
}
