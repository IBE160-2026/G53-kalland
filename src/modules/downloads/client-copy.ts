import { getClientImage } from "@/modules/access";
import type { Actor } from "@/modules/auth";
import { getClientCopySource } from "@/modules/images";
import { buildClientCopy, type BuiltCopy } from "@/modules/media";
import { NotFound } from "@/modules/shared/errors";

export type ClientCopy = BuiltCopy & { filename: string; mediaType: string };

// A client copy of one of the client's own images (FR-34, FR-35, SC-6): the latest original's pixels with
// the whitelist and the current agency fields, checked to carry no location before it is returned. Contact
// only (access asserts the role). An image the client cannot see, or sees but does not own, is NotFound,
// never Forbidden (AD-6). Records no licence (Story 5.3). The caller streams the copy and then calls cleanup.
export async function clientCopy(actor: Actor, imageId: string): Promise<ClientCopy> {
  const image = await getClientImage(actor, imageId);
  if (!image) throw new NotFound();
  const source = await getClientCopySource(actor, image);
  const copy = await buildClientCopy(source.fileVersionId, source.mediaType, source.fields);
  return { ...copy, filename: source.filename, mediaType: source.mediaType };
}
