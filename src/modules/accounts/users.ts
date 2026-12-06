import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { users } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { record } from "@/modules/activity";
import { assertStaff, type Actor } from "@/modules/auth";
import { Conflict, NotFound } from "@/modules/shared/errors";
import { isUniqueViolation } from "@/modules/shared/db-errors";
import { normaliseEmail } from "@/modules/shared/email";
import type { Status } from "./clients";

export type NewUser =
  | { role: "staff"; name: string; email: string; phone?: string; status?: Status }
  | { role: "contact"; clientId: string; name: string; email: string; phone?: string; status?: Status };

export type User = {
  id: string;
  role: "staff" | "contact";
  clientId: string | null;
  name: string;
  email: string;
  status: Status;
};

// Creates a staff user or a contact. Throws Conflict when the email is taken, in any letter case.
export async function createUser(tx: Tx, input: NewUser): Promise<string> {
  try {
    const [row] = await tx
      .insert(users)
      .values({
        tenantId: DEFAULT_TENANT_ID,
        role: input.role,
        clientId: input.role === "contact" ? input.clientId : null,
        name: input.name.trim(),
        email: normaliseEmail(input.email),
        phone: input.phone?.trim() || null,
        status: input.status ?? "active",
      })
      .returning({ id: users.id });
    return row.id;
  } catch (error) {
    if (isUniqueViolation(error)) throw new Conflict("accounts.emailTaken");
    throw error;
  }
}

// The form error when a deactivation would leave the tenant with no active staff user (S9).
export const STAFF_LAST_ACTIVE = "staffUsers.errors.lastActive";

// S9: call in the deactivating transaction before the update. For an active staff user it locks every
// active staff row of the user's tenant (SELECT … FOR UPDATE, in id order) and throws Conflict when no other
// active staff user remains. The lock serialises concurrent deactivations: under READ COMMITTED a plain
// "another active staff user exists" check lets A and B deactivate each other and both commit. The second
// waits for the first, re-reads the rows it changed, and is refused. One lock order means no deadlock.
// A contact or an unknown id needs no lock. Only the tenant and role, which never change, are read before
// the lock: a status read there could be stale (reactivated meanwhile), so the status is judged only from
// the locked rows.
export async function lockLastActiveStaff(tx: Tx, userId: string): Promise<void> {
  const [target] = await tx.select({ tenantId: users.tenantId, role: users.role }).from(users).where(eq(users.id, userId));
  if (!target || target.role !== "staff") return;
  const active = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.tenantId, target.tenantId), eq(users.role, "staff"), eq(users.status, "active")))
    .orderBy(asc(users.id))
    .for("update");
  // The user is not active (already, or deactivated while this one waited): nothing left to refuse.
  if (!active.some((row) => row.id === userId)) return;
  if (!active.some((row) => row.id !== userId)) throw new Conflict(STAFF_LAST_ACTIVE);
}

// Staff only. Deactivating a user refuses them on their next request (S1); the last active staff user is
// never deactivated (S9). The change is recorded in the action log in the same transaction (or savepoint).
export async function setUserStatus(tx: Tx, actor: Actor, userId: string, status: Status): Promise<void> {
  assertStaff(actor);
  await tx.transaction(async (inner) => {
    if (status === "inactive") await lockLastActiveStaff(inner, userId);
    const [updated] = await inner
      .update(users)
      .set({ status })
      .where(eq(users.id, userId))
      .returning({ id: users.id, name: users.name, clientId: users.clientId });
    if (!updated) throw new NotFound();
    await record(inner, {
      actorId: actor.userId,
      action: "user.status_change",
      subjectType: "user",
      subjectId: updated.id,
      clientId: updated.clientId,
      label: updated.name,
    });
  });
}

export async function getUser(userId: string): Promise<User> {
  const [row] = await getDb()
    .select({
      id: users.id,
      role: users.role,
      clientId: users.clientId,
      name: users.name,
      email: users.email,
      status: users.status,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!row) throw new NotFound();
  return row;
}

// The staff users a client's account manager can be chosen from (FR-1), by name.
export async function listActiveStaff(): Promise<{ id: string; name: string }[]> {
  return getDb()
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.role, "staff"), eq(users.status, "active")))
    .orderBy(asc(users.name), asc(users.id));
}

// The user's "Show captions" choice for the image walls (UX-DR-17); true until they turn it off. Takes
// the caller's own user id from the guard's Actor: a user only ever reads and writes their own choice.
export async function getShowCaptions(userId: string): Promise<boolean> {
  const [row] = await getDb().select({ preferences: users.preferences }).from(users).where(eq(users.id, userId));
  if (!row) throw new NotFound();
  return row.preferences.showCaptions ?? true;
}

// Stores the choice with the account, so it holds across visits and devices. Other preferences are kept.
export async function setShowCaptions(userId: string, showCaptions: boolean): Promise<void> {
  const updated = await getDb()
    .update(users)
    .set({ preferences: sql`${users.preferences} || ${JSON.stringify({ showCaptions })}::jsonb` })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  if (updated.length === 0) throw new NotFound();
}
