// Fetching a client copy for the panel's Download (Story 5.2), or a ZIP of several (Story 5.8). Kept apart
// from the buttons so the outcome of each answer can be tested without a browser.

// Why a download saved nothing: the image is gone (404), another download or checkout of the client is
// running (409, security review S1), or anything else.
export type DownloadError = "notFound" | "busy" | "failed";

export type ClientDownload = { ok: true; blob: Blob; filename: string } | { ok: false; error: DownloadError };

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
// available", 409 is "busy" (the client's lock is taken; AD-19); any other failure, a network error
// included, is the generic download error. Redirects are not followed: an expired session or a deactivated
// contact is redirected to Login, and that page must never be saved as the file. Only a 200 with an image
// type is a file.
export async function fetchClientCopy(imageId: string, fetchFn: typeof fetch = fetch): Promise<ClientDownload> {
  try {
    const response = await fetchFn(`/api/images/${imageId}/client-copy`, {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
    });
    if (response.status === 404) return { ok: false, error: "notFound" };
    if (response.status === 409) return { ok: false, error: "busy" };
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) return { ok: false, error: "failed" };
    const blob = await response.blob();
    return { ok: true, blob, filename: filenameFromDisposition(response.headers.get("content-disposition")) ?? "image" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

// POSTs the selected image ids for one ZIP of client copies (FR-37) and reads it whole, as fetchClientCopy:
// 404 is "one of them is no longer available", 409 "busy", any other failure the generic one, a redirect
// is never followed, and only a 200 with the ZIP type is a file.
export async function fetchClientZip(imageIds: string[], fetchFn: typeof fetch = fetch): Promise<ClientDownload> {
  try {
    const response = await fetchFn("/api/images/zip", {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageIds }),
    });
    if (response.status === 404) return { ok: false, error: "notFound" };
    if (response.status === 409) return { ok: false, error: "busy" };
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/zip")) return { ok: false, error: "failed" };
    const blob = await response.blob();
    return { ok: true, blob, filename: filenameFromDisposition(response.headers.get("content-disposition")) ?? "images.zip" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

// Saves a fetched file in the browser under the given name, through a temporary link.
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoked well after the click, so a slow browser has finished saving the file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
