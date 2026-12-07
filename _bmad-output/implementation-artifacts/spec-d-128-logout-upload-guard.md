---
title: 'Log out asks first while files upload (D-128, Story 3.1 AC 3)'
type: 'bugfix'
created: '2026-12-07'
status: 'done'
route: 'dispatch'
baseline_commit: 'b524215f5eaa7a4bd56b6e939281b8e9e38549f4'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 3.1 AC 3 says "leaving the app while files upload asks first". Closing or reloading the tab asks (`beforeunload`), and moving between staff pages keeps the queue going, but Log out is a Server Action form in the account menu: it sends staff to `/login`, outside the staff layout, so the upload queue unmounts and the files not yet sent are silently dropped (Story 3.1 review BH7, epic-3 retro S3, D-128).

**Approach:** When staff choose Log out while at least one file is waiting or sending, the logout does not run; a confirm dialog asks first. Staying keeps the uploads going; confirming stops the uploads still waiting or sending, then logs out as today. With no file uploading, and for contacts, Log out works exactly as now.

## Boundaries & Constraints

**Always:** The dialog follows the app's confirm-dialog pattern (Designsystemet `Dialog`, `closeButton={false}`, `aria-labelledby` heading, `.dialog-actions`; Escape = stay), like `UnsavedDialog`/`DiscardDialog`. All strings in `messages/en.json`. "Uploading" means the same as the `beforeunload` guard: an entry in phase `waiting` or `sending`. The account menu still works in the client shell, where there is no upload provider.

**Never:** No change to the logout Server Action, to `beforeunload`, to how the queue uploads (beyond the cancel that "Log out anyway" triggers), or to in-app navigation between staff pages (it already keeps uploads). No server-side check. No guard for files that have finished sending and are generating (the server finishes them without the browser).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Log out mid-upload | Staff, ≥ 1 file waiting/sending, chooses Log out | Dialog opens; still logged in; upload not aborted | N/A |
| Stay | Dialog open, chooses stay (or Escape) | Dialog closes, same page, upload continues to Ready | N/A |
| Log out anyway | Dialog open, confirms | The file sending is aborted, waiting files are dropped, nothing more is sent; session ends, `/login`. On the next login those files show as not added | N/A |
| Uploads end while asking | Dialog open, last waiting/sending file finishes or fails | Dialog closes as if Stay was chosen; focus back on the account menu; still logged in | N/A |
| Nothing uploading | Staff, queue idle or only processing/done rows | Logs out at once, no dialog | N/A |
| Contact | Client shell, no provider | Logs out at once, no dialog | N/A |

**Decisions (2026-12-07, user):** An app dialog, not the browser's `confirm()`. Heading "Files are still uploading"; body "{n, plural, one {# file has} other {# files have}} not finished uploading. If you log out now, {n, plural, one {it is} other {they are}} not added to the batch."; buttons "Log out anyway" (secondary) then "Stay on this page" (primary, the safe choice, focused when the dialog opens).

**Decisions (2026-12-07, user, after review pass 1):** "Log out anyway" cancels the uploads (aborts the file sending, drops the waiting files) before logging out, so the text "not added to the batch" holds for every file. If the count drops to 0 while the dialog is open, it closes like Stay.

</frozen-after-approval>

## Code Map

- `src/app/_components/shell/account-menu.tsx` -- client component rendered by the server `TopBar`; holds `<form action={logOut}>` with `Dropdown.Button type="submit"`. Add the guard here: on click, if uploading, `preventDefault()` (stops the native submit) and open the dialog; render the dialog outside `Dropdown`. The confirm button submits its own `<form action={logOut}>`.
- `src/app/_components/actions.ts` -- `logOut()`; reuse unchanged.
- `src/app/(staff)/upload/upload-queue.tsx` -- `UploadQueueProvider`; `uploading` is computed at the `beforeunload` effect from `entries`. Expose the uploading count through a non-throwing hook (`useUploadingCount()`, 0 outside the provider) and reuse it for `beforeunload`. `useUploadQueue` keeps throwing.
- `upload-queue.tsx` `pump`/`sendFile` -- the active XHR is local to `sendFile`; cancelling needs a ref to it. An aborted XHR resolves via `onabort` as `connectionLost`; after a cancel the loop must stop without `update`/`router.refresh()`, and a later `add()` (a `startUpload` still in flight) must not queue or send. The server already handles a dropped PUT (e2e "an upload whose connection drops says so").
- `src/app/(staff)/layout.tsx` -- provider is inside `Shell`, so the top bar cannot see it. Move `UploadQueueProvider` to wrap `Shell` (same layout, so it still persists across staff pages).
- `src/app/_components/shell/top-bar.tsx`, `shell.tsx` -- no change expected (the client layout does not mount the provider).
- `src/app/(staff)/library/unsaved-dialog.tsx`, `discard-dialog.tsx` -- dialog pattern to copy, do not change.
- `messages/en.json` -- add `session.logoutWhileUploading.{title,body,confirm,stay}`.
- `tests/e2e/upload.spec.ts` -- `startBatch`, `fileRow`, held-route pattern (`page.route("**/api/images/*/file", …)` with `release()`), the `beforeunload` test at ~line 519. `tests/e2e/helpers.ts` -- `logOutVia(page, user)`, `fixtureUsers.ida`.
- `tests/e2e/shell.spec.ts` -- existing "Log out ends the session" test covers the idle path for a contact; keep green.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/(staff)/upload/upload-queue.tsx` -- export `useUploadingCount()`; derive `uploading` from the same count -- one definition of "uploading" for both guards. Add `cancelUploads()` to the context (abort the active XHR, empty the queue, stop the pump, no further sends or refresh) and a non-throwing way for the shell to call it (no-op outside the provider).
- [x] `src/app/(staff)/layout.tsx` -- wrap `Shell` in `UploadQueueProvider` -- the account menu must be inside the provider.
- [x] `src/app/_components/shell/account-menu.tsx` (+ new `logout-dialog.tsx` beside it) -- guard Log out and render the confirm dialog -- AC 3. "Log out anyway" calls `cancelUploads()` and then submits the logout form; when the count drops to 0 with the dialog open, close it as Stay.
- [x] `messages/en.json` -- dialog strings.
- [x] `tests/e2e/upload.spec.ts` -- e2e: held upload → Log out → dialog; Stay → still on Upload, release → Ready; Log out again → Log out anyway → `/login`; after the upload ends, Log out has no dialog. Add: dialog open, release the held file → dialog closes, still logged in; after Log out anyway, no further `/api/images/*/file` request is made, and on logging in again the batch's files show as not added.
- [x] `README.md` -- update test counts if the README lists them.

**Acceptance Criteria:**
- Given a file is uploading, when staff choose Log out, then the dialog names how many files have not finished and nothing is logged out until they confirm.
- Given the dialog is open, when staff stay, then focus returns to the page and the upload finishes as Ready.
- Given no file is waiting or sending, when anyone chooses Log out, then they are logged out without a dialog.

## Implementation Notes

- The account menu's `Dropdown` is now controlled (`open`/`onOpen`/`onClose`, as in the Library's details panel), so the guard can close the menu before the dialog opens. The guard is `preventDefault()` on the Log out button's click, which stops the native form submit; the logout form and `logOut()` are unchanged.
- The dialog's Stay button closes the `<dialog>` itself, so Stay and Escape both reach `onStay`, which returns focus to the account-menu button. Stay gets focus in an effect that runs after the Dialog has opened.
- `AccountMenu` (shared shell) imports `useUploadingCount` from `src/app/(staff)/upload/upload-queue.tsx`, so the client bundle carries the queue module; outside the provider the hook returns 0.
- Pass 2: `sendFile` hands its XHR to the provider (`onStart`), so `cancelUploads()` can abort it; it also sets a `cancelled` ref and empties the queue. After the aborted send, `pump` breaks without `update`/`router.refresh()`, and `add()` returns early (before and after `startUpload`), so nothing is queued or sent after a cancel. The cancel leaves the entries unchanged: changing them would drop the count to 0 and close the dialog as Stay while the logout is still being submitted; the provider unmounts with the logout. `useCancelUploads()` returns a no-op outside the provider. `LogoutDialog` takes `onConfirm` (the confirm button's click, before its form submits) and closes the `<dialog>` itself when `count` reaches 0, through the same path as Stay.
- The e2e test is still one test, so the README's 285 Playwright tests is unchanged. It now also covers: release while the dialog is open closes it with focus on the menu; Log out anyway fires `requestfailed` for the held PUT; logging in again on the same document (where a queue still running would send the waiting file) makes no further file request, and the batch shows both files as Not added.
- Coordinator review fixes (pass 2): the dialog's body Paragraph has an id that the Dialog's `aria-describedby` points at; the body renders the last count above 0 (state updated during render), so it never reads "0 files" while closing. The e2e test adds a step where a `hold-` file stays Generating and Log out goes straight to `/login`, then logs in again and releases the hold; and it asserts the dialog's accessible description. Verified with lint, typecheck and `tests/e2e/upload.spec.ts` only (91 passed).
- Verification (pass 2): full README command on a clean stack: 1422 Vitest, 285 Playwright passed; lint and typecheck clean. Mutation check: with `cancelUploads` only aborting (no `cancelled` flag, queue kept), the new test fails (4 file requests, expected 3).
- Verification (implementation pass): full README command on a clean stack: 1422 Vitest, 285 Playwright passed; lint and typecheck clean. A first run had one failure in `library.spec.ts:464` (filter-chip URL), unrelated and not reproduced on the clean rerun.
- Final verification after review pass 2 patches (2026-12-07): full README command on a clean stack, 1422 Vitest and 285 Playwright passed (D-128 test at `upload.spec.ts:547`); lint and typecheck clean in the unit container.

## Spec Change Log

- **Pass 1 → 2 (2026-12-07), intent_gap BH1/ECH2/ECH5/ECH6, BH2/ECH3, VG-other/BH3/ECH1.** Triggered by: the file mid-send was still stored after "Log out anyway" (text says "not added"), the pump kept sending after logout, and the dialog read "0 files…" when uploads ended while it was open. Amended: frozen intent (user's decisions: cancel on Log out anyway; close at count 0), matrix rows, Code Map and tasks. Avoids: a dialog that promises something false, uploads sent after logout, a stale "0 files" dialog. KEEP: everything in pass 1's diff (saved at `/private/tmp/claude-501/s/131759739529/scratchpad/d128-keep-pass1.patch`) — provider wrapping `Shell`, `useUploadingCount` with the 0 fallback, controlled `Dropdown`, click `preventDefault` guard, `LogoutDialog` (strings, button order, Stay focused by effect, Stay closes the `<dialog>` so Escape and Stay share `onStay` and focus returns to the trigger), the e2e test's existing steps, README count.

## Review Triage Log

Review pass 1 (2026-12-07): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 + ECH2 + ECH5 + ECH6 | Dialog says unfinished files are "not added", but the file mid-send completes and is stored after Log out anyway; the e2e test holds the route, so it cannot see this | low | True for the file in phase `sending`: the PUT route runs `requireStaff()` before reading the body (`src/app/api/images/[id]/file/route.ts:21`) and nothing aborts the XHR on a soft navigation, so it finishes and becomes a draft. False for waiting files: after re-login their stored `uploading` rows show as "Not added" / connection lost (`batch-progress.ts:68-78`), matching the wording. Fixing needs either new wording (frozen decision) or aborting the queue (frozen "Never: no change to the queue's upload logic") | intent_gap |
| BH2 + ECH3 | After Log out anyway the `pump` loop keeps sending the waiting files from the unmounted provider (each refused) and calls `router.refresh()` | medium | True, and the same as before this change (Log out always dropped the provider without stopping the loop). Wasted upload bandwidth for every waiting file; resolved too if the answer to the row above is to cancel | intent_gap (joined to the question above; pre-existing otherwise → defer) |
| VG-other + BH3 + ECH1 | If the last file finishes while the dialog is open, it reads "0 files have not finished uploading…" and keeps asking | medium | True: `count={uploading}` is live and nothing closes the dialog at 0. Close-as-Stay vs keep-open-with-other-text is a visible choice the spec does not settle | intent_gap |
| BH4 + ECH4 | "Log out anyway" has no pending state: double submit, or Stay/Escape during the round trip closes the dialog while the logout still runs | low | True, but the round trip is a single Server Action redirect (well under a second), the old menu item had no pending state either, and the fix adds a `useFormStatus` component | rejected (low, unlikely, fix beyond a direct correction) |
| BH5 | Focusing Stay depends on React effect order; `autoFocus` would be the platform way | false | No bad outcome: the e2e asserts `stay` is focused on open. React's `autoFocus` calls `focus()` at mount, when the dialog is still closed, so it would not replace the effect | rejected |
| BH6 | Shared shell imports from `(staff)/upload/upload-queue.tsx`; contact bundle carries the queue module | low | True; harm is a small extra client chunk for contacts and an inverted dependency. A separate leave-guard context is more than a direct correction | rejected (low) |
| BH7 | `AccountMenu` re-renders on every progress tick | low | True; it is a tiny component and every other queue consumer already re-renders on each tick. Fix needs a second context | rejected (low) |
| BH8 | Contact case not tested in this change | false | `tests/e2e/shell.spec.ts:110-116` logs out as contact Jonas and asserts `/login`; a dialog or a throw would fail it (VG traced this) | rejected |
| BH9 | e2e hard-codes the English body strings and leaves a held request unanswered | low | True; the strings deliberately check both plural branches, the file already hard-codes UI strings ("Keep this page open…"), and the existing `beforeunload` test leaves its request unanswered the same way without flakiness | rejected (low) |
| BH10 | No test that the browser's `beforeunload` prompt stays quiet on Log out anyway | false | Playwright auto-dismisses dialogs; a dismissed `beforeunload` cancels the navigation, so the test's `toHaveURL(/\/login$/)` after confirm would fail | rejected |

Review pass 2 (2026-12-07): Blind Hunter (BH2-n), Edge Case Hunter (ECH2-n), Verification Gap (VG2-n).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH2-3 | The dialog body is not announced: focus goes to Stay and the `Dialog` has only `aria-labelledby` | medium | True: `logout-dialog.tsx` sets no `aria-describedby`, so a screen reader hears the title and Stay but not that the files will not be added | patch: `aria-describedby` on the body paragraph |
| ECH2-4 | When the count drops to 0, the dialog renders "0 files have not finished…" before the close effect runs (and while it closes) | low | True: `count` is live and the close happens in a `useEffect` after paint | patch: show the last non-zero count |
| BH2-10 (processing part) | Matrix row "Nothing uploading … only processing/done rows" is not tested with a processing row | low | True: the idle Log out step runs after Ready; no step logs out while a file is sent and still generating. Matrix audit gap | patch: e2e step with a `hold-` file (sent, generating) → Log out goes at once |
| BH2-1 + ECH2-1 + VG2-other | If the logout Server Action fails after "Log out anyway", the queue stays cancelled until reload: rows stuck, later files ignored | low | True, but logout is one Server Action round trip that does not fail in normal use, and the fix adds reset/rollback branches | rejected (low, unlikely, fix beyond a direct correction) |
| BH2-2 + ECH2-2 | No pending state on "Log out anyway"; Stay/Escape during the round trip | low | carried BH4 + ECH4: `logout-dialog.tsx` still has no pending state | rejected (carried) |
| BH2-4 | No axe scan of the new dialog | low | True; it is built from the same Designsystemet `Dialog`, `Heading`, `Paragraph` and `Button` as the scanned Unsaved/Revoke dialogs, and a scan needs a held upload inside `a11y.spec.ts` | rejected (low) |
| BH2-5 | Focusing Stay depends on effect order | false | carried BH5: e2e asserts Stay is focused; the code still reads as logged | rejected (carried) |
| BH2-6 | Shared shell imports from `(staff)/upload/upload-queue.tsx` | low | carried BH6 | rejected (carried) |
| BH2-7 | Account menu re-renders on every progress tick | low | carried BH7 | rejected (carried) |
| BH2-8 | With more than 500 files dropped, later groups are not yet in `entries`, so the count can be too low | low | True, but needs a drop of > 500 files and Log out before the first group's rows exist; the cancel still drops the later groups, only the number is low | rejected (low, unlikely) |
| BH2-9 | One long e2e test, hard-coded plural strings, a held route left pending | low | carried BH9 for the strings and the held route; one test with sequential steps is the file's style | rejected (carried / low) |
| BH2-10 (contact part) | Contact case not tested | false | carried BH8: `shell.spec.ts:110` and `checkout.spec.ts:104` cover it | rejected (carried) |
| ECH2-3 | Log out anyway aborts a request in `processing` the dialog did not count | false | The count excludes `processing`, and the server finishes that file on its own (body fully received), so "N files … not added" stays true; the abort only drops the browser's wait for the answer | rejected |
| VG2-1 | Log out anyway while `startUpload` is still pending is never exercised | — (pre-verified gap) | Filed: the `add` check and the `pump` guard back each other up; needs Server Action route plumbing | defer |
| VG2-2 | The `break` after an aborted send (no row update, no refresh) is not observed | — (pre-verified gap) | Filed: the visible outcome (logged out, files not added) is verified; only a brief pre-redirect state is not | defer |

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` (README) -- expected: all Vitest and Playwright tests pass, including the new one.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
