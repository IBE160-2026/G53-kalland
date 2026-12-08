# Security review of `main` (read-only), 2026-12-07

Scope: everything under `src/` plus `docker-compose.yml`, `Dockerfile`, `.env.example` and `next.config.ts`. The spec was the PRD's access table A1–A13 (`prds/prd-g53-kalland-2026-11-18/prd.md:280-292`). These were read first and are not repeated here: `docs/pre-freeze-review.md`, `docs/loop-pr-review.md`, D-124 to D-130, and DW-17/18/20/22/23. Every finding below was traced through the code. One item, S2, was also checked by running the function in Node.

**Result:** no access-rule leak and no injection. There is no high-severity finding. One medium finding is an availability problem that is worse than recorded for R4/DW-22. There are five low findings.

## Decisions

Decided by Marthe on 2026-12-07 (D-133):

| # | Decision |
|---|---|
| S1 | Fixed on `fix/security-hardening` |
| S2 | Fixed on `fix/security-hardening` |
| S3 | Fixed on `fix/security-hardening` |
| S4 | Accepted for v1 (D-133) |
| S5 | Accepted for v1 (D-133) |
| S6 | Fixed on `fix/security-hardening` |
| Note | Fixed on `fix/sharp-input-limits` (D-137): 100 MP limit, `concurrency` 1, upload message |

## Findings

### S1 (Medium) - One contact can block the database pool for every user. This is worse than R4/DW-22 records.
- **Where:** `src/modules/downloads/client-copy.ts:27-28` and `:42`, `src/modules/downloads/client-zip.ts:23-25`, `src/db/client.ts:18` (a `pg.Pool` with the default `max: 10`, `connectionTimeoutMillis: 5000`).
- **What happens:** every client copy and every ZIP opens a transaction first and then waits on `pg_advisory_xact_lock` for the client. While a request waits, it holds a pool connection. A ZIP builds up to 200 ExifTool copies inside the lock (R4).
- **Scenario:** a contact runs a script with their own cookie and `Origin: APP_ORIGIN`. It sends about 10 parallel `POST /api/images/zip` requests with 200 own image ids, and repeats them. One request runs and nine wait. All 10 pool connections are then held for the length of the ZIP builds. Every other request in the app, for staff and every client, needs the database for `resolveSession`. Those requests wait 5 s and then fail with "unexpected error". The app is down for everyone for as long as the script runs.
- **Why it is worse than recorded:** D-126 accepts R4 because "only the same client waits". Because of the shared pool, every user waits.
- **Fix:** use `pg_try_advisory_xact_lock` in copy and ZIP, and answer 409/429 when the client's lock is taken, so a request never queues while it holds a connection. A cap on parallel copies per process, outside the pool, would also work. Building the copies before the transaction (the DW-22 fix) shortens the window but does not remove the queueing.

### S2 (Low) - `safeReturnTo` can return a protocol-relative URL. Login is safe today only because the value is checked twice.
- **Where:** `src/modules/auth/return-to.ts:9-18`.
- **What happens:** the check on the raw string runs before URL normalisation. When it was run in Node, `"/.//evil.com"`, `"/..//evil.com"`, `"/a/..//evil.com"` and `"/%2e//evil.com"` all returned `"//evil.com"`. Its comment says it returns "a same-origin relative path", and that is not true for these inputs.
- **Not exploitable now:** `login/page.tsx:28` checks the value, then `login/actions.ts:32` checks the page's output again, and `"//evil.com"` fails the `startsWith("//")` check. The guard path (`guards.ts:13`) also ends in a second check. Any future caller that checks only once, for example a "redirect if already logged in" on `/login`, would be an open redirect to a phishing page.
- **Fix:** check the normalised result too: `if (result.startsWith("//")) return null`. Alternatively, refuse raw strings with `.`/`%2e` dot segments. Add these four inputs to `return-to.test.ts`.

### S3 (Low) - No clickjacking protection or other security headers.
- **Where:** `next.config.ts` has no `headers()`, and `src/proxy.ts` sets none. Next.js sends no `X-Frame-Options` or `frame-ancestors` by default.
- **Scenario:** a page on another site frames `/clients/<id>` or `/settings` under a decoy. It tricks a logged-in staff user into clicking Deactivate, New setup link, or Remove saved key. Server Actions run as a same-origin request from inside the frame, so the Origin check does not help. Revoke needs a typed reason, so it is harder.
- **Fix:** send `Content-Security-Policy: frame-ancestors 'none'` (and/or `X-Frame-Options: DENY`) plus `Referrer-Policy` from `headers()` in `next.config.ts`.

### S4 (Low) - Sessions have no absolute lifetime.
- **Where:** `src/modules/auth/sessions.ts:12,142-149`, `cookies.ts:7` (no `maxAge`).
- **What happens:** only the 8-hour idle timeout applies. A session cookie that is used at least every 8 hours never expires, for example on a shared machine or a stolen cookie. Password changes and staff deactivation do end sessions.
- **Fix:** refuse sessions whose `createdAt` is older than a fixed limit (e.g. 7–30 days) in `resolveSession`, and delete them there.

### S5 (Low) - Unauthenticated login requests are only limited per email.
- **Where:** `src/modules/auth/login-attempts.ts:19-33` and `sessions.ts:64-94`.
- **What happens:** every login with a new, made-up email costs one argon2 verify (19 MiB, on the libuv pool) and inserts a `login_attempts` row. Rows are deleted only when the *same* email tries again (`:24`) or logs in. A script that varies the email avoids the limit, keeps the four argon2 threads busy, which slows every real login, and grows the table without bound. D-125 covers the lockout trade-off but not this.
- **Fix:** delete rows older than the window for all emails (at startup, or on a sample of inserts). Add a coarse global or per-IP limit when a trusted proxy header exists (RG-1).

### S6 (Low) - The Compose defaults put known demo credentials on every network interface.
- **Where:** `docker-compose.yml:55-56` (`"3000:3000"` binds 0.0.0.0) together with `SEED_ON_START: true` (`:24`). Also the documented password `crm-dam-demo-2026` (`README.md:53,160`, `src/db/seed/fixture.ts:4`) and the committed default `APP_ENCRYPTION_KEY` (`docker-compose.yml:21`, `.env.example`).
- **Scenario:** an examiner or developer runs `docker compose up` on a café or office network. Anyone on that network can open `http://<ip>:3000` and log in as staff `ida@agency.example` with the README password. Any API key saved in Settings is encrypted with a key that is public in the repo.
- **Fix:** publish as `"127.0.0.1:3000:3000"`. The README already says to replace the defaults for real use, so that note can stay.

### Note (informational, staff only) - No explicit limit on decoded image size.
`src/modules/media/derive.ts:11-24` and `ai-input.ts:12` rely on sharp's default `limitInputPixels` (about 268 MP). A 50 MB PNG at that size decodes to about 1 GB, and it is decoded twice in parallel plus once more for the AI input. Only staff can upload, and staff are trusted (D-124). Setting `limitInputPixels` (e.g. 100 MP) and sharp's `concurrency` makes the server's memory use predictable.

**Resolution (D-137, `fix/sharp-input-limits`):** every decode in `src/modules/media/` goes through `openImage` in `sharp.ts`, with `limitInputPixels` of 100 MP and `concurrency` 1. An upload over 100 MP, read from its header, is refused before it is decoded, with "*file name* was not uploaded: it is larger than 100 megapixels." What remains, and is accepted for v1: one upload still decodes up to 100 MP twice at the same time (thumbnail and preview), and nothing limits how many uploads are decoded at once besides libuv's thread pool (4 by default).

## Checked and found sound

- **Guards:** every page, layout, Server Action and Route Handler under `src/app` calls `requireStaff`, `requireContact` or `requireUser` first. The exceptions are login, setup, logout and health, which are public on purpose. Every module function asserts the role again. `person-input.ts` is not a `"use server"` file.
- **Client IDOR:**
  - Image pages, panels, thumbnails and previews (`derived-file.ts`), client copies and ZIPs (`copyInTx` per id) go through `getClientImage`/`visibleTo`, and the client comes from the session.
  - Cart lines are scoped to `contactId`. Checkout reads the cart from the session and checks every line again inside the transaction.
  - Licences are always filtered by `actor.clientId`. This covers `getClientLicence` on `/checkout/confirmation?licence=` (another client's id is dropped), `listClientLicences` and `getActiveImageLicence`.
  - `visibleTo`/`ownedBy`/`accessFlags` match A1–A13.
  - `ClientImage` is an explicit list of columns, with no coordinates, place names, client lists or staff notes.
- **Authentication:**
  - Passwords are hashed with argon2id. Unknown emails cost the same as known ones because a dummy hash is verified.
  - Session and setup tokens are 256-bit random values, and only their SHA-256 is stored. Lookup is by the hash, so no timing-unsafe compare is needed. Each login creates a new session token and ends the earlier one. Setting a password ends all of that user's sessions. Logout deletes the session on the server.
  - The session cookie is HttpOnly, SameSite=Lax, and Secure under https.
  - Setup links expire after 7 days. A link is used up by a conditional update, so it works once. Issuing a new link cancels the older ones. The setup page sends `no-referrer`, and request logs leave out `/setup/`.
  - Deactivated users and clients are refused on every request.
- **CSRF:** Server Actions rely on Next's Origin check. The state-changing route handlers (`PUT file`, `POST client-copy`, `POST zip`) call `assertSameOrigin`, which also refuses a missing Origin.
- **Upload:**
  - The type is decided by the file's magic bytes only (JPEG/PNG). The 50 MB limit is enforced while the file streams in.
  - Storage keys are generated by the app and checked against `^[a-z0-9-]+(/[a-z0-9-]+)*$`, so path traversal is impossible. Files are opened with `wx`.
  - Filenames have control characters removed and are never used as paths.
  - Only the uploading staff user can complete an upload.
- **ExifTool:** tag names are fixed. exiftool-vendored 39.2 HTML-encodes values, including newlines, so there is no argument injection. Files are read with fixed `readArgs`.
- **Client copy:** it is built with `-all=` and a whitelist, then checked again for leaks, and fails closed. Derived files are checked for location before they are stored.
- **Downloads:**
  - `attachmentDisposition` removes control characters, quotes and backslashes and uses RFC 5987 `filename*`. `mediaType` comes from a database enum.
  - ZIP entry names have `/`, `\`, control characters and Windows-reserved names removed.
  - Responses send `nosniff` and `no-store`.
- **AI key (Story 6.3):**
  - The key is stored with AES-256-GCM, with a random IV and an auth tag.
  - The view returns only `last4` and flags. Action return values carry no key. The form field is `type=password` and is never filled back in.
  - Action-log entries carry no key material. Pino redacts `apiKey`.
  - SDK errors are reduced to status and type with no `cause` (`claude.ts:54-64`).
  - Tests force the mock provider.
- **Injection:** all SQL goes through Drizzle parameters. `sql.identifier` and `sql.raw` are used only with constant values, and `ILIKE` patterns are escaped. There is no `dangerouslySetInnerHTML`. `t.rich` gets plain values only. Dynamic `href`s are app-built relative paths.
- **Secrets and config:** every environment variable the code reads is in `.env.example`. `.env` is ignored by git, and no real key is tracked; the `sk-ant-` hits are fakes in tests. The container runs as `node`, and the database port is not published.
