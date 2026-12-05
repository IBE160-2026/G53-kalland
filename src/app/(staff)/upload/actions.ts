"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireStaff } from "@/modules/auth";
import {
  applyBatchSettings,
  createUploadRows,
  DraftFieldInvalid,
  publishImage,
  retryFailedImages,
  saveBatchSettings,
  updateDraftField,
  type BatchSettings,
  type DraftFieldErrors,
} from "@/modules/images";
import { Conflict, toFormState, type FormState } from "@/modules/shared/errors";
import { stripControlCharacters } from "@/modules/shared/text";

const filename = z
  .string()
  .transform((value) => stripControlCharacters(value))
  .pipe(z.string().min(1).max(255));

// Abuse guards only: the module validates the keywords and checks the clients (Story 3.7).
const batchSettings = z.object({
  visibility: z.enum(["internal", "restricted", "public"]),
  priceTier: z.enum(["free", "paid"]),
  clientIds: z.array(z.uuid()).max(500),
  aiEnabled: z.boolean(),
  placeNamesToAi: z.boolean(),
  keywords: z.array(z.string().max(200)).max(100),
});

const startUploadInput = z.object({
  batchId: z.uuid().optional(),
  filenames: z.array(filename).min(1).max(500),
  // The new batch's settings; ignored when files are added to an existing batch.
  settings: batchSettings.optional(),
});

export type StartUploadResult =
  | { ok: true; batchId: string; images: { id: string; filename: string }[] }
  | { ok: false; error: string };

// Creates the batch (when there is none yet, with the settings from the new-batch form) and one
// `uploading` row per file, before any file is sent (AD-11). The files themselves go to the upload Route
// Handler, never through a Server Action.
export async function startUpload(input: { batchId?: string; filenames: string[]; settings?: BatchSettings }): Promise<StartUploadResult> {
  const actor = await requireStaff();
  const parsed = startUploadInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  try {
    return { ok: true, ...(await createUploadRows(getDb(), actor, parsed.data)) };
  } catch (error) {
    return { ok: false, error: toFormState(error).error ?? "errors.unexpected" };
  }
}

const publishInput = z.object({ imageId: z.uuid() });

// "Publish this image" in the Upload Details panel (FR-19a): the Library's publish, refreshing Upload.
// Publishing an image that is already published changes nothing.
export async function publishUploadAction(input: { imageId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = publishInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await publishImage(actor, parsed.data.imageId);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/upload");
  return {};
}

const retryInput = z.union([z.strictObject({ imageId: z.uuid() }), z.strictObject({ batchId: z.uuid() })]);

// "Try again" on a failed row, or "Try the n failed again" for the open batch (FR-16b, Story 3.9). Waits
// until each retried image is saved or failed again, then refreshes Upload. An image that is no longer a
// failed draft is refused with the conflict message, and Upload is refreshed so it shows the current rows.
export async function retryFailedAction(input: { imageId: string } | { batchId: string }): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = retryInput.safeParse(input);
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await retryFailedImages(actor, parsed.data);
  } catch (error) {
    if (error instanceof Conflict) revalidatePath("/upload");
    return toFormState(error);
  }
  revalidatePath("/upload");
  return {};
}

// Abuse guard only: no field the editor offers is near this long.
const text = z.string().max(10_000);

const draftFieldInput = z.object({
  imageId: z.uuid(),
  version: z.number().int().min(1),
  field: z.discriminatedUnion("name", [
    z.object({ name: z.enum(["title", "description", "altText", "placeName", "dateTaken"]), value: text }),
    z.object({ name: z.literal("position"), latitude: text, longitude: text }),
    z.object({ name: z.literal("addKeyword"), keyword: text }),
    z.object({ name: z.literal("removeKeyword"), keywordId: z.uuid() }),
  ]),
});

export type UpdateDraftFieldInput = z.input<typeof draftFieldInput>;

// The new version after a save; or the message key per refused input (`fieldErrors`), or one for the
// whole save (`error`, e.g. "Your change was not saved. Try again.").
export type UpdateDraftFieldResult = { ok: true; version: number } | { ok: false; error?: string; fieldErrors?: DraftFieldErrors };

// Upload autosave (FR-17, Story 3.3): one field of a ready or failed draft, with the version the editor
// holds. Revalidating /upload refreshes the row title and the keyword chips.
export async function updateDraftFieldAction(input: UpdateDraftFieldInput): Promise<UpdateDraftFieldResult> {
  const actor = await requireStaff();
  const parsed = draftFieldInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  try {
    const { version } = await updateDraftField(actor, parsed.data);
    revalidatePath("/upload");
    return { ok: true, version };
  } catch (error) {
    if (error instanceof DraftFieldInvalid) return { ok: false, fieldErrors: error.errors };
    return { ok: false, error: toFormState(error).error };
  }
}

const batchSettingsInput = z.object({
  batchId: z.uuid(),
  version: z.number().int().min(1),
  settings: batchSettings,
  // Also overwrite visibility, clients, price and shared keywords on the batch's draft images.
  apply: z.boolean(),
});

export type SaveBatchSettingsResult = { ok: true; version: number } | { ok: false; error: string };

// "Edit batch settings" (Story 3.7): saves the batch's settings for files added later, and with `apply`
// overwrites them on its draft images after the user confirmed. Only the batch owner.
export async function saveBatchSettingsAction(input: z.input<typeof batchSettingsInput>): Promise<SaveBatchSettingsResult> {
  const actor = await requireStaff();
  const parsed = batchSettingsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errors.validation" };
  const { batchId, apply, ...rest } = parsed.data;
  try {
    const { version } = apply ? await applyBatchSettings(actor, batchId, rest) : await saveBatchSettings(actor, batchId, rest);
    revalidatePath("/upload");
    return { ok: true, version };
  } catch (error) {
    // A stale version: refresh the page, so the next Save sends the current version.
    if (error instanceof Conflict) revalidatePath("/upload");
    return { ok: false, error: toFormState(error).error ?? "errors.unexpected" };
  }
}
