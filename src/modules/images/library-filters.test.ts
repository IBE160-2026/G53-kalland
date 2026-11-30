import { and, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { imageClients, images } from "@/db/schema";
import { fixtureUsers } from "@/db/seed/fixture";
import type { Actor } from "@/modules/auth";
import { createTestClient } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { libraryFilterCondition, NO_LIBRARY_FILTERS, parseLibraryQuery, type LibraryFilters } from ".";

const db = getDb();
let ida: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
});

const CLIENT = "019ab0c0-0000-7000-8000-0000000000c1";

describe("parseLibraryQuery", () => {
  it("gives no search and no filters for no params", () => {
    expect(parseLibraryQuery({})).toEqual({ q: "", filters: NO_LIBRARY_FILTERS });
  });

  it("reads the search, every filter and repeated values", () => {
    expect(
      parseLibraryQuery({
        q: "  drone city  ",
        status: ["draft", "archived"],
        processing: "failed",
        visibility: ["restricted", "public"],
        price: "paid",
        client: CLIENT,
        from: "2025-01-01",
        to: "2025-01-31",
      }),
    ).toEqual({
      q: "drone city",
      filters: {
        status: ["draft", "archived"],
        processing: ["failed"],
        visibility: ["restricted", "public"],
        price: ["paid"],
        client: CLIENT,
        from: "2025-01-01",
        to: "2025-01-31",
      },
    });
  });

  it("drops bad values and keeps the good ones, never throwing", () => {
    expect(
      parseLibraryQuery({ status: ["foo", "published", "published"], client: "abc", from: "2025-13-40", to: "2025-02-30", price: "", processing: ["READY"] }),
    ).toEqual({ q: "", filters: { ...NO_LIBRARY_FILTERS, status: ["published"] } });
    expect(parseLibraryQuery({ from: "0000-01-01", to: "31.01.2025", visibility: "secret" })).toEqual({ q: "", filters: NO_LIBRARY_FILTERS });
  });

  it("keeps the search as the terms it matches: trimmed, single-spaced, no repeats or NUL bytes, at most 10", () => {
    expect(parseLibraryQuery({ q: " Drone \u0000 drone  city\t" }).q).toBe("Drone city");
    expect(parseLibraryQuery({ q: Array.from({ length: 12 }, (_, i) => `w${i}`).join(" ") }).q).toBe(
      Array.from({ length: 10 }, (_, i) => `w${i}`).join(" "),
    );
    expect(parseLibraryQuery({ q: "y".repeat(300) }).q).toBe("y".repeat(100));
  });

  it("takes the first of a repeated single param, and a leap day only in a leap year", () => {
    expect(parseLibraryQuery({ q: ["harbour", "boat"], client: [CLIENT, "x"], from: "2024-02-29", to: "2025-02-29" })).toEqual({
      q: "harbour",
      filters: { ...NO_LIBRARY_FILTERS, client: CLIENT, from: "2024-02-29" },
    });
  });
});

describe("libraryFilterCondition", () => {
  // Filters only the given images, so other tests' rows in the shared database do not count.
  async function matching(ids: string[], filters: Partial<LibraryFilters>): Promise<string[]> {
    const rows = await db
      .select({ id: images.id })
      .from(images)
      .where(and(inArray(images.id, ids), libraryFilterCondition({ ...NO_LIBRARY_FILTERS, ...filters })));
    return rows.map((row) => row.id).sort();
  }

  const sorted = (...ids: string[]) => [...ids].sort();

  it("is no condition when no filter is set", () => {
    expect(libraryFilterCondition(NO_LIBRARY_FILTERS)).toBeUndefined();
  });

  it("ORs the values within a filter and ANDs the filters", async () => {
    const draftFree = await createLibraryImage(ida, { status: "draft", priceTier: "free" });
    const publishedPaid = await createLibraryImage(ida, { status: "published", priceTier: "paid", visibility: "public" });
    const archivedPaid = await createLibraryImage(ida, { status: "archived", priceTier: "paid", visibility: "restricted" });
    const failed = await createLibraryImage(ida, { status: "draft", processingState: "failed", visibility: "internal" });
    const ids = [draftFree, publishedPaid, archivedPaid, failed];

    expect(await matching(ids, {})).toEqual(sorted(...ids));
    expect(await matching(ids, { status: ["archived"] })).toEqual([archivedPaid]);
    expect(await matching(ids, { status: ["draft", "archived"] })).toEqual(sorted(draftFree, archivedPaid, failed));
    expect(await matching(ids, { status: ["draft", "archived"], price: ["paid"] })).toEqual([archivedPaid]);
    expect(await matching(ids, { processing: ["failed"] })).toEqual([failed]);
    expect(await matching(ids, { processing: ["ready", "failed"], visibility: ["internal"] })).toEqual(sorted(draftFree, archivedPaid, failed));
    // archivedPaid is restricted with no clients, so it counts as internal only (S4).
    expect(await matching(ids, { visibility: ["public", "restricted"] })).toEqual([publishedPaid]);
    expect(await matching(ids, { visibility: ["internal"] })).toEqual(sorted(draftFree, archivedPaid, failed));
    expect(await matching(ids, { price: ["free"] })).toEqual(sorted(draftFree, failed));
    expect(await matching(ids, { status: ["published"], visibility: ["internal"] })).toEqual([]);
  });

  it("puts a restricted image without clients under Internal only, as its tile does (S4)", async () => {
    const clientId = await createTestClient(`Filter Client ${crypto.randomUUID()}`);
    const internal = await createLibraryImage(ida, { visibility: "internal" });
    const s4 = await createLibraryImage(ida, { visibility: "restricted" });
    const listed = await createLibraryImage(ida, { visibility: "restricted" });
    const open = await createLibraryImage(ida, { visibility: "public" });
    await db.insert(imageClients).values({ imageId: listed, clientId });
    const ids = [internal, s4, listed, open];
    expect(await matching(ids, { visibility: ["internal"] })).toEqual(sorted(internal, s4));
    expect(await matching(ids, { visibility: ["restricted"] })).toEqual([listed]);
    expect(await matching(ids, { visibility: ["public"] })).toEqual([open]);
    expect(await matching(ids, { visibility: ["internal", "restricted"] })).toEqual(sorted(internal, s4, listed));
  });

  it("filters by a client on the restricted list", async () => {
    const fjord = await createTestClient(`Filter Client ${crypto.randomUUID()}`);
    const other = await createTestClient(`Filter Client ${crypto.randomUUID()}`);
    const listed = await createLibraryImage(ida, { visibility: "restricted" });
    const both = await createLibraryImage(ida, { visibility: "restricted" });
    const unlisted = await createLibraryImage(ida, { visibility: "public" });
    await db.insert(imageClients).values([
      { imageId: listed, clientId: fjord },
      { imageId: both, clientId: fjord },
      { imageId: both, clientId: other },
    ]);
    const ids = [listed, both, unlisted];
    expect(await matching(ids, { client: fjord })).toEqual(sorted(listed, both));
    expect(await matching(ids, { client: other })).toEqual([both]);
    expect(await matching(ids, { client: CLIENT })).toEqual([]);
  });

  it("filters by date taken, both ends inclusive of the whole day; no date taken never matches a date filter", async () => {
    const at = async (dateTaken: string | null) => {
      const id = await createLibraryImage(ida);
      await db.update(images).set({ dateTaken }).where(eq(images.id, id));
      return id;
    };
    const dayBefore = await at("2024-12-31 23:59:59");
    const firstDay = await at("2025-01-01 00:00:00");
    const lastDayLate = await at("2025-01-31 23:59:59.999");
    const dayAfter = await at("2025-02-01 00:00:00");
    const none = await at(null);
    const ids = [dayBefore, firstDay, lastDayLate, dayAfter, none];

    expect(await matching(ids, { from: "2025-01-01" })).toEqual(sorted(firstDay, lastDayLate, dayAfter));
    expect(await matching(ids, { to: "2025-01-31" })).toEqual(sorted(dayBefore, firstDay, lastDayLate));
    expect(await matching(ids, { from: "2025-01-01", to: "2025-01-31" })).toEqual(sorted(firstDay, lastDayLate));
    expect(await matching(ids, { from: "2025-01-31", to: "2025-01-31" })).toEqual([lastDayLate]);
    expect(await matching(ids, { from: "2025-02-02", to: "2025-01-01" })).toEqual([]);
    expect(await matching(ids, {})).toContain(none);
  });
});
