import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { imageClients, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { Forbidden } from "@/modules/shared/errors";
import { createTestClient, createTestContact } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { listNewClientImages } from ".";

// The Overview's New section (Story 4.8, FR-38a): "visible since" is the latest of publishedAt,
// visibleToAllSince and the client's addedAt on the restricted list. The clock is set far ahead, so no
// image another test file publishes at the real time falls inside these windows.

const db = getDb();
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2100-01-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

type Contact = Extract<Actor, { role: "contact" }>;

let ida: Actor;
const contacts = {} as Record<"listed" | "other", Contact>;
const ids = {} as Record<"seen35" | "seen20" | "addedLate" | "publicLate" | "otherToday" | "draft", string>;

// A published image with the given times; restricted to `listedOn` with its addedAt, or public.
async function imageAt(
  title: string,
  times: { publishedAt: Date; visibleToAllSince?: Date; addedAt?: Date },
  listedOn?: Contact,
  status: "published" | "draft" = "published",
): Promise<string> {
  const id = await createLibraryImage(ida, {
    status,
    visibility: listedOn ? "restricted" : "public",
    priceTier: "paid",
    title,
    publishedAt: times.publishedAt,
  });
  if (times.visibleToAllSince) await db.update(images).set({ visibleToAllSince: times.visibleToAllSince }).where(eq(images.id, id));
  if (listedOn) await db.insert(imageClients).values({ imageId: id, clientId: listedOn.clientId, addedAt: times.addedAt ?? times.publishedAt });
  return id;
}

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  for (const key of ["listed", "other"] as const) {
    const { userId, clientId } = await createTestContact(await createTestClient(`Overview ${key} AS`));
    contacts[key] = { userId, role: "contact", clientId };
  }
  ids.seen35 = await imageAt("Visible 35 days ago", { publishedAt: daysAgo(35), addedAt: daysAgo(60) }, contacts.listed);
  ids.seen20 = await imageAt("Visible 20 days ago", { publishedAt: daysAgo(20) }, contacts.listed);
  ids.addedLate = await imageAt("Published 60 days ago, listed 3 days ago", { publishedAt: daysAgo(60), addedAt: daysAgo(3) }, contacts.listed);
  ids.publicLate = await imageAt("Public since 10 days ago", { publishedAt: daysAgo(60), visibleToAllSince: daysAgo(10) });
  ids.otherToday = await imageAt("Another client's, today", { publishedAt: NOW }, contacts.other);
  ids.draft = await imageAt("A draft listed today", { publishedAt: NOW }, contacts.listed, "draft");
});

const newIds = async (actor: Actor, since: Date, limit = 24) => (await listNewClientImages(actor, since, limit)).items.map((image) => image.id);

describe("listNewClientImages", () => {
  it("long absence: since a login 40 days ago, an image visible 35 days ago is new", async () => {
    expect(await newIds(contacts.listed, daysAgo(40))).toContain(ids.seen35);
  });

  it("short absence: over the last 30 days, 20 days ago is new and 35 days ago is not", async () => {
    const found = await newIds(contacts.listed, daysAgo(30));
    expect(found).toContain(ids.seen20);
    expect(found).not.toContain(ids.seen35);
  });

  it("counts the day the client was put on the list, and the day the image became public", async () => {
    const found = await newIds(contacts.listed, daysAgo(30));
    expect(found).toContain(ids.addedLate);
    expect(found).toContain(ids.publicLate);
    // Neither date counts once it is before the window.
    const narrow = await newIds(contacts.listed, daysAgo(2));
    expect(narrow).not.toContain(ids.addedLate);
    expect(narrow).not.toContain(ids.publicLate);
  });

  it("never lists another client's restricted image or a draft", async () => {
    const found = await newIds(contacts.listed, daysAgo(40));
    expect(found).not.toContain(ids.otherToday);
    expect(found).not.toContain(ids.draft);
    expect(await newIds(contacts.other, daysAgo(1))).toContain(ids.otherToday);
  });

  it("orders by visible since, newest first, and limits the items but not the total", async () => {
    const all = await listNewClientImages(contacts.listed, daysAgo(40), 24);
    expect(all.items.map((image) => image.id)).toEqual([ids.addedLate, ids.publicLate, ids.seen20, ids.seen35]);
    expect(all.total).toBe(4);
    const first = await listNewClientImages(contacts.listed, daysAgo(40), 2);
    expect(first.items.map((image) => image.id)).toEqual([ids.addedLate, ids.publicLate]);
    expect(first.total).toBe(4);
  });

  it("finds nothing new for a new client when no image became visible to it in the window", async () => {
    // Public images are visible to every client; the newest here became public 10 days ago.
    const { userId, clientId } = await createTestContact(await createTestClient("Overview empty AS"));
    expect(await listNewClientImages({ userId, role: "contact", clientId }, daysAgo(2), 24)).toEqual({ items: [], total: 0 });
  });

  it("is refused to staff", async () => {
    await expect(listNewClientImages(ida, daysAgo(30), 24)).rejects.toBeInstanceOf(Forbidden);
  });
});
