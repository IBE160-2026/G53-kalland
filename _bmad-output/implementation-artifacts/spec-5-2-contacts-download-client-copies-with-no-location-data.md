---
title: "Story 5.2: Contacts download client copies with no location data"
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '6d34437bb4d7dc4c228f2f34bdb961f914edc6ef'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Contacts see a disabled Download on their own images (4.5 placeholder). They cannot get a file, and nothing yet guarantees a file leaving the agency carries no location (FR-34 client copy, FR-35, FR-36, SC-6, NFR-10).

**Approach:** Download on an own image (A3, A4, A6, A8, A10, A12) POSTs to a contact Route Handler that checks `Origin`, asks `getClientImage`, and has `downloads` build a client copy in `tmp/`: strip all metadata, copy back the whitelist from the original, write the current agency fields from the row, then check the copy for leaks. It streams only a complete copy that passed.

## Boundaries & Constraints

**Always:**
- Pixels untouched: only ExifTool metadata writes, never re-encoding. The stored original never changes.
- Whitelist copied back from the original: copyright notice, creator, credit line, camera make/model, lens make/model, exposure (exposure time, f-number, ISO, focal length, exposure program/compensation, metering, flash), ICC profile, EXIF `Orientation`. No lens or body serial numbers, owner names or maker notes.
- From the row (D-085): title, description, alt text, keywords (same mapping and IIM shortening as the staff copy) and date taken (+ offset). Never GPS or place name. A place name staff typed into an agency field stays.
- Fail closed: after the build, `media` rejects the copy if it has any location tag (section C: GPS in EXIF/XMP, City/Sub-location/State/Country, `Iptc4xmpCore:Location`, `LocationShown`/`LocationCreated`), an embedded thumbnail or preview, a maker note, serial number or owner name. A hit or build error → error response with a plain message, nothing streamed, temp file deleted, error logged.
- Only `image.own` downloads here. Any other visible image, an invisible or unknown one → 404 (`NotFound`, never 403).
- Same headers and cleanup as the staff copy (`attachmentDisposition`, `private, no-store`, nosniff).
- Panel: own rows get an enabled Download (primary). It fetches the POST, saves the blob under the server's file name, and shows a plain inline error (`role="alert"`) on failure. A1 (free, not own) keeps the disabled placeholder until 5.3. Strings in `messages/en.json`.
- Seed: the three location files (`gpsJpeg`, `thumbnailJpeg`, `locationPng`) get `licensedTo: ["fjordkaffe"]`, so a contact downloads them as own images through the real route.

**Never:**
- No licence written (5.3), no GET download for contacts, no caching, no new table or migration, no action-log entry, no ZIP.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| SC-6 JPEG | seed GPS+City JPEG, own | copy has no GPS, no City/Country in EXIF/XMP/IPTC | N/A |
| SC-6 thumbnail | seed JPEG with EXIF thumbnail | copy has no ThumbnailImage/PreviewImage | N/A |
| SC-6 PNG | seed PNG with XMP GPS/City | copy has none of them | N/A |
| Whitelist | JPEG with Copyright, Artist, Make, Model, LensModel, ExposureTime, ICC, Orientation 6, SerialNumber, OwnerName, MakerNote | whitelist kept, serial/owner/maker note gone, pixels' hash of decoded image equal | N/A |
| Agency fields | row title/keywords edited, place name in description | copy has the row values incl. the place name text | N/A |
| Leak found | checker reports a location tag | 500 plain message, nothing streamed, temp gone | `toErrorResponse` |
| Not own | A1, A2, A5 | 404 | NotFound |
| Not visible / unknown | A7, A9, A13, bad uuid | 404 | NotFound |
| Bad Origin | foreign or missing Origin | 403, no build | `assertSameOrigin` |
| Staff / anonymous | staff session / none | not served (guard) | `requireContact` |

</frozen-after-approval>

## Code Map

- `src/modules/media/copy-metadata.ts` -- `staffCopyTags` (:72), `buildStaffCopy` (:126), `BuiltCopy`. Extract the agency-field + date part of `staffCopyTags` so both copies share it; keep staff behaviour identical (its tests must still pass). Add `buildClientCopy(fileVersionId, mediaType, fields)`: copy to `tmp/`, `exiftool.write` with `-all=` then `-tagsFromFile @` + fixed whitelist tag names (constants, never values) and `-overwrite_original`, then the agency tags, then the leak check.
- `src/modules/media/location-check.ts:8` `findLocationTags` -- reuse; add a stricter client checker (location + `makernote|serialnumber|ownername`, `LocationShown/Created`, `Sub-location`). Upload use stays unchanged.
- `src/modules/media/index.ts` -- export `buildClientCopy`; classify in `src/modules/role-assertions.test.ts` `EXEMPT` (:117).
- `src/modules/access/client-images.ts:149` `getClientImage`; `ClientImage.own` (`visibility.ts:20`). It lacks filename/mediaType/dateTaken etc.: add `images.getClientCopySource(actor, imageId)` next to `src/modules/images/staff-copy.ts:17` (asserts contact, uses `getClientImage` for the decision, null → `NotFound`, `!own` → `NotFound`).
- `src/modules/downloads/staff-copy.ts` -- pattern; add `client-copy.ts` `clientCopy(actor, imageId)`, export, classify `CONTACT_ONLY` (:97).
- `src/app/api/images/[id]/staff-copy/route.ts` + `src/app/api/images/attachment.ts` -- pattern for the new `src/app/api/images/[id]/client-copy/route.ts` (POST; `requireContact()` first, then `assertSameOrigin` inside try as in `[id]/file/route.ts:21-23`).
- `src/app/(client)/find-images/client-details-panel.tsx:125-142` -- placeholder; split own vs free (A1).
- `messages/en.json:403-408` `findImages.download.*` -- `soon` stays for A1; add error strings.
- `src/db/seed/fixture.ts:87-89` -- add `licensedTo`; `src/db/seed/fixture.test.ts:50-62` checks the originals still carry location.
- Tests: `src/test/images.ts` (`makeJpeg({orientation, icc})`, `withTags`, `useTempFileStore`), `media.test.ts:103` orientation pattern, `src/app/api/images/images-routes.test.ts:253`, `tests/e2e/client-access.spec.ts:39,111` (row matrix), `tests/e2e/helpers.ts:12` `loginAs`.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/media/location-check.ts` (+ test) -- client leak checker.
- [x] `src/modules/media/copy-metadata.ts` (+ `.test.ts`, real ExifTool) -- shared agency mapper, `buildClientCopy`; test every matrix row at media level, the three seed files, decoded-pixel equality, Orientation kept, original hash unchanged, a forced leak rejects and cleans up.
- [x] `src/modules/images` + `src/modules/downloads` -- `getClientCopySource`, `clientCopy`; role-assertion lists.
- [x] `src/app/api/images/[id]/client-copy/route.ts` (+ route tests) -- POST, guard, Origin, headers, cleanup, 404/403 cases.
- [x] `src/db/seed/fixture.ts` -- licences for the three location files.
- [x] `client-details-panel.tsx`, `messages/en.json` (+ component test) -- enabled Download for own rows with inline error.
- [x] `tests/e2e/client-access.spec.ts` -- per row: own rows download (200), others 404; a contact downloads the three seed location files and each copy has no location, thumbnail, maker note, serial or owner; their preview and thumbnail are also clean.

**Acceptance Criteria:**
- Given a contact on an own image's panel, when they press Download, then the browser saves the file under its original name with the current agency fields and no location data.
- Given a portrait with EXIF orientation, when it is downloaded as a client copy, then it opens upright.
- Given the download fails, then the panel shows a plain error and no file is saved.

## Implementation Notes

- **Access decision lives in `downloads`, not `images`.** The Code Map had `images.getClientCopySource` call `access.getClientImage`, but `access` already imports `images`, and AD-3 forbids cycles. So `downloads.clientCopy` calls `getClientImage` (null → `NotFound`) and passes the result to `images.getClientCopySource(actor, { id, own })`, which asserts the contact role and answers `NotFound` for `!own`. It returns `AgencyFields` only (no latitude, longitude or place name), so a client copy cannot be given a location.
- **Two ExifTool writes.** exiftool-vendored puts tag assignments before `writeArgs`, so `-all=` would wipe the agency tags written in the same call. The first write is `-all=`, `-tagsFromFile @` and the whitelist; the second writes the agency tags (shared with the staff copy through `agencyTags`).
- **IIM charset.** For a JPEG the first write also sets `IPTC:CodedCharacterSet=UTF8` before the copy-back, so a copyright notice or creator copied from a Latin-1 IIM original is re-encoded as UTF-8 instead of being mislabelled by the agency write that follows.
- **Leak check reads `-G0:1`** so maker-note tags are caught by their family-0 group (`MakerNotes:…`) whatever the maker. A hit is logged with the tag names and thrown as a plain error (500, `errors.unexpected`).
- **Seed licences for free images** are granted as `free_download` at 0, not as purchases at 90 USD; Fjordkaffe's own images go from 6 to 9 (My images e2e counts updated) and Ida sees 8 licences on a fresh start (README updated).
- The panel's fetch logic is in `client-download.ts` (unit-tested without a browser); the button is `client-download-button.tsx`. A1 keeps the disabled placeholder.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | EC (+claim): an expired session redirects to /login; fetch follows it and the panel saves the login HTML as "image" with no error | medium | `requireContact` redirects (route test "sends a request without a session to Login"); `fetchClientCopy` uses default `redirect: "follow"` and accepts any 200. Breaks the AC "no file is saved" | patch |
| 2 | EC: a 200 with a non-image body is saved | medium | Same root cause as #1 (no check that the answer is the file) | patch (with #1) |
| 3 | EC: object URL revoked with `setTimeout(0)` may cancel the save in some browsers | low | Known browser behaviour; the fix is a one-value change | patch |
| 4 | VG: no client-copy test cancels the body, so cleanup on cancel is unverified | medium (VG pre-verified) | Only the staff-copy suite has the cancel test | patch |
| 5 | VG/BH: the 404 "no longer available" message is never asserted | low (VG pre-verified) | Only the 500 case is mocked in e2e; adding a 404 case is one test | patch |
| 6 | BH: `images/staff-copy.ts` now also holds the client source; name misleads | low | Direct rename | patch |
| 7 | BH: e2e `LEAK_TAG` duplicates the checker patterns | low | A changed checklist would not reach the e2e check; e2e already imports from `src/` | patch |
| 8 | BH: `getClientCopySource` trusts a caller-built `{ id, own }` | low | Forced by AD-3 (access imports images; see Implementation Notes). Only `downloads.clientCopy` calls it, with `getClientImage`'s result. A branded type adds public surface. Rejected; decision at wrap-up | reject |
| 9 | BH/EC: `Readable.toWeb`/`Response` throwing leaks the temp file | low | As 5.1 #11: neither throws for a valid Readable; startup sweep clears leftovers | reject |
| 10 | EC: orientation only in `XMP-tiff:Orientation` opens sideways | low | Cameras write EXIF Orientation; sharp's derived files also use EXIF. Unlikely; adds a mapping | reject |
| 11 | BH: whole file held in browser memory, no download-manager progress | low | Chosen in the frozen intent (fetch, then save the blob) so a failure shows an inline error; files are capped by `MAX_UPLOAD_BYTES` | reject |
| 12 | BH: fallback name "image" has no extension | low | After #1 only a 200 image with no Content-Disposition reaches it, which the route never sends (as 5.1 #15) | reject |
| 13 | BH: Alert not linked to the button with `aria-describedby` | low | `role="alert"` is announced when it appears; no named harm | reject |
| 14 | BH: no route test for a revoked licence | low | Revoking does not exist until 5.7; the access rule `ownedBy` is shared with the 4.6 matrix | reject |
| 15 | BH: `withMakerNote` breaks for values ≤ 4 bytes or JPEGs with EXIF | low | Test helper, used only with 5+ byte values; a guard adds code. Unlikely | reject |
| 16 | BH: `copyOf` types the builder as `buildStaffCopy` | low | Test-only typing; `AgencyFields` is enforced at the call site in `downloads`. Fix adds generics | reject |
| 17 | BH: no throttling on the client-copy route | low | Contacts download their own images; a handful of users; a limiter is new infrastructure | reject |
| 18 | BH: panel comment cites "decision, 2026-11-30" without an ID | low | Pre-existing comment text (4.5), only moved; there is no D-entry for it | reject |
| 19 | BH: the original file name (e.g. `tromso-harbour-gps.jpg`) is sent to the client | false | The frozen intent keeps the staff-copy headers incl. `attachmentDisposition` with the original name; the file name is staff content, not a metadata location field (SC-6). Raised with the user | reject |
| 20 | BH: whitelisted copyright/credit values may contain a place | false | FR-35 whitelists these fields by name; their text is the photographer's credit, not a location field | reject |
| 21 | BH: `state`/`country` patterns could block a future whitelisted tag | false | No current whitelist tag matches; the seed and whitelist tests pass the check | reject |
| 22 | BH: an error stays visible after switching images | false | `client-browse.tsx:188` renders the panel with `key={selected.id}`, so the button remounts | reject |
| 23 | EC: PNG text chunk with coordinates under a neutral name survives | false | Verified: `exiftool -all=` removes `PNG:Comment` and `PNG:Description` text chunks | reject |
| 24 | BH: seeding the location files as licensed hides the free path and needs a decision | false | Chosen with the user at spec approval; A1 still covers the free path; D-entry at wrap-up | reject |
| 25 | VG (other): a 0 USD seed licence shows "0.00 USD" in staff Licences | low | `formatPrice` has no "Free" branch; showing free licences belongs to 5.3–5.5 | defer |

## Design Notes

ExifTool order matters: `-all=` must come before `-tagsFromFile @` so the copy-back reads the original's tags into an empty file in the same write. PNG removal is incomplete per the research, which is why the checker runs after every build rather than trusting the strip.

## Verification

**Commands:**
- `npm run lint && npm run typecheck` -- expected: clean
- `npm test` -- expected: all pass, incl. new media, route and role-assertion cases
- `npm run test:e2e` -- expected: all pass, incl. the download matrix and SC-6 checks
