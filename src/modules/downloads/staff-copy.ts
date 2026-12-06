import { getDb } from "@/db/client";
import { record } from "@/modules/activity";
import type { Actor } from "@/modules/auth";
import { getStaffCopySource } from "@/modules/images";
import { buildStaffCopy, type BuiltCopy } from "@/modules/media";

export type StaffCopy = BuiltCopy & { filename: string; mediaType: string };

// A staff copy of an image (FR-34): the latest original with every current field written in. Staff only
// (images asserts the role); NotFound for an unknown image or one without a file. Once the copy is built the
// download is recorded in the action log; if that fails, the copy is deleted and never served. The caller
// streams the copy and then calls cleanup.
export async function staffCopy(actor: Actor, imageId: string): Promise<StaffCopy> {
  const source = await getStaffCopySource(actor, imageId);
  const copy = await buildStaffCopy(source.fileVersionId, source.mediaType, source.fields);
  try {
    await record(getDb(), {
      actorId: actor.userId,
      action: "image.download",
      subjectType: "image",
      subjectId: imageId,
      imageId,
      label: source.fields.title || source.filename,
    });
  } catch (error) {
    await copy.cleanup();
    throw error;
  }
  return { ...copy, filename: source.filename, mediaType: source.mediaType };
}
