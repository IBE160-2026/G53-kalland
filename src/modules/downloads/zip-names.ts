// The entry names of a ZIP of client copies (FR-37, SC-12): each image's stored file name, cleaned, and
// distinct inside the ZIP, case-insensitively, since many file systems ignore case. The first file keeps its
// name; a later one with the same name becomes `name (2).ext`, `name (3).ext`, …, never equal to any other
// entry's name, generated or real. Pure, so it is tested without a ZIP.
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

// No folder separators or control characters, so an entry never lands outside the folder it is unpacked
// into. A name left empty, or made only of dots ("..", which a ZIP refuses), becomes "image".
function cleanEntryName(filename: string): string {
  const clean = filename.replace(/[/\\\u0000-\u001F\u007F-\u009F]/g, "").trim();
  return /^\.*$/.test(clean) ? "image" : clean;
}
