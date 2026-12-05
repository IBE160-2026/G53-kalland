import { describe, expect, it } from "vitest";
import { ALT_TEXT_MAX } from "@/modules/shared/text";
import { checkOutput, fitAltText, isProperNoun, MAX_AI_KEYWORDS, normalizeKeyword } from "./checks";
import { AiError, type AiOutput } from "./port";
import { MOCK_FIXTURES } from "./providers/mock-fixtures";

const OUTPUT: AiOutput = {
  title: "Boats in the harbour",
  description: "A view over Oslo at dusk. Sunset over the sea.",
  altText: "Boats in a harbour.",
  keywords: [{ term: "boat", category: "object" }],
};

function evidence(title: string, description = "No description.") {
  return { title, description };
}

describe("isProperNoun", () => {
  it("keeps a word the output writes with a capital inside a sentence", () => {
    expect(isProperNoun("Oslo", evidence("Dusk", "A view over Oslo at dusk."))).toBe(true);
    expect(isProperNoun("Oslo", evidence("Evening in Oslo"))).toBe(true);
  });

  it("does not count a capital at the start of a sentence, a title or a line", () => {
    expect(isProperNoun("Sunset", evidence("Sunset", "Sunset over the sea."))).toBe(false);
    expect(isProperNoun("Sunset", evidence("Sea", "Calm water. Sunset over the sea!"))).toBe(false);
    expect(isProperNoun("Sunset", evidence("Sea", "Calm water\nSunset over the sea"))).toBe(false);
  });

  it("needs the same capital: a lower-case or missing mention is no evidence", () => {
    expect(isProperNoun("Fjord", evidence("A fjord", "The fjord is calm."))).toBe(false);
    expect(isProperNoun("Norway", evidence("A fjord", "The fjord is calm."))).toBe(false);
  });

  it("keeps all-caps words of two or more letters and words with a capital after the first letter", () => {
    expect(isProperNoun("NRK", evidence("x"))).toBe(true);
    expect(isProperNoun("iPhone", evidence("x"))).toBe(true);
    expect(isProperNoun("McDonald", evidence("x"))).toBe(true);
    expect(isProperNoun("A", evidence("x"))).toBe(false);
  });

  it("never keeps a lower-case word", () => {
    expect(isProperNoun("oslo", evidence("A view over Oslo"))).toBe(false);
  });

  it("matches whole words, so a word inside another word is no evidence", () => {
    expect(isProperNoun("Os", evidence("A view over Oslo"))).toBe(false);
    expect(isProperNoun("Oslo", evidence("A view over Oslo's harbour"))).toBe(true);
  });
});

describe("normalizeKeyword", () => {
  it("trims and lower-cases common words, and keeps all-caps words", () => {
    expect(normalizeKeyword("  Sunset ", OUTPUT)).toBe("sunset");
    expect(normalizeKeyword("FJORD ", OUTPUT)).toBe("FJORD");
  });

  it("collapses inner whitespace, so spacing variants are one keyword", () => {
    expect(normalizeKeyword("fishing  \t boat", OUTPUT)).toBe("fishing boat");
  });

  it("NFC-normalises the keyword and the evidence, so NFD and NFC spellings match", () => {
    const nfd = "Malmo\u0308";
    const nfc = "Malm\u00f6";
    expect(normalizeKeyword(nfd, evidence("Harbour", `A view over ${nfd} at dusk.`))).toBe(nfc);
  });

  it("decides each word of a phrase on its own", () => {
    expect(normalizeKeyword("Dusk Over Oslo", OUTPUT)).toBe("dusk over Oslo");
    expect(normalizeKeyword("Oslo-Based", OUTPUT)).toBe("Oslo-based");
  });
});

describe("fitAltText", () => {
  it("keeps alt text within the limit unchanged", () => {
    const text = "a".repeat(ALT_TEXT_MAX);
    expect(fitAltText(text)).toBe(text);
  });

  it("counts code points, not UTF-16 units", () => {
    const text = "😀".repeat(ALT_TEXT_MAX);
    expect(fitAltText(text)).toBe(text);
  });

  it("shortens long alt text to a whole word within the limit", () => {
    const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    expect(Array.from(text).length).toBeGreaterThan(300);
    const fitted = fitAltText(text);
    expect(fitted).not.toBeNull();
    expect(Array.from(fitted!).length).toBeLessThanOrEqual(ALT_TEXT_MAX);
    expect(text.startsWith(`${fitted} `)).toBe(true);
    expect(fitted).toMatch(/word\d+$/);
  });

  it("removes trailing punctuation and spaces at the cut", () => {
    const text = `${"a".repeat(240)} b, – c ${"d".repeat(20)}`;
    expect(fitAltText(text)).toBe(`${"a".repeat(240)} b, – c`);
    expect(fitAltText(`${"a".repeat(240)} b; - ${"d".repeat(20)}`)).toBe(`${"a".repeat(240)} b`);
  });

  it("cuts exactly at the limit when the next character is a space", () => {
    const text = `${"a".repeat(ALT_TEXT_MAX)} more`;
    expect(fitAltText(text)).toBe("a".repeat(ALT_TEXT_MAX));
  });

  it("is null for long alt text with no whitespace inside the limit", () => {
    expect(fitAltText("a".repeat(260))).toBeNull();
    expect(fitAltText(`${"a".repeat(255)} b`)).toBeNull();
  });
});

describe("checkOutput", () => {
  const output = (keywords: string[], fields: Partial<AiOutput> = {}): AiOutput => ({
    ...OUTPUT,
    keywords: keywords.map((term) => ({ term, category: "object" })),
    ...fields,
  });

  it("keeps the first MAX_AI_KEYWORDS of 20 distinct keywords", () => {
    expect(MAX_AI_KEYWORDS).toBe(15);
    const terms = Array.from({ length: 20 }, (_, i) => `keyword ${i}`);
    expect(checkOutput(output(terms), "raw").keywords.map((k) => k.term)).toEqual(terms.slice(0, 15));
  });

  it("merges case duplicates into one lower-case keyword", () => {
    expect(checkOutput(output(["Fjord", "fjord", "FJORD "]), "raw").keywords).toEqual([{ term: "fjord", category: "object" }]);
  });

  it("counts the cap after duplicates are merged", () => {
    const terms = ["Boat", "boat", ...Array.from({ length: 20 }, (_, i) => `keyword ${i}`)];
    const kept = checkOutput(output(terms), "raw").keywords.map((k) => k.term);
    expect(kept).toHaveLength(15);
    expect(kept.slice(0, 2)).toEqual(["boat", "keyword 0"]);
  });

  it("lower-cases a capitalised common word and keeps a proper noun", () => {
    const checked = checkOutput(output(["Sunset", "Oslo"]), "raw");
    expect(checked.keywords.map((k) => k.term)).toEqual(["sunset", "Oslo"]);
  });

  it("keeps the category of each keyword", () => {
    const checked = checkOutput({ ...OUTPUT, keywords: [{ term: "Calm", category: "emotion" }] }, "raw");
    expect(checked.keywords).toEqual([{ term: "calm", category: "emotion" }]);
  });

  it("leaves title and description alone and shortens long alt text", () => {
    const altText = `${"word ".repeat(60)}end`;
    const checked = checkOutput(output(["boat"], { altText }), "raw");
    expect(checked).toMatchObject({ title: OUTPUT.title, description: OUTPUT.description });
    expect(Array.from(checked.altText).length).toBeLessThanOrEqual(ALT_TEXT_MAX);
    expect(checked.altText).toMatch(/word$/);
  });

  it("returns output that needs no change unchanged", () => {
    const fine = output(["boat", "harbour", "Oslo"]);
    expect(checkOutput(fine, "raw")).toEqual(fine);
  });

  it("rejects unbreakable long alt text as invalid_output, keeping the raw answer", () => {
    const raw = '{"altText":"aaaa…"}';
    const error = (() => {
      try {
        checkOutput(output(["boat"], { altText: "a".repeat(260) }), raw);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(AiError);
    expect(error).toMatchObject({ category: "invalid_output", rawOutput: raw });
  });

  it("leaves every seed fixture unchanged, so the seed library keeps its keywords as written", () => {
    for (const [file, fixture] of Object.entries(MOCK_FIXTURES)) {
      expect(checkOutput(fixture, "raw"), file).toEqual(fixture);
    }
  });
});
