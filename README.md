# G53 — Marthe

Solo project in **IBE160 Programmering med KI** (Programming with AI) at Molde University College, autumn 2026 (15 ECTS).

The repo contains the application and documentation of how it was developed, tested and quality-assured with AI.

## Member

- Marthe Kalland (solo project)

## The app

**CRM-DAM** is an image library with client management and licensing for a small design agency. Staff upload and describe images (with AI-generated metadata), decide which clients may see each image and at what price, and track licences. The agency's clients log in to find, buy and download the images they may use.

It is for two groups. **Agency staff** (designers and account managers) run the library and the clients. **Contacts** are people at the agency's client companies; each belongs to one client and sees only what the agency lets that client see.

![The staff Library with the 22 sample images: filters on the left, image tiles with status, visibility and price](docs/screenshots/library.jpg)

*The staff Library, logged in as Ida, with the sample library the app starts with.*

What v1 does:

- **Staff** upload JPEG and PNG files in batches. Each file is stored unchanged, with a thumbnail and a preview, and an AI provider writes its title, description, alt text and keywords: the mock by default, or Claude with an API key, chosen by staff on the Settings page or in the environment. Staff check and correct the metadata (with autosave on Upload), decide who can see each image (Internal only, Restricted to chosen clients, or Public) and whether it is free or paid, and publish it, or discard a draft that was never published. Identical files are refused, and a failed AI call fails only that image, with its reason.
- **Staff** search and filter the Library, edit any image, archive and restore images, open an image's full page and download a staff copy with the current metadata. They manage clients and their contacts (no email is sent: staff copy a setup link to the contact), see everything about a client on its card (details, contacts, the images it can see, with the same count as its own Find images, and its licences, revoked ones marked), read every licence in the Licences tab, filtered by client, date and price, and manage staff users under Settings (add a colleague with a setup link, edit, deactivate or reactivate; the last active staff user can never be deactivated), and set the licence price and text there (a new price applies at once, a new text to new licences only; existing licences keep theirs).
- **Contacts** land on Overview: their client's own images, its licences and what is new since they last looked. My images lists the images their client may use, and Find images searches and filters everything their client may see, with prices. They download their own and free images as client copies with no location data (the first download of a free image records a free licence), license a paid image through checkout (no payment is taken), download several own images as one ZIP (from a checkout confirmation, or ticked in Licences), and see their client's licences in Licences.
- Contacts can never reach staff pages or data, and an image their client may not see answers Not found.
- Every important action is recorded in an append-only action log (`action_log`), with who did it and when: uploads, metadata and access edits (batch applies included), publishing, discarding, archiving and restoring, downloads, licence revokes, client, contact and user changes, new setup links, and AI and licence settings changes. A failed or rolled-back action leaves no entry, and the database refuses any change to or deletion of an entry. v1 has no page that shows the log.
- After 10 failed logins for one email within 15 minutes, further attempts for that email are refused with "Too many failed logins. Wait a few minutes and try again." until the oldest of those 10 failures is 15 minutes old, whatever the password and whether or not the account exists. A successful login clears the count.

v1 does not include everything the PRD planned; see [What v1 does not include](#what-v1-does-not-include). The build history is in the story specs in [`_bmad-output/implementation-artifacts/`](_bmad-output/implementation-artifacts/), tracked in [`sprint-status.yaml`](_bmad-output/implementation-artifacts/sprint-status.yaml).

### Prerequisites

- Docker with Docker Compose v2 (tested with Docker 29 and Compose 5.4 on macOS; CI uses Ubuntu x86).
- Nothing else: Node.js 26, PostgreSQL 18.7, Perl/ExifTool and Playwright all run in containers. Only building the images needs network access. No API key is needed.

### Start the app

```bash
docker compose up --build
```

Open <http://localhost:3000> and log in as one of the [demo users](#test-data). The app is reachable from this machine only (`127.0.0.1` in `docker-compose.yml`); to open it from another device, change the published address there and set `APP_ORIGIN` to the address that device uses. The app answers only requests for the host in `APP_ORIGIN` or for `localhost` on its own port, so <http://127.0.0.1:3000> shows a message that names the right address (DNS-rebinding protection, pen test P1). The first start on an empty database takes about 40 seconds longer, while the app seeds the [sample images](#sample-images) (`MOCK_DELAY_MS`, 1.5 s, per image); `docker compose up` reports the app healthy once that is done. Compose starts `db` (PostgreSQL), then `migrate` (applies the database migrations and exits), then `app`. `GET /api/health` returns `{"status":"ok"}` once the database answers.

Stop with `Ctrl+C`, or `docker compose down`. Add `-v` to also delete the database and the stored files.

`docker-compose.yml` names the Compose project `crm-dam`, so on a machine that has run this app before, `docker compose up` reuses that database and skips the seed. For a fresh start there, run `docker compose down -v` first.

**Checked from a fresh clone on 2026-12-08**, on commit `a546644` (the merge of the pen test fix, PR #188, and the last change before this record; no `.env`, no API key). This is the last fresh-clone run of the project (D-136); it repeats the run on `9c55864` because the Host check (D-144) changed the app after it. It ran as its own Compose projects, `COMPOSE_PROJECT_NAME=crm-dam-fresh188` for the app and `-p crm-dam-fresh188-test` for the tests, because this machine already had other `crm-dam` databases. The machine is the MacBook Pro described under [Scale check](#scale-check). A cold image build (`docker compose build --no-cache --pull`, base images already downloaded) took 76 s. `docker compose up --build` (run with `-d --wait`) then reported the app healthy after 45 s, with the 6 demo users, 22 sample images and 8 licences; <http://127.0.0.1:3000> answered 421, as described above. The README's test command passed on the same clone in 3 min 50 s (1502 Vitest tests in 94 files and 291 Playwright tests, no retries), while the walk below ran on the app. Following [Walk through it](#walk-through-it) (SC-3, then SC-4, on the app started from an empty database) took about 4 min, 14:32 to 14:36. Claude walked it in Chrome, at Marthe's request; every step matched the README, and the client copy downloaded in SC-4 step 3 had no location tags (checked with `exiftool`). Marthe walked it by hand on 2026-12-01 (5 min 13 s). On a machine that must first download the base images (Node.js, PostgreSQL and, for the tests, Playwright), add the time to download them.

### Walk through it

Two short walks show the whole flow with the seed data and no API key. Log in at <http://localhost:3000/login> with the [demo users](#test-data), all with the password `crm-dam-demo-2026`, and use a private window (or log out) to switch user.

**SC-3, end to end** (staff upload → AI metadata → publish → a contact checks out → the licence is logged):

1. Log in as Ida (`ida@agency.example`). Open **Upload**, choose **Choose files** and pick one JPEG or PNG file of your own. Do not use the photos in `src/db/seed/images/` (each is refused with "*name* is already in the library.") or a file with the same name as one of them (the mock answers with that photo's fixture metadata). Avoid `fail` in the file name, and names starting with `hold-` or `release-`: the mock fails, holds or releases those on purpose.
2. Each file row shows its progress (Uploading, Queued, Generating) and ends **Ready** a few seconds later. The mock provider has written its placeholder metadata ("Placeholder title from the mock AI").
3. Open **Library**. Your file is the first tile (newest first). Select it, choose **Edit**, set **Visibility** to **Public** and **Price** to **Paid** (90 USD, ex VAT), and choose **Save changes**. Then choose **Publish this image**. The tag changes to Published.
4. Log out (the account menu, top right), and log in as Jonas (`jonas@fjordkaffe.example`, Fjordkaffe AS). He lands on **Overview**. Open **Find images** and search for `placeholder`. Select your image (it shows 90 USD) and choose **Add to cart**. The panel says **In cart**, and the **Cart** button in the top bar shows 1.
5. Choose **Cart**, then **Go to checkout**. On **Check out**, tick "I accept the licence terms for these images on behalf of my organisation" and choose **Check out**. The page says **Licences recorded** and lists your image with **Download**, and back in Find images the tile says "Yours to download".
6. Log in as Ida again and open **Licences**. The licence is the top row: your image, Fjordkaffe AS, Jonas Fjell, Standard commercial use, 90 USD.

**SC-4, self-serve** (a contact on their own, with no action from staff):

1. Log in as Jonas. He lands on **Overview**; open **My images**, which shows Fjordkaffe's own images, such as "Coastline from a plane window" (A3).
2. Open **Find images** and search for the keyword `beach`. "Low tide in a quiet bay" (A2) is public and paid.
3. Download an own image: search for `fjord`, select "Coastline from a plane window" and choose **Download**. The file is a client copy with no location data.
4. Buy a paid one: select "Low tide in a quiet bay", choose **Add to cart**, then **Cart** and **Go to checkout**, tick the terms and choose **Check out**. It now shows in **Licences** (Jonas's) and is yours to download.

The walks change the data (A2 is then Fjordkaffe's own, and Licences has new rows); to walk them again from the start, run `docker compose down -v` and start the app again.

### Run the tests

```bash
docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e
```

This runs as its own Compose project (`crm-dam-test`), with its own database, so it never touches the running app. The first part removes any earlier test stack. `unit` runs Vitest against a freshly migrated and seeded test database. `e2e` resets the test database again, starts `app-test` on it with an empty file directory, and runs Playwright (image `v1.65.0-noble`) against it. The command exits non-zero if any test fails. On 2026-12-08 there are 1502 Vitest tests (in 94 files, including the proxy's Host check (DNS rebinding, pen test P1), the AI timing check's summary, targets and refused input, the theme token test, the upload, draft and Library editing, batch progress, media (including the 100-megapixel limit), AI, AI provider contract (the mock and Claude, Claude against saved API responses in the API's own shape, with no network), AI settings and key encryption, licence settings (price and text versions, under a tenant of their own), generation, the action log (every recorded action, rollback, no-op and the append-only table), Library, Library search, filter and search-quality, publish, licence, cart, checkout, revoke, ZIP download and access tests, the client, contact, staff user (including the last active staff user under parallel deactivations and deactivating yourself), setup-link, login delay, route and action tests, the client card's visible images and licences, the role-assertion, Server Action and Route Handler guard tests, and the sample library tests, which seed a database of their own) and 291 Playwright tests (including the Host check against the running app, the login delay, upload (with Log out while files upload, and the 100-megapixel limit), draft editing, batch, Library editing, Library search and filters, Find images, cart and checkout, ZIP download, revoke, Settings, staff users, Clients, client card, contact and setup-link tests, the role-separation tests, the SC-3 checkpoint test, the client access table, the fixed NFR-7 messages read from messages/en.json, the reduced-motion check and the axe scans). `app-test` seeds the sample library when it starts, so the e2e database always has images; the seeded-library test and the client access table run first, as their own Playwright project, and count them before other tests upload more. The Clients tests run last, as a third project, because they set Nordlys Sykkel AS and its contact Emil Strand inactive for a moment. Apart from the sample images in `src/db/seed/images/`, the tests make their images on the fly. The cart tests buy as fresh clients' contacts, so no other test's cart is checked out with theirs; one of them sets a cart line's stored price straight in the test database (`tests/e2e/db.ts`, through the `DATABASE_URL` that Compose gives the `e2e` service), because saving a new price in Settings would change it for every other test at the same time; for the same reason, the Settings e2e tests never save a different licence price: one submits refused values, the other saves the values unchanged. Afterwards, stop the test stack with `docker compose -p crm-dam-test --profile test down -v`.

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
| `APP_ORIGIN` | Address the browser uses; requests for any other host are refused, and other origins cannot change data | `http://localhost:3000` |
| `FILE_STORE_DIR` | Where uploaded originals and their thumbnails and previews are stored, under keys the app makes (never the file name). No URL serves this folder; files reach the browser only through guarded routes | Compose volume `files` |
| `AI_PROVIDER` | `mock` (no key) or `claude` (the Anthropic API); any other value makes generation fail. The default, which a provider saved on the Settings page overrides | `mock` |
| `ANTHROPIC_API_KEY` | Only for Claude; without a key every image fails with the `auth` reason. A key saved on the Settings page replaces it | empty |
| `AI_MODEL`, `AI_EFFORT` | Claude model and effort (`low`, `medium`, `high`, `xhigh` or `max`; any other value means `medium`). Defaults, which a model or effort saved on the Settings page overrides | `claude-haiku-5-5`, `medium` |
| `APP_ENCRYPTION_KEY` | Encrypts the API key saved on the Settings page (AES-256-GCM): 32 random bytes, base64 (`openssl rand -base64 32`). Without a valid value no key can be saved in the app. Changing it makes a saved key unreadable, so enter the key again | a fixed local-only value in Compose; replace it for real use |
| `MOCK_DELAY_MS`, `MOCK_FAIL` | Mock provider delay, and forced failures | `1500`, `false` |
| `SEED_ON_START` | Seed the demo users on a database without users, and the sample library on one without images (dev and tests only) | `true` |

**The mock AI provider** (`AI_PROVIDER=mock`, the default) needs no key or network. It waits `MOCK_DELAY_MS` milliseconds per image (`0` in the tests), then returns the fixture metadata written for each [sample image](#sample-images) (in [`mock-fixtures.ts`](src/modules/ai/providers/mock-fixtures.ts), covering all seven keyword categories) or clearly labelled placeholder metadata ("Placeholder title from the mock AI", one `mock <category>` keyword per keyword category) for any other file. It fails, and the image ends Failed with its embedded text kept, when `MOCK_FAIL=true` or when the file name contains `fail` (for example `fail-boat.jpg`); the other files in the batch carry on. A file name starting with `hold-<token>` (letters and digits, for example `hold-ab12.png`) stays Generating until the mock generates a file whose name starts with `release-<token>` (`release-ab12.png`, in another batch), or for at most 30 seconds after the mock delay, so the tests can see an image while it is generating however slow the machine is. A release that comes first lets the next hold of its token pass at once. Every provider run is recorded in the `metadata_generations` table. **The Claude provider** (`AI_PROVIDER=claude`) sends the AI image (never the filename), the embedded metadata text and prompt v3 to the Anthropic API, with a 30-second timeout and no automatic retries, and asks for the answer as JSON in the app's schema. It costs a little per image on your own key. Any other `AI_PROVIDER` value makes generation fail.

**The Settings page** (staff only: the account menu, top right, then **Settings**) chooses the provider, the Claude model and effort, and optionally an Anthropic API key, without editing `.env` or restarting. Each choice is either a saved value or "Use environment default", which falls back to `AI_PROVIDER`, `AI_MODEL`, `AI_EFFORT` and `ANTHROPIC_API_KEY`; with nothing saved the app behaves as configured in the environment (the mock by default). The settings apply from the next image. The key is stored encrypted with `APP_ENCRYPTION_KEY` and is never shown again: the page shows only that a key is saved and its last 4 characters. Leaving the key field empty keeps the saved key, and **Remove saved key** makes the environment key apply again. A saved key that can no longer be decrypted (for example after `APP_ENCRYPTION_KEY` changed) counts as no key, so Claude fails each image with the `auth` reason until the key is entered again.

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

Which seeded client sees what, by row of the PRD's access table. An own image is one the client may use: it shows with a tick and "Yours to download", and the client may download it without buying. A contact's first download of a free image records a free licence (0 USD) for their client, so it stays the client's own after staff change its access or price. The seed licenses A3, A6, A8, A10 and A12 to Fjordkaffe AS, each as a purchase by Jonas Fjell at the current price, and the three location test files below as free downloads (0 USD), so Ida sees eight licences in Licences on a fresh start. Contacts see every licence their client holds in the client Licences tab (`/licence-history`), newest first, with the terms they accepted; ticking two or more rows downloads those images as one ZIP of client copies, as does the ZIP button on a checkout confirmation that lists more than one image with an active licence ("Download both as ZIP" for two, "Download all {n} as ZIP" for three or more). Staff revoke licences from an image's more-actions menu (Revoke licences, with a required reason); the licence stays in both Licences tabs, marked as revoked, and a client with no other access to the image no longer sees it.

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
src/modules/        domain modules (auth, accounts, images, access, licences, downloads, media, ai, activity)
src/db/             schema/ (one file per owning module), migrations/ (committed SQL), seed/ (demo users, sample images with SOURCES.md, and the test fixture), migrate and test-reset scripts
src/styles/theme/   generated Graphite theme CSS (from designsystemet.config.json) and its token test
src/test/           Vitest setup and helpers (loginAs, factories)
messages/en.json    every UI string
tests/e2e/          Playwright tests
scripts/            developer scripts: the search scale check (npm run scale) and the AI timing check (npm run ai-timing)
docker/             database init script
_bmad-output/       planning (PRD, architecture, UX, epics) and implementation specs
docs/accessibility.md  the axe scan list and the manual keyboard pass
docs/security-review.md  the code security review of 2026-12-07 and its decisions
docs/security-pentest.md  the penetration test of 2026-12-08 and its decisions
docs/manual-test-plan.md  the manual test plan and the results of each hand-test pass
docs/process/       process documentation
docs/screenshots/   the README screenshot
```

The theme is generated, never edited by hand: change [`designsystemet.config.json`](designsystemet.config.json) and run `npm run theme:build` (needs `npm ci` on the host), which rewrites `src/styles/theme/graphite.css` with the Designsystemet CLI 1.24.0. Commit both files; the theme test checks the colours in [DESIGN.md](_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/DESIGN.md) against the CSS.

Schema changes are made in `src/db/schema/` and turned into a committed SQL migration with `npm run db:generate` (needs `npm ci` on the host). `drizzle-kit push` is never used.

### Accessibility

Staff and client pages target WCAG 2.1 A and AA (NFR-5a). The e2e tests run an axe scan of every main page and state, and fail on any serious or critical violation; a manual keyboard pass at 1440 px and 360 px is recorded with its findings and fixes in [`docs/accessibility.md`](docs/accessibility.md).

**Known exception.** Staff may publish an image without alt text (FR-19a). Its alt attribute is then its title, or "Untitled image" if it has none, so no image is presented as decorative; but neither is a real text alternative, so such an image falls short of WCAG 1.1.1. The axe scan does not catch this.

### What v1 does not include

The PRD ranks the features after the spine (the minimum usable v1) and gives each a fallback ([PRD, Release Stages](_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/prd.md#minimum-usable-v1-and-priority-order)). The cut line was drawn on 2026-12-01: the whole spine is built, and none of the 22 ranked features was. Ranks 1 to 6 have been built since: FR-9 Batch settings, FR-14 Output checks, FR-16b Retry, FR-38a Dashboard, FR-31 Cart and FR-25 Revoke (Stories 3.7, 3.8, 3.9, 4.8, 5.6 and 5.7). So have rank 8, FR-42a Action log (Story 6.1), rank 9, FR-7 Client card (Story 2.5), rank 11, FR-3 Staff accounts (Story 2.6), rank 12, FR-20 Discarding drafts (Story 3.12), rank 13, FR-40 Licence settings (Story 6.2), rank 14, FR-39 AI settings (Story 6.3, [D-100](docs/process/decisions.md#d-100-story-63-ai-settings-in-the-app-moves-from-cut-to-the-top-of-the-if-time-list)), rank 17, FR-37 ZIP (Story 5.8), and rank 21, NFR-2b Login delay (Story 2.7), which the [Rollout Gate](_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/rollout-gate.md) (RG-1) requires before real use. The others take their fallback:

| Rank | FR | What v1 does instead |
| --- | --- | --- |
| 7 | FR-13 Place names | No place name is looked up; GPS is still stored, and staff can type a place name |
| 10 | FR-15 Background processing | Each image is generated during its upload, while the Upload page waits |
| 15 | FR-18 Edit locks | No locks; a save from a tab with an older version is refused ("Your change was not saved. Try again.") |
| 16 | FR-10b Matching filenames | No warning either: a different file with the same name is uploaded like any other |
| 18 | FR-19b Publishing a batch | Publish one image at a time |
| 19 | FR-42b Action log view | Nothing to show |
| 20 | FR-38b Activity list | No activity list |
| 22 | NFR-5b WCAG 2.2 AA | WCAG 2.1 AA (see [Accessibility](#accessibility)) |
| – | FR-43 New versions (stretch) | Not built |

The success criteria that test these shrink with them:

- **SC-2** Duplicates: only the byte-identical half; the same-filename choice is not built.
- **SC-3** End-to-end flow and **SC-4** Self-serve: delivered in full, through the cart.
- **SC-7** AI failure: delivered in full, with retry (Story 3.9).
- **SC-8** Action log: the recording is delivered and tested (Story 6.1); there is no page to read it (FR-42b).
- **SC-10** Concurrent staff and **SC-14** Background processing: dropped. **SC-15** Cart is delivered (Story 5.6).
- **SC-11** Bad input: no batch publishing to test.
- **SC-12** Administration and dashboard: the client, contact and staff account parts (FR-1 to FR-5, FR-7, FR-40), including the invalid org number, staff accounts (Story 2.6), licence settings (Story 6.2), the client card and ZIP downloads (Story 5.8), where files with the same name get distinct names in the ZIP, the masked API key (Story 6.3), discarding a draft (Story 3.12) and the contact's Overview dashboard (FR-38a, Story 4.8); the activity list (FR-38b) is not built.
- **SC-13** AI input and output: output checks (at most 15 unique lower-case keywords, Story 3.8) and batch settings (Story 3.7) are delivered; the place-name part is moot without place names.
- NFR-7's message 7 ("locked") has no route without edit locks, so it is not shown or tested ([D-091](docs/process/decisions.md#d-091-nfr-7-message-7-locked-is-cut-with-story-313)).

**Security limits of v1.** Every staff user is fully trusted: there is one staff role and no admin, so a staff user can change a colleague's email and make a setup link for them ([D-124](docs/process/decisions.md#d-124-v1-accepts-four-account-risks-that-follow-from-one-trusted-staff-role)). An email change keeps the account's sessions and password, so to hand an account to someone else, deactivate it and add a new one. After 10 wrong passwords for one email in 15 minutes, every login for that email is refused, the right password included, until the 15 minutes have passed; setting a new password from a setup link does not lift it ([D-125](docs/process/decisions.md#d-125-the-per-email-login-limit-and-its-lockout-are-accepted-for-v1)). The penetration test's accepted findings are listed in [`docs/security-pentest.md`](docs/security-pentest.md); among them, a deactivated account that enters its right password is told it is not active (P2).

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

- [Reflection report](docs/reflections/reflection-report.md)
- [Process documentation – overview](docs/process/README.md)
- [Grading criteria (summary, English)](docs/process/vurderingskriterier.en.md) · [Norwegian original](docs/process/vurderingskriterier.md)
- [Decision log](docs/process/decisions.md)
- [Planning documents (BMad)](_bmad-output/planning-artifacts/)
- Conventions for AI-assisted development: [CLAUDE.md](CLAUDE.md)
