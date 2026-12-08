# Session 2026-12-08: dw-20-staff-copy-tags

- **Story/task:** DW-20 in `_bmad-output/implementation-artifacts/deferred-work.md` (pre-freeze review L2), on the D-137 fix list. Spec: `_bmad-output/implementation-artifacts/spec-dw-20-staff-copy-tags.md`
- **Prompts:** [prompts/2026-12-08.md](../prompts/2026-12-08.md) (05:59–06:12)
- **Transcript:** [transcripts/2026-12-08-f138e164.md](../transcripts/2026-12-08-f138e164.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/917-2026-12-08-06-14-05-dw-20-staff-copy-tags.md](../../../.logs/marthekalland3/917-2026-12-08-06-14-05-dw-20-staff-copy-tags.md)
- **Branch and PR:** `fix/dw-20-staff-copy-tags`, #177 (open)
- **Commits:**
  - `c7b5fa7` fix(media): staff copy drops the original's leftover date and place tags [DW-20]
  - `Logg: dw-20-staff-copy-tags` (teacher's log)

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Name the leftover tags in the tag map instead of starting the staff copy from `-all=` | Accepted | The staff copy is the original plus the record's fields (FR-34, AD-16); `-all=` would also drop camera, copyright and maker notes |
| Give the digitized dates the record's date, and clear modified dates, fractions of a second and unpaired offsets | Accepted | Same rule as the existing `EXIF:CreateDate`; the user would not notice the difference |
| Review: IIM ContentLocationName/Code are not cleared | Accepted | They are place tags the location checklist flags |
| Review: also clear XMP-dc:Coverage | Rejected | It can be a time span or a place, and it is not on the location checklist |
| Review: the comment still claims no original date survives (maker notes, XMP history) | Accepted | The comment now names what stays |
| Review: the test did not prove each planted tag was written; no check of the digitized offset, of a record date without an offset, or of kept metadata | Accepted | Without these, an absence check could pass vacuously |
| Review: `NOR` in the leftover regex matches "NORMAL" | Accepted | Word boundaries added |
| Review: the date-key filter would catch ExposureTime | Rejected | The fixture never carries camera exposure data |
| Review: `docs/pre-freeze-review.md` still lists DW-20 as open | Rejected | It is the dated record of the 12-07 review; D-137 and the ledger record the change |

The user approved the commit and PR proposal unchanged ("ok"); no suggestion was corrected or rejected by the user in this session.

## Bugs found in AI-generated code
- The first version of the new test failed on its own assertion: ExifTool's composite tags (`Composite:GPSPosition`, `MWG:Location`) counted as location tags. Found by running the test; fixed by reading stored tags only (`-e`).
- The first version cleared fewer place tags than the spec promised (IIM ContentLocationName/Code were missing), and the test only checked five planted values, so a tag ExifTool skipped would have passed silently. Found by the Blind Hunter review; fixed in the code and the test.
- Not a code bug, but a false test result: one full-suite run without `--build` used a `crm-dam-app:local` image another worktree had just built and reported 1460 tests instead of 1462. Rerun with `--build` gave 1462. Logged as an open item.

## Decisions
D-137 (DW-20 on the pre-freeze fix list). No new decisions.
