import { and, asc, eq, ne } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { users } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { record } from "@/modules/activity";
import { assertStaff, endUserSessions, issueSetupLink, type Actor, type SetupLink } from "@/modules/auth";
import { Conflict, NotFound, Validation } from "@/modules/shared/errors";
import { isUniqueViolation } from "@/modules/shared/db-errors";
import type { Status } from "./clients";
import { checkContactInput, samePerson, UUID_SHAPE, type ContactField, type ContactInput } from "./contacts";
import { createUser } from "./users";

// Staff users are managed the same way as contacts (Story 2.6, FR-3, FR-4, FR-5): name, email (the
// login, unique across all users) and an optional phone.
export type StaffInput = ContactInput;

export type StaffField = ContactField;

// The message key of each field's inline error. The staff form's action maps these keys back to fields.
export const STAFF_FIELD_ERRORS: Record<StaffField, string> = {
  name: "staffUsers.errors.name",
  email: "staffUsers.errors.email",
  phone: "staffUsers.errors.phone",
};

// The email field's error when another user, staff or contact, already has the email in any letter case.
export const STAFF_EMAIL_TAKEN = "staffUsers.errors.emailTaken";

export type StaffUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: Status;
};

const staffColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: users.phone,
  status: users.status,
};

// Only staff users: a contact's id matches no row here, so this UI can never change a contact.
function isStaff(userId: string) {
  return and(eq(users.id, userId), eq(users.role, "staff"));
}

type StaffAction = "staff.create" | "staff.update" | "user.status_change" | "setup_link.create";

// Records one staff-user action in the caller's transaction (Story 6.1). The subject is the staff user;
// the label is their name, never the setup link's URL.
async function recordStaffAction(tx: Tx, actor: Actor, action: StaffAction, user: { id: string; name: string }): Promise<void> {
  await record(tx, { actorId: actor.userId, action, subjectType: "user", subjectId: user.id, clientId: null, label: user.name });
}

// Staff only (FR-3, FR-4). Creates an active staff user and their first setup link in one transaction.
// The unique email is the natural key: a double submit creates one user, and the second is refused as a
// duplicate email, with no user and no link. The new user and the link are recorded in the action log.
export async function createStaffUser(tx: Tx, actor: Actor, input: StaffInput): Promise<{ userId: string; link: SetupLink }> {
  assertStaff(actor);
  const values = checkContactInput(input, STAFF_FIELD_ERRORS);
  try {
    // A transaction of its own, or a savepoint inside the caller's, so a duplicate leaves the caller's usable.
    return await tx.transaction(async (inner) => {
      const userId = await createUser(inner, { role: "staff", ...values, phone: values.phone ?? undefined });
      const link = await issueSetupLink(inner, userId);
      const user = { id: userId, name: values.name };
      await recordStaffAction(inner, actor, "staff.create", user);
      await recordStaffAction(inner, actor, "setup_link.create", user);
      return { userId, link };
    });
  } catch (error) {
    if (error instanceof Conflict) throw new Validation(STAFF_EMAIL_TAKEN);
    throw error;
  }
}

// Staff only (FR-3). Replaces the name, email and phone; the id, role and status stay. NotFound for a
// contact's id. Values that normalise to the stored ones change nothing and record nothing (D-129). A change
// is recorded in the action log in the same transaction (or savepoint).
export async function updateStaffUser(tx: Tx, actor: Actor, userId: string, input: StaffInput): Promise<void> {
  assertStaff(actor);
  const values = checkContactInput(input, STAFF_FIELD_ERRORS);
  if (!UUID_SHAPE.test(userId)) throw new NotFound();
  try {
    await tx.transaction(async (inner) => {
      const [current] = await inner
        .select({ name: users.name, email: users.email, phone: users.phone })
        .from(users)
        .where(isStaff(userId))
        .for("update");
      if (!current) throw new NotFound();
      if (samePerson(values, current)) return;
      const [updated] = await inner.update(users).set(values).where(isStaff(userId)).returning({ id: users.id, name: users.name });
      await recordStaffAction(inner, actor, "staff.update", updated);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new Validation(STAFF_EMAIL_TAKEN);
    throw error;
  }
}

// The form error when a deactivation would leave the tenant with no active staff user (S9).
export const STAFF_LAST_ACTIVE = "staffUsers.errors.lastActive";

// The form error when a staff user tries to deactivate themselves, which would lock them out at once.
export const STAFF_SELF_DEACTIVATE = "staffUsers.errors.self";

// S9: call in the deactivating transaction before the update. For an active staff user it locks every
// active staff row of the user's tenant (SELECT … FOR UPDATE, in id order) and throws Conflict when no other
// active staff user remains. The lock serialises concurrent deactivations: under READ COMMITTED a plain
// "another active staff user exists" check lets A and B deactivate each other and both commit. The second
// waits for the first, re-reads the rows it changed, and is refused. One lock order means no deadlock.
// A contact or an unknown id needs no lock. Only the tenant and role, which never change, are read before
// the lock: a status read there could be stale (reactivated meanwhile), so the status is judged only from
// the locked rows.
async function lockLastActiveStaff(tx: Tx, userId: string): Promise<void> {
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

// Staff only (FR-5, S9). A deactivated staff user's sessions end in the same transaction, and any later
// request is refused (S1). Nobody deactivates themselves (they would be locked out at once), and the last
// active staff user of the tenant is never deactivated, even by two concurrent deactivations
// (lockLastActiveStaff); both are Conflict with a plain message. Reactivating is never refused. A status the
// user already has changes nothing and records nothing. Nothing is deleted. A change is recorded in the
// action log in the same transaction (or savepoint).
export async function setStaffStatus(tx: Tx, actor: Actor, userId: string, status: Status): Promise<void> {
  assertStaff(actor);
  if (!UUID_SHAPE.test(userId)) throw new NotFound();
  if (status === "inactive" && userId.toLowerCase() === actor.userId.toLowerCase()) throw new Conflict(STAFF_SELF_DEACTIVATE);
  await tx.transaction(async (inner) => {
    if (status === "inactive") await lockLastActiveStaff(inner, userId);
    const [updated] = await inner
      .update(users)
      .set({ status })
      .where(and(isStaff(userId), ne(users.status, status)))
      .returning({ id: users.id, name: users.name });
    if (!updated) {
      const [existing] = await inner.select({ id: users.id }).from(users).where(isStaff(userId));
      if (!existing) throw new NotFound();
      return;
    }
    if (status === "inactive") await endUserSessions(inner, updated.id);
    await recordStaffAction(inner, actor, "user.status_change", updated);
  });
}

// Staff only (FR-4). A new setup link for a staff user, for a first password or a reset; it cancels their
// earlier unused links. NotFound for a contact's id. Recorded in the action log in the same transaction.
export async function newStaffSetupLink(tx: Tx, actor: Actor, userId: string): Promise<SetupLink> {
  assertStaff(actor);
  if (!UUID_SHAPE.test(userId)) throw new NotFound();
  return tx.transaction(async (inner) => {
    const [user] = await inner.select({ id: users.id, name: users.name }).from(users).where(isStaff(userId));
    if (!user) throw new NotFound();
    const link = await issueSetupLink(inner, user.id);
    await recordStaffAction(inner, actor, "setup_link.create", user);
    return link;
  });
}

// Staff only (UX-DR-43). The agency's staff users by name, inactive ones included.
export async function listStaffUsers(actor: Actor): Promise<StaffUser[]> {
  assertStaff(actor);
  return getDb()
    .select(staffColumns)
    .from(users)
    .where(and(eq(users.tenantId, DEFAULT_TENANT_ID), eq(users.role, "staff")))
    .orderBy(asc(users.name), asc(users.id));
}

// Staff only. One staff user; NotFound for a contact or an unknown id.
export async function getStaffUserForStaff(actor: Actor, userId: string): Promise<StaffUser> {
  assertStaff(actor);
  if (!UUID_SHAPE.test(userId)) throw new NotFound();
  const [row] = await getDb().select(staffColumns).from(users).where(isStaff(userId));
  if (!row) throw new NotFound();
  return row;
}
