import { sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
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
  let copy: ClientCopy | undefined;
  try {
    return await getDb().transaction(async (tx) => {
      await lockClient(tx, actor);
      copy = await copyInTx(tx, actor, imageId);
      return copy;
    });
  } catch (error) {
    // A commit that failed after the build: the copy is never served.
    await copy?.cleanup();
    throw error;
  }
}

// Takes the client's advisory lock for the rest of the transaction (AD-19): the lock checkout takes too.
export async function lockClient(tx: Tx, actor: Actor): Promise<void> {
  assertContact(actor);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${actor.clientId}::text, 0))`);
}

// One client download inside the caller's transaction, under the client's lock: access, the built and
// checked copy, the free licence if the image is free, and the action log entry. Shared by a single
// download and a ZIP (Story 5.8), so every copy in a ZIP is made exactly as a single one. If anything after
// the build fails, the copy is deleted before the error is thrown; once it returns, the caller owns the copy
// and deletes it if its own transaction fails.
export async function copyInTx(tx: Tx, actor: Actor, imageId: string): Promise<ClientCopy> {
  assertContact(actor);
  const image = await getClientImage(actor, imageId, tx);
  if (!image) throw new NotFound();
  const source = await getClientCopySource(actor, image);
  const copy = await buildClientCopy(source.fileVersionId, source.mediaType, source.fields);
  try {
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
  } catch (error) {
    await copy.cleanup();
    throw error;
  }
  return { ...copy, filename: source.filename, mediaType: source.mediaType };
}
