// Embedded metadata, AI output and upload file names are untrusted text (AD-16). Control characters
// (C0 and C1, including DEL) are removed before the text is stored. A multi-line field keeps its line
// breaks; in a one-line field, line breaks and tabs become spaces. The result is trimmed.
const CONTROL_EXCEPT_TAB_AND_NEWLINE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

export function stripControlCharacters(value: string, { multiline = false } = {}): string {
  const lines = value.replace(/\r\n?/g, "\n");
  const flat = multiline ? lines : lines.replace(/[\t\n]+/g, " ");
  return flat.replace(CONTROL_EXCEPT_TAB_AND_NEWLINE, "").trim();
}

// The longest alt text a field may hold (Conventions: Validation). One shared constant.
export const ALT_TEXT_MAX = 250;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

// Shortens a value to at most `maxBytes` of UTF-8 for a byte-limited field such as IPTC-IIM (D-028): at
// the last whole word that fits, else (one long word) at the last whole character. Whole characters are
// graphemes, so the result is always valid UTF-8 and never splits an accent or emoji. A value that fits
// is returned unchanged.
export function shortenToBytes(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, "utf8") <= maxBytes) return value;
  let fitting = "";
  let bytes = 0;
  for (const { segment } of graphemes.segment(value)) {
    bytes += Buffer.byteLength(segment, "utf8");
    if (bytes > maxBytes) break;
    fitting += segment;
  }
  // The fitting part ends a word when the next character is a space; else cut at its last space.
  const next = value.slice(fitting.length);
  if (/^\s/.test(next)) return fitting.trimEnd();
  const lastSpace = fitting.search(/\s\S*$/);
  return lastSpace > 0 ? fitting.slice(0, lastSpace).trimEnd() : fitting;
}
