import { and, count, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { licences } from "@/db/schema";
import { assertStaff, type Actor } from "@/modules/auth";

// How many active (not revoked) licences an image has, for the Library's consequence line when staff
// change its visibility or price (FR-24, UX-DR-5). Such changes never touch the licences.
export async function activeLicenceCount(actor: Actor, imageId: string): Promise<number> {
  assertStaff(actor);
  const [row] = await getDb()
    .select({ n: count() })
    .from(licences)
    .where(and(eq(licences.imageId, imageId), isNull(licences.revokedAt)));
  return row?.n ?? 0;
}
