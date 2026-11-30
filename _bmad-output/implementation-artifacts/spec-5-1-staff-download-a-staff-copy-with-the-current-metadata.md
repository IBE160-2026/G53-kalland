---
title: "Story 5.1: Staff download a staff copy with the current metadata"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '15ca50a9131d78bd231f4b3e249101f660da2675'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Staff can correct an image's title, keywords, place and more in the app, but cannot get a file that carries those corrections (FR-34, UJ-1 climax). The metadata contract (AD-16, D-028, SC-16) has no writer yet.

**Approach:** A "Staff copy" button in the Details panel footer (panel and image page) links to a GET Route Handler behind the staff guard. It copies the latest original into `tmp/`, writes every current field from the image row through exiftool-vendored's write API, then streams the finished file as an attachment and deletes the temp file.

## Boundaries & Constraints

**Always:**
- Values come from the image row and `image_keywords`, never from the original's embedded metadata. A field that is empty in the row is removed from the copy, so re-reading the copy with `readEmbeddedMetadata` gives the row's values.
- Mapping: title → `XMP-dc:Title` + IIM `ObjectName` (2:05); description → `XMP-dc:Description` + IIM `Caption-Abstract` (2:120) + `EXIF:ImageDescription`; alt text → `XMP-iptcCore:AltTextAccessibility`; keywords → `XMP-dc:Subject` + IIM `Keywords` (2:25); date taken → `EXIF:DateTimeOriginal` (+ `OffsetTimeOriginal` when the row has one) + `XMP-photoshop:DateCreated`; GPS → EXIF GPS lat/lon with refs; place name → `XMP-iptcCore:Location` (no IIM: Sub-location is 32 bytes).
- JPEG gets IIM with `IPTC:CodedCharacterSet = UTF8`; PNG gets XMP and EXIF, no IIM.
- IIM limits (D-028): title 64, description 2000, keyword 64 bytes. One exported, unit-tested function shortens at the last whole word that fits, else at the last whole character, always valid UTF-8. A keyword over 64 bytes is left out of IIM only. XMP and EXIF keep full values.
- Control characters are removed first (`stripControlCharacters`, multi-line for description). Values are passed only as `exiftool.write` tag values, never in `writeArgs` or a command line.
- Headers: `Content-Type` from the file version, `Content-Disposition: attachment` with the original file name (ASCII fallback + `filename*=UTF-8''`), `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`. The copy is complete before the first byte streams. A build error returns `toErrorResponse` and nothing partial. The temp file is deleted after streaming or on error.
- Button: shown in view mode when the image has a file. Primary when there is no Publish button, else secondary after Publish. Download icon, label "Staff copy" in `messages/en.json`.

**Never:**
- No change to the stored original, derived files or database. No caching, no new table or migration. No client copy or location stripping (Story 5.2). No action-log entry (Epic 6).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Edited JPEG | row title differs from embedded title | copy has the row title in XMP and IIM | N/A |
| SC-16 | title 40 × "æ", keyword of 70 bytes | XMP: full title and keyword; IIM: 32 × "æ", keyword absent | N/A |
| PNG | PNG image | XMP + EXIF written, no IIM tags | N/A |
| Cleared field | row GPS null, original has GPS | copy has no GPS | N/A |
| Hostile text | title `"-all= $(rm -rf /)\u0007"` | written literally without the control char | N/A |
| Not found | unknown/malformed id, or no file version | 404 JSON | `toErrorResponse` |
| Contact | contact session | 403 | staff guard |
| Write fails | exiftool error | 500 with the generic message, temp file gone | logged |

</frozen-after-approval>

## Code Map

- `src/modules/media/embedded.ts` -- the reader and tag names (`READ_ARGS`). Reuse it to verify copies in tests. Do not change it.
- `src/modules/media/files.ts` -- `originalKey(id)`. Temp keys are `tmp/<uuid>` (startup `clearTempFiles` sweeps leftovers). `getFileStore()` + `localPath`, `put`, `delete`. Only media touches the store.
- `src/modules/media/index.ts` -- public API; export the new builder and its field type.
- `src/modules/shared/text.ts` -- `stripControlCharacters`. Add `shortenToBytes` here or in media.
- `src/modules/images/uploads.ts:255` `getDerivedFile` -- latest file version query (`createdAt desc, id desc`) to mirror. Image fields: `src/db/schema/images.ts` (`filename` l.64, `title`/`description`/`altText` l.71–75, `dateTaken`/`dateTakenOffset` l.78–79, `latitude`/`longitude`/`placeName` l.87–90, `fileVersions.mediaType` l.135, `imageKeywords` l.150).
- `src/modules/downloads/index.ts` -- empty stub. The staff-copy use case lives here (AD-19).
- `src/app/api/images/derived-file.ts` -- pattern for uuid check, `Readable.toWeb`, headers and `toErrorResponse`. `src/modules/auth/guards.ts:21` `requireStaff`.
- `src/app/(staff)/library/details-panel.tsx:550-570` -- view-mode footer (Publish, Edit). It covers the panel and `/library/[imageId]`.
- Route tests: `src/app/api/images/images-routes.test.ts` (`as(user)`, `context(id)`). Fixtures: `src/test/images.ts` (`makeJpeg`, `makePng`, `withTags`, `useTempFileStore`). The new route is picked up by `tests/e2e/route-tree.ts` and `role-separation.spec.ts` (contact → 403) and `src/app/route-handlers.test.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/shared/text.ts` (+ test) -- `shortenToBytes(value, maxBytes)` -- the D-028 rule in one tested function.
- [x] `src/modules/media/copy-metadata.ts` (+ `.test.ts` with real ExifTool) -- `buildStaffCopy(fileVersionId, mediaType, fields)`: copy the original to `tmp/`, write the mapped tags with `-overwrite_original`, return `{ stream, size, cleanup }`. Tests cover each matrix row at media level plus an unchanged original hash.
- [x] `src/modules/images` -- `getStaffCopySource(actor, imageId)`: `assertStaff`, row fields + keywords + latest version, else `NotFound`. Classify it in `src/modules/role-assertions.test.ts` if required.
- [x] `src/modules/downloads/staff-copy.ts` + `index.ts` -- `staffCopy(actor, imageId)` = source → build.
- [x] `src/app/api/images/[id]/staff-copy/route.ts` (+ cases in a route test) -- GET, `requireStaff()` first, headers as above, cleanup on stream end, cancel or error.
- [x] `details-panel.tsx`, `messages/en.json` -- the Staff copy button (`<a href download>` styled as a button).
- [x] `tests/e2e/library.spec.ts` -- Ida edits a title, presses Staff copy in the panel and on the image page, and the downloaded file carries the new title and the original file name.

**Acceptance Criteria:**
- Given staff in view mode, when they press Staff copy, then the browser downloads the file under its original name with the current metadata, and the stored original's bytes are unchanged.
- Given an image in edit mode or with no file yet, then no Staff copy button is shown.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | EC/BH: stale alternate date tags (`IPTC:DateCreated`/`TimeCreated`, `XMP-exif:DateTimeOriginal`, `XMP-xmp:CreateDate`, `EXIF:CreateDate` kept when the date is corrected) survive beside the row date | medium | `staffCopyTags` only sets or clears `EXIF:DateTimeOriginal`/`OffsetTimeOriginal`/`XMP-photoshop:DateCreated`; other date tags pass through, so a tool reading IIM shows the old date. Breaks "values come from the image row" | patch |
| 2 | BH/EC: other XMP-exif GPS tags and IIM in a PNG that already had IIM pass through | medium | Only `GPS:all` and two XMP-exif tags are cleared; a PNG never gets IIM written or cleared. Same root cause as #1 (alternate tags of row fields not replaced) | patch (with #1) |
| 3 | BH: no test where the original has one position and the row another | medium | Verified: the tests cover only "no GPS → row GPS" and "GPS → none" | patch (with #1) |
| 4 | EC (claim): the copy does not carry only current values | medium | Same root cause as #1 | patch (with #1) |
| 5 | EC: a title whose first grapheme exceeds 64 bytes writes an empty IIM `ObjectName` | low | `shortenToBytes` returns "" and the tag is set to ""; a direct `|| null` fixes it | patch |
| 6 | BH: the `hasFile` comment says "size" but checks width | low | The comment is inaccurate; a direct correction | patch |
| 7 | BH/VG: `attachmentDisposition` has no unit test for quotes, backslashes, control characters or an empty name | medium (VG pre-verified) | Only one indirect case in the route test | patch |
| 8 | VG: nothing tests that the Staff copy link is absent for an image with no file | medium (VG pre-verified) | The `details-panel.test.ts` uploading case does not check the footer | patch |
| 9 | BH: the route test misses the not-logged-in case | low | Other file routes test the `/login` redirect; one direct test case | patch |
| 10 | BH/EC: HEAD request or a body never read leaves the temp file until restart | low | Browsers send GET for `<a download>`; a cancelled body cleans up (tested). Fix needs a HEAD branch; the startup sweep clears leftovers. Rejected: unlikely, fix adds a branch | reject |
| 11 | EC: `Readable.toWeb`/`new Response` throwing after the build leaks the temp file | low | Neither throws for a valid Readable; fix adds a guard. Rejected | reject |
| 12 | EC: many concurrent large copies fill `tmp/` | low | Staff-only, a handful of users; fix needs a semaphore. Rejected | reject |
| 13 | BH: a failed download shows no in-app message (`<a download>`) | low | Errors happen only for a broken original (500) or a deleted image (404); the browser reports a failed download. A fetch-based download is a new component. Rejected; raised with the user | reject |
| 14 | BH: `CodedCharacterSet` is written when no IIM field is | low | Harmless, the reader ignores it; fix adds a branch. Rejected | reject |
| 15 | BH: empty-name fallback `"image"` has no extension | low | Upload file names are never empty (`createUploadRows` requires them). Rejected | reject |
| 16 | BH: `width !== null` is a fragile proxy for "file stored" | false | `width` is set in the same transaction that inserts the file version and stores the original (`uploads.ts:190-226`) | reject |
| 17 | BH: file name and media type disagree after replacing a file | false | `PUT /file` only accepts an image in `uploading`, so an image has one file version and one format | reject |
| 18 | BH: latest version may lack its stored original | false | The version row and `storeStagedFiles` run in one transaction (`uploads.ts:190-226`) | reject |
| 19 | EC: half a position or one out of range on the row | false | `updateDraftField` validates the pair and the ranges (`edit.ts:101-104`); the embedded reader keeps only a valid pair | reject |
| 20 | EC: leading whitespace makes `shortenToBytes` cut mid-word | false | Every value passes `stripControlCharacters`, which trims, before shortening | reject |
| 21 | EC: IPTC City/Country/Sub-location from the original survive | false | They are not app fields; a staff copy keeps all location by design (FR-34). Clearing them would remove data staff expect | reject |
| 22 | BH: no planning trail in the diff | false | The spec, epic context and sprint status are on the branch; the reviewed diff covered code only | reject |

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: clean
- `npm test` -- expected: all pass, including the new unit, media and route tests
- `npm run test:e2e` -- expected: all pass, including the new library test and the contact-403 check for the new route
