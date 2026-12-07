import { getDb } from "@/db/client";
import { assertContact, type Actor } from "@/modules/auth";
import { buildZip, type BuiltCopy } from "@/modules/media";
import { copyInTx, lockClient, type ClientCopy } from "./client-copy";
import { zipEntryNames } from "./zip-names";

// The most images one ZIP may hold: the ZIP route rejects more, and the Licences tab blocks a larger selection.
export const MAX_ZIP_IMAGES = 200;

// One ZIP of client copies (FR-37, AD-17, AD-19, SC-12): several images the client may download, in one
// file. Contact only. In one transaction under the client's advisory lock, each image goes through the same
// step as a single download (access, the built and location-checked copy, the free licence on a first
// download, the action log entry), in the order given. Then every copy is written into one ZIP, named by
// zipEntryNames, and the transaction commits only after the ZIP is complete. All or nothing: an image the
// client may not download is NotFound, and any failure rolls back every licence and log entry, deletes every
// copy and the ZIP, and returns nothing. While another copy, ZIP or checkout of the client holds the lock,
// the ZIP is refused as busy (Conflict) before any copy is built. `imageIds` are distinct (the route
// collapses duplicates). The caller streams the ZIP and then calls cleanup.
export async function clientZip(actor: Actor, imageIds: string[]): Promise<BuiltCopy> {
  assertContact(actor);
  const copies: ClientCopy[] = [];
  let zip: BuiltCopy | undefined;
  try {
    return await getDb().transaction(async (tx) => {
      await lockClient(tx, actor);
      for (const imageId of imageIds) copies.push(await copyInTx(tx, actor, imageId));
      const names = zipEntryNames(copies.map((copy) => copy.filename));
      zip = await buildZip(copies.map((copy, index) => ({ name: names[index], copy })));
      return zip;
    });
  } catch (error) {
    for (const copy of copies) copy.stream.destroy();
    zip?.stream.destroy();
    await Promise.all([...copies.map((copy) => copy.cleanup()), zip?.cleanup()]);
    throw error;
  }
}
