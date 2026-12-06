import { revalidatePath } from "next/cache";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { currentLicenceType, grantLicence } from "@/modules/licences";
import { createTestClient, createTestContact } from "@/test/factories";
import { createLibraryImage, imageRow } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import {
  archiveImageAction,
  discardDraftAction,
  publishImageAction,
  restoreImageAction,
  revokeLicencesAction,
  saveImageEditsAction,
  type SaveImageEditsInput,
} from "./actions";

// The request the guard sees, as in upload/actions.test.ts.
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

let ida: Actor;
let idaToken: string;

beforeAll(async () => {
  const session = await loginAs(fixtureUsers.ida);
  ida = session.actor;
  idaToken = session.token;
  request.cookies.set(SESSION_COOKIE, session.token);
});

const access: SaveImageEditsInput["access"] = { visibility: "internal", priceTier: "free", clients: { added: [], removed: [] } };
const noKeywords = { added: [], removed: [] };

describe("saveImageEditsAction", () => {
  it("saves the fields and the access in one call and returns the new version", async () => {
    const imageId = await createLibraryImage(ida, { status: "published", publishedAt: new Date() });
    const result = await saveImageEditsAction({
      imageId,
      version: 1,
      access: { ...access, visibility: "public", priceTier: "paid" },
      fields: [{ name: "title", value: "Boats at dawn" }],
      keywords: { added: ["dawn"], removed: [] },
    });
    expect(result).toEqual({ ok: true, version: 2 });
    // The "layout" scope also refreshes the image pages under /library (Story 4.3).
    expect(revalidatePath).toHaveBeenLastCalledWith("/library", "layout");
    expect(await imageRow(imageId)).toMatchObject({ title: "Boats at dawn", titleSource: "staff", visibility: "public", priceTier: "paid", version: 2 });
  });

  it("saves metadata alone without access, leaving visibility and price as they are", async () => {
    const imageId = await createLibraryImage(ida, { visibility: "public", priceTier: "paid" });
    const result = await saveImageEditsAction({ imageId, version: 1, fields: [{ name: "title", value: "Title only" }], keywords: noKeywords });
    expect(result).toEqual({ ok: true, version: 2 });
    expect(await imageRow(imageId)).toMatchObject({ title: "Title only", visibility: "public", priceTier: "paid" });
  });

  it("returns every refused value at once, and saves nothing", async () => {
    const imageId = await createLibraryImage(ida);
    const result = await saveImageEditsAction({
      imageId,
      version: 1,
      access: { ...access, visibility: "public" },
      fields: [
        { name: "altText", value: "a".repeat(251) },
        { name: "position", latitude: "91", longitude: "10" },
      ],
      keywords: noKeywords,
    });
    expect(result).toEqual({ ok: false, fieldErrors: { altText: "errors.altTextTooLong", latitude: "errors.latRange" } });
    expect(await imageRow(imageId)).toMatchObject({ visibility: "internal", version: 1 });
  });

  it("maps a stale version to the failed-save message", async () => {
    const imageId = await createLibraryImage(ida);
    await saveImageEditsAction({ imageId, version: 1, access: { ...access, visibility: "public" }, fields: [], keywords: noKeywords });
    expect(
      await saveImageEditsAction({ imageId, version: 1, access: { ...access, priceTier: "paid" }, fields: [], keywords: noKeywords }),
    ).toEqual({ ok: false, error: "errors.saveFailed" });
    expect(await imageRow(imageId)).toMatchObject({ visibility: "public", priceTier: "free", version: 2 });
  });

  it.each([
    ["a non-UUID image id", { imageId: "nope" }],
    ["an unknown visibility", { access: { ...access, visibility: "secret" } }],
    ["a version below 1", { version: 0 }],
    ["a non-UUID client id", { access: { ...access, clients: { added: ["nope"], removed: [] } } }],
    ["an unknown field", { fields: [{ name: "status", value: "archived" }] }],
    ["a non-UUID keyword id", { keywords: { added: [], removed: ["nope"] } }],
  ])("refuses %s with errors.validation", async (_name, change) => {
    const imageId = await createLibraryImage(ida);
    const input = { imageId, version: 1, access, fields: [], keywords: noKeywords, ...change };
    expect(await saveImageEditsAction(input as Parameters<typeof saveImageEditsAction>[0])).toEqual({ ok: false, error: "errors.validation" });
    expect((await imageRow(imageId)).version).toBe(1);
  });
});

describe("publishImageAction", () => {
  it("publishes a ready draft", async () => {
    const imageId = await createLibraryImage(ida);
    vi.mocked(revalidatePath).mockClear();
    expect(await publishImageAction({ imageId })).toEqual({});
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect((await imageRow(imageId)).status).toBe("published");
  });

  it("refuses an image that is still uploading with the reason", async () => {
    const imageId = await createLibraryImage(ida, { processingState: "uploading" });
    expect(await publishImageAction({ imageId })).toEqual({ error: "errors.publishNotReady" });
  });

  it("refuses a non-UUID id with errors.validation", async () => {
    expect(await publishImageAction({ imageId: "nope" })).toEqual({ error: "errors.validation" });
  });
});

describe("archiveImageAction and restoreImageAction", () => {
  it("archive a published image, then restore it to published", async () => {
    const imageId = await createLibraryImage(ida, { status: "published", publishedAt: new Date() });
    vi.mocked(revalidatePath).mockClear();
    expect(await archiveImageAction({ imageId })).toEqual({});
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect((await imageRow(imageId)).status).toBe("archived");
    vi.mocked(revalidatePath).mockClear();
    expect(await restoreImageAction({ imageId })).toEqual({});
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect((await imageRow(imageId)).status).toBe("published");
  });

  it("map a second archive and a restore of a non-archived image to errors.conflict", async () => {
    const imageId = await createLibraryImage(ida, { status: "archived" });
    expect(await archiveImageAction({ imageId })).toEqual({ error: "errors.conflict" });
    const draftId = await createLibraryImage(ida);
    expect(await restoreImageAction({ imageId: draftId })).toEqual({ error: "errors.conflict" });
  });

  it("refuse a draft that is still uploading with the reason", async () => {
    const imageId = await createLibraryImage(ida, { processingState: "uploading" });
    expect(await archiveImageAction({ imageId })).toEqual({ error: "errors.archiveNotReady" });
  });

  it("refuse a non-UUID id with errors.validation", async () => {
    expect(await archiveImageAction({ imageId: "nope" })).toEqual({ error: "errors.validation" });
    expect(await restoreImageAction({ imageId: "nope" })).toEqual({ error: "errors.validation" });
  });

  it("are refused to a contact, and write nothing", async () => {
    const imageId = await createLibraryImage(ida, { status: "published", publishedAt: new Date() });
    const archivedId = await createLibraryImage(ida, { status: "archived", publishedAt: new Date() });
    const contact = await loginAs(fixtureUsers.jonas);
    request.cookies.set(SESSION_COOKIE, contact.token);
    try {
      await expect(archiveImageAction({ imageId })).rejects.toThrow("forbidden");
      await expect(restoreImageAction({ imageId: archivedId })).rejects.toThrow("forbidden");
    } finally {
      request.cookies.set(SESSION_COOKIE, idaToken);
    }
    expect(await imageRow(imageId)).toMatchObject({ status: "published", version: 1 });
    expect(await imageRow(archivedId)).toMatchObject({ status: "archived", version: 1 });
  });
});

describe("discardDraftAction", () => {
  it("discards a ready draft and revalidates the Library", async () => {
    const imageId = await createLibraryImage(ida);
    vi.mocked(revalidatePath).mockClear();
    expect(await discardDraftAction({ imageId })).toEqual({});
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect(await imageRow(imageId)).toBeUndefined();
  });

  it("maps a published image to errors.conflict, still revalidating, and changes nothing", async () => {
    const imageId = await createLibraryImage(ida, { status: "published", publishedAt: new Date() });
    vi.mocked(revalidatePath).mockClear();
    expect(await discardDraftAction({ imageId })).toEqual({ error: "errors.conflict" });
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect(await imageRow(imageId)).toMatchObject({ status: "published", version: 1 });
  });

  it("refuses a draft that is still uploading with the reason", async () => {
    const imageId = await createLibraryImage(ida, { processingState: "uploading" });
    expect(await discardDraftAction({ imageId })).toEqual({ error: "errors.discardNotReady" });
    expect(await imageRow(imageId)).toMatchObject({ status: "draft" });
  });

  it("refuses a non-UUID id with errors.validation", async () => {
    expect(await discardDraftAction({ imageId: "nope" })).toEqual({ error: "errors.validation" });
  });

  it("is refused to a contact, and deletes nothing", async () => {
    const imageId = await createLibraryImage(ida);
    const contact = await loginAs(fixtureUsers.jonas);
    request.cookies.set(SESSION_COOKIE, contact.token);
    try {
      await expect(discardDraftAction({ imageId })).rejects.toThrow("forbidden");
    } finally {
      request.cookies.set(SESSION_COOKIE, idaToken);
    }
    expect(await imageRow(imageId)).toMatchObject({ status: "draft", version: 1 });
  });
});

describe("revokeLicencesAction", () => {
  // A public paid image with one licence held by a fresh client's contact.
  async function licensed() {
    const imageId = await createLibraryImage(ida, { status: "published", visibility: "public", priceTier: "paid", publishedAt: new Date() });
    const contact = await createTestContact(await createTestClient("Revoke Action AS"));
    const type = (await currentLicenceType(getDb()))!;
    const { licence } = await grantLicence(getDb(), { userId: contact.userId, role: "contact", clientId: contact.clientId }, {
      imageId,
      source: "purchase",
      licenceTypeId: type.id,
      priceMinor: type.priceMinor,
      currency: type.currency,
    });
    return { imageId, licenceId: licence.id };
  }

  it("revokes the licences, returns the count and refreshes the Library and the transaction log", async () => {
    const { imageId, licenceId } = await licensed();
    vi.mocked(revalidatePath).mockClear();
    expect(await revokeLicencesAction({ imageId, licenceIds: [licenceId], reason: "Withdrawn" })).toEqual({ revoked: 1 });
    expect(revalidatePath).toHaveBeenCalledWith("/library", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/licences");
    expect(await revokeLicencesAction({ imageId, licenceIds: [licenceId], reason: "Withdrawn" })).toEqual({ error: "errors.conflict" });
  });

  it("refuses a blank reason with its message (S11), and bad ids with errors.validation, writing nothing", async () => {
    const { imageId, licenceId } = await licensed();
    const version = (await imageRow(imageId)).version;
    expect(await revokeLicencesAction({ imageId, licenceIds: [licenceId], reason: "   " })).toEqual({ error: "errors.revokeReasonRequired" });
    expect(await revokeLicencesAction({ imageId, licenceIds: [], reason: "Withdrawn" })).toEqual({ error: "errors.validation" });
    expect(await revokeLicencesAction({ imageId: "nope", licenceIds: [licenceId], reason: "Withdrawn" })).toEqual({ error: "errors.validation" });
    expect(await revokeLicencesAction({ imageId, licenceIds: ["nope"], reason: "Withdrawn" })).toEqual({ error: "errors.validation" });
    expect((await imageRow(imageId)).version).toBe(version);
  });

  it("is refused to a contact", async () => {
    const { imageId, licenceId } = await licensed();
    const contact = await loginAs(fixtureUsers.jonas);
    request.cookies.set(SESSION_COOKIE, contact.token);
    try {
      await expect(revokeLicencesAction({ imageId, licenceIds: [licenceId], reason: "Withdrawn" })).rejects.toThrow("forbidden");
    } finally {
      request.cookies.set(SESSION_COOKIE, idaToken);
    }
    expect(await revokeLicencesAction({ imageId, licenceIds: [licenceId], reason: "Withdrawn" })).toEqual({ revoked: 1 });
  });
});
