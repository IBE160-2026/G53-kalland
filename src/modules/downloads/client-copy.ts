import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getClientImage } from "@/modules/access";
import { record } from "@/modules/activity";
import { assertContact, type Actor } from "@/modules/auth";
import { getClientCopySource } from "@/modules/images";
import { grantFreeLicence } from "@/modules/licences";
import { buildClientCopy, type BuiltCopy } from "@/modules/media";
import { NotFound } from "@/modules/shared/errors";

export type ClientCopy = BuiltCopy & { filename: string; mediaType: string };

// A client copy of an image the client may download (FR-34, FR-35, SC-6): an own image, or a free public
// one (A1). The latest original's pixels with the whitelist and the current agency fields, checked to carry
// no location before it is returned. Contact only, asserted before the lock. An image the client cannot see,
// or sees but may not download, is NotFound, never Forbidden (AD-6).
// A free image's first download records a free licence (FR-23, Story 5.3). AD-19: under the client's
// advisory lock, the one checkout takes, so one client's grants run one at a time (S5), access is checked
// again, the copy is built and checked, then the licence is granted, and the transaction commits before the
// caller streams. A failure anywhere records nothing and deletes the copy. A repeat download, or a paid own
// image, records no licence. Every download is recorded in the action log in the same transaction, after the
// build and the grant. The caller streams the copy and then calls cleanup.
export async function clientCopy(actor: Actor, imageId: string): Promise<ClientCopy> {
  assertContact(actor);
  let copy: BuiltCopy | undefined;
  try {
    return await getDb().transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${actor.clientId}::text, 0))`);
      const image = await getClientImage(actor, imageId, tx);
      if (!image) throw new NotFound();
      const source = await getClientCopySource(actor, image);
      copy = await buildClientCopy(source.fileVersionId, source.mediaType, source.fields);
      if (image.price === "free") await grantFreeLicence(tx, actor, image.id);
      await record(tx, {
        actorId: actor.userId,
        action: "image.download",
        subjectType: "image",
        subjectId: image.id,
        clientId: actor.clientId,
        imageId: image.id,
        label: source.fields.title || source.filename,
      });
      return { ...copy, filename: source.filename, mediaType: source.mediaType };
    });
  } catch (error) {
    // A grant or commit that failed after the build: the copy is never served.
    await copy?.cleanup();
    throw error;
  }
}
