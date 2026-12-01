# G53 — Marthe

Solo project in **IBE160 Programmering med KI** (Programming with AI) at Molde University College, autumn 2026 (15 ECTS).

The repo contains the application and documentation of how it was developed, tested and quality-assured with AI.

## Member

- Marthe Kalland (solo project)

## The app

**CRM-DAM** is an image library with client management and licensing for a small design agency. Staff upload and describe images (with AI-generated metadata), decide which clients may see each image and at what price, and track licences. The agency's clients log in to find, buy and download the images they may use.

v1 is under construction. Story 1.1 gave the runnable foundation (the app, its database, migrations, tests and CI); story 1.2 added logging in and out for staff and contacts, with demo users; story 1.3 added the staff and client shells (top bar, navigation, sidebar drawer) in the Graphite theme; story 1.4 added Upload: staff upload JPEG and PNG files, and each is stored unchanged as a draft with a thumbnail, a preview and its embedded metadata; story 1.5 added AI metadata: after each upload the AI provider (the mock by default) writes the title, description, alt text and keywords, and the file ends Ready, or Failed with its embedded text kept; story 1.6 added the Library: staff see every image, drafts included, newest first and 48 a page, open one in the Details panel, choose who can see it (Internal only, Restricted to chosen clients, or Public) and whether it is free or paid (the seeded licence type "Standard commercial use", 90 USD ex VAT), and publish it, with a confirm dialog when metadata is missing; story 1.7 added the [sample library](#sample-images): 22 photos that the app uploads, describes and publishes on its first start, so every access case can be tried without uploading anything. Story 1.8 adds Find images for contacts: the images their client may see, newest first and 48 a page, each with its price, "Free" or a tick and "Yours to download"; selecting one opens a read-only Details panel with the preview, the image's description and technical details, and for a paid image the licence option with its terms. Anything the client may not see answers Not found. Story 1.9 adds licensing: a contact chooses "License this image" on a paid image, accepts the licence terms on the checkout page and checks it out (no payment is taken); the image then becomes the client's own, with a tick and "Yours to download". Staff see every licence in the new Licences tab, newest first. Story 2.1 adds the Clients tab: staff see every client in the sidebar, newest first, add a client (name, optional org number, billing email, account manager, staff notes), edit it and set it inactive or active again; a contact of an inactive client is refused on their next request. Clients are never deleted. Story 2.2 adds contacts: the client page lists the client's contacts by name (email, phone, Active or Inactive), and staff add a contact (name, email, optional phone), edit one, and deactivate or reactivate one; a deactivated contact is refused on their next request. Each email belongs to one user, staff or contact. Users are never deleted. Story 2.3 adds setup links: the app sends no email, so saving a new contact shows staff a single-use link to copy into their own email, and "New setup link" on a contact's row makes a new one (for a forgotten password) that cancels the earlier link. A link is valid for 7 days; on it the contact sets a password of at least 12 characters, which ends their other sessions and logs them in. A used, expired or replaced link goes to Login with "Link expired. Contact the agency for a new one." Story 2.4 adds the role-separation guard tests: they find every staff page, Route Handler, client page, Server Action and module function from the code itself (no hand-kept list). Staff pages, staff Route Handlers and staff module functions are called as a contact and must answer 403 or throw `Forbidden` with no data; Server Actions and Route Handlers are also checked statically, from their source, for the guard of their route group as their first statement; and contact pages must hold no other client, staff notes or account manager. A new staff route, action or module function fails the tests by name until it is guarded and classified. Story 3.1 makes Upload a batch workspace: the sidebar has "New batch" on top, "To do in this batch" (failed, need alt text, ready to publish, still processing, not added) and the batch lists "Your batches" and "Other staff", newest first, each batch named from its start time ("Batch from 29 Nov, 10:31") with when it was started, what is left and its file count. A batch shows a progress legend with the same counts as the to-do list, a meter and every file row with its status tag (Uploading with a percentage for the uploader, Queued, Generating, Ready, Needs alt text, Failed, Published, Rejected). Any staff user can open any batch; only its owner adds files. Selecting a file opens a Details panel with "Publish this image" (the Library's rules: the missing-metadata dialog and the warning for Restricted without clients). Uploads keep going while staff visit other staff pages, and closing the tab while files upload asks first. Story 3.2 explains problem files: a byte-identical file (to any stored image, archived ones and files earlier in the same batch included) is not added, and its row says "*name* is already in the library." with "Open the existing image" (the image in the Library); selecting the row shows a card of the existing image (thumbnail, title, status, visibility and price) and "Remove from this list". A failed image says why on its row and in the Details panel ("Metadata could not be generated: the AI service could not be reached. Fill in the fields yourself or try again.", one plain reason per error category, also after a reload) and can still be published. Story 3.3 lets staff check and correct a draft on Upload: a ready or failed draft's Details panel has "Check and correct — Changes save as you type" with title, description, alt text, keywords (AI keywords grouped by category with "(n of 15)", the others in their own group; "Add keyword" ignores a duplicate in any letter case, and each chip can be removed), place name (staff only), date taken and latitude/longitude, with the camera data read-only. Each change is saved about 600 ms after typing stops (and on leaving the field) and the panel says "Saved", or "Your change was not saved. Try again."; alt text over 250 characters, an impossible or future date and an out-of-range or half-filled position are refused inline and not saved. A failed draft filled in by hand stays Failed and can be published; a published image is changed in the Library. "Next image" selects the next file, and at 1240 px wide or less the panel opens under the selected row. Story 3.4 lets staff edit any image in the Library, drafts, published and archived alike: Edit turns the title, description, alt text, keywords, place name, date taken and latitude/longitude into inputs next to visibility, clients and price (the metadata stays read-only while the image is still being processed). Each changed field is marked "Changed" and the footer says "Unsaved changes (n fields)"; Save changes saves everything at once (the same checks as on Upload, every refused value shown under its field, nothing saved), and a save from a tab with an older version gives "Your change was not saved. Try again." with the edits kept. There is no autosave in the Library: leaving with changes (another tile, a link or a main tab) asks first with Save changes, Discard or Keep editing, and reload or close asks the browser's leave-page question. The panel also shows the place (staff only), the camera details and how the metadata was made (provider and prompt version). Story 3.5 adds the Claude provider: with `AI_PROVIDER=claude` and an `ANTHROPIC_API_KEY`, Claude (`claude-haiku-5-5` by default) writes the metadata with prompt v3 as structured output; any Claude failure (a missing or wrong key, a rate limit, no answer within 30 seconds, the service down, a refusal or a cut-off answer) fails only that image, with its reason, and the rest of the batch carries on. Story 4.1 adds Library search and filters: the header search finds images where every word matches the title, description, a keyword or the place name (ignoring case, part of a word is enough), and the Filters sidebar narrows by status, processing, visibility, price, client and date taken. Filters apply at once, live in the URL, show as removable chips above the wall and stay across pages and new searches; "Clear filters" resets everything. The features follow in the order in [`sprint-status.yaml`](_bmad-output/implementation-artifacts/sprint-status.yaml).

### Prerequisites

- Docker with Docker Compose v2 (tested with Docker 29 and Compose 5.4 on macOS; CI uses Ubuntu x86).
- Nothing else: Node.js 26, PostgreSQL 18.7, Perl/ExifTool and Playwright all run in containers. Only building the images needs network access. No API key is needed.

### Start the app

```bash
docker compose up --build
```

Open <http://localhost:3000> and log in as one of the [demo users](#test-data). The first start on an empty database takes about 40 seconds longer, while the app seeds the [sample images](#sample-images) (`MOCK_DELAY_MS`, 1.5 s, per image); `docker compose up` reports the app healthy once that is done. Compose starts `db` (PostgreSQL), then `migrate` (applies the database migrations and exits), then `app`. `GET /api/health` returns `{"status":"ok"}` once the database answers.

Stop with `Ctrl+C`, or `docker compose down`. Add `-v` to also delete the database and the stored files.

### Run the tests

```bash
docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e
```

This runs as its own Compose project (`crm-dam-test`), with its own database, so it never touches the running app. The first part removes any earlier test stack. `unit` runs Vitest against a freshly migrated and seeded test database. `e2e` resets the test database again, starts `app-test` on it with an empty file directory, and runs Playwright (image `v1.65.0-noble`) against it. The command exits non-zero if any test fails. At story 7.2 there are 1008 Vitest tests (in 71 files, including the AI timing check's summary, targets and refused input, the theme token test, the upload, draft and Library editing, batch progress, media, AI, AI provider contract (the mock and Claude, Claude against saved API responses in the API's own shape, with no network), generation, Library, Library search, filter and search-quality, publish, licence, checkout and access tests, the client, contact, setup-link, route and action tests, the role-assertion, Server Action and Route Handler guard tests, and the sample library tests, which seed a database of their own) and 241 Playwright tests (including the shell, upload, draft editing, batch, Library editing, Library search and filters, Find images, checkout, Clients, contact and setup-link tests, the role-separation tests, the SC-3 checkpoint test, the client access table, the fixed NFR-7 messages read from messages/en.json, the reduced-motion check and the axe scans). `app-test` seeds the sample library when it starts, so the e2e database always has images; the seeded-library test and the client access table run first, as their own Playwright project, and count them before other tests upload more. The Clients tests run last, as a third project, because they set Nordlys Sykkel AS and its contact Emil Strand inactive for a moment. Apart from the sample images in `src/db/seed/images/`, the tests make their images on the fly. Afterwards, stop the test stack with `docker compose -p crm-dam-test --profile test down -v`.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same steps on every pull request and on pushes to `main`.

### Scale check

```bash
docker compose run --rm --build app npm run scale
```

[`scripts/generate-scale-data.ts`](scripts/generate-scale-data.ts) makes a separate database, `crm_dam_scale` (dropped and made again on every run, never the app's own database), fills it with 10 clients and 500 generated images with keywords, place names and dates (the same data every run), and gives Fjordkaffe AS free licences for 20 of them. Then it runs a fixed set of staff Library searches (as Ida) and client Find images searches (as Jonas, Fjordkaffe AS) 5 times each, through the same module functions as the pages, and prints the median and worst time of each in milliseconds. It exits non-zero if any search's worst time is 1 second or more, and marks that search. Remove the database with `docker compose exec db dropdb -U crm_dam crm_dam_scale`.

**Measured on 2026-12-01** (NFR-4: every search under 1 s), on a MacBook Pro (MacBookPro18,2, Apple M1 Max, 10 cores, 64 GB RAM, macOS 26.7.3) with Docker 29.7.2 and Compose 5.4.0, Docker given 10 CPUs and 7.7 GB, in the app image (Node.js 26) against PostgreSQL 18.7. Every search's worst time was under 22 ms. Total is the number of matching images. The client table has no place-name or client-filter row, because a client's search never matches the place name and clients have no client filter:

| Staff search (Library) | q | Total | Median ms | Worst ms |
| --- | --- | ---: | ---: | ---: |
| one term | `fjord` | 38 | 8.4 | 11.1 |
| partial word | `win` | 109 | 8.3 | 8.4 |
| three terms | `drone city winter` | 2 | 17.7 | 17.8 |
| place name | `Tromsø` | 80 | 8.9 | 9.6 |
| no match | `zzzz-no-such-word` | 0 | 8.6 | 9.3 |
| ten terms | `a e i o n r s t l d` | 463 | 19.8 | 20.8 |
| filters only (published, paid) | – | 136 | 2.0 | 2.3 |
| search + client | `harbour` | 2 | 2.1 | 2.6 |
| search + date range | `calm` | 26 | 7.1 | 7.7 |
| no search, last page | – | 500 | 6.5 | 6.6 |

| Client search (Find images) | q | Total | Median ms | Worst ms |
| --- | --- | ---: | ---: | ---: |
| one term | `fjord` | 11 | 7.8 | 8.7 |
| partial word | `win` | 34 | 8.0 | 8.0 |
| three terms | `drone city winter` | 0 | 13.0 | 13.3 |
| no match | `zzzz-no-such-word` | 0 | 7.9 | 8.0 |
| ten terms | `a e i o n r s t l d` | 144 | 20.7 | 21.0 |
| paid only | – | 70 | 2.7 | 3.3 |
| search + own images | `calm` | 5 | 7.3 | 7.9 |
| search + date range | `calm` | 11 | 7.6 | 8.1 |
| no search, last page | – | 160 | 3.6 | 3.8 |

### AI timing check

```bash
docker compose run --rm --build -e AI_PROVIDER=claude -v /path/to/photos:/photos:ro app npm run ai-timing -- /photos
```

[`scripts/measure-ai-timing.ts`](scripts/measure-ai-timing.ts) uploads the JPEG and PNG files of a folder (the first 100 by name; add a number after the folder for another count) as Ida, in one batch and one file at a time, as the Upload page does: each file's metadata is generated before the next is sent, so a batch takes about the sum of its images' times. It works in its own database, `crm_dam_ai_timing` (dropped and made again on every run), and a temporary file folder, so the app's data is never touched. It prints each file's outcome and time, then the median and slowest provider time per image (from `metadata_generations`), the batch time from the first upload to the last metadata, failures by reason, files rejected on upload, and any NFR-4 target missed: a median under 10 s, no image over the 30 s timeout, a batch of 100 within 15 minutes (9 s a file for another count, counting only the files that reached the provider). It exits non-zero if a target is missed or no image got metadata. With `AI_PROVIDER=claude` it needs `ANTHROPIC_API_KEY` in `.env` and costs a little per image; use `-e AI_PROVIDER=mock` instead to run it with the mock and no key (without `-e`, the provider in `.env` is used). Remove the database with `docker compose exec db dropdb -U crm_dam crm_dam_ai_timing`.

**Measured on 2026-12-01** (NFR-4), once, with a key, on the MacBook Pro above: Claude Haiku 5.5 (`claude-haiku-5-5`) at effort `medium` with prompt v3, on 100 public-domain photos (CC0 or public domain mark, JPEG, about 1024 px wide, 60–490 KB; 10 each of harbour, coffee, mountain, city street, bicycle, forest, beach, winter snow, boat and architecture, from [Openverse](https://openverse.org); not in the repo). All 100 got metadata; none failed and none was rejected on upload. One earlier pick was refused on upload by the location check (`unsafePreview`) and replaced before the run. Every NFR-4 AI target is met:

| | App, 2026-12-01 (100 images, prompt v3) | [Pilot](_bmad-output/planning-artifacts/research/pilot-haiku-metadata-2026-10-28/results.md), 2026-10-28 (20 images, prompt v2) | NFR-4 target |
| --- | ---: | ---: | --- |
| Median per image (provider time) | 3.1 s | 5.9 s | under 10 s |
| Slowest image (provider time) | 7.7 s | 8.9 s | at most the 30 s timeout |
| Whole batch, first upload to last metadata | 6 min 14 s | – | 100 within 15 min |
| Failed | 0 | 0 of 20 | – |

The pilot called the API one image at a time from a script outside the app, with the same model and effort. Per file, the whole upload (storing, thumbnail and preview, AI) took 2.3–7.8 s.

### Environment variables

Compose works without a `.env` file. To change a setting, copy `.env.example` to `.env` and edit it; `.env` is never committed. `DATABASE_URL`, `TEST_DATABASE_URL` and `FILE_STORE_DIR` are fixed by Compose, and the tests always use the mock provider. The app is meant to run in Docker; running it directly on the host is not supported in v1. [`.env.example`](.env.example) documents every variable:

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATABASE_URL` | App database | set by Compose |
| `TEST_DATABASE_URL` | Test database (reset by the tests) | set by Compose |
| `APP_ORIGIN` | Address the browser uses; other origins cannot change data | `http://localhost:3000` |
| `FILE_STORE_DIR` | Where uploaded originals and their thumbnails and previews are stored, under keys the app makes (never the file name). No URL serves this folder; files reach the browser only through guarded routes | Compose volume `files` |
| `AI_PROVIDER` | `mock` (no key) or `claude` (the Anthropic API); any other value makes generation fail | `mock` |
| `ANTHROPIC_API_KEY` | Only for `AI_PROVIDER=claude`; without it every image fails with the `auth` reason | empty |
| `AI_MODEL`, `AI_EFFORT` | Claude model and effort (`low`, `medium`, `high`, `xhigh` or `max`; any other value means `medium`) | `claude-haiku-5-5`, `medium` |
| `MOCK_DELAY_MS`, `MOCK_FAIL` | Mock provider delay, and forced failures | `1500`, `false` |
| `WORKER_CONCURRENCY` | Images generated at once by the worker | `2` |
| `SEED_ON_START` | Seed the demo users on a database without users, and the sample library on one without images (dev and tests only) | `true` |
| `APP_ENCRYPTION_KEY` | Encrypts an AI key saved in Settings | empty |

**The mock AI provider** (`AI_PROVIDER=mock`, the default) needs no key or network. It waits `MOCK_DELAY_MS` milliseconds per image (`0` in the tests), then returns the fixture metadata written for each [sample image](#sample-images) (in [`mock-fixtures.ts`](src/modules/ai/providers/mock-fixtures.ts), covering all seven keyword categories) or clearly labelled placeholder metadata ("Placeholder title from the mock AI", one `mock <category>` keyword per keyword category) for any other file. It fails, and the image ends Failed with its embedded text kept, when `MOCK_FAIL=true` or when the file name contains `fail` (for example `fail-boat.jpg`); the other files in the batch carry on. A file name containing `slow` waits 4.5 seconds longer, so the tests can see an image while it is generating. Every provider run is recorded in the `metadata_generations` table. **The Claude provider** (`AI_PROVIDER=claude`) sends the AI image (never the filename), the embedded metadata text and prompt v3 to the Anthropic API, with a 30-second timeout and no automatic retries, and asks for the answer as JSON in the app's schema. It costs a little per image on your own key. Any other `AI_PROVIDER` value makes generation fail.

### Test data

With `SEED_ON_START=true` (the default), the app creates these demo users when it starts on an empty database; it does not add users if any exist. On every start it also makes sure the licence type "Standard commercial use" (9000 minor units, that is 90 USD, ex VAT, with licence text version 1) exists, so databases seeded earlier get it too. All six share the demo password **`crm-dam-demo-2026`**.

| Email | Role | Client | Lands on |
| --- | --- | --- | --- |
| `ida@agency.example` | staff | – | `/library` |
| `per@agency.example` | staff | – | `/library` |
| `jonas@fjordkaffe.example` | contact | Fjordkaffe AS | `/overview` |
| `kari@fjordkaffe.example` | contact | Fjordkaffe AS | `/overview` |
| `emil@nordlys.example` | contact | Nordlys Sykkel AS | `/overview` |
| `liv@gammelkunde.example` | contact | Gammel Kunde AS (inactive) | refused: "Your account is not active." |

The seed gives each client a made-up but valid org number (Fjordkaffe AS `921 456 786`), a billing email, Ida as account manager and a short staff note (which the role tests look for in contact pages). The seed runs only on a database without users, so the details appear on a fresh database: run `docker compose down -v`, then start again.

The same users are the named fixture in [`src/db/seed/fixture.ts`](src/db/seed/fixture.ts) that the tests log in as.

#### Sample images

With `SEED_ON_START=true`, the app also seeds a sample library when it starts with no images, also on a database whose users were seeded earlier. It uploads the 22 files in [`src/db/seed/images/`](src/db/seed/images/) as Ida Berg, in one batch, through the same module functions as the Upload page, so each gets a thumbnail, a preview and mock AI metadata; then it sets each file's visibility, price and status. The first start takes about 40 seconds (`MOCK_DELAY_MS` × 22 images, plus processing); later starts skip it. If that first start is interrupted (for example with `Ctrl+C`), the library stays incomplete, since later starts see images and skip the seed: run `docker compose down -v` and start again.

The photos are the developer's own: **Photos by Marthe Kalland, © all rights reserved, used only as sample data in this repo.** None comes from a stock site. [`SOURCES.md`](src/db/seed/images/SOURCES.md) lists each file with its author, licence and notes, and the commands that prepared them (at most 1600 px and under 500 KB, all camera metadata removed).

Which seeded client sees what, by row of the PRD's access table. An own image is one the client may use: it shows with a tick and "Yours to download", and the client may download it without buying. A contact's first download of a free image records a free licence (0 USD) for their client, so it stays the client's own after staff change its access or price. The seed licenses A3, A6, A8, A10 and A12 to Fjordkaffe AS, each as a purchase by Jonas Fjell at the current price, and the three location test files below as free downloads (0 USD), so Ida sees eight licences in Licences on a fresh start. Contacts see every licence their client holds in the client Licences tab (`/licence-history`), newest first, with the terms they accepted.

| Row | File | Status | Visibility | Price | Fjordkaffe AS | Nordlys Sykkel AS |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | `jellyfish-tank.jpg` | Published | Public | Free | Sees it, may download | Sees it, may download |
| A2 | `low-tide-beach.jpg` | Published | Public | Paid | Sees it, may buy | Sees it, may buy |
| A3 | `aerial-coast-plane-window.jpg` | Published | Public | Paid, licensed to Fjordkaffe | Own image | Sees it, may buy |
| A4 | `dinner-table-wine.jpg` | Published | Restricted to Fjordkaffe | Free | Own image (sees it, may download) | Not found |
| A5 | `mountain-farm-painting.jpg` | Published | Restricted to Fjordkaffe | Paid | Sees it, may buy | Not found |
| A6 | `birch-path-thaw.jpg` | Published | Restricted to Fjordkaffe | Paid, licensed to Fjordkaffe | Own image | Not found |
| A7 | `snowy-path-overcast.jpg` | Published | Restricted to Nordlys | Free | Not found | Own image (sees it, may download) |
| A8 | `king-crab-claw.jpg` | Published | Restricted to Nordlys | Paid, licensed to Fjordkaffe | Own image | Sees it, may buy |
| A9 | `wrap-film-samples.jpg` | Published | Internal only | Free | Not found | Not found |
| A10 | `seal-pool-window.jpg` | Published | Internal only | Paid, licensed to Fjordkaffe | Own image | Not found |
| A11 | `birthday-balloon-window.jpg` | Archived | Public | Free | Not found | Not found |
| A12 | `starfish-aquarium.jpg` | Archived | Public | Paid, licensed to Fjordkaffe | Own image | Not found |
| A13 | `garden-clearing-trimmer.jpg` | Draft | Public | Free | Not found | Not found |
| S4 | `gilded-frame-corner.jpg` | Published | Restricted, no clients | Free | Not found | Not found |
| – | `aquarium-jellyfish-fail.jpg` | Draft, AI failed | Internal only | Free | Not found | Not found |

The other 7 files, including the location test files `tromso-harbour-gps.jpg` (JPEG with GPS, City and Country), `jellyfish-polaria-location.png` (PNG with location data) and the thumbnail test file `tabby-cat-terrace-thumbnail.jpg` (JPEG with an embedded EXIF thumbnail), are published, public and free, so every client sees them. The three location test files are also licensed to Fjordkaffe AS, so they are Fjordkaffe's own images: Jonas can download each as a client copy and check that it carries no location data. Staff see all 22 in the Library. Fjordkaffe AS sees 16 images in Find images and Nordlys Sykkel AS 12. Contacts of Gammel Kunde AS cannot log in.

### Folder overview

```text
src/app/            routes only: pages and /api Route Handlers
src/modules/        domain modules (auth, accounts, images, access, licences, downloads, media, ai, places, activity)
src/db/             schema/ (one file per owning module), migrations/ (committed SQL), seed/ (demo users, sample images with SOURCES.md, and the test fixture), migrate and test-reset scripts
src/styles/theme/   generated Graphite theme CSS (from designsystemet.config.json) and its token test
src/test/           Vitest setup and helpers (loginAs, factories)
src/worker/         background worker (later)
messages/en.json    every UI string
tests/e2e/          Playwright tests
data/places/        place-name data (later)
scripts/            developer scripts: the search scale check (npm run scale) and the AI timing check (npm run ai-timing)
docker/             database init script
_bmad-output/       planning (PRD, architecture, UX, epics) and implementation specs
docs/accessibility.md  the axe scan list and the manual keyboard pass
docs/process/       process documentation
```

The theme is generated, never edited by hand: change [`designsystemet.config.json`](designsystemet.config.json) and run `npm run theme:build` (needs `npm ci` on the host), which rewrites `src/styles/theme/graphite.css` with the Designsystemet CLI 1.24.0. Commit both files; the theme test checks the colours in [DESIGN.md](_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md) against the CSS.

Schema changes are made in `src/db/schema/` and turned into a committed SQL migration with `npm run db:generate` (needs `npm ci` on the host). `drizzle-kit push` is never used.

### Accessibility

Staff and client pages target WCAG 2.1 A and AA (NFR-5a). The e2e tests run an axe scan of every main page and state, and fail on any serious or critical violation; a manual keyboard pass at 1440 px and 360 px is recorded with its findings and fixes in [`docs/accessibility.md`](docs/accessibility.md).

**Known exception.** Staff may publish an image without alt text (FR-19a). Its alt attribute is then its title, or "Untitled image" if it has none, so no image is presented as decorative; but neither is a real text alternative, so such an image falls short of WCAG 1.1.1. The axe scan does not catch this.

## Process tool tests

The process logging tools (`.claude/hooks/`, `.claude/scripts/`) have tests that need Python 3.10 or newer and git 2.31 or newer:

```bash
python3 -m unittest discover -s .claude/hooks/tests
```

## Working sessions

Several Claude sessions can write code at once, each in its own git worktree ([D-016](docs/process/decisions.md#d-016-parallel-sessions-in-worktrees-and-a-one-command-session-end)). The main folder stays on `main` and collects the process files from every session. The scripts need the GitHub CLI (`gh`), logged in as `marthekalland3`.

```bash
.claude/scripts/start.sh story/1.2-upload   # new worktree ../g53-kalland-1.2-upload on a new branch from origin/main
cd ../g53-kalland-1.2-upload && claude      # work; end with /wrap-up <topic>, then /exit
.claude/scripts/finish.sh                   # wait for checks, merge the PR, remove the worktree, pull main
.claude/scripts/commit-logs.sh              # any time: commit docs/process/ through its own PR
```

`start.sh` copies `.env` from the main folder into the worktree. Dependencies (`node_modules`, `venv`) are installed per worktree.

## Process documentation

Process documentation lives in `docs/process/` on `main`, but is committed in its own `docs/process-*` pull requests, separate from code ([D-013](docs/process/decisions.md#d-013-process-files-are-committed-separately-from-code)).

- [Process documentation – overview](docs/process/README.md)
- [Grading criteria (summary, English)](docs/process/vurderingskriterier.en.md) · [Norwegian original](docs/process/vurderingskriterier.md)
- [Decision log](docs/process/decisions.md)
- [Planning documents (BMad)](_bmad-output/planning-artifacts/)
- Conventions for AI-assisted development: [CLAUDE.md](CLAUDE.md)
