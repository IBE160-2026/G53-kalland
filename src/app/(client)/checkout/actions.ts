"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContact } from "@/modules/auth";
import { checkOutCart, formatAmount } from "@/modules/licences";
import { toFormState, type FormState } from "@/modules/shared/errors";

// One NFR-7 message for the checkout form: the message key and its values.
export type CheckoutMessage =
  | { key: "checkout.removed"; values: { title: string } }
  | { key: "checkout.priceChanged"; values: { title: string; oldPrice: string; newPrice: string } };

// What the checkout form shows after a submit that recorded nothing (NFR-7).
export type CheckoutState = FormState & { messages?: CheckoutMessage[] };

// "Check out" (FR-32). The client, contact and cart come from the session (AD-5); the form carries only the
// accepted terms. On success it goes to the confirmation of every licence; if anything in the cart changed,
// nothing is recorded, the cart has been updated, and the messages come back for the contact to confirm.
export async function checkOutAction(_previous: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const actor = await requireContact();
  if (formData.get("terms") !== "accepted") return { error: "checkout.termsRequired" };

  let result;
  try {
    result = await checkOutCart(actor);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/", "layout");
  // An empty cart records nothing; the reloaded page shows the empty state.
  if ("empty" in result) return {};
  if ("ok" in result) {
    const query = new URLSearchParams(result.licenceIds.map((id) => ["licence", id]));
    redirect(`/checkout/confirmation?${query}`);
  }
  return {
    messages: result.changes.map((change) =>
      "removed" in change
        ? { key: "checkout.removed", values: { title: change.title } }
        : {
            key: "checkout.priceChanged",
            values: { title: change.title, oldPrice: formatAmount(change.oldMinor), newPrice: formatAmount(change.newMinor) },
          },
    ),
  };
}
