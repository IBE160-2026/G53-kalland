import { eq, inArray, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { getDb } from "@/db/client";
import { clients, credentials, licenceTexts, licenceTypes, users } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { fixtureClients, fixtureUsers } from "./fixture";
import { seedIfEmpty } from "./seed";

const db = getDb();
const emails = Object.values(fixtureUsers).map((u) => u.email);

// The Vitest global setup has already seeded the empty test database.
it("created the fixture clients and users with argon2id hashes", async () => {
  const seededClients = await db
    .select({ name: clients.name, status: clients.status })
    .from(clients)
    .where(inArray(clients.name, Object.values(fixtureClients).map((c) => c.name)));
  expect(seededClients).toHaveLength(3);
  expect(seededClients).toContainEqual({ name: "Gammel Kunde AS", status: "inactive" });

  const seededUsers = await db
    .select({ email: users.email, role: users.role, client: clients.name, hash: credentials.passwordHash })
    .from(users)
    .leftJoin(clients, eq(clients.id, users.clientId))
    .innerJoin(credentials, eq(credentials.userId, users.id))
    .where(inArray(users.email, emails));
  expect(seededUsers).toHaveLength(6);
  expect(seededUsers.filter((u) => u.role === "staff")).toHaveLength(2);
  expect(seededUsers.filter((u) => u.client === "Fjordkaffe AS")).toHaveLength(2);
  expect(seededUsers.filter((u) => u.client === "Nordlys Sykkel AS")).toHaveLength(1);
  expect(seededUsers.filter((u) => u.client === "Gammel Kunde AS")).toHaveLength(1);
  for (const user of seededUsers) expect(user.hash).toMatch(/^\$argon2id\$/);
});

it("does nothing on a database that already has users", async () => {
  const count = async () =>
    (await db.select({ n: sql<number>`count(*)::int` }).from(users).where(inArray(users.email, emails)))[0].n;
  expect(await seedIfEmpty(db)).toBe(false);
  expect(await count()).toBe(6);
});

it("created the standard licence type with text version 1, once, also when users already exist", async () => {
  // Under the default tenant only: the licence settings tests add a type of their own under other tenants.
  const types = async () =>
    db
      .select({ name: licenceTypes.name, priceMinor: licenceTypes.priceMinor, currency: licenceTypes.currency })
      .from(licenceTypes)
      .where(eq(licenceTypes.tenantId, DEFAULT_TENANT_ID));
  expect(await types()).toEqual([{ name: "Standard commercial use", priceMinor: 9000, currency: "USD" }]);
  expect(await seedIfEmpty(db)).toBe(false);
  expect(await types()).toHaveLength(1);
  const texts = await db
    .select({ version: licenceTexts.version })
    .from(licenceTexts)
    .innerJoin(licenceTypes, eq(licenceTexts.licenceTypeId, licenceTypes.id))
    .where(eq(licenceTypes.tenantId, DEFAULT_TENANT_ID));
  expect(texts).toEqual([{ version: 1 }]);
});
