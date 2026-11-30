import type { Actor } from "@/modules/auth";
import { getStaffCopySource } from "@/modules/images";
import { buildStaffCopy, type BuiltCopy } from "@/modules/media";

export type StaffCopy = BuiltCopy & { filename: string; mediaType: string };

// A staff copy of an image (FR-34): the latest original with every current field written in. Staff only
// (images asserts the role); NotFound for an unknown image or one without a file. The caller streams the
// copy and then calls cleanup.
export async function staffCopy(actor: Actor, imageId: string): Promise<StaffCopy> {
  const source = await getStaffCopySource(actor, imageId);
  const copy = await buildStaffCopy(source.fileVersionId, source.mediaType, source.fields);
  return { ...copy, filename: source.filename, mediaType: source.mediaType };
}
