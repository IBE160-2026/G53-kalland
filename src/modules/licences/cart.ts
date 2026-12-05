import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { cartItems, licenceTypes } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { getClientImage } from "@/modules/access";
import { assertContact, type Actor } from "@/modules/auth";
import { Conflict, NotFound } from "@/modules/shared/errors";
import { formatPrice } from "./money";

// One cart line as the contact saw it when adding the image (FR-31).
export type CartLine = {
  id: string;
  imageId: string;
  title: string;
  licenceTypeId: string;
  licenceTypeName: string;
  priceMinor: number;
  currency: string;
};

// Adds a buyable image to the contact's own cart (FR-31). The contact comes from the Actor (AD-5). An image
// the client may not see is Not found; a free, own or held image is refused (S7). A second add of the same
// image keeps the one line it has.
export async function addToCart(actor: Actor, imageId: string): Promise<void> {
  assertContact(actor);
  const image = await getClientImage(actor, imageId);
  if (!image) throw new NotFound();
  if (!image.canBuy || image.price === "free") throw new Conflict("cart.notBuyable");
  await getDb()
    .insert(cartItems)
    .values({
      tenantId: DEFAULT_TENANT_ID,
      contactId: actor.userId,
      imageId: image.id,
      imageTitle: image.title,
      licenceTypeId: image.price.licenceTypeId,
      priceMinor: image.price.priceMinor,
      currency: image.price.currency,
    })
    .onConflictDoNothing({ target: [cartItems.contactId, cartItems.imageId] });
}

// Removes the image's line from the contact's own cart; nothing happens when there is none.
export async function removeFromCart(actor: Actor, imageId: string): Promise<void> {
  assertContact(actor);
  if (!z.uuid().safeParse(imageId).success) return;
  await getDb()
    .delete(cartItems)
    .where(and(eq(cartItems.contactId, actor.userId), eq(cartItems.imageId, imageId)));
}

// The contact's own cart lines, oldest first, with the name of each line's licence type.
export async function listCart(actor: Actor): Promise<CartLine[]> {
  assertContact(actor);
  return getDb()
    .select({
      id: cartItems.id,
      imageId: cartItems.imageId,
      title: cartItems.imageTitle,
      licenceTypeId: cartItems.licenceTypeId,
      licenceTypeName: licenceTypes.name,
      priceMinor: cartItems.priceMinor,
      currency: cartItems.currency,
    })
    .from(cartItems)
    .innerJoin(licenceTypes, eq(licenceTypes.id, cartItems.licenceTypeId))
    .where(eq(cartItems.contactId, actor.userId))
    .orderBy(asc(cartItems.createdAt), asc(cartItems.id));
}

// How many lines the contact's cart has, for the top bar's badge.
export async function cartCount(actor: Actor): Promise<number> {
  assertContact(actor);
  const [row] = await getDb().select({ n: count() }).from(cartItems).where(eq(cartItems.contactId, actor.userId));
  return row?.n ?? 0;
}

// The lines' total ex VAT, "270 USD"; one amount per currency, joined, should the lines ever mix currencies.
export function cartTotal(lines: Pick<CartLine, "priceMinor" | "currency">[]): string {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(line.currency, (totals.get(line.currency) ?? 0) + line.priceMinor);
  return [...totals].map(([currency, minor]) => formatPrice(minor, currency)).join(" + ");
}
