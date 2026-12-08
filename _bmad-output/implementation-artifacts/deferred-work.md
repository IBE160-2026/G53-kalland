- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-staff-and-contacts-log-in-and-out.md`
  summary: Demo users with a published password are seeded whenever `SEED_ON_START` is unset, because it defaults to `true` in docker-compose.yml and .env.example.
  evidence: Set in story 1.1; a deployment that forgets `SEED_ON_START=false` gets public staff logins. Settle with a production guard or a `false` default outside dev/test, if the app is ever deployed.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-staff-and-client-shells-in-the-graphite-theme.md`
  summary: Add a CI check that regenerates the Graphite theme from `designsystemet.config.json` and fails when it differs from the committed `src/styles/theme/graphite.css`.
  evidence: `ci.yml` never runs `theme:build`; editing an override without regenerating keeps `theme.test.ts` and CI green while config and CSS disagree. Needs a decision on running the CLI in CI (host Node or the unit container, which has no git).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-uploaded-images-get-ai-metadata-from-the-mock-provider.md`
  summary: Test that the Upload page shows a stored `queued` or `generating` row as Failed after a reload (`fromStored` in `upload-workspace.tsx`).
  evidence: Review finding 21 (verification gap): no test reaches those states on reload, so mapping them to Ready would pass. Reaching them needs DB state inside an e2e test or an exported `fromStored`; settle when the worker (Story 3.11) makes these states reachable and live state (3.1) replaces the mapping.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md`
  summary: Unsaved-changes dialog in the Library Details panel (UX-DR-20) when leaving edit mode with changed fields.
  evidence: User decision 2026-11-23 to defer it to Story 3.4, where metadata fields join edit mode.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md`
  summary: E2E test that a stale Save changes in the Library panel shows the failed-save message, keeps edit mode and values, and that a second Save succeeds.
  evidence: Review finding 26: the panel's error branch (`router.refresh()` on `errors.saveFailed`) never runs in tests; it needs two pages editing one image, which the suite does not have yet.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md`
  summary: Make the Vitest suite immune to `failInterruptedGenerations` sweeping another test file's freshly `queued` upload (seen in 1.6: `generation.test.ts` "fails every image while MOCK_FAIL=true" got `interrupted`).
  evidence: Story 1.5's "Known risk (not fixed)" fired in the 1.6 full run on 2026-11-23. `instrumentation.test.ts` and the restart test in `generation.test.ts` sweep every `queued` row of the shared test database while other files upload in parallel. Fix options: run the sweep tests in their own Vitest project/sequence, or scope the sweep in tests.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-7-the-examiner-starts-with-a-sample-library.md`
  summary: Restore test coverage of the Library page's empty state (the `total === 0` branch, the sidebar text "Filters appear when the library has images." and its axe scan), lost when the e2e database became always seeded in Story 1.7.
  evidence: `tests/e2e/empty-library.spec.ts` was deleted; `src/app/_components/shell/empty-state.test.ts` renders only `EmptyState` with its own props, so removing or inverting the branch in `src/app/(staff)/library/page.tsx` passes every test. The user accepted the gap on 2026-11-23. Possible fixes: an app-test instance with `SEED_ON_START=false`, or a reachable empty/no-results state in e2e (Story 4.1 filters).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-8-a-contact-finds-the-images-their-client-may-see.md`
  summary: Test the shared wall pagination (`WallPagination` in `src/app/_components/wall/wall.tsx`), used by the Library and Find images, with a page count above 1.
  evidence: Review finding 14. No test renders a wall with more than 48 images (22 seed images in e2e). A broken `hrefFor` call, Next link or `wall.*` key would ship unnoticed. The cheap fix is a static render test of `Wall` with a stub `hrefFor`, in the style of `empty-state.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-8-a-contact-finds-the-images-their-client-may-see.md`
  summary: Cover the Find images page's empty branch (`list.total === 0` → `EmptyState`) for a contact whose client may see nothing.
  evidence: Review finding 15. `empty-state.test.ts` renders only the component, and every test DB holds public images, so inverting the branch passes every test. This is the same class as the 1.7 Library empty-state gap. Fix options: a page-level test with `listClientImages` stubbed, or an app-test instance without the sample library.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-staff-create-and-manage-clients.md`
  summary: Going Back to Add client after a create may reuse the form nonce, so a second client is silently dropped and staff land on the first one.
  evidence: maybe-false (would be medium). The nonce is rendered by `/clients/new/page.tsx`; if Next's back/forward router cache replays that payload, `createClientAsStaff` returns the earlier client's id. Settle with an e2e test: create a client, press Back, fill a different client, save, and check two clients exist.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-staff-create-and-manage-clients.md`
  summary: `accounts.createClient` is exported with no Actor or role check and now accepts org number, billing email and account manager without the mod-11 and active-staff checks.
  evidence: Pre-existing seed/factory function widened in 2.1. Story 2.4's guard test ("every exported module write function with a contact Actor expecting Forbidden") must either exempt it as seed/test-only or move it out of the public API.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-contacts-set-their-password-from-a-setup-link.md`
  summary: Check that Next's request log never prints `/setup/<token>` paths (`logging.incomingRequests.ignore` in `next.config.ts`).
  evidence: Review finding 5 (verification gap). Deleting the `logging` entry or breaking its regex passes every test; the "never reach the log" unit test mocks only the app logger. Settle with an e2e step that opens a setup link and greps the `app-test` output for `/setup/`.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md`
  summary: Log out while files upload drops the upload queue without asking; only closing or reloading the tab asks.
  evidence: Log out is a Server Action form (client transition, no beforeunload) and /login is outside the staff layout, so UploadQueueProvider unmounts. Epic 3.1 AC says leaving the app while files upload asks first. Deferred by the user on 2026-11-29 (review finding BH7); a natural home is Story 3.11 or a shell change that lets the account menu read the queue.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md`
  summary: An upload PUT has no timeout, so a stalled request blocks the single upload queue for every batch.
  evidence: sendFile's XMLHttpRequest sets no timeout (Story 1.4's fetch had none either); ontimeout already maps to "connection lost" once a timeout is set (review finding ECH4).
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md`
  summary: In the owner's second tab or device, an own upload still in flight shows as Rejected "connection lost".
  evidence: mergeRows treats a stored uploading row of an own batch with no local queue entry as lost, as Story 1.4's fromStored did; a staleness threshold on updatedAt would tell the cases apart (review finding ECH5).
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md`
  summary: No browser test checks that the Upload panel's Publish button is disabled with its "still being processed" reason for a queued or generating draft.
  evidence: The decision is unit-tested in publishAction and the server refuses with errors.publishNotReady, but the test stack runs the mock with no delay, so no e2e test reaches a queued or generating row (review finding VG3).
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-problem-files-are-explained-identical-files-and-ai-failures.md`
  summary: Test that a duplicate whose twin lookup throws or finds nothing still answers 409 `duplicate` with `existing: null`.
  evidence: `findImageByHash` catches and logs the error, but no test covers that path (review pass 1, VG2); the real-DB Vitest setup makes it hard to fail only the second query.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-staff-review-drafts-with-autosave.md`
  summary: Send client pages only the message namespaces they use, so staff UI strings (such as "Enter both latitude and longitude, or neither.") stop reaching client HTML, then put the bare words "latitude" and "longitude" back in the client-access leak list.
  evidence: Story 3.3 review (BH9, VG-o4). The whole `messages/en.json` goes to every page, so the client-access e2e test had to swap its bare-word check for a data-key check (`/latitude\\?"\s*:/`). Coordinate values and `ClientImage`'s exact key list are still tested; the bare-word guard is weaker until this is done.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-staff-edit-any-image-in-the-library.md`
  summary: The README overview ("v1 is under construction") is one line of several thousand characters that every story appends to; split it into a per-story list.
  evidence: Review of Story 3.4 (BH14): diffs of that line are unreadable and the text is hard to keep correct; the pattern predates 3.4.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-5-claude-writes-the-metadata-with-prompt-v3.md`
  summary: The derived-file location check matches tag names as substrings, so an ICC profile's `Chromaticity*` tags ("city") refuse the upload as `unsafePreview`; match whole tag-name words instead (issue #78, branch `fix/location-check-chromaticity`), then upload pilot images 11 and 12 again and add them to the prompt v3 results.
  evidence: Story 3.5 hand run (2026-11-29): `11.jpg` and `12.jpg` were refused; the app log listed `ICC-chrm:ChromaticityChannels` etc. as location tags. `src/modules/media/location-check.ts:5`, pre-existing since Story 1.4. The user chose a separate fix branch.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-files-that-need-you-come-first.md`
  summary: Add a browser-level check that a file this browser uploaded keeps its place in the frozen order when its server row arrives while the user is busy (the `withQueueKeys` wiring in `upload-workspace.tsx`).
  evidence: Story 3.6 review (VG4). Only the pure `withQueueKeys` is unit-tested; replacing `rows` with `merged` in the workspace would pass every test. Upload timing is costly to reproduce reliably in Playwright.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-files-that-need-you-come-first.md`
  summary: Check with a screen reader whether Show on the ready group (un-hiding many rows inside the `aria-live="polite"` file list) announces every row; if it does, keep the group's rows out of the announcement.
  evidence: Story 3.6 review (BH12), unverified; it would be medium for a 65-file batch. Settle it with VoiceOver/NVDA on a batch with 20+ ready files.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-1-staff-search-and-filter-the-library.md`
  summary: Test the unfiltered empty-Library branch of `src/app/(staff)/library/page.tsx` (`total === 0 && !filtering`: "Upload images" and "Filters appear when the library has images."); Story 4.1 covered only the no-match half and multi-page pagination.
  evidence: Review triage 4.1 #11. The e2e database always holds the sample library, so swapping the page's first two empty-state cases or dropping `&& !filtering` from the sidebar condition passes every test. Needs an unseeded app-test instance (`SEED_ON_START=false`) or a page-level render test.

- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-staff-archive-and-restore-images-and-change-access-after-publishing.md`
  summary: The Library Details panel closes when an action (archive, restore, or an edit) leaves the selected image outside the active search and filters, so its status line and focus are lost.
  evidence: `src/app/(staff)/library/page.tsx` renders no panel when the filtered total is 0 (e.g. restoring the only match under Status = Archived); pre-existing for edits, now also reachable through Archive/Restore.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-staff-open-an-image-s-full-page.md`
  summary: The Details panel's unsaved-changes guard does not catch the browser Back button, on the Library panel or the image page, so unsaved edits are lost without the dialog.
  evidence: The dirty effect in `src/app/(staff)/library/details-panel.tsx` handles link clicks, `library:leave` and `beforeunload`, but has no `popstate` handler; pre-existing since Story 3.4 (review 4.3 pass 1, finding 15).
- source_spec: `_bmad-output/implementation-artifacts/spec-4-4-contacts-browse-my-images-and-find-images.md`
  summary: The staff Library date filters clear themselves when staff edit one segment of a set date, because the incomplete input reports "" and `setDay` applies it as a clear.
  evidence: `src/app/(staff)/library/filters.tsx:49` guards partial years but not an empty value with `validity.badInput`; pre-existing since Story 4.1. The client sidebar got the guard in Story 4.4 (review EC3).

- source_spec: `_bmad-output/implementation-artifacts/spec-4-6-every-read-rule-of-the-access-table-is-proven-through-real-routes.md`
  summary: `tests/e2e/my-images.spec.ts:35` checks the count with `getByText("6 images, newest first")`, a substring match that "16 images, newest first" also passes.
  evidence: Pre-existing (Story 4.4). Found by the 4.6 verification-gap review; the new 4.6 count test is anchored, so the count is now covered. The fix is `exact: true` on that `getByText`.

- source_spec: `_bmad-output/implementation-artifacts/spec-4-7-image-walls-adapt-to-the-screen-and-the-viewer.md`
  summary: Test at ≤ 1240 px that paging with a selected image shows the inline details above the tiles (the walls' `selectedOnPage` computation).
  evidence: `wall.test.ts` passes `selectedOnPage` itself and the e2e pagination test runs at 1280 px; a two-page fixture at narrow width is needed.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-7-image-walls-adapt-to-the-screen-and-the-viewer.md`
  summary: Test that a staff user's stored "Show captions" choice is applied on the Library wall.
  evidence: The captions e2e tests use factory contacts only; there is no staff factory, and switching a seeded staff user would affect other tests.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-2-contacts-download-client-copies-with-no-location-data.md`
  summary: Staff Licences shows a 0 USD free-download licence as "0.00 USD" instead of "Free".
  evidence: `formatPrice` (src/modules/licences/money.ts:11) has no free branch; the 5.2 seed adds three free_download licences at 0, and the UX spec shows "Free" for free licences. Belongs to 5.3–5.5.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-contacts-see-their-client-s-licence-history.md`
  summary: The client licence history (`/licence-history`) has no paging; adopt the 50-per-page table pager once Story 5.5 builds it.
  evidence: The epic convention pages tables at 50 with `?page=`, but 5.4's ACs do not ask for it and no table pager exists yet (only the wall's `WallPagination`).

- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-contacts-see-their-client-s-licence-history.md`
  summary: No page test renders a client licence-history row whose image is no longer visible (title as plain text, no link).
  evidence: Only a revoke makes a licensed image non-visible; add the e2e assertion with Story 5.7's revoke flow. `visibleImageIds` is proven at module level.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-contacts-see-their-client-s-licence-history.md`
  summary: No test renders "Given by the agency" for a licence without a contact on the client Licences tab.
  evidence: No v1 flow creates a `staff_grant` licence; cover it with the first flow that does (e.g. 5.7 or a staff grant).

- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-contacts-see-their-client-s-licence-history.md`
  summary: README's story list stops at 4.1 and its test counts are stale (782 Vitest / 173 Playwright).
  evidence: README.md lines 15 and 38; stories 4.2–5.3 added features and tests without updating them.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-5-staff-filter-the-transaction-log.md`
  summary: Test the partial-year guard of the Licences (and Library) date inputs: a half-typed year must not change the URL.
  evidence: `licence-filters.tsx` and `library/filters.tsx` return early on `/^[1-9]\d{3}-/`; e2e uses `fill`, which sets a full date, so removing the guard passes every test.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-5-staff-filter-the-transaction-log.md`
  summary: Test the "(inactive)" client label in the Licences and Library client filters.
  evidence: `inactiveClient` is rendered in `licences/page.tsx` and `library/page.tsx`; no test asserts it.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-5-staff-filter-the-transaction-log.md`
  summary: Announce filter results on Licences and Library with an always-present live region ("Showing …" / no match).
  evidence: The no-match `role="status"` span is inserted together with its text, which some screen readers ignore, and a change that still returns rows is not announced; belongs to 7.1 (accessibility pass).

- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-scale-and-ai-timing-are-measured-and-recorded.md`
  summary: No test runs `scripts/measure-ai-timing.ts` itself (rows to summary wiring) against the test database with the mock.
  evidence: Only the pure helpers in `scripts/timing.ts` are tested; the wiring was checked by manual mock runs (Story 7.2 review, verification-gap layer).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-scale-and-ai-timing-are-measured-and-recorded.md`
  summary: `WORKER_CONCURRENCY` is documented in the README and `.env.example` but no code reads it; generation runs inline, one upload at a time.
  evidence: `grep -rn WORKER_CONCURRENCY src` hits only `src/config.test.ts`; generation is called from `completeUpload` (`src/modules/images/uploads.ts`).
  resolved: 2026-12-05, PR #109 (`chore/remove-cut-placeholders`, D-096) removed `WORKER_CONCURRENCY` from `.env.example`, the README and `src/config.test.ts`; the planning env lists followed on 2026-12-08 (epic-3 retro item 10).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-scale-and-ai-timing-are-measured-and-recorded.md`
  summary: `src/modules/access/archive-access.test.ts` ("archiving a licensed image ... restoring brings it back") failed once in a full unit run.
  evidence: 2026-12-01, 1 of 3 full runs; passed alone and in the next two full runs. Not touched by Story 7.2. What settles it: repeat full runs and read the assertion that fails.

- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-the-readme-works-from-a-fresh-clone.md`
  summary: Bring the planning documents in line with the cut line drawn on 2026-12-01: run bmad-correct-course for the PRD and epics (UX-DR-7/38 and Story 4.8 still describe an Overview landing page), and mark the cut stories in sprint-status.yaml (2-5 to 2-7, 3-7 to 3-15, 4-8, 5-6 to 5-8, epic 6, 7-4), which still say backlog.
  evidence: The README's "What v1 does not include" lists every rank 1–22 as cut, while sprint-status still lists them as backlog; the PRD requires PRD changes to go through bmad-correct-course, and each cut to get a D-entry.

- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-staff-set-batch-settings-once-for-a-whole-shoot.md`
  summary: Test the new-batch form's recovery after a refused first start (for example a client deactivated mid-form) and the message shown in the queue.
  evidence: Review of Story 3.7 found no test for `runSettings` replacement or `showSettings` staying visible after a refused `startUpload`; only module-level refusals are tested.

- source_spec: `_bmad-output/implementation-artifacts/spec-5-7-staff-revoke-a-licence.md`
  summary: Test the Details panel's revoke Conflict recovery (dialog closes, conflict message shows, panel refreshes without the already-revoked licence).
  evidence: details-panel.tsx `revoke()` conflict branch is only reachable with two staff sessions or a mid-dialog DB write; the server-side guard is tested in licences.test.ts and actions.test.ts.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-7-staff-revoke-a-licence.md`
  summary: Story 5.6 is still `review` in sprint-status.yaml although its PR #117 is merged.
  evidence: sprint-status.yaml line `5-6-contacts-collect-images-in-a-cart-and-check-out-together-pla: review`; commit 8608b1a merged PR #117.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-8-contacts-land-on-their-client-s-overview.md`
  summary: The Overview's New empty state and its "since your last login" vs "in the last 30 days" wording are not tested on the real page.
  evidence: In an e2e run every seeded image was published at seed time, so New is never empty and the previous login is always recent; only `overviewSince` and `listNewClientImages` are unit-tested. A page-level test needs a controllable clock or DB setup in e2e.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-8-contacts-land-on-their-client-s-overview.md`
  summary: The Overview's licence row for an image the client can no longer see (plain-text title) has no page-level test.
  evidence: The state needs a revoke (Story 5.7, backlog); add it with 5.7 together with the Licence history equivalent (`licence-history.spec.ts:71-73`).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-3-staff-choose-the-ai-provider-and-key-in-the-app.md`
  summary: Story 6.3's settings tests insert their own tenants and never delete them, so `src/db/migrate.test.ts` now checks only that the default tenant exists, not that it is the only one.
  evidence: `settings.test.ts` and `settings/actions.test.ts` insert tenants …e603 and …e604 with no afterAll cleanup; `migrate.test.ts` was loosened to a lookup by id.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-12-staff-discard-a-draft-that-was-never-published.md`
  summary: Check in a browser whether a discard from the full image page (/library/<id>) briefly shows the Not found page before it lands on the Library (unverified, medium if true).
  evidence: discardDraftAction revalidates "/library" with the layout scope, which re-renders /library/<id>, and that page calls notFound() for the deleted image before the panel's router.replace(closeHref) runs. The e2e test passes on the final URL; a screen recording or a trace of the transition would settle it. If true, redirect from the action (with a validated /library target) instead.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-12-staff-discard-a-draft-that-was-never-published.md`
  summary: Test that discardDraft still resolves, with the row gone and the error logged, when deleting the stored files fails.
  evidence: The try/catch around deleteStoredFiles in publish.ts is the spec's "logged, never thrown" rule; no test makes the file store reject, and the test helpers have no way to inject a file-store failure yet.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-12-staff-discard-a-draft-that-was-never-published.md`
  summary: Test that a discard started on Library page 2 returns to page 2 (closeHref keeps the page param).
  evidence: Both discard e2e tests start without a page param; the wiring copies openHref's, but nothing would fail if page were dropped. It needs more than one Library page of images in the e2e database.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-4-contacts-browse-my-images-and-find-images.md`
  summary: A filter click on Find images before React has hydrated is lost for real users too: only the native checkbox changes, and the filter never applies.
  evidence: The header search is a plain GET form, so it loads a whole new page. The e2e test failed 2 times in 10 for this reason in the bmad-loop run (D-109); fix/find-images-filter-hydration makes the test retry the tick, which hides the race rather than fixing it. Fix options: make the filters a GET form that works without JavaScript, or disable them until hydrated.

### DW-1: No test shows that the image.upload entry rolls back when storing the files fails after record.
origin: spec-deferred 4564b1580db7
location: src/modules/images/uploads.ts
source_spec: `spec-6-1-every-important-action-is-recorded.md`
severity: medium
reason: completeUpload records before storeStagedFiles inside one transaction (correct), but no test injects a storage failure; passing db instead of tx would go unnoticed.
status: done 2026-12-07
resolution: activity.test.ts makes storeStagedFiles fail via vi.mock and asserts no image.upload entry or image row remains; fails if record gets db instead of tx

### DW-2: The listActions default limit of 50 is asserted only as "at most 50".
origin: spec-deferred 5f367f666598
location: src/modules/activity/activity.test.ts
source_spec: `spec-6-1-every-important-action-is-recorded.md`
severity: low
reason: activity.test.ts checks length <= 50 on a shared database; dropping the default limit would still pass. Tighten when Story 6.4 adds a consumer.
status: done 2026-12-07
resolution: activity.test.ts inserts 55 entries for an actor of its own and asserts listActions returns exactly the newest 50

### DW-3: README SC-12 bullet still lists draft discarding as not built.
origin: spec-deferred 3bf0e02fb971
location: README.md
source_spec: `spec-6-1-every-important-action-is-recorded.md`
severity: low
reason: Story 3.12 built discarding before this story; the bullet was not updated then.
status: done 2026-12-06
resolution: fixed when landing 6.1 on main (#128, D-114)

### DW-5: ZIP entry names are not NFC-normalised before the case-insensitive dedupe, and keep Windows-reserved characters.
origin: spec-deferred 86d8e3e9eb52
location: src/modules/downloads/zip-names.ts
source_spec: `spec-5-8-contacts-download-several-images-as-one-zip.md`
severity: low
reason: zipEntryNames removes `/`, `\` and control characters only. Two uploads named `café.jpg` in NFC and NFD would get the same visible name in the ZIP, and names with `:*?"<>|` or reserved device names (CON, NUL) may fail to extract on Windows. Rare for uploaded names; deferred by the 2026-12-06 spec decision.
status: done 2026-12-06
resolution: resolved by sweep bundle dw-zip-entry-name-normalisation
resolution-undo: c83f703de9a74710cc936a7a886697a2184fb3d0b3148ea878d4af4f6ed07cc4 2026-12-06 7374617475733a206f70656e

### DW-6: The Licences tab does not cap a ZIP selection at 200 images.
origin: spec-deferred 467c31b9f089
location: src/app/(client)/licence-history/licence-zip-selection.tsx
source_spec: `spec-5-8-contacts-download-several-images-as-one-zip.md`
severity: low
reason: The route refuses more than 200 ids with 422 errors.zipSelection, which the button shows only as the generic zipFailed message. Needs a client with over 200 active licences on one page; deferred by the 2026-12-06 spec decision.
status: done 2026-12-06
resolution: resolved by sweep bundle dw-licence-zip-selection-hardening
resolution-undo: 2ec6ca393a92e0be2d5968d8c8b6618f796826f1581c1760870f944dc8b51121 2026-12-06 7374617475733a206f70656e

### DW-7: Ticked ZIP checkboxes restored by the browser after back navigation are not counted.
origin: spec-deferred d9a844fcd010
location: src/app/(client)/licence-history/licence-zip-selection.tsx
source_spec: `spec-5-8-contacts-download-several-images-as-one-zip.md`
severity: low
reason: The selection count comes from the form's onChange, so boxes the browser restores on Back stay ticked while the button says 0 selected until a box changes. Fix by reading the form once on mount; deferred by the 2026-12-06 spec decision.
status: done 2026-12-06
superseded: by DW-18 (2026-12-08): the restore could land after the mount read, so the checkboxes now have `autocomplete="off"` and are not restored at all. The mount read stays, for ticks made before hydration.
resolution: resolved by sweep bundle dw-licence-zip-selection-hardening
resolution-undo: 2ec6ca393a92e0be2d5968d8c8b6618f796826f1581c1760870f944dc8b51121 2026-12-06 7374617475733a206f70656e

### DW-4: Inline error props may replace Designsystemet's own aria-describedby link to the field description.
origin: spec-deferred a63e3d657c5d
location: src/app/(staff)/settings/licence-settings-form.tsx
source_spec: `spec-6-2-staff-set-the-licence-price-and-text.md`
reason: errorProps sets aria-describedby to the error id only (pattern copied from ai-settings-form.tsx). Unverified: settle by rendering a refused field and reading the input's aria-describedby in the browser; if the hint id is missing, screen-reader users lose the price format hint when it matters most. Pre-existing pattern, shared with the AI form.
status: done 2026-12-06
resolution: resolved by sweep bundle dw-settings-form-error-describedby
resolution-undo: 149f347b0579fea82015901b85f775514b8312e6d3d59f3419e3594dee1dc5e2 2026-12-06 7374617475733a206f70656e

### DW-8: The checkout confirmation's ZIP button includes images the client can no longer see, so the download always fails.
origin: code review of spec-5-8-contacts-download-several-images-as-one-zip.md, 2026-12-06
location: src/app/(client)/checkout/confirmation/page.tsx:26
severity: high
reason: zipImageIds keeps every non-revoked licence, but the ZIP route refuses images the client may no longer see (archived, or visibility changed), so one such image fails the whole ZIP. Filter the ids the same way the Licences tab does before showing the button. Found by the review session after the loop run; the story landed without the fix (D-114).
status: done 2026-12-06
resolution: resolved by sweep bundle dw-checkout-zip-visible-images
resolution-undo: 90edb118a7d573def3004c7b79605ea92be61d9f76c43f7bf6842f92155d441c 2026-12-06 7374617475733a206f70656e

### DW-9: Staff can deactivate the last active staff user and themselves, and an unchanged status still writes an action-log entry.
origin: code review of spec-2-6-staff-manage-staff-accounts.md, 2026-12-06
location: src/app/(staff)/settings/staff-actions.ts
severity: medium
reason: Hide Deactivate for the last active staff user and refuse it on the server too; refuse self-deactivation with an understandable message; record no log entry when the status does not change. Found by the review session after the loop run; the story landed without the fix (D-114).
status: done 2026-12-07
resolution: first closed on 2026-12-06 by the unattended sweep as "kept the 2.6 decision". Reopened by Marthe on 2026-12-07 after the review of the loop PRs (docs/loop-pr-review.md, R1 and F6) and fixed on fix/staff-status-guards: setStaffStatus refuses deactivating yourself with a plain message, a status the user already has changes and records nothing, and Settings offers no Deactivate on your own row or on the last active staff user's row. The server still refuses both.

### DW-10: "Licence settings saved." stays visible after later edits to the form.
origin: code review of spec-6-2-staff-set-the-licence-price-and-text.md, 2026-12-06
location: src/app/(staff)/settings/licence-settings-form.tsx
severity: low
reason: The success message is not cleared when a field changes, so it claims unsaved edits are saved. Clear it on change. Found by the review session after the loop run; the story landed without the fix (D-114).
status: done 2026-12-06
resolution: resolved by sweep bundle dw-licence-settings-saved-message
resolution-undo: 1f270ef0b0e9cb2cfde70f9f5342483f2558709568b5aee6a499e3d5017ffa9e 2026-12-06 7374617475733a206f70656e

### DW-11: The README's cut table still lists rank 12 FR-20 Discarding drafts as not built.
origin: landing of the loop stories on main, 2026-12-06
location: README.md:235
severity: low
reason: Story 3.12 is merged, so the row must leave the "What v1 does not include" table, and the feature belongs in "What v1 does".
status: done 2026-12-07
resolution: the FR-20 row left the cut table; rank 12 is listed as built, and discarding is in "What v1 does".

### DW-12: The checkout confirmation shows a Download button on every licence row, including a revoked licence's image, which the single-copy download may refuse.
origin: spec-deferred 41db672b73c0
location: src/app/(client)/checkout/confirmation/page.tsx:51
source_spec: `spec-dw-8-checkout-zip-visible-images.md`
severity: low
reason: Pre-existing, not caused by this change: page.tsx renders ClientDownloadButton for every licence, while the ZIP selection now and before skipped revoked licences. A revoked licence on a fresh confirmation is rare (staff must revoke between checkout and reload). Found by the blind-hunter layer.
status: done 2026-12-07
resolution: fixed on fix/dw-12-revoked-download-button: a confirmation row offers Download only for an active licence whose image the client can see (the ZIP's and Licences tab's rule, shared as downloadable() in zip-selection.ts); a revoked licence's row shows "Removed by the agency" instead.

### DW-13: ZIP entry names ending in a dot or a space are kept, so Windows saves them without it and they can clash with another entry, and "CON .jpg" stays a device name.
origin: spec-deferred 3b2c5d27303f
location: src/modules/downloads/zip-names.ts:31
source_spec: `spec-dw-5-zip-entry-name-normalisation.md`
severity: low
reason: Pre-existing, not caused by this change: cleanEntryName only trims leading and trailing spaces of the whole name, never a trailing dot, and never a space before the extension. Windows Explorer drops a trailing dot or space when extracting, so "photo." lands as "photo" next to a real "photo", and "_aux." (from "aux.") lands as "_aux". The case-insensitive dedupe cannot see this. Needs an uploaded file name ending in a dot, which is rare. Found by the blind-hunter and intent-alignment layers.
status: done 2026-12-07
resolution: cleanEntryName strips trailing dots and spaces from the name and from the part before the extension before the device-name check and the dedupe (device check also ignores spaces before the first dot), so "photo." becomes "photo (2)" next to "photo" and "CON .jpg" becomes "_CON.jpg"

### DW-14: Other forms still hand-set the error id in aria-describedby inside a Designsystemet Field, so a refused field there is described as "error hint error".
origin: spec-deferred 5417df139dc5
location: src/app/(staff)/clients/client-form.tsx:50
source_spec: `spec-dw-4-settings-form-error-describedby.md`
severity: low
reason: Same pattern as DW-4, not touched by this bundle (the intent names only the two Settings forms). node_modules/@digdir/designsystemet-web/dist/esm/field/field.js appends author ids not in its previous list after its own, so a refused field with a Field.Description (e.g. the client org number) repeats the error id. Sites: src/app/(staff)/clients/client-form.tsx:50, src/app/(staff)/clients/contact-form.tsx:76, src/app/(staff)/library/metadata-fields.tsx:81, src/app/(staff)/upload/draft-editor.tsx:205, src/app/setup/[token]/set-password-form.tsx:28, src/app/(staff)/licences/licence-filters.tsx:69. Found by the blind-hunter and verification-gap layers.
status: done 2026-12-07
resolution: fixed on fix/dw-14-field-describedby as in DW-4: the six sites set only aria-invalid and let <Field> link the hint and the error; e2e tests check each refused field is described by its hint and error once each.

### DW-15: The AI settings form keeps "AI settings saved." (or the saved-key message) visible after a later edit, the same defect DW-10 fixes in the licence form.
origin: spec-deferred 0fa6143c56fe
location: src/app/(staff)/settings/ai-settings-form.tsx:80
source_spec: `spec-dw-10-licence-settings-saved-message.md`
severity: low
reason: src/app/(staff)/settings/ai-settings-form.tsx:59-61 `set(field)` only updates values, and the key input's onChange only sets the key; the status (lines ~80-92) shows `t("saved")` / `t("savedKey")` whenever `!pending && !removing && state.saved`. Nothing clears it on change. Pre-existing; the DW-10 intent names only the licence form. Found by the blind-hunter layer.
status: done 2026-12-07
resolution: the AI settings form hides the saved message once a choice or the key field is edited after a submit, until the next save ("Key removed." stays), as DW-10 did for the licence form; proved by the Settings e2e tests

### DW-16: Three e2e tests fail now and then with no code change, two of them because they race the mock's "slow" delay.
origin: test runs of the DW fixes, 2026-12-07 (local runs for DW-14, CI for #150)
location: tests/e2e/upload.spec.ts:733, tests/e2e/library.spec.ts:417, tests/e2e/walls.spec.ts:99
severity: low
reason: Each failed once on 2026-12-07 and passed on a rerun of the same code. upload.spec.ts:733 ("a draft that is still generating is read-only…", CI attempt 2 of #150) and library.spec.ts:417 ("a generating image: access is editable…", DW-14's first local run) assume a "slow" file is still generating when a second page opens, but the mock only waits SLOW_EXTRA_MS (9 s, src/modules/ai/providers/mock.ts:13) longer, so on a slow runner generation finishes first and "Generating" or the row's thumbnail is never seen. walls.spec.ts:99 (CI attempt 1 of #150) closes a tile with Space and found focus "inactive" instead of on the tile after 5 s. Fix the first two by holding the mock in generating until the test releases it, instead of relying on a delay; look into the focus return after Space for the third.
status: done 2026-12-07
resolution: the mock's `slow` delay is replaced by a hold the test controls (spec-dw-16-flaky-e2e.md): a file named `hold-<token>…` stays generating until the mock generates `release-<token>…` (uploaded by the test in a second batch), capped at 30 s, so both tests see Generating however slow the runner is. The second tab also reloads until the server has stored the file and shows it as Generating: the Upload page shows Generating once the bytes are sent, a moment before the server row leaves `uploading`, which the 9 s delay used to hide. 30 of 30 repeated runs passed with 5 workers. The third test, walls.spec.ts:99, was split off as DW-17 by Marthe's choice: no cause was found by reading the code.

### DW-17: The 1024 px wall test found focus off the tile after Space closed it, once in CI.
origin: split from DW-16 on 2026-12-07 (spec-dw-16-flaky-e2e.md)
location: tests/e2e/walls.spec.ts:99, src/app/_components/wall/wall.tsx
severity: low
reason: CI attempt 1 of #150 found focus "inactive" instead of on the tile 5 s after Space closed its inline details; the rerun passed. Reading wall.tsx, client-wall.tsx, link-button-keys.ts and every .focus() call in src/app found no cause: the tile is not remounted on close, and the Wall's effect returns focus to it when focus falls to body. playwright.config.ts keeps no trace, so CI shows only the error line. Next time it fails, run it in the e2e stack with `npx playwright test tests/e2e/walls.spec.ts -g "closes with Space" --repeat-each 30 --trace retain-on-failure` and read the trace.
resolution: a test bug (spec-dw-17-18-flaky-e2e.md, D-137 time box). The test took the tile as `tiles(page).nth(1)`, which Playwright resolves again on every check. Find images sorts newest first and other tests publish Public images in parallel, so one published while the details were open moved the tile, and `nth(1)` named another one. The test now pins the tile by its image id, like `firstTile`. Evidence: 40 of 40 runs passed alone; the old test failed 9 of 30 runs next to the checkout test, which publishes Public images; the fixed test passed 30 of 30 the same way.
status: done 2026-12-08

### DW-18: The Licences ZIP test after Back navigation fails now and then with no code change.
origin: final verification of DW-16, 2026-12-07 (also failed once locally on 2026-12-07, staff-status-guards session)
location: tests/e2e/checkout.spec.ts:308 ("a contact downloads both bought images as one ZIP, and ticked ones from the Licences tab"); fixed in src/app/(client)/licence-history/page.tsx
severity: low
reason: "Download 2 selected as ZIP" was not found within 5 s after the browser restored the ticked checkboxes on Back (the DW-7 behaviour); the same code passed in the full run before and on the rerun of 2026-12-07. Pre-existing, not caused by DW-16. Run it with --repeat-each and --trace retain-on-failure to find the window.
resolution: a race in the app (spec-dw-17-18-flaky-e2e.md, D-137 time box). 1 of 30 runs failed with both boxes ticked and the button at "Download 0 selected as ZIP". Timed in 20 runs, Chromium restored the ticks after Back 2–10 ms after `pageshow` in 15 of them and fired no event, so the DW-7 read on mount could miss them. By Marthe's choice, the checkboxes now have `autocomplete="off"`, so the browser never restores them: after Back the boxes and the count are both empty. The mount read stays (it also counts ticks made before hydration); the test expects the empty state and checks the attribute. 30 of 30 runs passed, and the probe, rerun with the fix and watching 1.5 s after Back, saw no restore in 20 of 20 runs (every Back was a reload, none from the back/forward cache).
status: done 2026-12-08

### DW-19: An image stays generating after a restart that comes within its 60 s lease.
origin: pre-freeze code review, 2026-12-07 (docs/pre-freeze-review.md, L1)
location: src/modules/images/generation.ts:204-210
severity: medium
reason: failInterruptedGenerations runs only at startup and fails a `generating` row only when its lease has run out. A restart less than 60 s after a claim (for example `docker compose restart` during an upload) leaves the image generating until a later restart, and no edit, publish, retry or discard path accepts that state. The app runs as one process (no FR-15 worker), so every `generating` row at startup was interrupted and can be failed regardless of its lease.
status: done 2026-12-07
resolution: fixed on fix/dw-19-stuck-generating (spec-dw-19-stuck-generating.md): at startup every `queued` and every `generating` image fails as "interrupted", whatever its lease; AD-12 updated. generation.test.ts proves a live lease is failed too, in a transaction it rolls back, and instrumentation.test.ts mocks the function, so no test file fails another's rows any more. This also resolves the legacy spec-1-6 item "Make the Vitest suite immune to `failInterruptedGenerations`…". Follow-up: DW-24.

### DW-20: The staff copy keeps some of the original's date and place tags.
origin: pre-freeze code review, 2026-12-07 (docs/pre-freeze-review.md, L2)
location: src/modules/media/copy-metadata.ts:76, :94, :117-131
severity: low
reason: buildStaffCopy writes the row's tags on top of the original's without `-all=`, so EXIF:ModifyDate, OffsetTime*, SubSecTime*, XMP-exif:DateTimeDigitized, IPTC:DigitalCreationDate, IPTC:City/Country and XMP-photoshop:City survive, and the comment at :94 ("no original date survives") is wrong. A staff copy can then show a date or place that disagrees with the row. Staff only: the client copy starts from `-all=` (:64), so nothing reaches a client.
status: done 2026-12-08

### DW-21: Test gaps found by the pre-freeze review on the boundaries between stories.
origin: pre-freeze code review, 2026-12-07 (docs/pre-freeze-review.md, L3; verification-gap layer)
location: src/app/(client)/licence-history/page.tsx:60, src/app/login/actions.ts:30-32, src/modules/media/embedded.ts, src/modules/images/publish.ts (discardDraft)
severity: low
reason: Each guard is in the code, but removing it fails no test. (1) The Licences tab's `!row.revoked` check is only tested on an image that the revoke also hid, so the page should use the tested `downloadable()` from checkout/confirmation/zip-selection.ts, with an e2e step on a revoked public paid image. (2) The Login Server Action has no unit test: ending the browser's earlier session (:30) and its own return-to check (:32) are unpinned. (3) readEmbeddedMetadata's coordinate-pair and impossible-date checks have no test. (4) discardDraft resolving when deleting the files fails has no test (also listed under spec-3-12 above).
status: done 2026-12-07
resolution: fixed on fix/dw-21-test-gaps (spec-dw-21-test-gaps.md): (1) the Licences tab uses `downloadable()`, and revoke.spec.ts checks that a revoked licence of a Public image, which stays visible, keeps its title link but loses its checkbox; (2) src/app/login/actions.test.ts pins the ending of the earlier session, that a wrong password leaves it alone, and the return-to check; (3) media.test.ts covers a missing latitude or longitude, out-of-range and on-the-bound coordinates, and impossible dates in DateTimeOriginal and CreateDate; (4) discard.test.ts makes deleteStoredFiles reject and checks that discardDraft resolves, the rows are gone, the files stay and the error is logged. Removing each guard fails its test. This also resolves the legacy spec-3-12 item "Test that discardDraft still resolves…".

### DW-22: A ZIP holds the client's lock and one transaction while it builds up to 200 copies.
origin: review of the loop PRs, 2026-12-07 (docs/loop-pr-review.md, R4); accepted for v1 by D-126
location: src/modules/downloads/client-zip.ts:20-25
severity: low
reason: Every copy is built with ExifTool inside the transaction, and all copy streams stay open until the ZIP is written. While it runs, the same client's checkouts and free downloads are refused as busy (security review S1, D-133), which makes the after-v1 fix more valuable. The 200-image cap bounds the wait. After v1, check access and grant inside the lock, then build the copies outside it, keeping the ZIP all or nothing.
status: open

### DW-23: A Library save whose only change is a keyword the image already has still bumps the version and records a metadata entry.
origin: spec-d-129-action-log-no-op.md, 2026-12-07 (Design Notes)
location: src/modules/images/edit.ts (saveImageEdits)
severity: low
reason: D-129 says a write that changes nothing records nothing, and the spec left saveImageEdits and saveAccess out of scope: the Library panel sends only changed fields and access, and saveAccess serves only the seed and the tests. The one remaining no-op path is a panel save whose only change is an added keyword the image already has in any letter case: the insert skips it, but the conditional UPDATE has already bumped `version` and an image.metadata_edit entry is recorded. Fix with the pattern updateDraftField now uses: lock the row on the editable condition (an insert first would fail on the foreign key for an unknown image id), write the keywords, then bump `version` and record only if a keyword was inserted or removed, or other fields or access were sent.
status: done 2026-12-07
resolution: fixed on fix/dw-23-keyword-no-op (spec-dw-23-keyword-no-op.md): saveImageEdits locks the row first, writes the keyword diff, and bumps `version` and records only when fields or access were sent or a keyword row was inserted or deleted. This also covers removing a keyword row the image no longer has, or one of another image.

### DW-24: Three test lists still leave out `queued` for a reason that DW-19 removed.
origin: spec-dw-19-stuck-generating.md, 2026-12-07 (Implementation Notes)
location: src/app/(staff)/upload/actions.test.ts:157, src/modules/images/publish.test.ts:61, :115, src/modules/images/discard.test.ts:118
severity: low
reason: Their comments say `queued` is left out because failInterruptedGenerations, run by other test files in parallel, turns every queued image into failed. Since DW-19 the only test that runs it for real does so in a transaction it rolls back, and instrumentation.test.ts mocks it, so no test file changes another's queued rows any more. Put `queued` back in those `it.each` lists and delete the comments.
status: done 2026-12-07
resolution: fixed on fix/dw-21-test-gaps (spec-dw-21-test-gaps.md): `queued` is back in the four lists, the "left out" comments are gone, and the full Vitest run passes.

### DW-25: The Library panel lets staff add a keyword chip the image already has in another letter case, and it vanishes after Save with no message.
origin: spec-dw-23-keyword-no-op.md, 2026-12-07 (review)
location: src/app/(staff)/library/details-panel.tsx (addKeyword)
severity: low
reason: `addKeyword` does not compare the new keyword with the chips already shown. Staff can add `HARBOUR` next to `harbour`; Save reports success, the server ignores the duplicate (and since DW-23 writes and records nothing), and the chip is gone after the refresh. Refuse the duplicate in the panel with the keyword field's message, as the Upload editor's server check does.
status: done 2026-12-08
resolution: on fix/dw-25-keyword-case. The bug as described does not reproduce: the panel's `addKeyword` is only called through `KeywordChips.add` (src/app/(staff)/upload/keyword-chips.tsx), which already compared the typed keyword with the chips shown in any letter case, but cleared the input with no message, in Upload, the Library and the batch settings alike. The review read `addKeyword` alone. Marthe chose a message (D-135): `KeywordChips.add` now keeps the typed text, marks the input invalid and shows "The keyword {k} is already in the list." under it until the input changes. library.spec.ts and upload.spec.ts check the refusal, the message as the input's description, and that no chip is added.

### DW-26: The action log does not say whether a status change was a deactivation or a reactivation.
origin: Marthe's review of #131, 2026-12-08 (docs/loop-pr-review.md); issue #183
location: src/modules/accounts/staff.ts:156, src/modules/accounts/clients.ts:167, src/modules/accounts/contacts.ts:196
severity: low
reason: A deactivation and a reactivation are both recorded as `user.status_change`, `client.status_change` or `contact.status_change`, with only the subject's name as the label, so the log cannot tell them apart. Seen by hand: deactivating and reactivating a staff user gave two identical entries. Marthe decided to fix it after v1. Either split each into two actions (a migration of the `action_log` check constraint, and test updates in three modules), or keep one action and put the new status in the label (no migration, but it changes what `label` means).
status: open

- source_spec: `_bmad-output/implementation-artifacts/spec-d-128-logout-upload-guard.md`
  summary: No test confirms "Log out anyway" while the `startUpload` Server Action is still pending sends no file.
  evidence: VG2-1 (review pass 2): the only cancel e2e waits for a file to be sending; the `add` and `pump` cancel checks back each other up, so one regression alone ships no bug.
- source_spec: `_bmad-output/implementation-artifacts/spec-d-128-logout-upload-guard.md`
  summary: No test observes that an aborted send after "Log out anyway" updates no row and does not call `router.refresh()`.
  evidence: VG2-2 (review pass 2): removing the `break` in `pump` keeps every assertion green; only a brief state before the redirect would change.
- source_spec: `_bmad-output/implementation-artifacts/spec-dw-17-18-flaky-e2e.md`
  summary: Other e2e tests may reuse a positional tile locator (`.first()`, `.nth()`) across a navigation while parallel tests change the list, the DW-17 cause, e.g. `tests/e2e/overview.spec.ts:64` and `:109` (`ownTiles(page).first()` for Jonas).
  evidence: unverified (would be medium if real). Settle it by checking whether any parallel test changes Jonas's "Your newest images" list, or by running overview.spec.ts with --repeat-each 30 next to checkout.spec.ts.
- source_spec: `_bmad-output/implementation-artifacts/spec-dw-17-18-flaky-e2e.md`
  summary: No test checks that the Licences ZIP button counts a box ticked before hydration, which is the only reason left for `useEffect(update, [])` in licence-zip-selection.tsx.
  evidence: review pass 2 (verification gap): after DW-18 the Back step no longer exercises the mount read, and Vitest has no DOM, so deleting it keeps every test green. A deterministic e2e would hold back `/_next/static/**`, tick a box, release the scripts and expect "Download 1 selected as ZIP".
- source_spec: `_bmad-output/implementation-artifacts/spec-dw-17-18-flaky-e2e.md`
  summary: The DW-17 walls test can still fail if its pinned tile is a parallel test's Public image that is archived during the test (access-rules.spec.ts publishes a Public image and archives it).
  evidence: low and rare: the image must be Jonas's second-newest when the page loads and be archived within the test's few seconds. A fix would load `/find-images?q=<seeded term>` so the tile is a seeded image, with at least two matches for Jonas.
