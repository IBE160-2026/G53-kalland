"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContact } from "@/modules/auth";
import { addToCart, removeFromCart } from "@/modules/licences";
import { toFormState, type FormState } from "@/modules/shared/errors";

const imageId = z.uuid();

// "Add to cart" on a buyable image (FR-31). The contact comes from the session (AD-5); the module refuses
// an image the client may not buy (S7). The whole client layout reloads its data, so the top bar's badge,
// the tile and the panel show the new line without a full reload.
export async function addToCartAction(id: string): Promise<FormState> {
  const actor = await requireContact();
  const parsed = imageId.safeParse(id);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await addToCart(actor, parsed.data);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/", "layout");
  return {};
}

// "Remove" on a cart line. Removing a line that is not there changes nothing.
export async function removeFromCartAction(id: string): Promise<FormState> {
  const actor = await requireContact();
  const parsed = imageId.safeParse(id);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await removeFromCart(actor, parsed.data);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/", "layout");
  return {};
}
