---
title: 'Location check refuses images whose ICC profile has Chromaticity tags (#78)'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The location checklist (`LOCATION_TAG` in `src/modules/media/location-check.ts`, AD-17) matches tag names as substrings, so the ICC `chrm` tags that thumbnails and previews keep (`ICC-chrm:ChromaticityChannels`, `ChromaticityColorant`, `ChromaticityChannel1–3`) hit on "city" in "Chroma**city**". `stageDerivedFiles` then refuses the upload as `unsafePreview` although the image has no location data (issue #78, found with pilot images 11 and 12 in the Story 3.5 hand run).

**Approach:** Match the checklist against the whole words of a tag name (split at group separators, hyphens, camelCase and letter/digit boundaries), not substrings, and use that matcher everywhere the checklist is used. Prove it with a test that derives a thumbnail from a JPEG whose ICC profile has a real `chrm` block, plus the existing GPS/location tests still finding their tags.

</frozen-after-approval>

## Implementation Notes

- `location-check.ts`: replace the exported `LOCATION_TAG` regex with `isLocationTag(name)`. The name is split into lower-case words (`XMP-iptcExt:LocationShownCity` → `xmp iptc ext location shown city`, `IFD1:ThumbnailImage` → `ifd 1 thumbnail image`) and tested against `\b(gps|location|city|province|state|country|thumbnail image|preview image)\b`. Same checklist words as before; only the matching changes. `IDENTIFYING_TAG` is unchanged (no false positive reported; stay on task).
- Callers updated to the function: `src/modules/media/index.ts` (export), `src/modules/images/generation.ts` (place-name filter on text-input labels such as "GPS"), `tests/e2e/client-access.spec.ts` (`isLeak`).
- Trade-off, decided here: a location word glued to another word in all lower case (e.g. a hypothetical `XMP-foo:gpslatitude`) no longer matches. ExifTool names tags in CamelCase, derived files keep only the ICC profile, and client copies keep only the FR-35 whitelist, so the fail-closed check still covers every tag those files can carry. Worth a decision entry at wrap-up (checklist matching rule, AD-17).
- Test: `src/test/images.ts` gets `withChromaticityProfile(jpeg)`, which re-embeds the JPEG's ICC profile with a hand-built `chrm` tag (ExifTool cannot write ICC tags; sharp's built-in profiles have no `chrm`). Prototyped: both the JPEG and a `keepIccProfile()` WebP read back `ICC-chrm:ChromaticityChannels`, `…Colorant`, `…Channel1–3`.
- Callers needed one more change: `src/modules/role-assertions.test.ts` requires every exported module function to be classified, so `isLocationTag` is listed as exempt (pure check).
- README: Vitest count updated to 1407 (it said 1397; the suite on `main` already had 1403, this change adds 4).
- Verified: Vitest in the Compose test stack 1407/1407 passed, `npm run lint` and `npm run typecheck` clean. Playwright not run locally (one renamed import and a comment in `client-access.spec.ts`); CI runs it on the PR.
- Corrections to the notes above: the test helper is named `makeJpegWithChromaticity()` (it builds the JPEG itself), and after review the pattern is `\bgps|\b(?:location|city|province|state|country|thumbnail image|preview image)\b`, because `gps` must also match glued to a capital run (`GPSDOP`).
- Out of scope (manual, needs the pilot files and an API key): re-uploading pilot images 11 and 12 and adding them to the prompt v3 results, as the issue asks after the fix.

## Review Triage Log

Blind Hunter, one pass (Edge Case Hunter and Acceptance Auditor layers not configured for oneshot).

- `GPSDOP` / `GPSHPositioningError` no longer matched (a capital run stays one word) — **high**, patched: `gps` now also matches as a word start; both names added to the positive test list.
- Client-copy path (`findClientCopyLeaks`) not tested with a `chrm` profile, although client copies keep `ICC_Profile` — **medium**, patched: new `findClientCopyLeaks` test on `makeJpegWithChromaticity()`.
- Only the thumbnail checked; `stageDerivedFiles` checks the preview too — **low**, patched: the test checks both derived files. A further upload-level test in `uploads.test.ts` was rejected: staging only calls `findLocationTags` on these two files.
- README count "does not add up" — **false**: the number comes from running the suite (1407); the old 1397 was already stale on `main`.
- `XMP-xmpRights:WebStatement` (a "state" false positive named in an earlier review) untested — **low**, patched: added to the negative list. `ExifIFD:SubjectLocation` still matches "location" — **low**, rejected: same as before the change, and neither derived files nor client copies (FR-35 whitelist) carry it.
- `docs/pre-freeze-review.md:48` says `LOCATION_TAG` is unchanged — **false** as a defect: it is a dated review snapshot, not living documentation; left as is.
- `IDENTIFYING_TAG` still a substring match and the e2e comment says "the same patterns" — **low**, patched the e2e comment ("the same checks"); `IDENTIFYING_TAG` left out of scope (no false positive reported).
- No decision entry for the new matching rule — **medium**, deferred to `/wrap-up`: decisions live in the main folder's `docs/process/` and never go in a code PR (D-013).
- `makeJpegWithChromaticity` has no guard against a P3 profile that already has `chrm` — **low**, rejected: the test asserts the `chrm` tags are present, and a second `chrm` entry would not change what it proves.

## Hand run after the fix (2026-12-07)

Pilot images 11 and 12 uploaded through the dev app built from this branch (Claude, `claude-haiku-5-5`, medium, v3): both passed the location check and are Ready. Exported to `research/pilot-haiku-metadata-2026-10-28/runs/2026-12-07-v3/generations.json`; notes in the Prompt v3 section of `results.md`, scores left for Marthe. The dev database was migrated from 15 to 20 migrations on the way (it was behind `main`), and the dev app was put back on the mock provider afterwards.
