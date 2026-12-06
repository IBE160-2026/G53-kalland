import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { clients, licences } from "@/db/schema";
import { assertStaff, type Actor } from "@/modules/auth";

// One active (not revoked) licence of an image, as the staff Details panel shows it.
export type ActiveImageLicenceRow = { id: string; clientName: string; priceMinor: number; currency: string; createdAt: Date };

// The image's active licences, oldest first: their number is the Library's consequence line when staff
// change its visibility or price (FR-24, UX-DR-5), and the list is what the Revoke dialog offers (FR-25).
export async function listActiveImageLicences(actor: Actor, imageId: string): Promise<ActiveImageLicenceRow[]> {
  assertStaff(actor);
  return getDb()
    .select({
      id: licences.id,
      clientName: clients.name,
      priceMinor: licences.priceMinor,
      currency: licences.currency,
      createdAt: licences.createdAt,
    })
    .from(licences)
    .innerJoin(clients, eq(clients.id, licences.clientId))
    .where(and(eq(licences.imageId, imageId), isNull(licences.revokedAt)))
    .orderBy(asc(licences.createdAt), asc(licences.id));
}
