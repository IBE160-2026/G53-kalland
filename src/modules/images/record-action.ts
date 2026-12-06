import type { Tx } from "@/db/client";
import { images } from "@/db/schema";
import { record, type ActionType } from "@/modules/activity";
import type { Actor } from "@/modules/auth";

// The columns an image's action-log label is made from; select or return them with the write.
export const imageLabel = { title: images.title, filename: images.filename };

// Records one image action in the caller's transaction (Story 6.1, AD-20), after the caller asserted the
// staff role and wrote its change. The label is the image's title as stored, else its filename.
export async function recordImageAction(
  tx: Tx,
  actor: Actor,
  action: ActionType,
  imageId: string,
  row: { title: string | null; filename: string },
): Promise<void> {
  await record(tx, { actorId: actor.userId, action, subjectType: "image", subjectId: imageId, imageId, label: row.title || row.filename });
}
