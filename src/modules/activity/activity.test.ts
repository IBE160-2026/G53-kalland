import { rm } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { actionLog, imageClients, imageKeywords, images, licences } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import {
  createClientAsStaff,
  createContact,
  newContactSetupLink,
  setClientStatus,
  setContactStatus,
  setStaffStatus,
  updateClient,
  updateContact,
  updateStaffUser,
  type ClientInput,
} from "@/modules/accounts";
import type { Actor } from "@/modules/auth";
import { clientCopy, staffCopy } from "@/modules/downloads";
import {
  applyBatchSettings,
  archiveImage,
  completeUpload,
  createUploadRows,
  discardDraft,
  getBatchSettings,
  publishImage,
  restoreImage,
  saveAccess,
  saveImageEdits,
  updateDraftField,
} from "@/modules/images";
import { currentLicenceType, grantLicence, revokeLicences } from "@/modules/licences";
import { Conflict, Forbidden, NotFound, Validation } from "@/modules/shared/errors";
import { createTestClient, createTestContact, createTestStaff } from "@/test/factories";
import { chunksOf, listFiles, makeJpeg, useTempFileStore } from "@/test/images";
import { createLibraryImage, imageRow } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { testPool } from "@/test/test-db";
import { ACTIONS, listActions, type ActionType } from ".";

// Story 6.1 (FR-42a, SC-8): every recorded action, through its module write function, leaves exactly one
// entry with the right actor, subject and time; a failed, rolled-back or no-op action leaves none; and
// nobody can change the log. A write that changes nothing records nothing (D-129). The AI settings actions
// are tested in ai/settings.test.ts, which has a tenant of its own so a saved settings row never reaches
// other test files' generations; the licence settings action likewise in licences/licence-settings.test.ts,
// so no other test file sees a changed price.

// Lets a test make record throw, to show that the action rolls back with it.
const recordFailure = vi.hoisted(() => ({ on: false }));
vi.mock("@/modules/activity/record", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./record")>();
  return {
    ...actual,
    record: async (...args: Parameters<typeof actual.record>) => {
      if (recordFailure.on) throw new Error("record failed");
      return actual.record(...args);
    },
  };
});

// Lets a test make storing an upload's files fail, after completeUpload recorded image.upload in its transaction.
const storeFailure = vi.hoisted(() => ({ on: false }));
vi.mock("@/modules/media/files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/media/files")>();
  return {
    ...actual,
    storeStagedFiles: async (...args: Parameters<typeof actual.storeStagedFiles>) => {
      if (storeFailure.on) throw new Error("store failed");
      return actual.storeStagedFiles(...args);
    },
  };
});

const db = getDb();
const pool = testPool();
let storeDir: string;
// A staff user of its own, so entries other test files record never show up here.
let staff: Extract<Actor, { role: "staff" }>;
let jonas: Actor;
let startedAt: Date;

beforeAll(async () => {
  storeDir = await useTempFileStore();
  staff = { userId: await createTestStaff("Activity Staff"), role: "staff" };
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
  const [{ now }] = (await pool.query<{ now: Date }>("select now()")).rows;
  startedAt = now;
});
afterAll(async () => {
  await exiftool.end();
  await pool.end();
  await rm(storeDir, { recursive: true, force: true });
});

async function entriesFor(subjectId: string, action?: ActionType) {
  return db
    .select()
    .from(actionLog)
    .where(and(eq(actionLog.subjectId, subjectId), action ? eq(actionLog.action, action) : undefined));
}

// Exactly one entry for the subject and action, by the given actor, recorded during this test run.
async function onlyEntry(subjectId: string, action: ActionType, actor: Actor = staff) {
  const found = await entriesFor(subjectId, action);
  expect(found).toHaveLength(1);
  const [entry] = found;
  expect(entry.actorId).toBe(actor.userId);
  expect(entry.createdAt.getTime()).toBeGreaterThanOrEqual(startedAt.getTime());
  expect(entry.createdAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  return entry;
}

async function tmpFiles(): Promise<string[]> {
  return (await listFiles(storeDir)).filter((file) => file.startsWith("tmp/"));
}

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

// A real upload through the pipeline (mock AI): a ready draft with a stored file.
async function upload(filename = `activity-${crypto.randomUUID()}.jpg`) {
  const bytes = await makeJpeg();
  const { images: rows } = await createUploadRows(db, staff, { filenames: [filename] });
  await completeUpload(staff, rows[0].id, chunksOf(bytes), bytes.length);
  return rows[0].id;
}

// The row's xmin, which every UPDATE changes, even one that writes the same values: proof that a no-op
// wrote nothing.
async function rowVersion(table: "clients" | "users" | "images", id: string): Promise<string> {
  const { rows } = await pool.query<{ xmin: string }>(`select xmin::text from ${table} where id = $1`, [id]);
  return rows[0].xmin;
}

// An image's keyword rows, in a fixed order.
async function keywordRows(imageId: string) {
  return db
    .select({ id: imageKeywords.id, keyword: imageKeywords.keyword, source: imageKeywords.source })
    .from(imageKeywords)
    .where(eq(imageKeywords.imageId, imageId))
    .orderBy(imageKeywords.keyword);
}

function clientInput(changes: Partial<ClientInput> = {}): ClientInput {
  return {
    name: "Activity Client AS",
    orgNumber: "",
    billingEmail: "billing@activity.example",
    accountManagerId: staff.userId,
    staffNotes: "",
    ...changes,
  };
}

describe("the activity module", () => {
  it("has a fixed list of actions", () => {
    expect(ACTIONS).toContain("image.publish");
    expect(ACTIONS).toContain("settings.ai_key_remove");
    expect(new Set(ACTIONS).size).toBe(ACTIONS.length);
  });

  it("refuses an UPDATE or DELETE on action_log in the database", async () => {
    const imageId = await createLibraryImage(staff);
    await publishImage(staff, imageId);
    const entry = await onlyEntry(imageId, "image.publish");
    await expect(pool.query("update action_log set label = 'changed' where id = $1", [entry.id])).rejects.toThrow(/append-only/);
    await expect(pool.query("delete from action_log where id = $1", [entry.id])).rejects.toThrow(/append-only/);
    await expect(pool.query("truncate action_log")).rejects.toThrow(/append-only/);
    expect((await onlyEntry(imageId, "image.publish")).label).toBe(entry.label);
  });

  it("refuses an action outside the fixed list in the database", async () => {
    await expect(
      pool.query(
        "insert into action_log (tenant_id, actor_id, action, subject_type, subject_id, label) select id, $1, 'user.login', 'user', $1, 'x' from tenants limit 1",
        [staff.userId],
      ),
    ).rejects.toThrow(/action_log_action_check/);
  });
});

describe("image actions", () => {
  it("records an upload, labelled with the filename", async () => {
    const filename = `activity-upload-${crypto.randomUUID()}.jpg`;
    const imageId = await upload(filename);
    const entry = await onlyEntry(imageId, "image.upload");
    expect(entry).toMatchObject({ subjectType: "image", imageId, clientId: null, label: filename });
  });

  it("records a draft field edit", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await updateDraftField(staff, { imageId, version, field: { name: "title", value: "Edited title" } });
    expect(await onlyEntry(imageId, "image.metadata_edit")).toMatchObject({ imageId, label: "Edited title" });
  });

  it("records a Library edit with fields and access as one metadata and one access entry", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await saveImageEdits(staff, {
      imageId,
      version,
      fields: [{ name: "description", value: "New description." }],
      keywords: { added: [], removed: [] },
      access: { visibility: "public", priceTier: "free", clients: { added: [], removed: [] } },
    });
    await onlyEntry(imageId, "image.metadata_edit");
    await onlyEntry(imageId, "image.access_change");
    expect(await entriesFor(imageId)).toHaveLength(2);
  });

  it("records only the access entry when a Library edit changes access alone", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await saveImageEdits(staff, {
      imageId,
      version,
      fields: [],
      keywords: { added: [], removed: [] },
      access: { visibility: "internal", priceTier: "paid", clients: { added: [], removed: [] } },
    });
    expect(await entriesFor(imageId)).toEqual([expect.objectContaining({ action: "image.access_change" })]);
  });

  it("records only the metadata entry when a Library edit changes fields alone", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await saveImageEdits(staff, {
      imageId,
      version,
      fields: [{ name: "title", value: "Fields only" }],
      keywords: { added: [], removed: [] },
    });
    expect(await entriesFor(imageId)).toEqual([expect.objectContaining({ action: "image.metadata_edit", label: "Fields only" })]);
  });

  it("records a metadata entry for a Library edit that only adds a keyword", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await saveImageEdits(staff, { imageId, version, fields: [], keywords: { added: ["fjord"], removed: [] } });
    expect(await entriesFor(imageId)).toEqual([expect.objectContaining({ action: "image.metadata_edit" })]);
  });

  it("records an access save", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    await saveAccess(staff, imageId, { version, visibility: "public", priceTier: "paid", clients: { added: [], removed: [] } });
    expect(await onlyEntry(imageId, "image.access_change")).toMatchObject({ label: "Harbour" });
  });

  it("records nothing for a save on a stale version", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    const stale = saveAccess(staff, imageId, { version: version + 1, visibility: "public", priceTier: "paid", clients: { added: [], removed: [] } });
    await expect(stale).rejects.toThrow(Conflict);
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("records a publish once, labelled with the title, and nothing for publishing it again", async () => {
    const imageId = await createLibraryImage(staff, { title: "Activity publish" });
    expect(await publishImage(staff, imageId)).toBe(true);
    expect(await onlyEntry(imageId, "image.publish")).toMatchObject({ subjectType: "image", subjectId: imageId, imageId, label: "Activity publish" });
    expect(await publishImage(staff, imageId)).toBe(false);
    expect(await entriesFor(imageId)).toHaveLength(1);
  });

  it("labels an untitled image with its filename", async () => {
    const imageId = await createLibraryImage(staff, { title: null });
    await publishImage(staff, imageId);
    const { filename } = await imageRow(imageId);
    expect((await onlyEntry(imageId, "image.publish")).label).toBe(filename);
  });

  it("records nothing for a publish that is refused", async () => {
    const imageId = await createLibraryImage(staff, { processingState: "generating" });
    await expect(publishImage(staff, imageId)).rejects.toThrow(Validation);
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("records an archive and a restore", async () => {
    const imageId = await createLibraryImage(staff, { status: "published", publishedAt: new Date() });
    await archiveImage(staff, imageId);
    await onlyEntry(imageId, "image.archive");
    await expect(archiveImage(staff, imageId)).rejects.toThrow(Conflict);
    await restoreImage(staff, imageId);
    await onlyEntry(imageId, "image.restore");
    await expect(restoreImage(staff, imageId)).rejects.toThrow(Conflict);
    expect(await entriesFor(imageId)).toHaveLength(2);
  });

  it("records a discard, and the entry outlives the image", async () => {
    const imageId = await createLibraryImage(staff, { title: "Activity discard" });
    await discardDraft(staff, imageId);
    expect(await imageRow(imageId)).toBeUndefined();
    expect(await onlyEntry(imageId, "image.discard")).toMatchObject({ imageId, label: "Activity discard" });
    await expect(discardDraft(staff, imageId)).rejects.toThrow(NotFound);
    expect(await entriesFor(imageId)).toHaveLength(1);
  });

  it("records one access change per draft a batch apply overwrites, and none for its published images", async () => {
    const created = await createUploadRows(db, staff, { filenames: ["activity-a.jpg", "activity-b.jpg", "activity-c.jpg"] });
    const [first, second, published] = created.images.map((image) => image.id);
    await db.update(images).set({ status: "published", publishedAt: new Date(), processingState: "ready" }).where(eq(images.id, published));
    const { version } = (await getBatchSettings(staff, created.batchId))!;
    const result = await applyBatchSettings(staff, created.batchId, {
      version,
      settings: { visibility: "public", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi: true, keywords: [] },
    });
    expect(result.applied).toBe(2);
    expect(await onlyEntry(first, "image.access_change")).toMatchObject({ label: "activity-a.jpg" });
    await onlyEntry(second, "image.access_change");
    expect(await entriesFor(published)).toEqual([]);
  });
});

describe("when record fails", () => {
  it("rolls the action back with it", async () => {
    const imageId = await createLibraryImage(staff);
    recordFailure.on = true;
    try {
      await expect(publishImage(staff, imageId)).rejects.toThrow("record failed");
    } finally {
      recordFailure.on = false;
    }
    expect((await imageRow(imageId)).status).toBe("draft");
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("deletes a built staff copy and serves nothing", async () => {
    const imageId = await upload();
    recordFailure.on = true;
    try {
      await expect(staffCopy(staff, imageId)).rejects.toThrow("record failed");
    } finally {
      recordFailure.on = false;
    }
    expect(await entriesFor(imageId, "image.download")).toEqual([]);
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("rolls back a client copy's free licence and deletes the copy", async () => {
    const imageId = await upload();
    await db
      .update(images)
      .set({ status: "published", publishedAt: new Date(), visibility: "public", visibleToAllSince: new Date(), priceTier: "free" })
      .where(eq(images.id, imageId));
    const holder = await createTestContact(await createTestClient("Activity Failed Download AS"));
    const contact: Actor = { userId: holder.userId, role: "contact", clientId: holder.clientId };
    recordFailure.on = true;
    try {
      await expect(clientCopy(contact, imageId)).rejects.toThrow("record failed");
    } finally {
      recordFailure.on = false;
    }
    const granted = await db
      .select()
      .from(licences)
      .where(and(eq(licences.clientId, holder.clientId), eq(licences.imageId, imageId)));
    expect(granted).toEqual([]);
    expect(await entriesFor(imageId, "image.download")).toEqual([]);
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });
});

describe("when storing the files fails", () => {
  it("rolls back the upload's entry with the transaction, and leaves no image row", async () => {
    const bytes = await makeJpeg();
    const { images: rows } = await createUploadRows(db, staff, { filenames: [`activity-store-${crypto.randomUUID()}.jpg`] });
    const imageId = rows[0].id;
    storeFailure.on = true;
    try {
      await expect(completeUpload(staff, imageId, chunksOf(bytes), bytes.length)).rejects.toThrow("store failed");
    } finally {
      storeFailure.on = false;
    }
    expect(await entriesFor(imageId, "image.upload")).toEqual([]);
    expect(await db.select().from(images).where(eq(images.id, imageId))).toEqual([]);
  });
});

describe("licence revokes", () => {
  async function licensedImage(holders: number) {
    const type = (await currentLicenceType(db))!;
    const imageId = await createLibraryImage(staff, { status: "published", publishedAt: new Date(), visibility: "public", priceTier: "paid", title: "Activity revoke" });
    const granted: { licenceId: string; clientId: string }[] = [];
    for (let n = 0; n < holders; n++) {
      const contact = await createTestContact(await createTestClient("Activity Licence AS"));
      const actor: Actor = { userId: contact.userId, role: "contact", clientId: contact.clientId };
      const { licence } = await grantLicence(db, actor, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: type.priceMinor, currency: type.currency });
      granted.push({ licenceId: licence.id, clientId: contact.clientId });
    }
    return { imageId, granted };
  }

  it("records one entry per revoked licence, with its client and image", async () => {
    const { imageId, granted } = await licensedImage(2);
    await revokeLicences(staff, { imageId, licenceIds: granted.map((g) => g.licenceId), reason: "Activity test" });
    for (const { licenceId, clientId } of granted) {
      expect(await onlyEntry(licenceId, "licence.revoke")).toMatchObject({ subjectType: "licence", clientId, imageId, label: "Activity revoke" });
    }
  });

  it("records nothing when the revoke is rolled back", async () => {
    const { imageId, granted } = await licensedImage(2);
    await revokeLicences(staff, { imageId, licenceIds: [granted[0].licenceId], reason: "First" });
    const both = revokeLicences(staff, { imageId, licenceIds: granted.map((g) => g.licenceId), reason: "Again" });
    await expect(both).rejects.toThrow(Conflict);
    expect(await entriesFor(granted[0].licenceId)).toHaveLength(1);
    expect(await entriesFor(granted[1].licenceId)).toEqual([]);
  });
});

describe("downloads", () => {
  it("records each staff copy", async () => {
    const imageId = await upload();
    for (let n = 0; n < 2; n++) {
      const copy = await staffCopy(staff, imageId);
      await copy.cleanup();
    }
    const found = await entriesFor(imageId, "image.download");
    expect(found).toHaveLength(2);
    expect(found.every((entry) => entry.actorId === staff.userId && entry.clientId === null && entry.imageId === imageId)).toBe(true);
  });

  it("records each client copy, with the contact's client", async () => {
    const imageId = await upload();
    await db
      .update(images)
      .set({ status: "published", publishedAt: new Date(), visibility: "public", visibleToAllSince: new Date(), priceTier: "free", title: "Activity download" })
      .where(eq(images.id, imageId));
    const holder = await createTestContact(await createTestClient("Activity Download AS"));
    const contact: Actor = { userId: holder.userId, role: "contact", clientId: holder.clientId };
    for (let n = 0; n < 2; n++) {
      const copy = await clientCopy(contact, imageId);
      await copy.cleanup();
    }
    const found = await entriesFor(imageId, "image.download");
    expect(found).toHaveLength(2);
    for (const entry of found) {
      expect(entry).toMatchObject({ actorId: holder.userId, clientId: holder.clientId, imageId, label: "Activity download" });
    }
  });

  it("records nothing when there is no copy to build", async () => {
    const imageId = await createLibraryImage(staff);
    await expect(staffCopy(staff, imageId)).rejects.toThrow(NotFound);
    expect(await entriesFor(imageId)).toEqual([]);
  });
});

describe("client, contact and user actions", () => {
  it("records a client create once, however often the form is submitted", async () => {
    const nonce = crypto.randomUUID();
    const clientId = await createClientAsStaff(db, staff, clientInput({ name: "Activity Create AS" }), nonce);
    expect(await createClientAsStaff(db, staff, clientInput({ name: "Activity Create AS" }), nonce)).toBe(clientId);
    expect(await onlyEntry(clientId, "client.create")).toMatchObject({ subjectType: "client", clientId, label: "Activity Create AS" });
  });

  it("records a client update and a status change with the name as it is then", async () => {
    const clientId = await createTestClient("Activity Before AS");
    await updateClient(db, staff, clientId, clientInput({ name: "Activity After AS" }));
    expect(await onlyEntry(clientId, "client.update")).toMatchObject({ label: "Activity After AS" });
    await setClientStatus(db, staff, clientId, "inactive");
    expect(await onlyEntry(clientId, "client.status_change")).toMatchObject({ clientId, label: "Activity After AS" });
  });

  it("records nothing for a refused client update", async () => {
    const clientId = await createTestClient("Activity Refused AS");
    await expect(updateClient(db, staff, clientId, clientInput({ name: " " }))).rejects.toThrow(Validation);
    expect(await entriesFor(clientId)).toEqual([]);
  });

  it("records a new contact and its setup link, with no link in the label", async () => {
    const clientId = await createTestClient("Activity Contact AS");
    const email = `activity-${crypto.randomUUID()}@factory.example`;
    const { contactId, link } = await createContact(db, staff, clientId, { name: "Activity Contact", email, phone: "" });
    for (const action of ["contact.create", "setup_link.create"] as const) {
      const entry = await onlyEntry(contactId, action);
      expect(entry).toMatchObject({ subjectType: "user", clientId, label: "Activity Contact" });
      expect(entry.label).not.toContain(link.url);
    }
    const duplicate = createContact(db, staff, clientId, { name: "Activity Duplicate", email, phone: "" });
    await expect(duplicate).rejects.toThrow(Validation);
    expect(await entriesFor(contactId)).toHaveLength(2);
  });

  it("records a new setup link, a contact update and a contact status change", async () => {
    const contact = await createTestContact(await createTestClient("Activity Contact Change AS"));
    const link = await newContactSetupLink(db, staff, contact.userId);
    expect((await onlyEntry(contact.userId, "setup_link.create")).label).not.toContain(link.url);
    await updateContact(db, staff, contact.userId, { name: "Activity Renamed", email: contact.email, phone: "" });
    expect(await onlyEntry(contact.userId, "contact.update")).toMatchObject({ clientId: contact.clientId, label: "Activity Renamed" });
    await setContactStatus(db, staff, contact.userId, "inactive");
    await onlyEntry(contact.userId, "contact.status_change");
  });

  it("records nothing for a contact update refused as a taken email", async () => {
    const contact = await createTestContact(await createTestClient("Activity Taken AS"));
    const other = await createTestContact(contact.clientId);
    const taken = updateContact(db, staff, contact.userId, { name: "Activity Taken", email: other.email, phone: "" });
    await expect(taken).rejects.toThrow(Validation);
    expect(await entriesFor(contact.userId)).toEqual([]);
  });

  it("records a staff status change", async () => {
    const userId = await createTestStaff("Activity Target");
    await setStaffStatus(db, staff, userId, "inactive");
    expect(await onlyEntry(userId, "user.status_change")).toMatchObject({ subjectType: "user", clientId: null, label: "Activity Target" });
  });

  it("rolls the entry back with the caller's transaction", async () => {
    const clientId = await createTestClient("Activity Rollback AS");
    const rollback = new Error("rollback");
    await expect(
      db.transaction(async (tx) => {
        await setClientStatus(tx, staff, clientId, "inactive");
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await entriesFor(clientId)).toEqual([]);
  });
});

describe("a write that changes nothing (D-129)", () => {
  it("records nothing for a client or contact status it already has, and one entry for a real change", async () => {
    const clientId = await createTestClient("Activity Same Status AS");
    const contact = await createTestContact(clientId);
    const [clientBefore, contactBefore] = [await rowVersion("clients", clientId), await rowVersion("users", contact.userId)];
    await setClientStatus(db, staff, clientId, "active");
    await setContactStatus(db, staff, contact.userId, "active");
    expect(await rowVersion("clients", clientId)).toBe(clientBefore);
    expect(await rowVersion("users", contact.userId)).toBe(contactBefore);
    expect(await entriesFor(clientId)).toEqual([]);
    expect(await entriesFor(contact.userId)).toEqual([]);
    await setClientStatus(db, staff, clientId, "inactive");
    await setContactStatus(db, staff, contact.userId, "inactive");
    await onlyEntry(clientId, "client.status_change");
    await onlyEntry(contact.userId, "contact.status_change");
  });

  it("still refuses an unknown id for a status change", async () => {
    await expect(setClientStatus(db, staff, crypto.randomUUID(), "active")).rejects.toThrow(NotFound);
    await expect(setContactStatus(db, staff, crypto.randomUUID(), "active")).rejects.toThrow(NotFound);
  });

  it("records nothing for a client re-saved with values that normalise to the stored ones", async () => {
    const clientId = await createTestClient("Activity Resave AS");
    await updateClient(db, staff, clientId, clientInput({ name: "Activity Resave AS", orgNumber: "921456786", staffNotes: "Note" }));
    await onlyEntry(clientId, "client.update");
    const before = await rowVersion("clients", clientId);
    const same = clientInput({ name: "  Activity Resave AS ", orgNumber: "921 456 786", billingEmail: " BILLING@Activity.Example ", staffNotes: " Note\n" });
    await updateClient(db, staff, clientId, same);
    expect(await rowVersion("clients", clientId)).toBe(before);
    expect(await entriesFor(clientId)).toHaveLength(1);
    await expect(updateClient(db, staff, clientId, { ...same, name: " " })).rejects.toThrow(Validation);
    await expect(updateClient(db, staff, crypto.randomUUID(), same)).rejects.toThrow(NotFound);
  });

  it("records nothing for a contact or staff user re-saved with values that normalise to the stored ones", async () => {
    const contact = await createTestContact(await createTestClient("Activity Resave Contact AS"));
    const contactBefore = await rowVersion("users", contact.userId);
    const contactSame = { name: " Factory Contact ", email: ` ${contact.email.toUpperCase()} `, phone: "  " };
    await updateContact(db, staff, contact.userId, contactSame);
    expect(await rowVersion("users", contact.userId)).toBe(contactBefore);
    expect(await entriesFor(contact.userId)).toEqual([]);
    await expect(updateContact(db, staff, contact.userId, { ...contactSame, email: "not an email" })).rejects.toThrow(Validation);
    await expect(updateContact(db, staff, crypto.randomUUID(), contactSame)).rejects.toThrow(NotFound);

    const userId = await createTestStaff("Activity Resave Staff");
    const [{ email }] = (await pool.query<{ email: string }>("select email from users where id = $1", [userId])).rows;
    const staffBefore = await rowVersion("users", userId);
    const staffSame = { name: "Activity Resave Staff ", email: email.toUpperCase(), phone: "" };
    await updateStaffUser(db, staff, userId, staffSame);
    expect(await rowVersion("users", userId)).toBe(staffBefore);
    expect(await entriesFor(userId)).toEqual([]);
    await expect(updateStaffUser(db, staff, userId, { ...staffSame, name: "" })).rejects.toThrow(Validation);
    await expect(updateStaffUser(db, staff, crypto.randomUUID(), staffSame)).rejects.toThrow(NotFound);
    await updateStaffUser(db, staff, userId, { ...staffSame, phone: "+47 22 33 44 55" });
    await onlyEntry(userId, "staff.update");
  });

  it("records nothing for a keyword the draft already has in any letter case, and returns the current version", async () => {
    const imageId = await createLibraryImage(staff, { keywords: ["harbour"] });
    const { version } = await imageRow(imageId);
    const before = await rowVersion("images", imageId);
    expect(await updateDraftField(staff, { imageId, version, field: { name: "addKeyword", keyword: "HARBOUR" } })).toEqual({ version });
    expect((await imageRow(imageId)).version).toBe(version);
    expect(await rowVersion("images", imageId)).toBe(before);
    expect(await entriesFor(imageId)).toEqual([]);
    const stale = await errorOf(updateDraftField(staff, { imageId, version: version + 1, field: { name: "addKeyword", keyword: "HARBOUR" } }));
    expect(stale).toBeInstanceOf(Conflict);
    expect((stale as Conflict).messageKey).toBe("errors.saveFailed");
    expect(await updateDraftField(staff, { imageId, version, field: { name: "addKeyword", keyword: "Fjord" } })).toEqual({ version: version + 1 });
    await onlyEntry(imageId, "image.metadata_edit");
    const [fjord] = await db
      .select({ id: imageKeywords.id })
      .from(imageKeywords)
      .where(and(eq(imageKeywords.imageId, imageId), eq(imageKeywords.keyword, "Fjord")));
    const removeField = { name: "removeKeyword", keywordId: fjord.id } as const;
    expect(await updateDraftField(staff, { imageId, version: version + 1, field: removeField })).toEqual({ version: version + 2 });
    expect(await entriesFor(imageId, "image.metadata_edit")).toHaveLength(2);
  });

  it("records nothing for removing a keyword the draft does not have", async () => {
    const imageId = await createLibraryImage(staff);
    const { version } = await imageRow(imageId);
    const before = await rowVersion("images", imageId);
    expect(await updateDraftField(staff, { imageId, version, field: { name: "removeKeyword", keywordId: crypto.randomUUID() } })).toEqual({ version });
    expect(await rowVersion("images", imageId)).toBe(before);
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("still refuses a keyword no-op on an image that is not an editable draft", async () => {
    const imageId = await createLibraryImage(staff, { status: "published", publishedAt: new Date(), keywords: ["harbour"] });
    const { version } = await imageRow(imageId);
    for (const field of [
      { name: "addKeyword", keyword: "harbour" },
      { name: "removeKeyword", keywordId: crypto.randomUUID() },
    ] as const) {
      const error = await errorOf(updateDraftField(staff, { imageId, version, field }));
      expect(error).toBeInstanceOf(Conflict);
      expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    }
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("records nothing for a Library save whose keywords change no row, and returns the current version", async () => {
    const imageId = await createLibraryImage(staff, { status: "published", publishedAt: new Date(), keywords: ["harbour"] });
    const other = await createLibraryImage(staff, { keywords: ["fjord"] });
    const [otherRow] = await keywordRows(other);
    const { version } = await imageRow(imageId);
    const before = await rowVersion("images", imageId);
    const keywordsBefore = await keywordRows(imageId);
    // A keyword the image has in another letter case, a row id that matches nothing, and another image's row.
    const noOp = { imageId, version, fields: [], keywords: { added: ["HARBOUR"], removed: [crypto.randomUUID(), otherRow.id] } };
    expect(await saveImageEdits(staff, noOp)).toEqual({ version });
    expect(await rowVersion("images", imageId)).toBe(before);
    expect(await keywordRows(imageId)).toEqual(keywordsBefore);
    expect(await keywordRows(other)).toEqual([otherRow]);
    expect(await entriesFor(imageId)).toEqual([]);
    const stale = await errorOf(saveImageEdits(staff, { ...noOp, version: version + 1 }));
    expect(stale).toBeInstanceOf(Conflict);
    expect((stale as Conflict).messageKey).toBe("errors.saveFailed");
  });

  it("refuses a Library keyword save on an image that is still processing before any keyword is written", async () => {
    const imageId = await createLibraryImage(staff, { processingState: "generating", keywords: ["harbour"] });
    const { version } = await imageRow(imageId);
    const before = await rowVersion("images", imageId);
    const keywordsBefore = await keywordRows(imageId);
    const keywords = { added: ["boat"], removed: [keywordsBefore[0].id] };
    const error = await errorOf(saveImageEdits(staff, { imageId, version, fields: [], keywords }));
    expect(error).toBeInstanceOf(Conflict);
    expect((error as Conflict).messageKey).toBe("errors.saveFailed");
    expect(await rowVersion("images", imageId)).toBe(before);
    expect(await keywordRows(imageId)).toEqual(keywordsBefore);
    expect(await entriesFor(imageId)).toEqual([]);
  });

  it("records a Library save that changes only a keyword's letter case", async () => {
    const imageId = await createLibraryImage(staff, { keywords: ["harbour"] });
    const { version } = await imageRow(imageId);
    const [harbour] = await keywordRows(imageId);
    const recase = { imageId, version, fields: [], keywords: { added: ["Harbour"], removed: [harbour.id] } };
    expect(await saveImageEdits(staff, recase)).toEqual({ version: version + 1 });
    expect((await keywordRows(imageId)).map(({ keyword, source }) => ({ keyword, source }))).toEqual([{ keyword: "Harbour", source: "staff" }]);
    await onlyEntry(imageId, "image.metadata_edit");
  });

  it("records a Library save that removes a keyword row, and only the access entry when access comes with a keyword no-op", async () => {
    const imageId = await createLibraryImage(staff, { keywords: ["harbour", "boat"] });
    const { version } = await imageRow(imageId);
    const boat = (await keywordRows(imageId)).find((row) => row.keyword === "boat")!;
    const removal = { imageId, version, fields: [], keywords: { added: ["Harbour"], removed: [boat.id] } };
    expect(await saveImageEdits(staff, removal)).toEqual({ version: version + 1 });
    await onlyEntry(imageId, "image.metadata_edit");
    const access = { visibility: "public" as const, priceTier: "free" as const, clients: { added: [], removed: [] } };
    const withAccess = { imageId, version: version + 1, fields: [], keywords: { added: ["harbour"], removed: [] }, access };
    expect(await saveImageEdits(staff, withAccess)).toEqual({ version: version + 2 });
    await onlyEntry(imageId, "image.metadata_edit");
    await onlyEntry(imageId, "image.access_change");
  });

  it("records nothing for a batch apply over drafts that already have the settings", async () => {
    const created = await createUploadRows(db, staff, { filenames: ["activity-same-a.jpg", "activity-same-b.jpg"] });
    const ids = created.images.map((image) => image.id);
    const before = await Promise.all(ids.map((id) => rowVersion("images", id)));
    const stored = (await getBatchSettings(staff, created.batchId))!;
    const result = await applyBatchSettings(staff, created.batchId, { version: stored.version, settings: stored.settings });
    expect(result).toEqual({ version: stored.version + 1, applied: 0 });
    expect(await Promise.all(ids.map((id) => rowVersion("images", id)))).toEqual(before);
    for (const id of ids) expect(await entriesFor(id)).toEqual([]);
  });

  it("applies a client list that differs in clients only", async () => {
    const [clientA, clientB] = [await createTestClient("Activity Batch A AS"), await createTestClient("Activity Batch B AS")];
    const base = { visibility: "restricted" as const, priceTier: "free" as const, aiEnabled: true, placeNamesToAi: true, keywords: [] };
    const created = await createUploadRows(db, staff, { filenames: ["activity-client-swap.jpg"], settings: { ...base, clientIds: [clientA] } });
    const [draft] = created.images.map((image) => image.id);
    const { version } = await imageRow(draft);
    const stored = (await getBatchSettings(staff, created.batchId))!;
    const result = await applyBatchSettings(staff, created.batchId, { version: stored.version, settings: { ...base, clientIds: [clientB] } });
    expect(result.applied).toBe(1);
    const clientIds = (await db.select({ clientId: imageClients.clientId }).from(imageClients).where(eq(imageClients.imageId, draft))).map((row) => row.clientId);
    expect(clientIds).toEqual([clientB]);
    expect((await imageRow(draft)).version).toBe(version + 1);
    await onlyEntry(draft, "image.access_change");
  });

  it("records nothing for a second apply of the same restricted clients and keywords", async () => {
    const [clientA, clientB] = [await createTestClient("Activity Twice A AS"), await createTestClient("Activity Twice B AS")];
    const created = await createUploadRows(db, staff, { filenames: ["activity-twice.jpg"] });
    const [draft] = created.images.map((image) => image.id);
    const next = { visibility: "restricted" as const, priceTier: "paid" as const, clientIds: [clientA, clientB], aiEnabled: true, placeNamesToAi: true, keywords: ["Fjord", "harbour"] };
    const first = await applyBatchSettings(staff, created.batchId, { version: (await getBatchSettings(staff, created.batchId))!.version, settings: next });
    expect(first.applied).toBe(1);
    const before = await rowVersion("images", draft);
    const second = await applyBatchSettings(staff, created.batchId, { version: first.version, settings: next });
    expect(second.applied).toBe(0);
    expect(await rowVersion("images", draft)).toBe(before);
    await onlyEntry(draft, "image.access_change");
  });

  it("counts a settings keyword the draft has from another source as already applied", async () => {
    const created = await createUploadRows(db, staff, { filenames: ["activity-other-source.jpg"] });
    const [draft] = created.images.map((image) => image.id);
    await db.insert(imageKeywords).values({ imageId: draft, keyword: "oslo", source: "staff" });
    const stored = (await getBatchSettings(staff, created.batchId))!;
    const next = { ...stored.settings, priceTier: "paid" as const, keywords: ["Oslo"] };
    const first = await applyBatchSettings(staff, created.batchId, { version: stored.version, settings: next });
    expect(first.applied).toBe(1);
    const second = await applyBatchSettings(staff, created.batchId, { version: first.version, settings: next });
    expect(second.applied).toBe(0);
    await onlyEntry(draft, "image.access_change");
  });

  it("records an access change only for the drafts a mixed batch apply changes", async () => {
    const created = await createUploadRows(db, staff, { filenames: ["activity-mixed-a.jpg", "activity-mixed-b.jpg", "activity-mixed-c.jpg"] });
    const [same, publicDraft, keywordDraft] = created.images.map((image) => image.id);
    await db.update(images).set({ visibility: "public", visibleToAllSince: new Date() }).where(eq(images.id, publicDraft));
    await db.insert(imageKeywords).values({ imageId: keywordDraft, keyword: "stale", source: "shared" });
    const sameBefore = await rowVersion("images", same);
    const stored = (await getBatchSettings(staff, created.batchId))!;
    const result = await applyBatchSettings(staff, created.batchId, { version: stored.version, settings: stored.settings });
    expect(result.applied).toBe(2);
    expect(await rowVersion("images", same)).toBe(sameBefore);
    expect(await entriesFor(same)).toEqual([]);
    await onlyEntry(publicDraft, "image.access_change");
    await onlyEntry(keywordDraft, "image.access_change");
    expect(await imageRow(publicDraft)).toMatchObject({ visibility: stored.settings.visibility, visibleToAllSince: null });
  });
});

describe("listActions", () => {
  it("lists the newest entries first, filtered by actor or subject", async () => {
    const actor: Extract<Actor, { role: "staff" }> = { userId: await createTestStaff("Activity Lister"), role: "staff" };
    const first = await createLibraryImage(actor);
    const second = await createLibraryImage(actor);
    await publishImage(actor, first);
    await publishImage(actor, second);
    await archiveImage(actor, first);

    const byActor = await listActions(staff, { actorId: actor.userId });
    expect(byActor.map((entry) => [entry.action, entry.subjectId])).toEqual([
      ["image.archive", first],
      ["image.publish", second],
      ["image.publish", first],
    ]);
    expect((await listActions(staff, { actorId: actor.userId, limit: 1 })).map((entry) => entry.action)).toEqual(["image.archive"]);
    expect((await listActions(staff, { subjectId: first })).map((entry) => entry.action)).toEqual(["image.archive", "image.publish"]);
  });

  it("returns the newest 50 entries when no limit is given", async () => {
    // An actor id of its own, so no entry another test file records can show up or push one out.
    const actorId = crypto.randomUUID();
    const base = Date.now();
    await db.insert(actionLog).values(
      Array.from({ length: 55 }, (_, n) => ({
        tenantId: DEFAULT_TENANT_ID,
        actorId,
        action: "image.publish" as const,
        subjectType: "image",
        subjectId: crypto.randomUUID(),
        label: `Entry ${n}`,
        createdAt: new Date(base - n * 1000),
      })),
    );
    const listed = await listActions(staff, { actorId });
    expect(listed.map((entry) => entry.label)).toEqual(Array.from({ length: 50 }, (_, n) => `Entry ${n}`));
  });

  it("refuses a limit outside 1–200 and an id that is not a UUID", async () => {
    await expect(listActions(staff, { limit: 0 })).rejects.toThrow(Validation);
    await expect(listActions(staff, { limit: 201 })).rejects.toThrow(Validation);
    await expect(listActions(staff, { actorId: "not-a-uuid" })).rejects.toThrow(Validation);
  });

  it("refuses a contact", async () => {
    expect(await errorOf(listActions(jonas))).toBeInstanceOf(Forbidden);
  });
});
