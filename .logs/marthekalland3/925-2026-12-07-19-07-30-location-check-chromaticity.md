# Location check chromaticity (#78)

## 2026-12-07 kl. 19:07 — marthekalland3

### Task
Fix issue #78: the location check refused uploads whose ICC profile has Chromaticity tags ("Chroma**city**" matched "city"). Then, at the user's request, upload pilot images 11 and 12 again and add them to the prompt v3 results.

### Plan
- `bmad-build`, oneshot route: spec `_bmad-output/implementation-artifacts/spec-gh-78-location-check-chromaticity.md`.
- Replace the substring regex `LOCATION_TAG` with `isLocationTag()`, which matches the same checklist words as whole words of the tag name; update all callers; test with a JPEG whose ICC profile has a real `chrm` block.
- One Blind Hunter review pass, triage, patch.
- Hand run through the dev app built from the branch, following the procedure in `results.md` (Prompt v3).

### Result
- `7129a0d` fix(media): whole-word matcher in `src/modules/media/location-check.ts` (`gps` also as a word prefix, for `GPSDOP`), callers in `media/index.ts`, `images/generation.ts`, `tests/e2e/client-access.spec.ts`; `isLocationTag` classified in `role-assertions.test.ts`; test helper `makeJpegWithChromaticity()` in `src/test/images.ts`; tests for thumbnail, preview and client copy; README test count 1407.
- Review found a real regression in the first matcher (`GPSDOP`, `GPSHPositioningError` no longer matched); fixed and tested. Triage in the spec.
- Vitest 1407/1407 in the Compose test stack, lint and typecheck clean. Playwright not run locally (CI).
- `384e127` docs(research): 11.jpg and 12.jpg uploaded on the dev app (Claude, Haiku 5.5, medium, v3), both Ready; exported to `runs/2026-12-07-v3/generations.json`; notes in `results.md` (scores left for Marthe).
- The dev database was migrated from 15 to 20 migrations (it was behind `main`; the first rebuild with `--no-deps` skipped `migrate`, so login failed until it ran). The dev app is back on the mock provider but runs the fix-branch build.
- PR #160 (`Closes #78`). Closes the open item from 2026-11-29 (3-5-claude-prompt-v3).

### Open items
- Score pilot images 11 and 12 (1–3) in the Prompt v3 table of `results.md`.
- Rebuild the dev app from `main` after #160 is merged (`docker compose up --build`), so it no longer runs the fix-branch build.
