import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { actionLog, sessions, setupLinks, tenants, users } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { isSetupLinkValid, login, resolveSession, setPassword, type Actor } from "@/modules/auth";
import { Conflict, Forbidden, NotFound, Validation } from "@/modules/shared/errors";
import { createTestContact, FACTORY_PASSWORD } from "@/test/factories";
import { loginAs } from "@/test/login-as";
import {
  createStaffUser,
  createUser,
  getStaffUserForStaff,
  getUser,
  listStaffUsers,
  newStaffSetupLink,
  setStaffStatus,
  STAFF_EMAIL_TAKEN,
  STAFF_LAST_ACTIVE,
  STAFF_SELF_DEACTIVATE,
  updateStaffUser,
  type StaffInput,
} from ".";

// Story 2.6: staff manage staff accounts (FR-3, FR-4, FR-5, S9).
const db = getDb();
const UNKNOWN = "019ab0c0-0000-7000-8000-00000000dead";
let ida: Actor;
let jonas: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
});

function input(change: Partial<StaffInput> = {}): StaffInput {
  return { name: "Mia Berg", email: `mia-${crypto.randomUUID()}@staff.example`, phone: "", ...change };
}

function staffActor(userId: string): Actor {
  return { userId, role: "staff" };
}

// A staff user with a password, so tests can log them in.
async function staffWithPassword(name = "Staff Factory"): Promise<{ userId: string; email: string }> {
  const email = `staff-${crypto.randomUUID()}@staff.example`;
  const userId = await createUser(db, { role: "staff", name, email });
  await setPassword(db, userId, FACTORY_PASSWORD);
  return { userId, email };
}

async function entries(subjectId: string, action: string) {
  return db
    .select({ actorId: actionLog.actorId, subjectType: actionLog.subjectType, clientId: actionLog.clientId, label: actionLog.label })
    .from(actionLog)
    .where(and(eq(actionLog.subjectId, subjectId), sql`${actionLog.action} = ${action}`));
}

// A tenant of its own with two active staff users, inserted directly: it can drop to one active staff
// user without touching the seeded staff that parallel test files log in as.
async function tenantWithTwoStaff(): Promise<[string, string]> {
  const [tenant] = await db.insert(tenants).values({ name: `Race Tenant ${crypto.randomUUID()}` }).returning({ id: tenants.id });
  const rows = await db
    .insert(users)
    .values(
      ["Race A", "Race B"].map((name) => ({
        tenantId: tenant.id,
        role: "staff" as const,
        name,
        email: `race-${crypto.randomUUID()}@staff.example`,
      })),
    )
    .returning({ id: users.id });
  return [rows[0].id, rows[1].id];
}

describe("createStaffUser", () => {
  it("creates an active staff user with a valid setup link, and records both", async () => {
    const email = `  Mia.${crypto.randomUUID()}@Staff.EXAMPLE `;
    const { userId, link } = await createStaffUser(db, ida, input({ name: " Mia Berg ", email, phone: " +47 912 34 567 " }));
    expect(await getStaffUserForStaff(ida, userId)).toEqual({
      id: userId,
      name: "Mia Berg",
      email: email.trim().toLowerCase(),
      phone: "+47 912 34 567",
      status: "active",
    });
    expect((await getUser(userId)).role).toBe("staff");
    expect(await isSetupLinkValid(link.url.slice(link.url.lastIndexOf("/") + 1))).toBe(true);
    for (const action of ["staff.create", "setup_link.create"]) {
      expect(await entries(userId, action)).toEqual([{ actorId: ida.userId, subjectType: "user", clientId: null, label: "Mia Berg" }]);
    }
  });

  it("refuses an email any user has, in any letter case, and creates nothing", async () => {
    const contact = await createTestContact();
    const taken = createStaffUser(db, ida, input({ email: contact.email.toUpperCase() }));
    await expect(taken).rejects.toThrow(new Validation(STAFF_EMAIL_TAKEN));
    const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, contact.email));
    expect(rows).toHaveLength(1);
  });

  it("refuses invalid input with the field's key and creates nothing", async () => {
    const email = `bad-${crypto.randomUUID()}@staff.example`;
    await expect(createStaffUser(db, ida, input({ name: "  " }))).rejects.toThrow(new Validation("staffUsers.errors.name"));
    await expect(createStaffUser(db, ida, input({ email: "not-an-email" }))).rejects.toThrow(new Validation("staffUsers.errors.email"));
    await expect(createStaffUser(db, ida, input({ email, phone: "abc" }))).rejects.toThrow(new Validation("staffUsers.errors.phone"));
    expect(await db.select({ id: users.id }).from(users).where(eq(users.email, email))).toEqual([]);
  });
});

describe("updateStaffUser", () => {
  it("changes name, email and phone, keeps the id, and records the update", async () => {
    const { userId } = await staffWithPassword();
    const email = `renamed-${crypto.randomUUID()}@staff.example`;
    await updateStaffUser(db, ida, userId, input({ name: "Renamed Staff", email, phone: "+47 22 33 44 55" }));
    expect(await getStaffUserForStaff(ida, userId)).toMatchObject({ id: userId, name: "Renamed Staff", email, phone: "+47 22 33 44 55" });
    expect(await entries(userId, "staff.update")).toHaveLength(1);
  });

  it("refuses a taken email as the email field's error", async () => {
    const { userId } = await staffWithPassword();
    const other = await staffWithPassword();
    await expect(updateStaffUser(db, ida, userId, input({ email: other.email }))).rejects.toThrow(new Validation(STAFF_EMAIL_TAKEN));
  });
});

describe("setStaffStatus", () => {
  it("deactivates another staff user, ends their sessions and refuses their next request; reactivating lets them log in", async () => {
    const { userId, email } = await staffWithPassword("Leaving Staff");
    const { token } = await login(email, FACTORY_PASSWORD);
    await setStaffStatus(db, ida, userId, "inactive");
    expect((await getUser(userId)).status).toBe("inactive");
    expect(await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId))).toEqual([]);
    expect(await resolveSession(token, new Date())).toEqual({ status: "none" });
    await expect(login(email, FACTORY_PASSWORD)).rejects.toThrow(Forbidden);
    expect(await entries(userId, "user.status_change")).toEqual([
      { actorId: ida.userId, subjectType: "user", clientId: null, label: "Leaving Staff" },
    ]);

    await setStaffStatus(db, ida, userId, "active");
    expect((await getUser(userId)).status).toBe("active");
    const again = await login(email, FACTORY_PASSWORD);
    expect(again.actor).toEqual({ userId, role: "staff" });
  });

  it("refuses to deactivate the last active staff user of a tenant, and never refuses reactivation", async () => {
    const [a, b] = await tenantWithTwoStaff();
    await setStaffStatus(db, staffActor(a), b, "inactive");
    await expect(setStaffStatus(db, ida, a, "inactive")).rejects.toThrow(new Conflict(STAFF_LAST_ACTIVE));
    expect((await getUser(a)).status).toBe("active");
    await setStaffStatus(db, staffActor(a), b, "active");
    expect((await getUser(b)).status).toBe("active");
  });

  it("refuses a staff user deactivating themselves, in any letter case of the id, and changes and records nothing", async () => {
    const { userId, email } = await staffWithPassword("Self Staff");
    const { token } = await login(email, FACTORY_PASSWORD);
    const self = staffActor(userId);
    await expect(setStaffStatus(db, self, userId, "inactive")).rejects.toThrow(new Conflict(STAFF_SELF_DEACTIVATE));
    await expect(setStaffStatus(db, self, userId.toUpperCase(), "inactive")).rejects.toThrow(new Conflict(STAFF_SELF_DEACTIVATE));
    expect((await getUser(userId)).status).toBe("active");
    expect((await resolveSession(token, new Date())).status).toBe("active");
    expect(await entries(userId, "user.status_change")).toEqual([]);
  });

  it("changes and records nothing when the user already has the status", async () => {
    const { userId, email } = await staffWithPassword("Unchanged Status");
    const { token } = await login(email, FACTORY_PASSWORD);
    await setStaffStatus(db, ida, userId, "active");
    expect((await resolveSession(token, new Date())).status).toBe("active");
    await setStaffStatus(db, ida, userId, "inactive");
    await setStaffStatus(db, ida, userId, "inactive");
    expect((await getUser(userId)).status).toBe("inactive");
    expect(await entries(userId, "user.status_change")).toHaveLength(1);
  });

  it("lets exactly one of two parallel mutual deactivations succeed, so one staff user stays active", async () => {
    const [a, b] = await tenantWithTwoStaff();
    // Both transactions start and wait for each other before deactivating, so the two really overlap.
    let arrived = 0;
    let release: () => void = () => {};
    const bothStarted = new Promise<void>((resolve) => (release = resolve));
    const deactivate = (actorId: string, targetId: string) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`select 1`);
        if (++arrived === 2) release();
        await bothStarted;
        await setStaffStatus(tx, staffActor(actorId), targetId, "inactive");
      });
    const results = await Promise.allSettled([deactivate(a, b), deactivate(b, a)]);
    const refused = results.filter((result) => result.status === "rejected");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toEqual(new Conflict(STAFF_LAST_ACTIVE));
    const statuses = [(await getUser(a)).status, (await getUser(b)).status].sort();
    expect(statuses).toEqual(["active", "inactive"]);
  });
});

describe("newStaffSetupLink", () => {
  it("makes a new link that cancels the earlier one, and records it", async () => {
    const { userId, link: first } = await createStaffUser(db, ida, input());
    const second = await newStaffSetupLink(db, ida, userId);
    expect(await isSetupLinkValid(first.url.slice(first.url.lastIndexOf("/") + 1))).toBe(false);
    expect(await isSetupLinkValid(second.url.slice(second.url.lastIndexOf("/") + 1))).toBe(true);
    expect(await entries(userId, "setup_link.create")).toHaveLength(2);
  });
});

describe("listStaffUsers", () => {
  it("lists the default tenant's staff users, inactive ones included, and no contacts", async () => {
    const { userId } = await staffWithPassword("Listed Inactive");
    await setStaffStatus(db, ida, userId, "inactive");
    const [a] = await tenantWithTwoStaff();
    const listed = await listStaffUsers(ida);
    expect(listed.map((user) => user.id)).toEqual(expect.arrayContaining([ida.userId, userId]));
    expect(listed.find((user) => user.id === userId)?.status).toBe("inactive");
    expect(listed.map((user) => user.id)).not.toContain(jonas.userId);
    expect(listed.map((user) => user.id)).not.toContain(a);
  });
});

describe("a contact's id or actor", () => {
  it("is NotFound for every staff function given a contact's id, and changes nothing", async () => {
    const contact = await createTestContact();
    await expect(updateStaffUser(db, ida, contact.userId, input())).rejects.toBeInstanceOf(NotFound);
    await expect(setStaffStatus(db, ida, contact.userId, "inactive")).rejects.toBeInstanceOf(NotFound);
    await expect(newStaffSetupLink(db, ida, contact.userId)).rejects.toBeInstanceOf(NotFound);
    await expect(getStaffUserForStaff(ida, contact.userId)).rejects.toBeInstanceOf(NotFound);
    await expect(getStaffUserForStaff(ida, UNKNOWN)).rejects.toBeInstanceOf(NotFound);
    await expect(getStaffUserForStaff(ida, "not-a-uuid")).rejects.toBeInstanceOf(NotFound);
    expect((await getUser(contact.userId)).status).toBe("active");
    expect(await db.select({ id: setupLinks.id }).from(setupLinks).where(eq(setupLinks.userId, contact.userId))).toEqual([]);
  });

  it("is Forbidden for a contact Actor", async () => {
    await expect(createStaffUser(db, jonas, input())).rejects.toBeInstanceOf(Forbidden);
    await expect(setStaffStatus(db, jonas, ida.userId, "inactive")).rejects.toBeInstanceOf(Forbidden);
    await expect(listStaffUsers(jonas)).rejects.toBeInstanceOf(Forbidden);
  });
});
