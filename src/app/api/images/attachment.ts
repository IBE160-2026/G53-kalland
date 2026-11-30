// The Content-Disposition of a downloaded file (RFC 6266): `attachment` with the file name twice, an
// ASCII fallback for old clients and the full UTF-8 name in `filename*`. The name is a stored upload
// file name, so control characters, quotes and backslashes never reach the header as they are.
export function attachmentDisposition(filename: string): string {
  const clean = filename.replace(/[\u0000-\u001F\u007F-\u009F]/g, "").trim() || "image";
  const ascii = clean.replace(/[^\u0020-\u007E]|["\\]/g, "_");
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
