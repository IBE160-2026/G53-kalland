import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { licences } from "@/db/schema";
import { record } from "@/modules/activity";
import { assertStaff, type Actor } from "@/modules/auth";
import { removeRevokedClients } from "@/modules/images";
import { Conflict, Validation } from "@/modules/shared/errors";

export type RevokeInput = { imageId: string; licenceIds: string[]; reason: string };

const REASON_MAX = 1000;
const ids = z.array(z.uuid()).min(1).max(500);

// Revokes active licences of one image (FR-25, AD-8, AD-18, AD-20). The reason is required (S11). One
// transaction: one conditional update of the listed licences of that image that are still active sets who,
// when and why, and flags a paid one for a possible credit (S13); a licence is never deleted. If any listed
// licence was already revoked or belongs to another image, nothing is written (Conflict), so a double submit
// or two staff revoking at once is safe without a lock. Then images takes those clients off the restricted
// list and bumps the image's version. Access needs no change: a revoked licence counts as none (S12), and a
// later share and download or purchase grants a new licence (S14). Each revoked licence is recorded in the
// action log in the same transaction. Returns how many were revoked.
export async function revokeLicences(actor: Actor, input: RevokeInput): Promise<{ revoked: number }> {
  assertStaff(actor);
  const reason = input.reason.trim();
  if (reason.length === 0 || reason.length > REASON_MAX) throw new Validation("errors.revokeReasonRequired");
  const parsedIds = ids.safeParse(input.licenceIds);
  if (!z.uuid().safeParse(input.imageId).success || !parsedIds.success) throw new Validation();
  const licenceIds = [...new Set(parsedIds.data)];

  return getDb().transaction(async (tx) => {
    const revoked = await tx
      .update(licences)
      .set({ revokedAt: sql`now()`, revokedBy: actor.userId, revokeReason: reason, creditFlagged: sql`${licences.priceMinor} > 0` })
      .where(and(eq(licences.imageId, input.imageId), inArray(licences.id, licenceIds), isNull(licences.revokedAt)))
      .returning({ id: licences.id, clientId: licences.clientId, imageTitle: licences.imageTitle });
    // Throwing rolls the update back.
    if (revoked.length < licenceIds.length) throw new Conflict();
    await removeRevokedClients(
      tx,
      input.imageId,
      revoked.map((row) => row.clientId),
    );
    for (const licence of revoked) {
      await record(tx, {
        actorId: actor.userId,
        action: "licence.revoke",
        subjectType: "licence",
        subjectId: licence.id,
        clientId: licence.clientId,
        imageId: input.imageId,
        label: licence.imageTitle || input.imageId,
      });
    }
    return { revoked: revoked.length };
  });
}
