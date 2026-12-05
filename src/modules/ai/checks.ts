import { ALT_TEXT_MAX } from "@/modules/shared/text";
import { AiError, type AiOutput } from "./port";

// The checks every provider's parsed output passes before it is returned or saved (FR-14, NFR-6, AD-21).
// Pure: no database, no provider. `generate()` runs them for the mock and Claude alike.

// The most `ai` keywords an image gets. `shared`, `embedded` and `staff` keywords are not counted.
export const MAX_AI_KEYWORDS = 15;

type Evidence = Pick<AiOutput, "title" | "description">;

// A word: a run of letters, marks and digits. Hyphens, apostrophes and spaces separate words.
const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const SENTENCE_END = /[.!?\n]/;

// The words of a text that do not start a sentence: the first word, and a word after . ! ? or a line
// break, do not count as evidence, since they are capitalised anyway.
function wordsInsideSentences(raw: string): Set<string> {
  const text = raw.normalize("NFC");
  const words = new Set<string>();
  let previousEnd = 0;
  for (const match of text.matchAll(WORD)) {
    const startsSentence = previousEnd === 0 || SENTENCE_END.test(text.slice(previousEnd, match.index));
    if (!startsSentence) words.add(match[0]);
    previousEnd = match.index + match[0].length;
  }
  return words;
}

// Whether a keyword word keeps its capitals (Decision 2026-12-05): an all-caps word of 2+ letters (NRK),
// a word with a capital after the first letter (iPhone), or a capitalised word that the output's title
// or description writes the same way somewhere other than at the start of a sentence (Oslo).
export function isProperNoun(word: string, output: Evidence): boolean {
  if (/^\p{Lu}{2,}$/u.test(word) || /^.+\p{Lu}/u.test(word)) return true;
  if (!/^\p{Lu}/u.test(word)) return false;
  return wordsInsideSentences(output.title).has(word) || wordsInsideSentences(output.description).has(word);
}

// NFC-normalises and trims a keyword, collapses inner whitespace to one space and lower-cases every
// word that is not a proper noun.
export function normalizeKeyword(term: string, output: Evidence): string {
  return term
    .normalize("NFC")
    .trim()
    .replace(/\s+/gu, " ")
    .replace(WORD, (word) => (isProperNoun(word, output) ? word : word.toLowerCase()));
}

// Alt text of at most ALT_TEXT_MAX code points (counted as `validateDraftField` does). Longer text is cut
// at the last whitespace inside the limit, without trailing spaces or , ; : – -. Null when there is no
// whitespace to cut at.
export function fitAltText(text: string): string | null {
  const chars = Array.from(text);
  if (chars.length <= ALT_TEXT_MAX) return text;
  // A whitespace right after the limit still gives a cut of exactly ALT_TEXT_MAX.
  for (let cut = ALT_TEXT_MAX; cut > 0; cut--) {
    if (!/\s/u.test(chars[cut])) continue;
    const shortened = chars.slice(0, cut).join("").replace(/[\s,;:–-]+$/u, "");
    return shortened || null;
  }
  return null;
}

// Cleans the keywords (normalised, deduplicated case-insensitively, the first MAX_AI_KEYWORDS kept) and
// fits the alt text. Alt text that cannot be shortened is `invalid_output`, with the raw answer kept.
export function checkOutput(output: AiOutput, rawOutput: string): AiOutput {
  const altText = fitAltText(output.altText);
  if (altText === null) {
    throw new AiError("invalid_output", `The alt text is longer than ${ALT_TEXT_MAX} characters and has no word break to shorten it at.`, rawOutput);
  }
  const seen = new Set<string>();
  const keywords: AiOutput["keywords"] = [];
  for (const { term, category } of output.keywords) {
    const keyword = normalizeKeyword(term, output);
    const key = keyword.toLowerCase();
    if (!keyword || seen.has(key)) continue;
    seen.add(key);
    keywords.push({ term: keyword, category });
    if (keywords.length === MAX_AI_KEYWORDS) break;
  }
  return { ...output, altText, keywords };
}
