// The entry names of a ZIP of client copies (FR-37, SC-12): each image's stored file name, cleaned, and
// distinct inside the ZIP, case-insensitively, since many file systems ignore case. Names are compared in
// Unicode NFC, so "café" typed as one character or as "e" plus an accent counts as the same name. The first
// file keeps its name; a later one with the same name becomes `name (2).ext`, `name (3).ext`, …, never equal
// to any other entry's name, generated or real. Pure, so it is tested without a ZIP.
export function zipEntryNames(filenames: string[]): string[] {
  const cleaned = filenames.map(cleanEntryName);
  const real = new Set(cleaned.map((name) => name.toLowerCase()));
  const used = new Set<string>();
  return cleaned.map((name) => {
    let candidate = name;
    if (used.has(candidate.toLowerCase())) {
      const dot = name.lastIndexOf(".");
      const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
      for (let n = 2; ; n += 1) {
        candidate = `${base} (${n})${extension}`;
        const key = candidate.toLowerCase();
        if (!used.has(key) && !real.has(key)) break;
      }
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

// Every entry is NFC, normalised again after removal, since removing a character between a letter and its
// accent leaves them decomposed. No folder separators or control characters, so an entry never lands outside
// the folder it is unpacked into, and none of `: * ? " < > |`, which Windows refuses in a file name. Windows
// drops dots and spaces at the end of a name when it extracts, so they are removed here, at the end of the
// name and at the end of the part before the extension: "photo." becomes "photo" and "photo .jpg" becomes
// "photo.jpg", and the dedupe sees the name Windows will save. A name left empty, or made only of dots ("..",
// which a ZIP refuses), becomes "image". A name whose part before the extension is only dots and spaces starts
// with a dot, like ".profile" or ". .jpg", and Windows keeps it, so it stays as it is. A Windows device name
// (CON, PRN, AUX, NUL, CONIN$, CONOUT$, COM1-9, LPT1-9, and COM or LPT with a superscript ¹ ² ³; before the
// first dot, any case, spaces before that dot ignored, as Windows does) gets a "_" in front, so "NUL.jpg"
// becomes "_NUL.jpg". This runs last, so "aux.", "CON .jpg" and "CON .tar.gz" are caught too.
function cleanEntryName(filename: string): string {
  const clean = filename
    .normalize("NFC")
    .replace(/[/\\\u0000-\u001F\u007F-\u009F:*?"<>|]/g, "")
    .normalize("NFC")
    .trim()
    .replace(TRAILING_DOTS_AND_SPACES, "");
  if (clean === "") return "image";
  const dot = clean.lastIndexOf(".");
  const base = clean.slice(0, Math.max(dot, 0)).replace(TRAILING_DOTS_AND_SPACES, "");
  const name = base === "" ? clean : `${base}${clean.slice(dot)}`;
  return WINDOWS_DEVICE_NAME.test(name) ? `_${name}` : name;
}

const TRAILING_DOTS_AND_SPACES = /[. ]+$/;

const WINDOWS_DEVICE_NAME =
  /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9\u00B9\u00B2\u00B3]|LPT[1-9\u00B9\u00B2\u00B3]) *(?:\.|$)/i;
