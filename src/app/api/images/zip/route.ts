import { Readable } from "node:stream";
import { z } from "zod";
import { assertSameOrigin, requireContact } from "@/modules/auth";
import { clientZip } from "@/modules/downloads";
import { toErrorResponse, Validation } from "@/modules/shared/errors";
import { MAX_ZIP_IMAGES } from "@/app/(client)/find-images/client-download";
import { attachmentDisposition } from "../attachment";

export const dynamic = "force-dynamic";

// At most MAX_ZIP_IMAGES (200) images in one ZIP, so one request cannot hold the client's lock for long.
const Body = z.object({ imageIds: z.array(z.uuid()).min(1).max(MAX_ZIP_IMAGES) });

// One ZIP of client copies of the contact's own images (FR-37, AD-17, AD-19, SC-12): a POST that checks
// Origin, since a free image in the selection is granted its licence. The body is `{ imageIds }`, 1 to 200
// ids; duplicates (in any letter case) are collapsed. Every copy is built and checked for location, and the ZIP is finished in
// tmp/ before the first byte is sent. All or nothing: an image the client may not download is 404, and any
// other failure answers an error, never a partial ZIP. The temp file is deleted once the stream ends, is
// cancelled or fails. Never cached.
export async function POST(request: Request) {
  const actor = await requireContact();
  try {
    assertSameOrigin(request);
    const body = Body.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new Validation("errors.zipSelection");
    const zip = await clientZip(actor, [...new Set(body.data.imageIds.map((id) => id.toLowerCase()))]);
    zip.stream.once("close", () => void zip.cleanup());
    return new Response(Readable.toWeb(zip.stream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(zip.size),
        "Content-Disposition": attachmentDisposition("images.zip"),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
