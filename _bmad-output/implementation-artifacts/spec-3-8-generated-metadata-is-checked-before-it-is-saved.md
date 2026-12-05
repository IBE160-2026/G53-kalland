---
title: 'Story 3.8: Generated metadata is checked before it is saved'
type: 'feature'
created: '2026-12-05'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'fdc04dfa50ea9c5ac7de5393a5c98e062c75dae4'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A provider's parsed output is saved as it comes. Nothing limits the number of keywords, keywords keep whatever capitals the model wrote, and generated alt text of any length is stored, although NFR-6 allows at most 250 characters (FR-14, NFR-6, AD-10, AD-21, SC-13 output part).

**Approach:** One pure check in the `ai` module runs on every provider's parsed output inside `generate()`, before the result is returned or saved. It cleans keywords (trim, lower-case except proper nouns, dedupe case-insensitively, keep the first 15) and shortens long alt text at a word boundary, or rejects it as `invalid_output`. The run record keeps provider, model and prompt version as today, plus the raw answer.

## Boundaries & Constraints

**Always:** The check runs in `generate()` for every provider, so the mock and Claude get the same rules. One exported function decides proper nouns and has its own unit tests. The cap is `MAX_AI_KEYWORDS = 15`. It counts only `ai` keywords: `saveAiResult` still skips an AI keyword that clashes with a kept `shared` or `staff` keyword, and `shared`, `embedded` and `staff` rows are never counted or dropped. Alt text uses `ALT_TEXT_MAX` from `@/modules/shared/text`. Length is counted in code points, the same way as `validateDraftField`. The cut is at the last whitespace inside the limit, with trailing spaces and `,;:–-` removed. If there is no whitespace inside the limit, the output is rejected: `AiError("invalid_output", …, rawOutput)`. The image then fails with that reason, and its embedded fields stay. The recorded `rawOutput` is always the provider's unchanged answer.

**Decisions (2026-12-05):** Proper nouns are decided by evidence in the same output. A keyword word keeps its capital when the output's title or description writes it with the same capital somewhere other than the start of a sentence. All-caps words of 2+ letters (`NRK`) and words with a capital after the first letter (`iPhone`) keep their case. Everything else is lower-cased. The spec is kept whole above the size target.

**Never:** No schema or migration change. No change to the prompt text or `PROMPT_VERSION`, and no change to the adapters or the Upload/Library UI. No checks on embedded metadata or staff edits. No limits on title or description.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Overflow | mock output with 20 distinct keywords | first 15 stored as `ai` rows | N/A |
| Case duplicates | "Fjord", "fjord", "FJORD " | one `fjord` | N/A |
| Capitalised common word | keyword "Sunset", description "Sunset over the sea." | `sunset` | N/A |
| Proper noun | keyword "Oslo", description "A view over Oslo at dusk." | `Oslo` | N/A |
| Kept keywords outside the cap | image with 2 `shared` + 1 `staff`, 20 AI keywords, one equal to a shared one | shared and staff kept; 14 AI rows (clash skipped) | N/A |
| Long alt text | 300 code points with spaces | ≤ 250, ends on a whole word | N/A |
| Unbreakable alt text | 260 code points, no whitespace | not saved; image `failed`, `invalid_output`; run recorded as error with raw output | NFR-7 message as for any `invalid_output` |
| Claude | same overflowing answer through the Claude adapter | same stored result; record has provider `claude`, model, `v3` | N/A |

</frozen-after-approval>

## Code Map

- `src/modules/ai/generate.ts` -- `generate()` line ~57: `run.result = { ...parseOutput(...), usage }`; insert `checkOutput` between parse and result. A thrown `AiError` is already recorded with its category and raw output, and the image is failed by `generation.ts → markFailed`.
- `src/modules/ai/prompt.ts` -- `parseOutput`, `outputSchema` (already strips control characters, min length 1). Leave as is.
- `src/modules/ai/port.ts` -- `AiOutput`, `AiError`. Unchanged.
- `src/modules/ai/index.ts` -- export `MAX_AI_KEYWORDS` (and the proper-noun function if a test outside ai needs it).
- `src/modules/shared/text.ts` -- `ALT_TEXT_MAX`; `shortenToBytes` is byte-based for IPTC. Do not reuse it for this code-point rule.
- `src/modules/images/generation.ts` -- `saveAiResult` already dedupes against kept rows. Only its comment changes, to point at the cap. No logic change.
- `src/modules/images/edit.ts:91` -- how alt text length is counted (`Array.from(value).length`).
- `messages/en.json:350` -- `"aiCount": "({n} of 15)"`. Leave the literal as it is.
- `src/modules/ai/ai.test.ts` (`describe("generate")`, line 167) and `src/modules/ai/providers/contract.test.ts` (`generate with AI_PROVIDER=claude`, line 258) -- DB-backed test patterns to extend. `mock-fixtures.test.ts` pins fixtures to 7–9 keywords, so give the mock its 20 keywords through `vi.spyOn(mockProvider, "generate")` rather than a new fixture.
- `src/modules/images/generation.test.ts` -- the end-to-end save tests (claim → generate → save) for the "kept outside the cap" row.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/ai/checks.ts` -- `MAX_AI_KEYWORDS`, `isProperNoun(word, output)` (the evidence rule above), `normalizeKeyword`, `fitAltText(text): string | null`, `checkOutput(output, rawOutput): AiOutput` (throws `invalid_output`) -- the one shared rule set (FR-14).
- [x] `src/modules/ai/checks.test.ts` -- unit tests for every function and each matrix row that needs no DB.
- [x] `src/modules/ai/generate.ts`, `src/modules/ai/index.ts` -- call `checkOutput` after `parseOutput`; export the constant.
- [x] `src/modules/ai/ai.test.ts`, `src/modules/ai/providers/contract.test.ts` -- mock and Claude overflow through `generate()`: the same checked output, and a record with provider, model and `v3`. Unbreakable alt text gives an error record with the raw output.
- [x] `src/modules/images/generation.test.ts`, `src/modules/images/generation.ts` (comment only) -- the overflow case with `shared` and `staff` rows kept, and unbreakable alt text leaving the image `failed` / `invalid_output` with embedded fields unchanged.

**Acceptance Criteria:**
- Given `npm run lint`, `npm run typecheck` and `npm test`, when they run, then all pass.
- Given the seed fixtures (7–9 lower-case keywords, short alt text), when they are generated, then the stored result is the same as before this story.

## Implementation Notes

- Two seed fixtures had the keyword `Tromsø` without naming Tromsø inside a sentence, so the rule lower-cased it. The user chose (2026-12-05) to name Tromsø mid-sentence in those two mock descriptions (`jellyfish-polaria-location.png`, `tromso-harbour-gps.jpg`); a `checks.test.ts` test now proves every seed fixture passes the checks unchanged. The recorded Claude answer still turns `Norway` into `norway`, as the rule says.
- `fitAltText` treats a whitespace right after the 250th code point as a valid cut, giving exactly 250 code points.

## Spec Change Log

## Review Triage Log

Review pass 1 (Blind Hunter BH, Edge Case Hunter EC, Verification Gap VG).

| Finding | Verdict | Evidence | Route |
|---|---|---|---|
| VG: no verification gaps | false | Every matrix row and the generate → save path are pinned by tests that run | reject |
| VG other: `MAX_AI_KEYWORDS` re-exported from `ai/index.ts` but imported nowhere outside ai | low | grep finds no importer; dead code by CLAUDE.md, fix is a deletion | patch |
| BH1 / BH2: `Norway` in the recorded Claude answer becomes `norway`; alt text is not evidence | false | This follows the frozen proper-noun decision the user chose; widening the evidence changes that decision | reject |
| BH3 / EC1 / EC9: a Title Case title makes every title word evidence | low | Real, but prompt v3 asks for lower-case common nouns and both recorded Claude titles are sentence case; a fix adds a heuristic | reject |
| BH4 / EC3: an abbreviation period ("St. Olav") makes the next word a sentence start | low | Real but rare in model prose; a fix needs abbreviation handling | reject |
| BH5 / EC2 / EC10: all-caps common words ("SUNSET") are kept; first spelling wins | low | Follows the frozen rule (all-caps 2+ letters keep case); prompt v3 asks for lower case | reject |
| BH5b: test "trims and lower-cases common words" asserts "FJORD" is kept | low | `checks.test.ts:52` name contradicts its assertion; rename is direct | patch |
| BH6 / EC8: the seed-fixture edits contradict the AC "stored result the same" | low | The user chose the fixture edit; the Implementation Notes record it; the fix would edit this spec | reject |
| BH7: the proper-noun rule has no D-xxx | low | A process record, not code: `/wrap-up` writes decisions in the main folder's `docs/process/` | reject (noted for /wrap-up) |
| BH8: no record of what the checks changed | low | `rawOutput` is kept, so the change can be reconstructed; adding logging is new surface | reject |
| BH9: `messages/en.json` "(n of 15)" can drift from the constant | low | The Code Map says to leave the literal; no caller diverges today | reject |
| BH10: the 20-keyword test object is duplicated in two test files | low | Test-only style; no caller diverges | reject |
| BH11: new tests hard-code `"v3"` | false | The existing tests in both files assert `"v3"` the same way, and `PROMPT_VERSION` is pinned to `"v3"` by its own test | reject |
| BH12 / EC7: the alt-text cut can end in `—`, `(` or a quote | low | The trailing set `,;:–-` is fixed in the frozen block; prompt v3 asks for under 150 characters, so a cut is rare | reject |
| BH13a: `expect(a.ok && b.ok)` hides which provider failed | low | Cosmetic, direct fix | patch |
| BH13b: IIFE try/catch in a test; NFR-7 message not asserted | low | Style; the reason-to-message mapping is earlier work and unchanged | reject |
| BH14 / EC5 / EC6: no NFC normalisation; inner whitespace not collapsed | low | NFD "Tromsø" or "fishing  boat" escape the dedupe; one-line direct fix in `normalizeKeyword` | patch |
| BH15: the edited `saveAiResult` comment runs to ~125 characters | low | Direct rewrap | patch |
| EC4: a proper noun only at a sentence start is lower-cased | false | Exactly what the frozen decision says and the user accepted | reject |

## Design Notes

The check sits in `ai`, not in `saveAiResult`. AD-21 asks for shared checks on every provider's output, and putting them there lets a rejection become an ordinary `invalid_output` run, recorded with its raw answer. The cap is applied before the clash skip in `saveAiResult`. So when an AI keyword equals a shared one, fewer than 15 AI rows are stored. That is correct, because the term is already on the image.

## Verification

**Commands:**
- `npm test` -- expected: all pass, including the new tests
- `npm run lint && npm run typecheck` -- expected: clean
