import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { cartItems, images, licences } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { login, type Actor } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { addToCart, listCart } from "@/modules/licences";
import { withClientLockHeld } from "@/test/client-lock";
import { createTestContact, FACTORY_PASSWORD } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { checkOutAction } from "./actions";

// The request the guard sees, as in library/actions.test.ts.
const request = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Contact = Actor & { role: "contact"; clientId: string };

const db = getDb();
let ida: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
});

// A fresh contact of a fresh client, signed in for the actions, so each test starts with an empty cart.
async function signIn(): Promise<Contact> {
  const { email } = await createTestContact();
  const session = await login(email, FACTORY_PASSWORD);
  request.cookies.set(SESSION_COOKIE, session.token);
  return session.actor as Contact;
}

async function paidImage(): Promise<string> {
  return createLibraryImage(ida, { status: "published", visibility: "public", priceTier: "paid", title: "Checkout action", publishedAt: new Date() });
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const accepted = () => form({ terms: "accepted" });

async function licencesOf(clientId: string) {
  return db.select().from(licences).where(eq(licences.clientId, clientId));
}

describe("checkOutAction", () => {
  it("refuses a submit without the accepted terms and records nothing", async () => {
    const contact = await signIn();
    await addToCart(contact, await paidImage());
    expect(await checkOutAction({}, form({}))).toEqual({ error: "checkout.termsRequired" });
    expect(await checkOutAction({}, form({ terms: "yes" }))).toEqual({ error: "checkout.termsRequired" });
    expect(await licencesOf(contact.clientId)).toEqual([]);
    expect(await listCart(contact)).toHaveLength(1);
  });

  it("records nothing for an empty cart and returns no message (the page shows the empty state)", async () => {
    const contact = await signIn();
    expect(await checkOutAction({}, accepted())).toEqual({});
    expect(await licencesOf(contact.clientId)).toEqual([]);
  });

  it("records one licence per line and redirects to the confirmation of each, in line order", async () => {
    const contact = await signIn();
    const first = await paidImage();
    const second = await paidImage();
    await addToCart(contact, first);
    await addToCart(contact, second);
    const error = await checkOutAction({}, accepted()).catch((thrown: Error) => thrown);
    const match = /^redirect:\/checkout\/confirmation\?licence=([0-9a-f-]{36})&licence=([0-9a-f-]{36})$/.exec((error as Error).message);
    expect(match).not.toBeNull();
    const rows = await licencesOf(contact.clientId);
    expect(rows.find((row) => row.id === match![1])).toMatchObject({ imageId: first, contactId: contact.userId, priceMinor: 9000 });
    expect(rows.find((row) => row.id === match![2])).toMatchObject({ imageId: second, contactId: contact.userId, priceMinor: 9000 });
    expect(await listCart(contact)).toEqual([]);
  });

  it("takes the client, contact and cart from the session, never from the form (AD-5, Story 2.4)", async () => {
    const emil = (await loginAs(fixtureUsers.emil)).actor;
    const contact = await signIn();
    const imageId = await paidImage();
    await addToCart(contact, imageId);
    const foreign = accepted();
    foreign.set("clientId", emil.clientId!);
    foreign.set("contactId", emil.userId);
    await expect(checkOutAction({}, foreign)).rejects.toThrow(/^redirect:\/checkout\/confirmation/);
    const rows = await db.select().from(licences).where(eq(licences.imageId, imageId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ clientId: contact.clientId, contactId: contact.userId });
  });

  it("returns the busy message at once while another download or checkout of the client runs, and records nothing (AD-19, S1)", async () => {
    const contact = await signIn();
    const imageId = await paidImage();
    await addToCart(contact, imageId);
    // Before S1 the checkout queued for the lock this transaction holds until it ends, so this never returned.
    expect(await withClientLockHeld(contact.clientId, () => checkOutAction({}, accepted()))).toEqual({ error: "errors.checkoutBusy" });
    expect(await licencesOf(contact.clientId)).toEqual([]);
    expect((await listCart(contact)).map((line) => line.imageId)).toEqual([imageId]);
    // Once the lock is free, the same checkout goes through.
    await expect(checkOutAction({}, accepted())).rejects.toThrow(/^redirect:\/checkout\/confirmation/);
    expect(await licencesOf(contact.clientId)).toHaveLength(1);
  });

  it("returns the NFR-7 messages with the old and new amounts and the title seen, and records nothing", async () => {
    const contact = await signIn();
    const changed = await paidImage();
    const removed = await paidImage();
    await addToCart(contact, changed);
    await addToCart(contact, removed);
    await db.update(cartItems).set({ priceMinor: 12000 }).where(and(eq(cartItems.contactId, contact.userId), eq(cartItems.imageId, changed)));
    await db.update(cartItems).set({ imageTitle: "The title I saw" }).where(and(eq(cartItems.contactId, contact.userId), eq(cartItems.imageId, removed)));
    // The image is this test's own, so hiding it touches nothing another test reads.
    await db.update(images).set({ visibility: "internal" }).where(eq(images.id, removed));

    expect(await checkOutAction({}, accepted())).toEqual({
      messages: [
        { key: "checkout.priceChanged", values: { title: "Checkout action", oldPrice: "120", newPrice: "90" } },
        { key: "checkout.removed", values: { title: "The title I saw" } },
      ],
    });
    expect(await licencesOf(contact.clientId)).toEqual([]);
    expect((await listCart(contact)).map((line) => [line.imageId, line.priceMinor])).toEqual([[changed, 9000]]);
  });
});
