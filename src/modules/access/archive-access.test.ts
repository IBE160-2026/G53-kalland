import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { imageClients } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { archiveImage, publishImage, restoreImage } from "@/modules/images";
import { currentLicenceType, grantLicence } from "@/modules/licences";
import { createTestClient, createTestContact } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { getClientImage, listClientImages, type ClientImage } from ".";

// Archiving through the real write (Story 4.2, A11, A12, S3): an archived image is gone for every client
// without an active licence and stays own for the licence holder; restoring brings it back. The rule
// itself lives in visibleTo; this proves it after archiveImage and restoreImage, not after a direct update.

const db = getDb();
let ida: Actor;
const contacts = {} as Record<"holder" | "other", Actor>;
// One public paid image and one restricted to both clients, each licensed to the holder only.
const ids = {} as Record<"public" | "restricted", string>;

async function listAll(actor: Actor): Promise<ClientImage[]> {
  const first = await listClientImages(actor, { page: 1 });
  const items = [...first.items];
  for (let page = 2; page <= first.pageCount; page += 1) items.push(...(await listClientImages(actor, { page })).items);
  return items;
}

// The image as each of three full reads of the list has it (undefined where absent). Other test files
// archive and publish images concurrently, so one offset-paged read can skip a row as rows move between
// pages; an image is in the list when any read has it, and out of it when none does.
async function listed(actor: Actor, id: string): Promise<ClientImage | undefined> {
  const reads = [];
  for (let n = 0; n < 3; n += 1) reads.push((await listAll(actor)).find((item) => item.id === id));
  return reads.find(Boolean);
}

// The holder's total minus the other's. Other test files publish public images concurrently, which both
// totals include; a reading counts only when each total is the same before and after the other's read.
async function countDifference(): Promise<number | null> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const other = (await listClientImages(contacts.other, { page: 1 })).total;
    const holder = (await listClientImages(contacts.holder, { page: 1 })).total;
    const otherAgain = (await listClientImages(contacts.other, { page: 1 })).total;
    const holderAgain = (await listClientImages(contacts.holder, { page: 1 })).total;
    if (other === otherAgain && holder === holderAgain) return holder - other;
  }
  return null;
}

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  const clientIds = { holder: await createTestClient("Holder Client AS"), other: await createTestClient("Other Client AS") };
  for (const key of ["holder", "other"] as const) {
    const { userId, clientId } = await createTestContact(clientIds[key]);
    contacts[key] = { userId, role: "contact", clientId };
  }
  const type = (await currentLicenceType(db))!;
  for (const visibility of ["public", "restricted"] as const) {
    const id = await createLibraryImage(ida, { visibility, priceTier: "paid", title: `Archive ${visibility}` });
    if (visibility === "restricted") {
      await db.insert(imageClients).values([clientIds.holder, clientIds.other].map((clientId) => ({ imageId: id, clientId })));
    }
    await publishImage(ida, id);
    await db.transaction((tx) =>
      grantLicence(tx, contacts.holder, { imageId: id, source: "purchase", licenceTypeId: type.id, priceMinor: type.priceMinor, currency: type.currency }),
    );
    ids[visibility] = id;
  }
});

describe("archiving a licensed image", () => {
  it("keeps it own for the licence holder, hides it from other clients, and restoring brings it back", async () => {
    const both = Object.values(ids);
    for (const id of both) {
      expect(await getClientImage(contacts.holder, id)).toMatchObject({ own: true });
      expect(await getClientImage(contacts.other, id)).toMatchObject({ own: false, canBuy: true });
    }
    const differenceBefore = await countDifference();
    expect(differenceBefore).not.toBeNull();

    for (const id of both) await archiveImage(ida, id);

    for (const id of both) {
      const image = await getClientImage(contacts.holder, id);
      expect(image).toMatchObject({ own: true, canDownload: true, canBuy: false });
      expect(await listed(contacts.holder, id)).toEqual(image);
      expect(await getClientImage(contacts.other, id)).toBeNull();
      expect(await listed(contacts.other, id)).toBeUndefined();
    }
    expect(await countDifference()).toBe(differenceBefore! + 2);

    for (const id of both) await restoreImage(ida, id);

    for (const id of both) {
      expect(await getClientImage(contacts.holder, id)).toMatchObject({ own: true });
      expect(await getClientImage(contacts.other, id)).toMatchObject({ own: false, canBuy: true });
      expect(await listed(contacts.other, id)).toBeDefined();
    }
    expect(await countDifference()).toBe(differenceBefore);
  });
});
