---
title: 'Story 3.2: Problem files are explained: identical files and AI failures'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '93e4f8d3838a104d031982c05ddcd472830e6efd'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A byte-identical upload is already rejected (unique hash index, Story 1.4) with "*name* is already in the library.", but staff get no way to the existing image, and a failed generation shows only the tag Failed with no reason or next step (FR-10a, FR-16a, UX-DR-32, SC-2, SC-7).

**Approach:** On a duplicate, the module finds the existing image and the upload route returns it. The row then gets "Open the existing image", and selecting the row opens a context alert in the Details panel: a card of the existing image (thumbnail, title, status, visibility, price) and "Remove from this list". Failed rows and the panel show "Metadata could not be generated: *reason*. Fill in the fields yourself or try again.", with one plain reason per error category.

## Boundaries & Constraints

**Always:** Images reads and writes go only through `@/modules/images`, and routes stay thin. The duplicate check stays the unique hash index, so it runs before any AI call and covers archived images and simultaneous uploads. Messages and reasons live in `messages/en.json` and are tested word for word. File names, titles and existing-image text render as escaped React text. A failed draft stays publishable through the existing Publish flow.

**Never:** No schema migration. No "Try again" button (Story 3.9), no editable fields or autosave (Story 3.3), no filename-match alert (Story 3.14), no reordering (3.6). A rejected file is never stored, and "not added" stays browser-local (AD-11).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Duplicate of library image | Same bytes as a published or archived image | Row: "x.png is already in the library." + "Open the existing image" → `/library?image=<id>`; selecting it shows the card | N/A |
| Duplicate in the same batch | Two identical files, sequential or simultaneous | Exactly one stored and generated; the other is rejected and its card shows the stored twin | N/A |
| Existing image gone | Hash conflict, but the lookup finds no image | Message only, with no link and no card | N/A |
| Remove from this list | Duplicate row selected → "Remove from this list" | The row leaves the list and the counts; the panel closes | N/A |
| Failed generation | `failureReason` = any of the 7 categories | Tag Failed; row and panel say "Metadata could not be generated: <reason>. Fill in the fields yourself or try again." | N/A |
| Failed after reload | Failed row from the server | Same message (the reason comes from the stored `failureReason`) | N/A |
| Mixed batch | `fail-*.png` among normal files | Every upload stored; the others end Ready; the failed one can be published | N/A |

**Decisions (2026-11-29, user):** Hand-filling fields of a failed draft is left to Story 3.3 (its spec gets a failed-draft case); 3.2 shows the message and proves a failed draft can be published. Plain reasons, word for word: `auth` "the AI service did not accept the API key", `rate_limit` "the AI service is busy right now", `timeout` "the AI service took too long to answer", `unavailable` "the AI service could not be reached", `refused` "the AI service declined to describe this image", `invalid_output` "the AI service gave an answer that could not be used", `interrupted` "the app restarted before it finished". The spec is kept whole at ~1,900 tokens (user chose "keep").

</frozen-after-approval>

## Code Map

- `src/modules/images/uploads.ts` -- `completeUpload` maps `isUniqueViolation` to `UploadRejected("duplicate")` after `deleteUpload`. It needs to look up the existing image by `staged.hash` (`file_versions.hash` → `images`) and attach `existing: { id, title, status, visibility, priceTier } | null` to `UploadRejected`. `UploadRow` and `listBatchUploads` need `failureReason` added. The answer of `completeUpload` gains `failureReason`.
- `src/modules/images/generation.ts` -- `markFailed` already stores `failureReason` (`FAILURE_REASONS` in `src/db/schema/images.ts:23`). Do not change.
- `src/modules/ai/providers/mock.ts:35` -- `fail` in the file name or `MOCK_FAIL` → `unavailable`. Reuse it; do not change.
- `src/app/api/images/[id]/file/route.ts` -- add `existing` to the rejected answer and `failureReason` to the 200 answer.
- `src/app/(staff)/upload/upload-queue.tsx` -- `sendFile` parses the answer into the local row (`existing`, `failureReason`). Add `remove(key)` to the context for "Remove from this list".
- `src/app/(staff)/upload/batch-progress.ts` -- `LocalRow`/`BatchRow`/`mergeRows`/`fromLocal`: carry `failureReason` and `existing`. Pure and unit-tested, so keep the new logic here (for example, the message parts of a row).
- `src/app/(staff)/upload/file-row.tsx` -- message line: the failure message; for a duplicate, also the "Open the existing image" link. Today a rejected row has no `href`; a duplicate row with `existing` becomes selectable.
- `src/app/(staff)/upload/upload-workspace.tsx`, `upload-details.tsx` -- the panel shows the failure message for a failed image; a new `duplicate-alert.tsx` holds the context alert with its card. Reuse `StatusTag`, the `library.visibility.*`, `library.free`, `library.access.pricePerLicence` strings and the `/api/images/<id>/thumbnail` route.
- `src/app/(staff)/upload/page.tsx` -- `paidPrice` is computed only when an image is selected; compute it always (the card needs it).
- `src/app/(staff)/library/page.tsx` -- `?image=<id>` already opens any image (drafts and archived included). This is the link target; do not change.
- `src/modules/images/uploads.test.ts:190,387` -- existing duplicate test and the word-for-word message test; extend both.
- `tests/e2e/upload.spec.ts:49,87` -- existing failed and duplicate e2e; extend both.

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/images/uploads.ts` -- on a duplicate, look up the existing image by hash after cleanup and set it on `UploadRejected.existing` (null if not found); add `failureReason` to `UploadRow`, `listBatchUploads` and the `completeUpload` answer.
- [x] `src/app/api/images/[id]/file/route.ts` -- return `existing` and `failureReason`.
- [x] `src/app/(staff)/upload/batch-progress.ts` (+ test) -- carry `existing` and `failureReason` through `mergeRows`; `isSelectable`/message helpers; a removed row is not counted.
- [x] `src/app/(staff)/upload/upload-queue.tsx` -- parse the new fields; `remove(key)`.
- [x] `src/app/(staff)/upload/file-row.tsx`, `upload-workspace.tsx`, `upload-details.tsx`, new `duplicate-alert.tsx`, `page.tsx` -- failure message on row and panel; duplicate row link + selection (`?duplicate=<row key>`, local only); context alert card + "Remove from this list".
- [x] `messages/en.json`, `src/app/globals.css` -- `upload.failure.message`, `upload.failure.reason.*`, `upload.duplicate.*` strings; card styles.
- [x] `src/modules/images/uploads.test.ts` -- duplicate of an archived image returns `existing`; two simultaneous identical uploads store one and generate once; `listBatchUploads` returns `failureReason`; failure message and reasons word for word.
- [x] `tests/e2e/upload.spec.ts` -- duplicate: message, link opens the Library image, card, Remove; failed: message on row and panel after reload, the other file Ready, Publish of the failed image works.
- [x] `README.md` -- story 3.2 line and test counts.

**Acceptance Criteria:**
- Given a duplicate row, when it is selected, then the Details panel shows the context alert with the existing image's thumbnail, title, status tag, visibility and price, and "Remove from this list" dismisses the row.
- Given a batch with `fail` files among others, when the batch runs, then every file is stored, the others get metadata, and each failed draft shows its reason and can be published.
- Given any of the seven failure reasons, then the message is exactly "Metadata could not be generated: <reason>. Fill in the fields yourself or try again."

## Implementation Notes

- The duplicate's twin is looked up by hash after cleanup (`findImageByHash`); a lookup error is logged and gives `existing: null`, so the duplicate message still stands.
- The "Open the existing image" link sits beside the row link, not inside it, so links do not nest (`.file-row-extra`).
- Queue row keys carry a prefix unique per provider mount (`file-<prefix>-<n>`), so a stale `?duplicate=` after a reload never matches a newer row (review ECH1). The prefix comes from a lazy `useState` initializer, because lint refuses impure calls during render.
- `makePng` fills pixels with random bytes, so the paid-twin e2e test makes the bytes once and passes them to `publishPaidImage`, which gained an optional `buffer` argument (existing callers unchanged).
- Hand-filling a failed draft's fields is left to Story 3.3 (user decision); 3.2 proves that a failed draft can be published.
- Not done: focus is not moved after "Remove from this list" closes the panel; "Open the existing image" has the same text on every duplicate row. Both are for the accessibility pass (7.1/7.4).

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-29): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 | Twin e2e test assumes which twin wins the race | false | `pump` in `upload-queue.tsx` sends one file at a time, so the first file always commits first (VG confirmed this too) | rejected |
| BH2 | The message offers "fill in" and "try again", which don't exist yet | false | Fixed text from the epic AC, tested word for word; hand-filling is left to 3.3 by the user's decision, and retry is 3.9 | rejected |
| BH3 + ECH3 | A failed row with no reason shows no explanation | false | Both writers of `failed` (`generation.ts:115`, `:171`) always set `failureReason`; no reachable state has failed without a reason | rejected |
| BH4 | Message built from a sentence fragment is hard to translate; test uses `replace` | low | The `{reason}` structure is the user's decision (frozen); a Norwegian pack can reword both keys. Changing it would edit the spec | rejected (fix edits spec) |
| BH5 | Duplicate rows exist only in the uploader's browser | false | By design: "not added" stays browser-local (AD-11, spec Never) | rejected |
| BH6 | Other rejected rows can't be removed | low | The AC gives Remove only to identical files; other rows go when the page is left. Adding it for every row is more than a direct fix | rejected (low) |
| BH7 | `remove()` has no phase guard | false | Its only caller is `DuplicateAlert`, which renders only for a rejected row with `existing` | rejected |
| BH8 | Licence type loaded on every Upload render | low | True: one extra query on every `router.refresh()`; the direct fix is to load it only when `selected` or `duplicateKey` is set | patch |
| BH9 | Archived twin may give a dead link or thumbnail | false | `getLibraryImage` and `getDerivedFile` have no status filter, and the Library page renders `?image=` regardless of the wall page | rejected |
| BH10 + VG2 | No test of the failed or empty twin lookup | — (pre-verified gap) | Filed disposition defer: injecting a DB failure for only the second query is hard with the real-DB Vitest setup | defer |
| BH11 + ECH4 | `isUniqueViolation` doesn't check which constraint | low | Pre-existing from 1.4; `file_versions_hash_unique` is the only unique index the transaction can hit (keywords use `onConflictDoNothing`) | rejected (pre-existing, unreachable today) |
| BH12 | No axe scan of the duplicate panel | low | True; the README promises axe scans of the pages, and a scan is a direct test addition | patch |
| BH13 | Hard-coded margin in `.file-row-extra` | low | Cosmetic; the file-row CSS uses fixed px throughout | rejected (low) |
| BH14 | Library panel doesn't show the failure reason | low | FR-16a's message is for Upload rows and panel; the Library is unchanged by intent | rejected (low) |
| VG1 | Paid price on the duplicate card is untested | — (pre-verified gap) | Filed evidence: only a Free twin is rendered; reverting `paidPrice` to conditional fails no test | patch |
| ECH1 | After a reload, a stale `?duplicate=file-N` can open a new row that reuses the key | low | True: `nextKey` restarts at 0 per mount. Direct fix: a per-mount prefix on row keys | patch |
| ECH2 | Card data is a snapshot from upload time | low | True if the twin changes later; the fix needs a server read on selection | rejected (low, more than a direct fix) |
| ECH5 | A removed duplicate could reappear as "connection lost" before refresh lands | low | Needs Remove clicked in the few ms between the answer and `router.refresh()`; the row must be selected first | rejected (low, unlikely) |
| ECH6 | `limit(1)` may pick an arbitrary file version | false | `file_versions.hash` is unique, so at most one row matches | rejected |

## Design Notes

A rejected row exists only in this browser (it has no image id), so its selection is a local row key in `?duplicate=<key>`. That keeps one selection model (the URL, toggled by the row link), and the key means nothing after a reload, which is right because the rejected row is gone too. Selecting a duplicate clears `?image=`, and the reverse also holds. The card data comes in the upload answer, so no extra read is needed; the thumbnail uses the existing staff thumbnail route.

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Vitest (incl. role-assertions) and Playwright tests pass.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
