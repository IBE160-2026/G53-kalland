import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { cartItems } from "@/db/schema";
import { getClientImage } from "@/modules/access";
import { assertContact, type Actor } from "@/modules/auth";
import { grantLicence } from "./grant";

// What changed on a cart line since the contact added it (NFR-7). The title is the one the line stored, so
// a message never shows the title of an image the client can no longer see.
export type CheckoutChange =
  { removed: true; title: string } | { priceChanged: true; title: string; oldMinor: number; newMinor: number; currency: string };

export type CheckoutResult = { ok: true; licenceIds: string[] } | { changes: CheckoutChange[] } | { empty: true };

type Line = typeof cartItems.$inferSelect;
type Update = { id: string; licenceTypeId: string; priceMinor: number; currency: string };

// Thrown inside the checkout transaction when a grant found an active licence (a race the lock does not
// cover, such as a staff grant): it rolls every grant back, and the line counts as removed.
class AlreadyHeld extends Error {
  constructor(readonly line: Line) {
    super("The client already holds a licence for a cart line.");
  }
}

function serialise(tx: Tx, clientId: string) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${clientId}::text, 0))`);
}

// Checks out the contact's cart (FR-32, AD-19, AD-20). One transaction, under the advisory lock on the
// client that free first downloads also take, so one client's grants run one at a time (S5). It re-checks
// every line through access:
// - not visible, now free, own or held (canBuy false, which also covers S7): the line is removed;
// - another licence type or price than the line stored: the price changed.
// Only when every line holds does it grant one licence per line (source "purchase") and empty those lines.
// Otherwise nothing is granted; a second transaction drops the removed lines and moves the changed ones to
// the new type and price, and the changes come back for the contact to confirm again. An empty cart (also
// the second of two parallel checkouts) records nothing.
export async function checkOutCart(actor: Actor): Promise<CheckoutResult> {
  assertContact(actor);
  const db = getDb();
  const removals: Line[] = [];
  const updates: Update[] = [];
  const changes: CheckoutChange[] = [];

  try {
    const outcome = await db.transaction(async (tx) => {
      await serialise(tx, actor.clientId);
      const lines = await tx
        .select()
        .from(cartItems)
        .where(eq(cartItems.contactId, actor.userId))
        .orderBy(asc(cartItems.createdAt), asc(cartItems.id));
      if (lines.length === 0) return { empty: true } as const;

      for (const line of lines) {
        const image = await getClientImage(actor, line.imageId, tx);
        if (!image || !image.canBuy || image.price === "free") {
          removals.push(line);
          changes.push({ removed: true, title: line.imageTitle });
          continue;
        }
        const price = image.price;
        if (price.licenceTypeId !== line.licenceTypeId || price.priceMinor !== line.priceMinor || price.currency !== line.currency) {
          updates.push({ id: line.id, licenceTypeId: price.licenceTypeId, priceMinor: price.priceMinor, currency: price.currency });
          changes.push({
            priceChanged: true,
            title: line.imageTitle,
            oldMinor: line.priceMinor,
            newMinor: price.priceMinor,
            currency: price.currency,
          });
        }
      }
      if (changes.length > 0) return null;

      const licenceIds: string[] = [];
      for (const line of lines) {
        const { licence, created } = await grantLicence(tx, actor, {
          imageId: line.imageId,
          source: "purchase",
          licenceTypeId: line.licenceTypeId,
          priceMinor: line.priceMinor,
          currency: line.currency,
        });
        if (!created) throw new AlreadyHeld(line);
        licenceIds.push(licence.id);
      }
      await tx.delete(cartItems).where(
        inArray(
          cartItems.id,
          lines.map((line) => line.id),
        ),
      );
      return { ok: true, licenceIds } as const;
    });
    if (outcome) return outcome;
  } catch (error) {
    if (!(error instanceof AlreadyHeld)) throw error;
    removals.splice(0, removals.length, error.line);
    updates.length = 0;
    changes.splice(0, changes.length, { removed: true, title: error.line.imageTitle });
  }

  await db.transaction(async (tx) => {
    await serialise(tx, actor.clientId);
    if (removals.length > 0) {
      await tx.delete(cartItems).where(
        inArray(
          cartItems.id,
          removals.map((line) => line.id),
        ),
      );
    }
    for (const update of updates) {
      await tx
        .update(cartItems)
        .set({ licenceTypeId: update.licenceTypeId, priceMinor: update.priceMinor, currency: update.currency })
        .where(eq(cartItems.id, update.id));
    }
  });
  return { changes };
}
