import { Readable } from "node:stream";
import { z } from "zod";
import { requireStaff } from "@/modules/auth";
import { staffCopy } from "@/modules/downloads";
import { NotFound, toErrorResponse } from "@/modules/shared/errors";
import { attachmentDisposition } from "../../attachment";

export const dynamic = "force-dynamic";

// A staff copy of an image's latest original with all its current metadata, location included (FR-34,
// AD-16). The copy is finished in tmp/ before the first byte is sent; a failed build answers an error and
// nothing partial. The temp file is deleted once the stream ends, is cancelled or fails. Never cached.
export async function GET(_request: Request, { params }: RouteContext<"/api/images/[id]/staff-copy">) {
  const actor = await requireStaff();
  try {
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) throw new NotFound();
    const copy = await staffCopy(actor, id.data);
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
