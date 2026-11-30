// Fetching a client copy for the panel's Download (Story 5.2). Kept apart from the button so the outcome
// of each answer can be tested without a browser.

export type ClientDownload = { ok: true; blob: Blob; filename: string } | { ok: false; error: "notFound" | "failed" };

// The file name of a Content-Disposition header (RFC 6266): the UTF-8 `filename*` when present, else the
// quoted ASCII `filename`. Null when it has neither.
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // A malformed encoding falls back to the ASCII name.
    }
  }
  return /filename="([^"]*)"/i.exec(header)?.[1] || null;
}

// POSTs for the client copy and reads it whole, so a broken transfer saves nothing. 404 is "no longer
// available"; any other failure, a network error included, is the generic download error. Redirects are
// not followed: an expired session or a deactivated contact is redirected to Login, and that page must
// never be saved as the file. Only a 200 with an image type is a file.
export async function fetchClientCopy(imageId: string, fetchFn: typeof fetch = fetch): Promise<ClientDownload> {
  try {
    const response = await fetchFn(`/api/images/${imageId}/client-copy`, {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
    });
    if (response.status === 404) return { ok: false, error: "notFound" };
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) return { ok: false, error: "failed" };
    const blob = await response.blob();
    return { ok: true, blob, filename: filenameFromDisposition(response.headers.get("content-disposition")) ?? "image" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
