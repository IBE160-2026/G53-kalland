---
title: 'The staff copy drops the original''s leftover date and place tags (DW-20, D-137)'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `buildStaffCopy` writes the row's tags on top of the original's without `-all=`, so date and place tags the row does not write survive from the original: EXIF ModifyDate, OffsetTime/OffsetTimeDigitized, the SubSecTime tags, XMP-exif:DateTimeDigitized, IPTC DigitalCreationDate/Time, IPTC City/Sub-location/Province-State/Country, XMP-photoshop City/State/Country and the like. A staff copy can then show a date or place that disagrees with the row, and the comment in `agencyTags` ("no original date survives") is wrong (DW-20). Staff only: the client copy starts from `-all=`.

**Approach:** Keep the staff copy as the original plus the row's fields (FR-34, AD-16; camera, copyright and maker notes stay), but name the leftover tags in the tag map. Date tags that mean "taken" or "digitized" get the row's date (or are cleared when the row has none); modify dates, metadata dates, sub-second and unpaired offset tags are cleared. Every place tag except the row's place name and position is cleared. Prove it with a test that plants a broad set of dates and places in a JPEG and a PNG and checks that no original value and no other location tag survives.

</frozen-after-approval>

## Implementation Notes

- `src/modules/media/copy-metadata.ts` -- `agencyTags` (both copies): `EXIF:OffsetTimeDigitized`, `XMP-exif:DateTimeDigitized` and, in a JPEG, `IPTC:DigitalCreationDate`/`DigitalCreationTime` now carry the row's date, as `EXIF:CreateDate` already did (cleared when the row has none). `EXIF:ModifyDate`, `EXIF:OffsetTime`, the three `EXIF:SubSecTime*`, `XMP-xmp:ModifyDate`, `XMP-xmp:MetadataDate` and `XMP-tiff:DateTime` are always cleared. A PNG also loses `PNG:CreationTime` and its tIME chunk (`PNG:ModifyDate`). The comment now says this. `staffCopyTags`: the IIM place tags (City, Sub-location, Province-State, Country name and code), `XMP-photoshop:City/State/Country`, `XMP-iptcCore:CountryCode` and the `XMP-iptcExt` LocationCreated/LocationShown structures are cleared, so only the row's place name and position remain.
- Placement: the date tags sit in `agencyTags`, so both copies follow one rule. For the client copy they change nothing that could leak (it starts from `-all=`, and a date is an agency field, D-085); it now also gets the row's digitized dates. Place tags sit in `staffCopyTags` only, because a client copy never gets a place.
- Kept on purpose: the staff copy is still the original plus the row's fields (FR-34, AD-16), so camera, copyright and maker notes stay. A maker note may hold its own date; it is not cleared (staff only, and a maker note is not edited by ExifTool tag by tag).
- `src/modules/media/copy-metadata.test.ts` -- one `it.each` for a JPEG and a PNG original with 1987 dates, sub-seconds, a +05:00 offset and Tromsø/Norway places planted in EXIF, XMP, IIM and PNG text. It checks the planted values are in the original, then that the FULL copy's location tags are exactly the row's GPS tags plus `XMP-iptcCore:Location`, that no planted value survives, and that the EMPTY copy has no location and no date tag at all. Tags are read with `-e`, because ExifTool's composite tags (`Composite:GPSPosition`, `MWG:Location`) are computed from the stored ones. Run against the old `copy-metadata.ts`, both cases fail.
- `README.md` -- Vitest count 1460 → 1462. `deferred-work.md` -- DW-20 status done 2026-12-08.
- Verified: the full Vitest suite in Docker (`-p crm-dam-dw20`), 1462 passed in 93 files; `npm run typecheck` and `eslint` on both files clean. The worktree had no `node_modules`; `npm ci` was run for the host type check.
- After review: `IPTC:ContentLocationName`/`ContentLocationCode` are cleared too. The date comment and the `staffCopyTags`/`buildStaffCopy` headers now say exactly what is removed, and that a maker note's dates and the XMP edit history stay. The test now checks every planted tag is in the original, keeps Make, Copyright and Creator, checks the row's digitized offset, and adds a row date without an offset. Full suite again 1462 passed.
- Docker note: every Compose project builds the same image tag `crm-dam-app:local`, so a `run` without `--build` can pick up another worktree's build. One run here did (1460 tests); always pass `--build` in a worktree.

## Review Triage Log

Pass 1: Blind Hunter.

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | IIM ContentLocationName/Code (and XMP-dc:Coverage) are not cleared | medium | 2:26/2:27 are place tags `isLocationTag` flags; the Intent says every other place tag goes. Coverage is spatial *or* temporal scope, not on the location checklist | patch (ContentLocation*); Coverage rejected |
| 2 | The comment still says no original date survives; maker notes and XMP history keep dates | low | True for maker notes and `XMP-xmpMM:History`; the copy keeps them on purpose (AD-16) | patch (comment narrowed) |
| 3 | The test does not prove each planted tag was written | medium | Only five substrings were checked; a silently skipped tag would make its absence check vacuous | patch (count of planted tags read back) |
| 4 | No positive check of the new OffsetTimeDigitized write | low | Only leftover values were checked | patch |
| 5 | Row date without an offset untested | low | The one case where an original offset could pair with the row date | patch |
| 6 | Non-date, non-place metadata kept is untested for the staff copy | low | Cheap to plant Make/Copyright/Creator and assert them | patch |
| 7 | `NOR` in the regex matches "NORMAL"; `/date|time|offset/` would catch ExposureTime | low | First is real and a one-line fix; the second needs camera data the fixture never carries | patch (word boundaries); second rejected |
| 8 | Spec still in-progress with empty notes | false | The notes were written while the review ran; status is set at finalize | reject |
| 9 | `docs/pre-freeze-review.md` still lists DW-20 as open and after the freeze | false | It is the dated record of the 12-07 review; D-137 records the change of plan and `deferred-work.md` the status | reject |
| 10 | Staff copy header comments do not mention the removals | low | One-line comment change | patch |
