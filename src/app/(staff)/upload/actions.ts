"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireStaff } from "@/modules/auth";
import { createUploadRows, DraftFieldInvalid, publishImage, updateDraftField, type DraftFieldErrors } from "@/modules/images";
import { toFormState, type FormState } from "@/modules/shared/errors";
import { stripControlCharacters } from "@/modules/shared/text";

const filename = z
  .string()
  .transform((value) => stripControlCharacters(value))
  .pipe(z.string().min(1).max(255));

const startUploadInput = z.object({
  batchId: z.uuid().optional(),
  filenames: z.array(filename).min(1).max(500),
});

export type StartUploadResult =
  | { ok: true; batchId: string; images: { id: string; filename: string }[] }
  | { ok: false; error: string };

// Creates the batch (when there is none yet) and one `uploading` row per file, before any file is
// sent (AD-11). The files themselves go to the upload Route Handler, never through a Server Action.
export async function startUpload(input: { batchId?: string; filenames: string[] }): Promise<StartUploadResult> {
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
