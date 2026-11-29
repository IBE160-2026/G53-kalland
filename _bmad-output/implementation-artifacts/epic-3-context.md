# Epic 3 Context: Uploading and describing a shoot (UJ-2)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Turn Epic 1's single-image upload into the full shoot workflow on the staff Upload page: staff upload a batch of JPEG/PNG files and follow each file's state; bad and byte-identical files are explained without stopping the batch; AI metadata comes from the mock (default, no key) or Claude with prompt v3, and an AI failure never blocks; staff correct drafts with autosave, edit library images through an explicit Edit → Save changes, and publish. Planned stories add batch settings, output checks and retry; bonus stories add place names, background processing, discarding drafts, edit locks, filename matches and batch publishing. Each planned/bonus story has a stated fallback if cut at the checkpoint; 3.6 is a spine cut candidate (fallback: upload order with to-do counts only).

## Stories

- Story 3.1: Staff follow a batch on the Upload page
- Story 3.2: Problem files are explained: identical files and AI failures
- Story 3.3: Staff review drafts with autosave
- Story 3.4: Staff edit any image in the Library
- Story 3.5: Claude writes the metadata with prompt v3
- Story 3.6: Files that need you come first
- Story 3.7: Staff set batch settings once for a whole shoot [planned, rank 1]
- Story 3.8: Generated metadata is checked before it is saved [planned, rank 2]
- Story 3.9: Staff retry failed images [planned, rank 3]
- Story 3.10: Images with GPS get a place name [bonus, rank 7]
- Story 3.11: Upload and generation run in the background [bonus, rank 10]
- Story 3.12: Staff discard a draft that was never published [bonus, rank 12]
- Story 3.13: Only one staff user edits an image at a time [bonus, rank 15]
- Story 3.14: Staff decide on files with the same name [bonus, rank 16]
- Story 3.15: Staff publish a whole batch at once [bonus, rank 18]

## Requirements & Constraints

- **Upload:** JPEG and PNG up to 50 MB each; file content decides type, not extension. Rejected files (wrong type, too large, damaged) name the file and reason and never stop the batch. Embedded EXIF/IPTC/XMP (date taken, camera data, GPS) is read; the stored original never changes (its hash is tested). Embedded title/description/alt text/keywords fill the fields; AI replaces them if used; on AI failure they stay.
- **Identical files:** a byte-identical file (library incl. archived, or earlier in the same batch, incl. simultaneous uploads) is rejected before any AI call, with a link to the existing image. Exactly one copy is stored.
- **AI metadata:** English title, description, alt text, keywords across seven categories (place, weather/season, emotion, colour/adjective, activity, object, perspective/composition). Provider gets a resized copy without embedded metadata, plus metadata as text; never turns coordinates into place names. With place names off: no place name, coordinates or embedded location fields sent. Prompt v3 forbids stating/inferring sensitive traits and identifying people by appearance.
- **AI failure:** upload still succeeds; image shows Failed with one plain reason per error category; fields can be filled by hand and the image published; the rest of the batch continues. `MOCK_FAIL=true` (or `fail` in the filename) forces failure.
- **Output checks (planned):** ≤ 15 unique `ai` keywords, lower case except proper nouns (one tested function), alt text ≤ 250 (`ALT_TEXT_MAX`) shortened at a word boundary or rejected as `invalid_output`; shared/embedded/staff keywords sit outside the 15. Same checks for every provider; record keeps provider, model, prompt version.
- **Editing:** staff edit title, description, alt text, keywords, place name, date taken, lat/long; camera data read-only. Invalid values (alt text > 250, impossible date, lat/long out of range) refused inline and not saved. Edits to a published image take effect at once and in the next file served.
- **Publish:** drafts are visible to all staff, never clients. Publishable once processing is ready or failed (and no open filename match). Missing metadata never blocks: a confirm lists what is missing. Publishing twice changes nothing; published never returns to draft; Restricted with an empty client list behaves as internal-only with a warning.
- **Retry (planned):** one failed draft or all failed in a batch; never touches published images; never overwrites a staff-edited field.
- **Fixed messages, tested word for word:**
  - "*file name* was not uploaded: it is not a JPEG or PNG image / it is larger than 50 MB / the file is damaged."
  - "*file name* is already in the library."
  - "Metadata could not be generated: *reason*. Fill in the fields yourself or try again."
  - "Your change was not saved. Try again."
  - "*name* is editing this image. You can edit it when they finish, or after 15 minutes without activity."
- All UI strings in `messages/en.json`; double submits never duplicate or crash; embedded metadata and AI output are untrusted text, always escaped.

## Technical Decisions

- **Ownership:** `images` owns batches, images, file_versions, image_keywords, image_clients, locks; `ai` owns metadata_generations and ai_settings; `media` handles files (thumbnails, previews, AI input, location filtering); `places` owns places. Writes only through the owner's `index.ts`.
- **Routes thin:** `requireStaff()` → zod → exactly one module write function per mutation; no DB or FileStore access in `src/app/`.
- **State model:** `status` (draft | published | archived) and `processingState` (uploading | queued | generating | ready | failed) are separate columns; "Rejected" is never stored. Every transition is one conditional `UPDATE … WHERE … RETURNING`; 0 rows → `Conflict`. `publishedAt` set once, never cleared. Metadata edits only when ready or failed. Images and batches carry `version`; staff saves use `WHERE version = $v`.
- **Batches:** every image belongs to exactly one batch (single upload = batch of one); batch defaults are copied onto each image at creation; access, generation and retry read only the image's own columns; `images.applyBatchSettings` is the only batch → images path.
- **Field sources:** title/description/alt text each store a source (`embedded | ai | staff`); keywords are rows `{ keyword, source: embedded | shared | ai | staff, category? }` unique on `(imageId, lower(keyword))`. `saveAiResult` replaces only non-staff fields and embedded/ai rows; staff edits are patches with source `staff`. Two save shapes: `images.updateDraftField` (Upload autosave, one field) and `images.saveImageEdits` (Library, all fields, per-field errors).
- **Upload pipeline:** browser first creates an image row (`uploading`); file streams to `tmp/<uuid>` hashing SHA-256 in-stream; media derives thumbnail/preview outside any transaction; one short transaction inserts `file_versions` (unique hash index; conflict deletes the row and files → Rejected), moves files to final keys, stores embedded metadata, sets `queued` or `ready`. Interrupted uploads delete row and files; startup sweep removes stale `uploading` rows and `tmp/`.
- **Generation:** `images.generateMetadata(imageId)` is the only path — Claim (short tx, `FOR UPDATE SKIP LOCKED`, `generationToken`, lease = 2 × timeout) → Generate (no tx) → Save (`WHERE generationToken = $token AND status = draft`). Without background processing it runs inline after upload and, at app start, queued/expired-lease images become failed ("interrupted"). With it, a `worker` Compose service claims and reclaims with `WORKER_CONCURRENCY` (default 2); no queue library.
- **AI port:** pure function from image + metadata text + output language to title, description, altText, `keywords: { term, category }[]` + usage, or a typed error (`auth`, `rate_limit`, `timeout`, `unavailable`, `refused`, `invalid_output`; plus `interrupted`). App owns the versioned prompt and schema; adapters live in `src/modules/ai/providers/` in one registry. Every run is recorded in `metadata_generations`. Claude: `claude-haiku-5-5`, effort medium, 30 s timeout, `maxRetries: 0`, `@anthropic-ai/sdk`. Mock and Claude pass the same contract tests (Claude against recorded responses, no network); the key is never logged.
- **Live state:** the upload queue lives in a client provider in the staff layout so navigation does not stop it; upload % is browser-local; leaving while uploading warns. With background processing, pages poll one Route Handler ~every 3 s (polling does not refresh `lastSeenAt`), with one aggregated live announcement per poll.
- **Edit locks (bonus):** `lockedBy`/`lockedUntil` on images and batches, 15 min, renewed at most once a minute and on save; release on save/cancel/discard/leave/logout; image lock blocks batch settings and vice versa; generation, retry and revoke ignore locks.
- **Place names (bonus):** committed GeoNames extract in `data/places/`, loaded idempotently by `migrate`; nearest place within a radius in SQL; offline. Clients never see location (`clientMaySeeLocation()` false). CC BY 4.0 credit required.
- **Discard (bonus):** only when `publishedAt is null`; deletes the image and derived rows, media deletes files, so the hash no longer blocks re-upload.
- **Env:** `AI_PROVIDER` (default `mock`), `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`, `MOCK_DELAY_MS`, `MOCK_FAIL`, `WORKER_CONCURRENCY`, `FILE_STORE_DIR`.

## UX & Interaction Patterns

- **Upload page:** sidebar with "New batch" at top, then "Your batches" and "Other staff" (name, muted "when, what is left", file count, newest first) and "To do in this batch". Main: batch title (settings summary + "Edit batch settings" when FR-9 exists), drop zone or drop bar, progress legend with counts and a 6 px `aria-hidden` meter, file list. Empty batch shows the full drop zone; once files exist it shrinks to a one-line bar and the whole page accepts drops.
- **File row:** 52 px thumbnail, file name or title, meta line, message line, status tag at the end; click selects, clicking again deselects; selected = row tint + 3 px accent bar. Rejected rows say "Not added"; failed rows have "Try again" (with retry).
- **Status tags** are always text-labelled: Neutral (Queued, Draft), Info (Uploading), Accent + spinner (Generating), Success (Ready, Published), Danger (Failed), Warning (Rejected, Needs alt text, Needs a decision). To-do counts and progress legend must match (Ready and "need alt text" counted apart).
- **Details panel:** 400 px column; Upload variant is editable at once with "Check and correct — Changes save as you type" and "Saved" via `role="status"`; at ≤ 1240 px the selected row expands as an accordion. Library variant: view → Edit (focus to Title) → changed-field markers ("Changed"), "Unsaved changes (n fields)", Save changes / Cancel; Unsaved-changes dialog (Save changes / Discard / Keep editing) on leaving; no autosave in the Library.
- **Keywords on Upload:** grouped by category with "(n of 15)"; embedded, shared and hand-written in their own group; chips "Remove keyword {k}", "Add keyword" (case-insensitive duplicates ignored).
- **Context alert** (top of Details panel): identical file with a card of the existing image and "Remove from this list"; filename match two-up with Keep both / Discard new file.
- **Confirm dialog:** used for publish with missing metadata, applying batch settings and discarding; primary first then "Go back"; Escape = Go back; one at a time; focus trapped and returned.
- Reduced motion stops spinners and the Generating pulse; colour is never the only signal.

## Cross-Story Dependencies

- Builds on Epic 1: upload and storage (1.4), mock provider and metadata (1.5), publish with visibility and price and the missing-metadata dialog (1.6), seed data and staff shell (1.3, 1.7). Guards and the contact-guard test from Epic 2 must cover every new staff route automatically.
- 3.1 is the Upload page frame that 3.2, 3.3, 3.6, 3.7, 3.9, 3.14 and 3.15 fill in; 3.3 (Upload autosave) and 3.4 (Library edit) share field validation and keyword handling.
- 3.5 and 3.8 both feed `saveAiResult`; 3.9 relies on field sources to keep staff edits.
- 3.11 changes 3.1's processing from inline to the worker plus polling; 3.13 adds lock checks to the saves from 3.3/3.4 and to 3.7's batch settings; 3.14 adds the "Needs a decision" state that 3.6 sorts first and 3.15 skips.
- 3.10's place names feed staff search (Epic 4) and staff copies (Epic 5); Library editing (3.4) feeds the metadata written into served files (Epic 5). Choosing the provider and key in the app is Epic 6 (6.3).
