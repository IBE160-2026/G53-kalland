---
title: 'sharp input limits: 100 MP limit, fixed concurrency and a clear upload message'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
baseline_commit: '91fb3d4653e28ccd755eaddd7dbce7fe8a7cd5bd'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/security-review.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The 12-07 security review's note: `derive.ts` and `ai-input.ts` rely on sharp's default `limitInputPixels` (about 268 MP). A 50 MB PNG at that size decodes to about 1 GB, twice in parallel plus once for the AI input, so memory use is unpredictable. Today such a file is either decoded in full or, above 268 MP, refused as "damaged", which is wrong. D-137 decided to fix it before the freeze.

**Approach:** One media helper opens every image for sharp with `limitInputPixels` of 100 MP (100,000,000 pixels), and the media module sets sharp's `concurrency` to a fixed 1. Before decoding, `deriveImages` reads the size from the header and refuses a file over 100 MP with a new rejection reason `tooManyPixels`, shown as "{name} was not uploaded: it is larger than 100 megapixels."

## Boundaries & Constraints

**Always:** The pixel check counts width × height from the header, so orientation does not matter, and exactly 100,000,000 pixels is accepted. The check reads the header with no pixel limit, so a file above sharp's own default (268 MP) is also `tooManyPixels`, not `damaged`. The sharp limit stays on every decode as a backstop. A refused file leaves no row and no files (as other rejections). The message lives in `messages/en.json`; the PRD (FR-8, NFR-7 table) and epics.md get the new reason.

**Never:** Do not change the 50 MB byte limit, the drop zone text, the derive sizes, or the order of the two derives (`Promise.all` stays). Do not add a decode queue or change `UV_THREADPOOL_SIZE`. Do not touch `docs/process/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Normal upload | JPEG/PNG ≤ 100 MP | Works as today | N/A |
| Exactly at the limit | width × height = limit | Accepted | N/A |
| Over the limit | header 10,001 × 10,000 | Upload refused, 422 `{ status: "rejected", reason: "tooManyPixels" }`, row and tmp files deleted | Row shows "x.png was not uploaded: it is larger than 100 megapixels." |
| Over sharp's default | header 20,000 × 20,000 (400 MP) | Same `tooManyPixels`, not `damaged` | Same |
| Damaged under the limit | truncated PNG | `damaged` as today | Same as today |

</frozen-after-approval>

## Code Map

- `src/modules/media/derive.ts` -- `deriveImages` calls `sharp(file).metadata()` then two `derive` pipelines in `Promise.all`; all errors become `MediaRejected("damaged")`. Add the pixel pre-check here (throw `tooManyPixels` outside the `damaged` catch) and open images through the new helper.
- `src/modules/media/ai-input.ts:12` -- `makeAiInput`, a third decode. Open through the helper (backstop only: uploads above the limit are already refused).
- New `src/modules/media/sharp.ts` -- `MAX_INPUT_PIXELS = 100_000_000`, `sharp.concurrency(1)` at module load, and `openImage(file, limitInputPixels = MAX_INPUT_PIXELS)`. Not exported from `index.ts` (internal to media).
- `src/modules/media/errors.ts` -- add `"tooManyPixels"` to `MediaRejectionReason`.
- `src/modules/images/uploads.ts:39` -- `REJECTION_STATUS.tooManyPixels = 422`. `UploadRejected` and the route already pass any reason through; `upload-queue.tsx:91` maps `upload.rejected.${reason}` generically.
- `messages/en.json` `upload.rejected` -- add `tooManyPixels`.
- Tests that list the reasons: `src/modules/images/uploads.test.ts:560-572`, `src/messages.test.ts` (NFR-7 PRD table).
- `src/test/images.ts` / `tests/e2e/png.ts` -- PNG helpers; add one that claims a size in IHDR with a tiny IDAT (no 100 MP buffer in tests).
- Probed in the deps image (sharp 0.35.5, glibc): `metadata()` enforces `limitInputPixels` too ("Input image exceeds pixel limit"), so the pre-check must pass `limitInputPixels: false`. Default `concurrency()` is already 1 there (10 CPUs, no jemalloc), but depends on the platform.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/media/sharp.ts` -- new helper, constant and fixed concurrency, with a comment citing the review note and D-137.
- [x] `src/modules/media/derive.ts`, `ai-input.ts`, `errors.ts` -- pre-check with `limitInputPixels: false`, `tooManyPixels`, open via `openImage`; `deriveImages(file, maxPixels = MAX_INPUT_PIXELS)` like `receiveUpload`'s `maxBytes`.
- [x] `src/modules/images/uploads.ts`, `messages/en.json` -- status and message.
- [x] Tests: `media.test.ts` (at-limit accepted, one over refused with a low `maxPixels`; a 400 MP header refused as `tooManyPixels`; `sharp.concurrency()` is 1 after importing media); `uploads.test.ts` (the `it.each` rejection table gets `tooManyPixels`; message lists); `messages.test.ts`; `tests/e2e/upload.spec.ts` (an over-limit PNG shows the message, the other file still uploads).
- [x] Docs: PRD 2026-11-18 FR-8 and NFR-7 row, its addendum's size note, `epics.md` FR-8 lines 46/145/602, AD-16 (derived files: 100 MP limit, concurrency 1), `docs/security-review.md` Decisions "Note" → fixed on `fix/sharp-input-limits` (D-137). README test counts after the full run.

**Acceptance Criteria:**
- Given staff upload a PNG whose header says 20,000 × 20,000, when the upload completes, then the row says "<name> was not uploaded: it is larger than 100 megapixels." and no full decode is attempted.
- Given the app runs on any platform, when the media module loads, then `sharp.concurrency()` is 1.

## Design Notes

422, not 413: the request body is within the byte limit; the content is what cannot be processed. Concurrency 1 matches what the Docker image already uses, so the scale and AI timing measured in Story 7.2 still hold. The drop zone keeps saying "up to 50 MB each": 100 MP is above every common camera (45–61 MP, addendum), so the limit only refuses unusual files, and the message explains it.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` (in Compose) -- expected: clean
- The README test command, as its own Compose project if `crm-dam-test` is busy -- expected: all pass

## Implementation Notes

- Implemented directly in the main session, not by a subagent: the investigation was already in context.
- `sharp.ts` exports `openImage` and `readHeader` (the header read with `limitInputPixels: false`); `deriveImages` takes its oriented size from that same header read, so there is still one metadata call.
- Test helpers: `withPngSize` (`src/test/images.ts`) patches IHDR and its CRC in a small PNG; `makePngClaimingSize` (`tests/e2e/png.ts`) builds the same through the file's own `chunk`. The pixel data stays small, so a decode would fail as `damaged`: getting `tooManyPixels` proves the file was not decoded.
- Also added a route test: PUT answers 422 `tooManyPixels` for 10,000 × 10,001.
- Verified as Compose project `crm-dam-sharp` (`crm-dam-test` was in use): lint and typecheck clean; unit 1466/1466 (93 files). E2E: first run 274 passed, 1 failed, 14 did not run: the failure was DW-18 (`checkout.spec.ts:308`, the Licences ZIP test, a known flake). A rerun without `--build` used `crm-dam-app:local`/`crm-dam-e2e:local` images that another worktree had just rebuilt (its Settings test expected F7's "1,000,000"), so it says nothing about this branch. The rerun with `--build` passed 289/289, including the new upload test. README counts set from these runs.
- After review pass 1: the patches below; lint and typecheck clean, unit 1467/1467 (93 files). Mutation check: with `sharp.concurrency(1)` and the `limitInputPixels` in `openImage` removed, the two new tests fail and the other 39 media tests pass. E2E was not rerun: the only e2e change after the 289/289 run is a comment in `tests/e2e/png.ts`.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap). The spec was left out of the review diff on purpose.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | The concurrency test passes without `sharp.concurrency(1)`, because sharp's glibc default is already 1 in Docker/CI (verification-gap, blind-hunter) | medium | The spec's own probe showed the default is 1 there | patch: set 4, `vi.resetModules()`, import `./sharp` again, expect 1; fails without the line |
| 2 | The `openImage` backstop is untested; `makeAiInput` could go back to `sharp(file)` with every test passing (verification-gap, blind-hunter) | medium | `ai-input.test.ts` had only under-limit cases, and `deriveImages`' pre-check hides the backstop in `derive` | patch: an `ai-input.test.ts` case expecting `/pixel limit/`; fails without the limit |
| 3 | `security-review.md` Note body still says the code relies on sharp's default | low | The table said fixed and the body said otherwise | patch: a Resolution paragraph |
| 4 | Two parallel decodes per upload and no cap across uploads remain; the docs claim more (edge-case-hunter, blind-hunter) | low | True; the frozen Never keeps `Promise.all` and adds no decode queue. AD-16's "one thread per image" is correct | patch: record the remaining worst case as accepted in the Resolution |
| 5 | An original stored before this change at 100–268 MP fails AI generation as `unavailable`, and retry fails the same way (edge-case-hunter, blind-hunter) | low | Real only for originals uploaded before the limit; seed images are small and v1 has no production data. The fix adds a branch and a reason | reject |
| 6 | The epics.md AC's test note does not mention the forged-size file | low | Direct wording fix | patch |
| 7 | The e2e `makePngClaimingSize` offsets are unexplained, and it duplicates `withPngSize` | low | The unit helper builds on sharp, the e2e file on node:zlib only | patch: a comment explaining the offsets and why there are two |
| 8 | The README Vitest list does not mention the new tests | low | Direct wording fix | patch |
| 9 | The spec is not in the diff, and its Tests/Docs boxes are unticked | false | Left out of the diff on purpose; the boxes were missed by a bulk replace and are now ticked (bookkeeping, not a code fix) | reject |
| 10 | The UX docs (drop zone "up to 50 MB each") disagree with FR-8 | false | The frozen Never keeps the drop zone text; the UX docs quote that text and do not state the limits; NFR-7 owns the rejection messages | reject |
| 11 | `Metadata.width`/`height` might be optional, so the product could be NaN (edge-case-hunter note, not filed) | false | `tsc --noEmit` passes with strict types on `header.width * header.height` | reject |
