"use server";

import { z } from "zod";
import { setShowCaptions } from "@/modules/accounts";
import { requireUser } from "@/modules/auth";

// Stores the signed-in user's "Show captions" choice (UX-DR-17), for either role. Only the caller's own
// account changes. No revalidation: the switch already shows the new value, and the next page load reads it.
export async function setShowCaptionsAction(value: boolean): Promise<{ ok: boolean }> {
  const actor = await requireUser();
  const parsed = z.boolean().safeParse(value);
  if (!parsed.success) return { ok: false };
  await setShowCaptions(actor.userId, parsed.data);
  return { ok: true };
}
