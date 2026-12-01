import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { exiftool } from "exiftool-vendored";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db/client";
import { fileVersions, imageClients, imageKeywords, images, licences } from "@/db/schema";
import { fixtureUsers, type FixtureUser } from "@/db/seed/fixture";
import { PLACEHOLDER_OUTPUT } from "@/modules/ai/providers/mock";
import { clientCopy as downloadClientCopy } from "@/modules/downloads";
import { createUploadRows } from "@/modules/images";
import { currentLicenceText, currentLicenceType, grantLicence } from "@/modules/licences";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { listFiles, makeJpeg, useTempFileStore, withTags } from "@/test/images";
import { loginAs } from "@/test/login-as";
import { POST as postClientCopy } from "./[id]/client-copy/route";
import { PUT } from "./[id]/file/route";
import { GET as getPreview } from "./[id]/preview/route";
import { GET as getStaffCopy } from "./[id]/staff-copy/route";
import { GET as getThumbnail } from "./[id]/thumbnail/route";

// The request a guard sees, as in guards.test.ts: a cookie jar; forbidden() and redirect() throw.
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

// Plants a leak in a client copy on demand (fail closed), without touching the real check otherwise.
const plant = vi.hoisted(() => ({ leak: false }));
vi.mock("@/modules/media/location-check", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/modules/media/location-check")>();
  return {
    ...original,
    findClientCopyLeaks: async (file: string) => (plant.leak ? ["EXIF:GPS:GPSLatitude"] : original.findClientCopyLeaks(file)),
  };
});

// Makes the free licence grant fail on demand, after the copy was built (Story 5.3).
const failGrant = vi.hoisted(() => ({ on: false }));
vi.mock("@/modules/licences", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/modules/licences")>();
  return {
    ...original,
    grantFreeLicence: (...args: Parameters<typeof original.grantFreeLicence>) =>
      failGrant.on ? Promise.reject(new Error("Planted grant failure")) : original.grantFreeLicence(...args),
  };
});

const APP_ORIGIN = "http://localhost:3000";
let storeDir: string;
let savedOrigin: string | undefined;

beforeAll(async () => {
  storeDir = await useTempFileStore();
  savedOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = APP_ORIGIN;
});
beforeEach(() => request.cookies.clear());
afterAll(async () => {
  process.env.APP_ORIGIN = savedOrigin;
  await exiftool.end();
  await rm(storeDir, { recursive: true, force: true });
});

async function as(user: FixtureUser) {
  const { actor, token } = await loginAs(user);
  request.cookies.set(SESSION_COOKIE, token);
  return actor;
}

async function newRow(filename = "harbour.jpg"): Promise<string> {
  const { actor } = await loginAs(fixtureUsers.ida);
  const { images } = await createUploadRows(getDb(), actor, { filenames: [filename] });
  return images[0].id;
}

function put(
  imageId: string,
  body: BodyInit,
  origin: string | null = APP_ORIGIN,
  extraHeaders: Record<string, string> = {},
): [Request, { params: Promise<{ id: string }> }] {
  const headers = new Headers({ "content-type": "application/octet-stream", ...extraHeaders });
  if (origin) headers.set("origin", origin);
  return [
    new Request(`${APP_ORIGIN}/api/images/${imageId}/file`, { method: "PUT", body, headers }),
    { params: Promise.resolve({ id: imageId }) },
  ];
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("PUT /api/images/[id]/file", () => {
  it("is forbidden to a contact", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.jonas);
    await expect(PUT(...put(imageId, new Uint8Array(await makeJpeg())))).rejects.toThrow("forbidden");
  });

  it("answers 403 to a foreign Origin, and to a missing one, without changing anything", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    for (const origin of ["http://evil.example", null]) {
      const response = await PUT(...put(imageId, new Uint8Array(await makeJpeg()), origin));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "errors.forbidden" });
    }
    // The row is still waiting for its file.
    expect((await PUT(...put(imageId, new Uint8Array(await makeJpeg())))).status).toBe(200);
  });

  it("stores the file, generates its metadata and answers ready with the AI title and thumbnail URL", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    const response = await PUT(...put(imageId, new Uint8Array(await makeJpeg())));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      status: "ready",
      title: PLACEHOLDER_OUTPUT.title,
      thumbnailUrl: `/api/images/${imageId}/thumbnail`,
      failureReason: null,
    });
  });

  it("answers failed with 200 and the failure reason when generation fails, since the file was stored", async () => {
    const imageId = await newRow("fail-boat.jpg");
    await as(fixtureUsers.ida);
    const response = await PUT(...put(imageId, new Uint8Array(await makeJpeg())));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "failed",
      title: null,
      thumbnailUrl: `/api/images/${imageId}/thumbnail`,
      failureReason: "unavailable",
    });
  });

  it("answers a duplicate with 409 and the stored image it matches", async () => {
    const bytes = new Uint8Array(await makeJpeg());
    const firstId = await newRow();
    await as(fixtureUsers.ida);
    expect((await PUT(...put(firstId, bytes))).status).toBe(200);
    const secondId = await newRow();
    await as(fixtureUsers.ida);
    const response = await PUT(...put(secondId, bytes));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      status: "rejected",
      reason: "duplicate",
      existing: { id: firstId, title: PLACEHOLDER_OUTPUT.title, alt: PLACEHOLDER_OUTPUT.altText, status: "draft", visibility: "internal", priceTier: "free" },
    });
  });

  it("answers a rejected file with its reason", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    const response = await PUT(...put(imageId, "notes.txt saved as x.jpg"));
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({ status: "rejected", reason: "notImage", existing: null });
  });

  it("answers 409 to a second upload for an image that is already ready", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    expect((await PUT(...put(imageId, new Uint8Array(await makeJpeg())))).status).toBe(200);
    const response = await PUT(...put(imageId, new Uint8Array(await makeJpeg())));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "errors.conflict" });
  });

  it("answers 413 tooLarge to a Content-Length over 50 MB", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    const bytes = new Uint8Array(await makeJpeg());
    const [req, ctx] = put(imageId, bytes, APP_ORIGIN, { "content-length": String(51 * 1024 * 1024) });
    expect(req.headers.get("content-length")).toBe(String(51 * 1024 * 1024));
    const response = await PUT(req, ctx);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ status: "rejected", reason: "tooLarge", existing: null });
  });

  it("answers 404 for an id that is not a UUID", async () => {
    await as(fixtureUsers.ida);
    const response = await PUT(...put("not-a-uuid", new Uint8Array(await makeJpeg())));
    expect(response.status).toBe(404);
  });
});

type FileRoute = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

const FILE_ROUTES: [string, FileRoute][] = [
  ["thumbnail", getThumbnail as FileRoute],
  ["preview", getPreview as FileRoute],
];

function get(route: FileRoute, imageId: string, kind: string) {
  return route(new Request(`${APP_ORIGIN}/api/images/${imageId}/${kind}`), context(imageId));
}

// An uploaded image (a real file) in the given access state, restricted to the clients of `listedFor`.
async function uploadedImage(
  state: Partial<typeof images.$inferInsert> = {},
  listedFor: FixtureUser[] = [],
  bytes?: Buffer,
  filename?: string,
): Promise<string> {
  const imageId = await newRow(filename);
  await as(fixtureUsers.ida);
  await PUT(...put(imageId, new Uint8Array(bytes ?? (await makeJpeg()))));
  if (Object.keys(state).length > 0) await getDb().update(images).set(state).where(eq(images.id, imageId));
  for (const contact of listedFor) {
    const { actor } = await loginAs(contact);
    await getDb().insert(imageClients).values({ imageId, clientId: actor.clientId! });
  }
  return imageId;
}

describe.each(FILE_ROUTES)("GET /api/images/[id]/%s", (kind, route) => {
  it("streams the WebP to staff, privately and never cached", async () => {
    const imageId = await uploadedImage();
    await as(fixtureUsers.per);
    const response = await get(route, imageId, kind);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).subarray(8, 12).toString()).toBe("WEBP");
  });

  it("answers staff 404 for an image without a file and for an id that is not a UUID", async () => {
    const imageId = await newRow();
    await as(fixtureUsers.ida);
    expect((await get(route, imageId, kind)).status).toBe(404);
    expect((await get(route, "not-a-uuid", kind)).status).toBe(404);
  });

  it("streams the WebP to a contact whose client may see the image, privately and never cached", async () => {
    const imageId = await uploadedImage({ status: "published", visibility: "restricted", publishedAt: new Date() }, [fixtureUsers.jonas]);
    await as(fixtureUsers.jonas);
    const response = await get(route, imageId, kind);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).subarray(8, 12).toString()).toBe("WEBP");
  });

  it("answers a contact 404, never 403, for an image their client may not see", async () => {
    const restricted = await uploadedImage({ status: "published", visibility: "restricted", publishedAt: new Date() }, [fixtureUsers.emil]);
    const draft = await uploadedImage({ status: "draft", visibility: "public" });
    // Visible (published, public) but without a file.
    const noFile = await newRow();
    await getDb().update(images).set({ status: "published", visibility: "public", publishedAt: new Date() }).where(eq(images.id, noFile));
    await as(fixtureUsers.jonas);
    for (const imageId of [restricted, draft, noFile, crypto.randomUUID(), "not-a-uuid"]) {
      const response = await get(route, imageId, kind);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({ error: "errors.notFound" });
    }
  });

  it("sends a request without a session to Login", async () => {
    const imageId = await uploadedImage({ status: "published", visibility: "public", publishedAt: new Date() });
    request.cookies.clear();
    await expect(get(route, imageId, kind)).rejects.toThrow(/^redirect:\/login/);
  });
});

describe("GET /api/images/[id]/staff-copy", () => {
  function staffCopy(imageId: string) {
    return getStaffCopy(new Request(`${APP_ORIGIN}/api/images/${imageId}/staff-copy`), context(imageId));
  }

  async function tmpFiles(): Promise<string[]> {
    return (await listFiles(storeDir)).filter((file) => file.startsWith("tmp/"));
  }

  async function originalPath(imageId: string): Promise<string> {
    const [version] = await getDb().select({ id: fileVersions.id }).from(fileVersions).where(eq(fileVersions.imageId, imageId));
    return path.join(storeDir, "originals", version.id);
  }

  it("streams the file with the row's current metadata as an attachment under its original name, then deletes the copy", async () => {
    const imageId = await newRow("Brygge på kaia.jpg");
    await as(fixtureUsers.ida);
    await PUT(...put(imageId, new Uint8Array(await makeJpeg())));
    const title = `Corrected ${crypto.randomUUID()}`;
    await getDb().update(images).set({ title, placeName: "Bodø", latitude: 67.28, longitude: 14.4 }).where(eq(images.id, imageId));
    await getDb().insert(imageKeywords).values({ imageId, keyword: "quay", source: "staff" });

    await as(fixtureUsers.per);
    const response = await staffCopy(imageId);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="Brygge p_ kaia.jpg"; filename*=UTF-8''Brygge%20p%C3%A5%20kaia.jpg`,
    );
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(Number(response.headers.get("content-length"))).toBe(bytes.length);

    const file = path.join(storeDir, `${crypto.randomUUID()}.jpg`);
    await writeFile(file, bytes);
    const tags = await exiftool.readRaw(file, { readArgs: ["-XMP-dc:Title", "-IPTC:ObjectName", "-XMP-dc:Subject", "-XMP-iptcCore:Location"] });
    await rm(file);
    expect(tags).toMatchObject({ Title: title, ObjectName: title, Location: "Bodø" });
    // The mock AI's keywords plus the one staff added.
    expect(tags.Subject).toContain("quay");
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("deletes the copy when the download is cancelled", async () => {
    const imageId = await uploadedImage();
    await as(fixtureUsers.ida);
    const response = await staffCopy(imageId);
    expect(response.status).toBe(200);
    await response.body?.cancel();
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("answers 404 for an unknown or malformed id and for an image without a file", async () => {
    const noFile = await newRow();
    await as(fixtureUsers.ida);
    for (const imageId of [noFile, crypto.randomUUID(), "not-a-uuid"]) {
      const response = await staffCopy(imageId);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({ error: "errors.notFound" });
    }
  });

  it("is forbidden to a contact, also for an image their client may see", async () => {
    const imageId = await uploadedImage({ status: "published", visibility: "public", publishedAt: new Date() });
    await as(fixtureUsers.jonas);
    await expect(staffCopy(imageId)).rejects.toThrow("forbidden");
  });

  it("sends a request without a session to Login", async () => {
    const imageId = await uploadedImage();
    request.cookies.clear();
    await expect(staffCopy(imageId)).rejects.toThrow(/^redirect:\/login/);
  });

  it("answers 500 with the generic message and leaves no temp file when the copy cannot be written", async () => {
    const imageId = await uploadedImage();
    await writeFile(await originalPath(imageId), "not an image any more");
    await as(fixtureUsers.ida);
    const response = await staffCopy(imageId);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "errors.unexpected" });
    expect(await tmpFiles()).toEqual([]);
  });
});

describe("POST /api/images/[id]/client-copy", () => {
  const PUBLISHED = { status: "published", publishedAt: new Date() } as const;
  // Own through the restricted list (A4): published, free, restricted to Fjordkaffe.
  const OWN_LISTED = { ...PUBLISHED, visibility: "restricted", priceTier: "free" } as const;

  function clientCopy(imageId: string, origin: string | null = APP_ORIGIN) {
    const headers = new Headers();
    if (origin) headers.set("origin", origin);
    return postClientCopy(new Request(`${APP_ORIGIN}/api/images/${imageId}/client-copy`, { method: "POST", headers }), context(imageId));
  }

  async function tmpFiles(): Promise<string[]> {
    return (await listFiles(storeDir)).filter((file) => file.startsWith("tmp/"));
  }

  async function originalPath(imageId: string): Promise<string> {
    const [version] = await getDb().select({ id: fileVersions.id }).from(fileVersions).where(eq(fileVersions.imageId, imageId));
    return path.join(storeDir, "originals", version.id);
  }

  async function licenceRows(imageId: string) {
    return getDb().select().from(licences).where(eq(licences.imageId, imageId));
  }

  async function savedCopy(response: Response): Promise<string> {
    const file = path.join(storeDir, `${crypto.randomUUID()}.jpg`);
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
    return file;
  }

  it("streams an own image's client copy with the row's agency fields and no location, under its original name, then deletes it", async () => {
    const located = await withTags(await makeJpeg(), "jpg", { GPSLatitude: 69.65, GPSLatitudeRef: "N", "XMP-photoshop:City": "Tromsø" });
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas], located, "Brygge på kaia.jpg");
    const title = `Corrected ${crypto.randomUUID()}`;
    await getDb().update(images).set({ title, placeName: "Bodø", latitude: 67.28, longitude: 14.4 }).where(eq(images.id, imageId));

    await as(fixtureUsers.kari);
    const response = await clientCopy(imageId);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="Brygge p_ kaia.jpg"; filename*=UTF-8''Brygge%20p%C3%A5%20kaia.jpg`,
    );
    const length = Number(response.headers.get("content-length"));
    const file = await savedCopy(response);
    const tags = await exiftool.readRaw(file, { readArgs: ["-a", "-G1"] });
    await rm(file);
    expect(tags).toMatchObject({ "XMP-dc:Title": title, "IPTC:ObjectName": title });
    expect(Object.keys(tags).join(" ")).not.toMatch(/GPS|City|Location/);
    expect(JSON.stringify(tags)).not.toContain("Bodø");
    expect(length).toBeGreaterThan(0);
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("deletes the copy when the download is cancelled", async () => {
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
    await as(fixtureUsers.jonas);
    const response = await clientCopy(imageId);
    expect(response.status).toBe(200);
    await response.body?.cancel();
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("serves a licensed image (A3) to the client that holds the licence", async () => {
    const imageId = await uploadedImage({ ...PUBLISHED, visibility: "public", priceTier: "paid" });
    const jonas = await as(fixtureUsers.jonas);
    await getDb().transaction(async (tx) => {
      const type = (await currentLicenceType(tx))!;
      await grantLicence(tx, jonas, { imageId, source: "purchase", licenceTypeId: type.id, priceMinor: type.priceMinor, currency: type.currency });
    });
    const response = await clientCopy(imageId);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    // A purchased image records nothing more.
    expect(await licenceRows(imageId)).toMatchObject([{ source: "purchase" }]);
    // Nordlys sees the public paid image but holds no licence.
    await as(fixtureUsers.emil);
    expect((await clientCopy(imageId)).status).toBe(404);
    await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
  });

  it("answers 404, never 403, for a visible image it may not download, an invisible one and an unknown or malformed id", async () => {
    const paidPublic = await uploadedImage({ ...PUBLISHED, visibility: "public", priceTier: "paid" });
    const paidListed = await uploadedImage({ ...PUBLISHED, visibility: "restricted", priceTier: "paid" }, [fixtureUsers.jonas]);
    const otherClient = await uploadedImage(OWN_LISTED, [fixtureUsers.emil]);
    const internal = await uploadedImage({ ...PUBLISHED, visibility: "internal", priceTier: "free" });
    const draft = await uploadedImage({ status: "draft", visibility: "public" });
    await as(fixtureUsers.jonas);
    for (const imageId of [paidPublic, paidListed, otherClient, internal, draft, crypto.randomUUID(), "not-a-uuid"]) {
      const response = await clientCopy(imageId);
      expect(response.status, imageId).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({ error: "errors.notFound" });
    }
    expect(await tmpFiles()).toEqual([]);
  });

  it("answers 403 to a foreign Origin, and to a missing one, without building a copy", async () => {
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
    await as(fixtureUsers.jonas);
    for (const origin of ["https://evil.example", null]) {
      const response = await clientCopy(imageId, origin);
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "errors.forbidden" });
    }
    expect(await tmpFiles()).toEqual([]);
  });

  it("is forbidden to staff, and sends a request without a session to Login", async () => {
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
    await as(fixtureUsers.ida);
    await expect(clientCopy(imageId)).rejects.toThrow("forbidden");
    request.cookies.clear();
    await expect(clientCopy(imageId)).rejects.toThrow(/^redirect:\/login/);
  });

  describe("a free image's first download (Story 5.3)", () => {
    const FREE_PUBLIC = { ...PUBLISHED, visibility: "public", priceTier: "free" } as const;

    it("records one free licence for a public free image (A1), then serves repeat downloads without another", async () => {
      const imageId = await uploadedImage(FREE_PUBLIC);
      const title = `Free ${crypto.randomUUID()}`;
      await getDb().update(images).set({ title }).where(eq(images.id, imageId));
      const jonas = await as(fixtureUsers.jonas);
      const response = await clientCopy(imageId);
      expect(response.status).toBe(200);
      await response.arrayBuffer();
      const type = (await currentLicenceType(getDb()))!;
      const text = (await currentLicenceText(getDb(), type.id))!;
      expect(await licenceRows(imageId)).toMatchObject([
        {
          clientId: jonas.clientId,
          contactId: jonas.userId,
          imageTitle: title,
          source: "free_download",
          priceMinor: 0,
          currency: type.currency,
          licenceTypeId: type.id,
          licenceTextId: text.id,
          revokedAt: null,
        },
      ]);
      for (let i = 0; i < 2; i += 1) {
        const again = await clientCopy(imageId);
        expect(again.status).toBe(200);
        await again.arrayBuffer();
      }
      expect(await licenceRows(imageId)).toHaveLength(1);
      await vi.waitFor(async () => expect(await tmpFiles()).toEqual([]));
    });

    it("records a free licence for an own image made for the client (A4)", async () => {
      const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
      await as(fixtureUsers.jonas);
      const response = await clientCopy(imageId);
      expect(response.status).toBe(200);
      await response.arrayBuffer();
      expect(await licenceRows(imageId)).toMatchObject([{ source: "free_download", priceMinor: 0 }]);
    });

    it("records exactly one active licence when two contacts of one client download at the same moment (S5)", async () => {
      const imageId = await uploadedImage(FREE_PUBLIC);
      const { actor: jonas } = await loginAs(fixtureUsers.jonas);
      const { actor: kari } = await loginAs(fixtureUsers.kari);
      expect(kari.clientId).toBe(jonas.clientId);
      // At the downloads module, with one actor each: the route test's cookie jar holds one session at a time.
      const copies = await Promise.all([downloadClientCopy(jonas, imageId), downloadClientCopy(kari, imageId)]);
      for (const copy of copies) copy.stream.destroy();
      await Promise.all(copies.map((copy) => copy.cleanup()));
      expect(await licenceRows(imageId)).toHaveLength(1);
    });

    it("keeps a downloaded free image own after staff unlist the client or make it paid (S15)", async () => {
      const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
      await as(fixtureUsers.jonas);
      await (await clientCopy(imageId)).arrayBuffer();
      await getDb().delete(imageClients).where(eq(imageClients.imageId, imageId));
      await getDb().update(images).set({ priceTier: "paid" }).where(eq(images.id, imageId));
      const response = await clientCopy(imageId);
      expect(response.status).toBe(200);
      await response.arrayBuffer();
      expect(await licenceRows(imageId)).toHaveLength(1);
    });

    it("records no licence and serves nothing when the copy fails its check, before any grant", async () => {
      const imageId = await uploadedImage(FREE_PUBLIC);
      await as(fixtureUsers.jonas);
      plant.leak = true;
      try {
        const response = await clientCopy(imageId);
        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: "errors.unexpected" });
      } finally {
        plant.leak = false;
      }
      expect(await licenceRows(imageId)).toEqual([]);
      expect(await tmpFiles()).toEqual([]);
    });

    it("deletes the built copy and serves nothing when the grant fails after the build", async () => {
      const imageId = await uploadedImage(FREE_PUBLIC);
      await as(fixtureUsers.jonas);
      failGrant.on = true;
      try {
        const response = await clientCopy(imageId);
        expect(response.status).toBe(500);
        expect(response.headers.get("content-disposition")).toBeNull();
        expect(await response.json()).toEqual({ error: "errors.unexpected" });
      } finally {
        failGrant.on = false;
      }
      expect(await licenceRows(imageId)).toEqual([]);
      expect(await tmpFiles()).toEqual([]);
    });

    it("records no licence for a paid image it may not download (A2, A5)", async () => {
      const paidPublic = await uploadedImage({ ...PUBLISHED, visibility: "public", priceTier: "paid" });
      await as(fixtureUsers.jonas);
      expect((await clientCopy(paidPublic)).status).toBe(404);
      expect(await licenceRows(paidPublic)).toEqual([]);
    });
  });

  it("answers 500 with the generic message, streams nothing and leaves no temp file when the check finds a leak", async () => {
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
    await as(fixtureUsers.jonas);
    plant.leak = true;
    try {
      const response = await clientCopy(imageId);
      expect(response.status).toBe(500);
      expect(response.headers.get("content-disposition")).toBeNull();
      expect(await response.json()).toEqual({ error: "errors.unexpected" });
    } finally {
      plant.leak = false;
    }
    expect(await tmpFiles()).toEqual([]);
  });

  it("answers 500 with the generic message and leaves no temp file when the copy cannot be built", async () => {
    const imageId = await uploadedImage(OWN_LISTED, [fixtureUsers.jonas]);
    await writeFile(await originalPath(imageId), "not an image any more");
    await as(fixtureUsers.jonas);
    const response = await clientCopy(imageId);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "errors.unexpected" });
    expect(await tmpFiles()).toEqual([]);
  });
});
