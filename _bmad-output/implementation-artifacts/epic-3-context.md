# Epic 3 Context: Uploading and describing a shoot (UJ-2)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Staff turn a client shoot into a described, publishable set of images on the Upload page: they upload a batch, bad and byte-identical files are explained without stopping the batch, AI metadata comes from the mock (default, no key) or Claude, failures never block, drafts are corrected with autosave, library images are edited with Edit → Save changes, and images are published. The spine stories (3.1–3.6) are done. What remains in v1 are the committed planned stories, in order 3.7 (batch settings) → 3.8 (output checks) → 3.9 (retry), and 3.12 (discard) on the if-time list. 3.10, 3.11, 3.13, 3.14 and 3.15 are cut for v1 and keep their fallbacks. Code freeze is at the end of 2026-12-10. A story not merged by then keeps its fallback.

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
- Story 3.10: Images with GPS get a place name [bonus, cut]
- Story 3.11: Upload and generation run in the background [bonus, cut]
- Story 3.12: Staff discard a draft that was never published [bonus, if time]
- Story 3.13: Only one staff user edits an image at a time [bonus, cut]
- Story 3.14: Staff decide on files with the same name [bonus, cut]
- Story 3.15: Staff publish a whole batch at once [bonus, cut]

## Requirements & Constraints

- **Batch settings:** before upload, staff set visibility (plus the client list when Restricted), free or paid, AI or manual metadata, whether the AI gets place names, and keywords added to every image. The defaults are internal-only, free, AI on and place names on. Settings apply when each image is created. Afterwards staff change single images, or apply visibility, price or keywords to the batch's **draft** images after confirming the overwrite. Published images are never changed. Fallback: defaults only, and staff edit each image.
- **Manual metadata:** the image goes straight to `ready` with no AI call and keeps its embedded text.
- **Place names off:** the text sent to the provider has no place name, no coordinates and no embedded location fields. The recording mock proves this (SC-13).
- **Output checks:** at most 15 unique `ai` keywords, lower case except proper nouns (decided by one tested function). `shared`, `embedded` and `staff` keywords sit outside the 15. Alt text is at most 250 characters (`ALT_TEXT_MAX`): longer text is shortened at a word boundary or rejected as `invalid_output`. The same checks run for every provider, and each record keeps the provider, model and prompt version.
- **Retry:** retry one failed draft or all failed drafts in a batch. A retry never touches published images and never overwrites a field staff have edited (SC-7).
- **Discard (if time):** permanently discard a draft that was never published, after confirming. Its hash then no longer blocks a re-upload.
- **Constant rules:** an AI failure never blocks upload or publish. Restricted with an empty client list behaves as internal-only, with a warning (S4). Double submits never duplicate. Embedded metadata and AI output are untrusted text and always escaped. All UI strings live in `messages/en.json`. NFR-7 messages are used word for word, e.g. "Metadata could not be generated: *reason*. Fill in the fields yourself or try again." and "Your change was not saved. Try again."

## Technical Decisions

- **Batch settings are copied, never inherited:** every image has exactly one batch (`batchId NOT NULL`; a single upload is a batch of one). The batch row holds defaults only. When an image row is created, these are copied onto it: visibility, `image_clients`, `priceTier`, `aiEnabled`, `placeNamesToAi` and the shared keyword rows. Access, generation and retry read **only the image's own columns**. `images.applyBatchSettings` is the only path from a batch to existing images, and it replaces only the settings it names plus `shared` keyword rows.
- **Field sources:** title, description and alt text each store a source (`embedded | ai | staff`). Keywords are `image_keywords` rows `{ keyword, source: embedded | shared | ai | staff, category? }`, unique on `(imageId, lower(keyword))`, with `category` on `ai` rows only. `saveAiResult` replaces only fields whose source is not `staff`, and only `embedded`/`ai` rows (the 15-limit counts `ai` rows). Staff edits are patches written with source `staff`. There are two save shapes: `images.updateDraftField` (Upload autosave, one field per call) and `images.saveImageEdits` (Library, all fields at once).
- **State and concurrency:** `status` and `processingState` are separate columns. Every transition is one conditional `UPDATE … WHERE … RETURNING`; 0 rows throws `Conflict`. Images and batches carry `version`, and staff saves use `WHERE version = $v`. Restricted-list changes are sent as a diff. Retry requires `status = draft and processingState = failed`. Discard requires `publishedAt is null`.
- **Upload:** once the file is stored, the image moves to `queued` if AI is chosen, else to `ready`.
- **Generation:** `images.generateMetadata(imageId)` is the only path, in three steps: Claim (short tx, `generationToken`, lease), Generate (no tx), then Save (`WHERE generationToken = $token AND status = draft`). The text input comes from stored embedded metadata. When `placeNamesToAi` is off, it leaves out the place name and filters coordinates and location fields with media's location checklist. Generation runs inline after upload, since there is no worker in v1.
- **Boundaries:** `images` owns batches, images, image_keywords and image_clients, and writes go only through its `index.ts`. Routes stay thin: `requireStaff()` → zod → exactly one module write function. Every write function takes the `Actor` and asserts staff. Changes to the schema use only `drizzle-kit generate` migrations, which are forward-only.
- **Mock:** `AI_PROVIDER=mock` is the default. The mock records its input, so tests can assert what was sent. It fails when `MOCK_FAIL=true` or the filename contains `fail`.

## UX & Interaction Patterns

- "New batch" at the top of the sidebar's batch list opens main with the batch settings form and the drop zone. After that, the settings show as a summary under the batch title, with "Edit batch settings" as an underlined text action on its own line.
- Access controls use toggle groups: Visibility (Internal / Restricted / Public) and Price (Free / Paid). Client chips and "Add client" appear only when Restricted is chosen. An inline warning appears when Restricted has no clients. Paid shows the current licence price read-only, with no per-image amount.
- Applying edited batch settings goes through the Confirm dialog. The dialog says which draft images are overwritten, then shows the primary action first and "Go back" second; Escape means Go back. Only one dialog is open at a time, and it traps focus and returns it to the trigger.
- Keywords on Upload are grouped by category, with "(n of 15)" after the AI group. Shared, embedded and hand-written keywords each have their own group.
- Failed rows have an inline "Try again". The to-do list has "Try the 3 failed again", with counts written with nouns.

## Cross-Story Dependencies

- 3.7 builds on the existing Upload page (3.1), the image row creation in the upload pipeline (1.4/3.2), generation (1.5/3.5) and the shared access controls from publishing (1.6/4.2). Its shared keyword rows have to work with 3.8's 15-limit, which counts only `ai` rows. Its `aiEnabled`/`placeNamesToAi` columns on the image are read by 3.9's retry.
- 3.8 and 3.9 both build on `saveAiResult` and the field sources. 3.9 relies on `staff` sources to keep edits.
- Edit locks (3.13) are cut, so neither batch settings nor saves check a lock.
