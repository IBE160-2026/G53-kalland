import { Readable } from "node:stream";
import { z } from "zod";
import { assertSameOrigin, requireContact } from "@/modules/auth";
import { clientCopy } from "@/modules/downloads";
import { NotFound, toErrorResponse } from "@/modules/shared/errors";
import { attachmentDisposition } from "../../attachment";

export const dynamic = "force-dynamic";

// A client copy of one of the contact's own images (FR-34, FR-35, SC-6, AD-19): a POST that checks Origin,
// since a client download will grant a free licence from Story 5.3. The copy is finished and checked for
// location in tmp/ before the first byte is sent; a failed build or check answers an error and nothing
// partial. An image the client may not download is 404. The temp file is deleted once the stream ends, is
// cancelled or fails. Never cached.
export async function POST(request: Request, { params }: RouteContext<"/api/images/[id]/client-copy">) {
  const actor = await requireContact();
  try {
    assertSameOrigin(request);
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) throw new NotFound();
    const copy = await clientCopy(actor, id.data);
    copy.stream.once("close", () => void copy.cleanup());
    return new Response(Readable.toWeb(copy.stream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": copy.mediaType,
        "Content-Length": String(copy.size),
        "Content-Disposition": attachmentDisposition(copy.filename),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
