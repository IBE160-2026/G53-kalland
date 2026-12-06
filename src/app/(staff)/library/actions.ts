"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/modules/auth";
import { archiveImage, discardDraft, DraftFieldInvalid, publishImage, restoreImage, saveImageEdits, type DraftFieldErrors } from "@/modules/images";
import { revokeLicences } from "@/modules/licences";
import { Conflict, toFormState, type FormState } from "@/modules/shared/errors";

const imageInput = z.object({ imageId: z.uuid() });

const clientIds = z.array(z.uuid()).max(500);

// Abuse guard only: no field the panel offers is near this long.
const text = z.string().max(10_000);

const saveImageEditsInput = z.object({
  imageId: z.uuid(),
  version: z.number().int().min(1),
  access: z.object({
    visibility: z.enum(["internal", "restricted", "public"]),
    priceTier: z.enum(["free", "paid"]),
    clients: z.object({ added: clientIds, removed: clientIds }),
  }).optional(),
  fields: z
    .array(
      z.discriminatedUnion("name", [
        z.object({ name: z.enum(["title", "description", "altText", "placeName", "dateTaken"]), value: text }),
        z.object({ name: z.literal("position"), latitude: text, longitude: text }),
      ]),
    )
    .max(6),
  keywords: z.object({ added: z.array(text).max(500), removed: z.array(z.uuid()).max(500) }),
});

// The reason's own rule (required, at most 1000 characters) is the module's, so a blank one gets its message.
const revokeLicencesInput = z.object({ imageId: z.uuid(), licenceIds: z.array(z.uuid()).min(1).max(500), reason: text });

export type SaveImageEditsInput = z.input<typeof saveImageEditsInput>;

// The new version after a save; or the message key per refused input (`fieldErrors`), or one for the
// whole save (`error`, e.g. "Your change was not saved. Try again.").
export type SaveImageEditsResult = { ok: true; version: number } | { ok: false; error?: string; fieldErrors?: DraftFieldErrors };

// "Publish this image" (FR-19a). Publishing an image that is already published changes nothing.
export async function publishImageAction(input: { imageId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = imageInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await publishImage(actor, parsed.data.imageId);
  } catch (error) {
    return toFormState(error);
  }
  // Every action here revalidates /library with the "layout" scope, so the image pages under it
  // (/library/<id>, Story 4.3) are refreshed too.
  revalidatePath("/library", "layout");
  return {};
}

// "Archive" in the Details panel's more-actions menu (FR-26): a published image, or a draft that is not
// being processed. Archiving an archived image gives Conflict.
export async function archiveImageAction(input: { imageId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = imageInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await archiveImage(actor, parsed.data.imageId);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/library", "layout");
  return {};
}

// "Restore" in the same menu (FR-26): published again if it was ever published, else a draft.
export async function restoreImageAction(input: { imageId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = imageInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await restoreImage(actor, parsed.data.imageId);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/library", "layout");
  return {};
}

// "Discard draft" in the same menu, after the confirm dialog (FR-20, Story 3.12): permanently deletes a draft
// that was never published. A refused image (published, archived, ever published) gives errors.conflict and
// still revalidates, so the panel shows its current state; a draft being processed gives the reason.
export async function discardDraftAction(input: { imageId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = imageInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  let state: FormState = {};
  try {
    await discardDraft(actor, parsed.data.imageId);
  } catch (error) {
    state = toFormState(error);
    if (!(error instanceof Conflict)) return state;
  }
  revalidatePath("/library", "layout");
  return state;
}

// Save changes in the Library Details panel (FR-17, FR-21, Story 3.4): the changed metadata fields, the
// keyword diff, and visibility, price and the restricted list as a diff, with the version the panel
// loaded (AD-8), in one call. A stale version gives the NFR-7 failed-save message.
export async function saveImageEditsAction(input: SaveImageEditsInput): Promise<SaveImageEditsResult> {
  const actor = await requireStaff();
  const parsed = saveImageEditsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  try {
    const { version } = await saveImageEdits(actor, parsed.data);
    revalidatePath("/library", "layout");
    return { ok: true, version };
  } catch (error) {
    if (error instanceof DraftFieldInvalid) return { ok: false, fieldErrors: error.errors };
    return { ok: false, error: toFormState(error).error };
  }
}

// "Revoke licences" in the Details panel's more-actions menu (FR-25, Story 5.7): the ticked licences of the
// image with the reason. Returns how many were revoked; a blank reason gives errors.revokeReasonRequired, a
// licence already revoked (a double submit, another staff user) errors.conflict. It refreshes the Library and
// the staff Licences tab; the client Licences tab reads per request.
export async function revokeLicencesAction(input: { imageId: string; licenceIds: string[]; reason: string }): Promise<FormState & { revoked?: number }> {
  const actor = await requireStaff();
  const parsed = revokeLicencesInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    const { revoked } = await revokeLicences(actor, parsed.data);
    revalidatePath("/library", "layout");
    revalidatePath("/licences");
    return { revoked };
  } catch (error) {
    return toFormState(error);
  }
}
