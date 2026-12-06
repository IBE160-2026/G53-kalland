---
title: 'DW-5: ZIP entry names are NFC-normalised and safe to extract on Windows'
type: 'bugfix'
created: '2026-12-06'
status: 'done'
baseline_revision: '3f491ee63e9686318d9a2d96fafb0dede780677c'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      ZIP entry names ending in a dot or a space are kept, so Windows saves them without it and they can clash with another entry, and "CON .jpg" stays a device name.
    evidence: |-
      Pre-existing, not caused by this change: cleanEntryName only trims leading and trailing spaces of the whole name, never a trailing dot, and never a space before the extension. Windows Explorer drops a trailing dot or space when extracting, so "photo." lands as "photo" next to a real "photo", and "_aux." (from "aux.") lands as "_aux". The case-insensitive dedupe cannot see this. Needs an uploaded file name ending in a dot, which is rare. Found by the blind-hunter and intent-alignment layers.
    location: >-
      src/modules/downloads/zip-names.ts:31
    severity: low
---

<intent-contract>

## Intent

**Problem:** `zipEntryNames` (`src/modules/downloads/zip-names.ts`) removes only `/`, `\` and control characters. Two uploads named `café.jpg`, one in NFC and one in NFD, pass the case-insensitive dedupe as different names but look identical in the ZIP; and names with `: * ? " < > |` or a Windows device name (`CON`, `NUL.jpg`, …) may fail to extract on Windows.

**Approach:** In `cleanEntryName`, NFC-normalise the name first, then also remove `: * ? " < > |`, and finally rename a Windows reserved device name by putting `_` in front of it. Because cleaning happens before the dedupe, NFC/NFD twins collide and get `name (2).ext`. Extend the pure unit tests.

## Boundaries & Constraints

**Always:** Cleaning order: NFC normalise → remove separators, control characters and `:*?"<>|` → trim → empty or dot-only becomes `image` → reserved device name gets a `_` prefix. A name is a reserved device name when the part before its first dot equals, case-insensitively, `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9` or `LPT1`–`LPT9` (so `con`, `NUL.jpg`, `Com1.tar.gz` are reserved; `CONSOLE.jpg`, `COM10.jpg`, `myCON.jpg` are not). Every entry an NFC string; the existing dedupe contract (first keeps its name, later get `(n)`, never equal to another entry case-insensitively) unchanged. Existing tests keep passing.

**Never:** No change to `client-zip.ts`, the route, the stored file names in the DB, or the UI. No truncation to 255 bytes, no removal of bidi/format characters, no trailing dot/space handling (not part of DW-5's intent). Do not touch `docs/process/` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| NFC/NFD twins | `["café.jpg", "café.jpg"]` | `["café.jpg", "café (2).jpg"]`, both NFC | No error expected |
| NFD alone | `["café.jpg"]` | `["café.jpg"]` (NFC) | No error expected |
| Reserved characters | `['a:b*c?.jpg', 'q"<>|.png']` | `["abc.jpg", "q.png"]` | No error expected |
| Device names | `["CON", "nul.jpg", "Com1.tar.gz", "LPT9.png", "aux.", "CON:"]` | `["_CON", "_nul.jpg", "_Com1.tar.gz", "_LPT9.png", "_aux.", "_CON (2)"]` | No error expected |
| Not device names | `["CONSOLE.jpg", "COM10.jpg", "COM0.jpg", "myCON.jpg"]` | unchanged | No error expected |
| Renamed clashes with real | `["CON.jpg", "_CON.jpg"]` | `["_CON.jpg", "_CON (2).jpg"]` | No error expected |
| Only reserved chars | `["***", ":"]` | `["image", "image (2)"]` | No error expected |

</intent-contract>

## Code Map

- `src/modules/downloads/zip-names.ts:5` -- `zipEntryNames`: maps `cleanEntryName`, builds `real` (lower-cased cleaned names) and dedupes; unchanged apart from receiving better-cleaned names.
- `src/modules/downloads/zip-names.ts:27` -- `cleanEntryName`: the only function to change; its comment must name the new rules.
- `src/modules/downloads/zip-names.ts:1-4` -- header comment: mention NFC so "same name" is defined.
- `src/modules/downloads/zip-names.test.ts` -- existing pure Vitest tests; add one `it` per new matrix group.
- `src/modules/downloads/client-zip.ts:23` -- sole caller (`zipEntryNames(copies.map(c => c.filename))`); read-only.
- `vitest.config.ts` -- project config has a DB `globalSetup`; a pure file runs with a scratch config without it.

## Tasks & Acceptance

**Execution:**
- `src/modules/downloads/zip-names.ts` -- in `cleanEntryName`: `normalize("NFC")` first, add `:*?"<>|` to the removed set, then prefix `_` on a reserved device name; update both comments -- resolves DW-5.
- `src/modules/downloads/zip-names.test.ts` -- add tests for every matrix row -- proves NFC dedupe, character removal and device-name renaming.

**Acceptance Criteria:**
- Given two files whose names differ only in Unicode normalisation, when `zipEntryNames` runs, then the entries are distinct, both NFC, and the second carries ` (2)`.
- Given any input list, when `zipEntryNames` runs, then no entry contains `/ \ : * ? " < >` `|` or a control character, no entry's part before the first dot is a Windows device name, and all entries are distinct case-insensitively.

## Spec Change Log

## Review Triage Log

### 2026-12-06 — Review pass
- verdicts: 15 findings — high 0, medium 0, low 8, false 6, maybe-false 1
- findings:
  - `[low]` `[patch]` Blind: device-name list misses CONIN$, CONOUT$ and COM¹²³/LPT¹²³ — Windows reserves them too; extended WINDOWS_DEVICE_NAME, its comment, and the device-name test.
  - `[low]` `[defer]` Blind: trailing dot/space and "CON .jpg" gaps not recorded — pre-existing (the old cleaner kept them too); recorded in `deferred`.
  - `[false]` `[reject]` Blind: deleting `:*?"<>|` instead of replacing with `_` hurts readability — the intent says "strip" these characters; deleting is the instructed behaviour.
  - `[low]` `[reject]` Blind: no property-style test over a varied list for the "any input" AC — each property is proven by targeted cases and the existing distinctness test; a generator adds test machinery for no reachable defect.
  - `[low]` `[patch]` Blind: no test combines a case difference with NFC/NFD — added `["CAFÉ.jpg", "cafe\u0301.jpg"]` → `["CAFÉ.jpg", "café (2).jpg"]`.
  - `[maybe-false]` `[reject]` Blind: toLowerCase differs from NTFS/APFS case folding (ß, Turkish İ) — pre-existing and unchanged by this diff; would need a per-file-system comparison table to settle; if true only low.
  - `[false]` `[reject]` Blind: verification command not repeatable, conflicts with README test command — README's `npm test` still runs this pure file with the rest of the suite; the scratch config only skips the DB setup; the fix would edit this spec.
  - `[false]` `[reject]` Blind: nothing checks the ZIP marks names UTF-8 — yazl writes FILE_NAME_IS_UTF8 on every entry (node_modules/yazl/index.js:517,587), and media/zip.ts uses yazl's addReadStream.
  - `[low]` `[patch]` Edge: removing a character between a letter and a combining mark ("e:\u0301.jpg") leaves an NFD entry not deduped against "é.jpg" — confirmed with node; added a second normalize("NFC") after the removal and a test.
  - `[low]` `[patch]` Edge: superscript COM/LPT and CONIN$/CONOUT$ not caught — same root cause and fix as the first blind finding.
  - `[low]` `[patch]` Edge (claim): "every entry is NFC" not true after removal — same root cause and fix as the combining-mark finding.
  - `[low]` `[patch]` Edge (claim): AC "no device-name stem" not met for COM¹ — same root cause and fix as the first blind finding.
  - `[low]` `[patch]` Verification gap: PRN and mid-range digits untested — added "prn.pdf" → "_prn.pdf" and "com5" → "_com5".
  - `[false]` `[reject]` Intent: Windows extraction not verified at the archive level — the intent explicitly asks to extend the pure unit tests for zipEntryNames; the route test at images-routes.test.ts:680 already checks names reach the ZIP unchanged.
  - `[low]` `[defer]` Intent: trailing dot/space ("_aux.", "CON .jpg") unhandled — same root cause as the blind trailing-dot finding; shares its `deferred` entry.

## Design Notes

Prefix rather than suffix: `_CON.jpg` keeps the extension and the original spelling visible, and a prefix cannot create a new device name. The device check runs after trimming and character removal, so `CON:` and ` con ` are caught too. Windows also treats `CON .jpg` (space before the dot) as reserved; that relies on trailing-space handling, which is out of scope.

## Verification

**Commands:**
- `npx vitest run --config <scratch config: environment node, include ["src/modules/downloads/zip-names.test.ts"], no globalSetup>` -- expected: all pass.
- `npx tsc --noEmit` -- expected: no errors.
- `npx eslint src/modules/downloads` -- expected: no errors.

## Auto Run Result

Status: done

**Summary:** ZIP entry names are now NFC-normalised (before and after the character removal), so NFC and NFD spellings of the same name collide in the case-insensitive dedupe and the second gets ` (2)`. `cleanEntryName` also removes `: * ? " < > |` and puts `_` in front of a Windows device name (CON, PRN, AUX, NUL, CONIN$, CONOUT$, COM1-9, LPT1-9, COM/LPT with ¹²³; the part before the first dot, any case).

**Files changed:**
- `src/modules/downloads/zip-names.ts` -- `cleanEntryName` normalises, strips Windows-refused characters and renames device names; comments updated.
- `src/modules/downloads/zip-names.test.ts` -- 6 new tests covering every I/O matrix row plus the review cases (combining mark after removal, case + NFC, PRN, mid-range digits, superscript and CONIN$/CONOUT$).
- `_bmad-output/implementation-artifacts/spec-dw-5-zip-entry-name-normalisation.md` -- this spec.

**Review:** 15 findings. Patched 7 (all low, 4 root causes): NFC after removal, extended device-name list, PRN/mid-digit tests, case + NFC test. Deferred 2 (one entry, low, pre-existing): trailing dot/space handling. Rejected 6: deleting instead of replacing reserved characters (false, the intent says strip), property-style test (low, no reachable defect), toLowerCase vs file-system case folding (maybe-false, pre-existing, low if true), verification command (false), UTF-8 flag (false, yazl sets it on every entry), archive-level Windows test (false, the intent asks for pure unit tests).

**Follow-up review recommended:** false -- patched 0 high, 0 medium, 7 low.

**Verification:** `zip-names.test.ts` 12/12 pass with a scratch Vitest config without the DB global setup (this worktree has no `TEST_DATABASE_URL`); `npx tsc --noEmit` clean; `npx eslint src/modules/downloads` clean. The full README suite (Compose `unit` + `e2e`) was not run here.

**Residual risks:** Names ending in a dot or space still change on Windows extraction (deferred). No test checks an extracted ZIP on Windows itself; the guarantee rests on the pure function.
