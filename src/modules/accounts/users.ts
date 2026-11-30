import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { users } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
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

// Staff only. Deactivating a user refuses them on their next request (S1).
export async function setUserStatus(tx: Tx, actor: Actor, userId: string, status: Status): Promise<void> {
  assertStaff(actor);
  const updated = await tx.update(users).set({ status }).where(eq(users.id, userId)).returning({ id: users.id });
  if (updated.length === 0) throw new NotFound();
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
