# Manual test plan, v1

A hand-test pass over the browser checks that the automated tests do not cover, collected from the open "check story X by hand" items in the session logs (`.logs/<user>/issues.md`). The Playwright suite already proves the access rules and the main flows; this pass is about what a person sees: wording, layout, focus, files on disk.

## How to run it

- Start the app on an empty database from `main`: `docker compose down -v && docker compose up --build`, then open <http://localhost:3000>.
- Demo users and the seeded images (A1–A13, S4) are listed in the README under [Test data](../README.md#test-data). All demo users share the password `crm-dam-demo-2026`.
- Use a desktop browser at about 1440 px wide unless a step says otherwise. Use a private window to be a second user at the same time.
- Test files: three new JPEGs with names that do not match a seed file, one PNG whose name starts with `fail-` (the mock AI fails it on purpose), and a copy of a seed file (`seal-pool-window.jpg`, to trigger the duplicate check).
- Run the parts in order: later parts rely on data from earlier ones (for example, Part 2 records a free licence that Part 4 checks).
- Result: **Pass**, **Fail** (with what happened) or **Skip** (with why). A Fail becomes a GitHub issue or a `fix/` branch, linked in Notes.

## Run log

| Date | Build (`main` commit) | Tester | Browser | Outcome |
| --- | --- | --- | --- | --- |
| 2026-12-05 | `e316494` | Claude (Claude in Chrome, at Marthe's request) | Chrome, 1440 px; 1024 px window; 360 px in a same-origin iframe (Chrome's minimum window width is 500 px) | 36 pass, 1 fail (M6.3), 1 partly skipped (M1.12 d); 5 findings |
| 2026-12-07 | `1b1ba89` | Claude (Claude in Chrome, at Marthe's request), Part 7 only | Chrome, 1552 px; a fresh copy on port 3100, a second user on `127.0.0.1:3100` | 20 pass (M7.11 shows R1, a decision); step M7.18 corrected; F6–F8 |
| 2026-12-07 | `cda4c98` | Claude (Claude in Chrome, at Marthe's request), M1.2–M1.12, M7.3–M7.4, M7.21 (retro items 3 and 9) | Chrome, 1568 px; a fresh copy on port 3100 (Compose project `crm-dam-hand`) | 13 pass, M1.3 not shown (the batch finished too fast); M1.12 (d) now checked |

## Part 1: Ida, upload and Library (staff)

Log in as `ida@agency.example`.

For M1.3, run M1.2 with a slower mock. Before M1.2, in a second terminal in the repo folder: `MOCK_DELAY_MS=8000 docker compose up -d --wait app` (each new file then takes about 8 s). When no file in the batch is Queued or Generating any more, restore the default with `docker compose up -d --wait app`. Restart only between batches: a restart fails queued and generating images (D-131).

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M1.1 | 1.2, 1.3 | Log in as Ida. | Lands on Library in the Graphite theme; header with Library, Upload, Clients, Licences and the account menu. 22 seeded images. | Pass | Lands on Library, 22 images. |
| M1.2 | 1.4, 1.5, 3.1 | Upload: choose the three new JPEGs, the `fail-` PNG and `seal-pool-window.jpg` in one go. | Each new file shows its % uploaded, then Queued, Generating and Ready. | Pass | Each new file went Uploading → Queued/Generating → Ready. |
| M1.3 | 3.1 | While the M1.2 batch is still running (with the slower mock from the note above), open Library, then go back to Upload. | The batch is still there and keeps going; nothing is lost. | Pass | The batch kept going. Upload opens "New batch"; the running batch is reopened from the sidebar. 12-07: not shown, the five files were done in about 3 s, before Library opened; the batch was whole when reopened. |
| M1.4 | 3.2 | Look at the `seal-pool-window.jpg` row. | "seal-pool-window.jpg is already in the library." with "Open the existing image" (opens the existing image) and "Remove from this list" (removes the row). | Pass | Link opened the existing image; Remove shows when the row is selected; Library stayed at 26 (duplicate not stored). F1. 12-07: Pass; F1 not seen (the price wraps inside the card). |
| M1.5 | 3.2 | Look at the `fail-` row. | Failed, with "Metadata could not be generated: …" and its reason. | Pass | Reason: "the AI service could not be reached". |
| M1.6 | 3.6 | Look at the batch as a whole. | Files that need you (failed, rejected) come first; the ready group can be shown and hidden with Show/Hide; choosing a to-do item and going Back works. | Pass | Failed and Not added first; Show/Hide works. Choosing a to-do item and Back was not tried. 12-07: choosing "failed" puts it at the top ("At the top: 1 failed"), and "Back to the usual order" restores the list. |
| M1.7 | 3.3 | Open a Ready draft. Change the title, add and remove a keyword, then try a refused value (e.g. an empty title or an over-long field). Choose Next image. | "Changes save as you type", then "Saved". The refused value shows an understandable message and is not saved. Next image moves to the next draft. | Pass | "Saved" after the title change; alt text over 250 → "Alt text can be at most 250 characters."; date 2026-13-45 → "Enter a real date that is not in the future." |
| M1.8 | 3.3 | Open the failed `fail-` draft, fill in title, description, alt text and keywords by hand, and publish it. | It can be filled in and published like any draft. | Pass | Empty draft → "Publish without all metadata?" listing the missing fields; filled in by hand and published. The "(0 of 15)" count covers AI keywords only (by design). F2. |
| M1.9 | 1.6, 4.2 | Open another new draft, set Visibility to Restricted with Fjordkaffe AS, Price to Paid, and publish. | Publish asks first if metadata is missing. In Library the tile shows Fjordkaffe AS and "90 USD". | Pass | Tile shows "Fjordkaffe AS · 90 USD". 12-07: Pass. The Upload draft panel only shows "Who can see it"; visibility and price are set with Edit in the Library, then Publish. |
| M1.10 | 4.1 | Library: type a word from a seeded title (e.g. `jellyfish`) in the header search and press Enter, then add a Status and a Visibility filter. | The search narrows the results on Enter; each filter narrows them at once and shows as a chip that can be removed; clearing them brings all images back. | Pass | Search + Published + Public → 2; chips remove one at a time. 12-07: Pass; the header search applies on Enter, the filters at once; + Paid → "No images match your search and filters." |
| M1.11 | 3.4 | Select a published image, choose Edit, change the title, alt text, keywords and position, then Save changes. | Saved; the new values show in the panel and on the tile. | Pass | "Changes saved"; title, alt text, keyword and position shown. |
| M1.12 | 3.4, 4.1 | Edit again without saving, then (a) click another tile, (b) change a filter, (c) open Upload, (d) reload the page. | (a)–(c) show "You have unsaved changes" with a choice to stay or leave; (d) shows the browser's leave warning. | Pass | (a) tile, (b) filter, (c) Upload link all show the dialog; Discard continues. (d) not run on 12-05. 12-07: (a)–(c) show the dialog with the image's title, Keep editing keeps the edit; (d) a reload was stopped by the browser's "Leave site?" dialog, so the page sets its leave warning. |
| M1.13 | 4.2 | Archive an image from its menu, filter Status = Archived, find it and Restore it. | "Image archived", it shows under Archived, then "Image restored". | Pass | "Image archived", found under Archived, "Image restored". |
| M1.14 | 4.2 | Edit A3 (licensed to Fjordkaffe) and change its price, then its visibility. | Consequence lines: "Changing the price does not affect the 1 licence already sold." and the matching visibility line. Cancel without saving. | Pass | Both lines with "1 licence"; Cancel kept Public, 90 USD. |
| M1.15 | 4.3 | With a filter set, open an image's full page, then use Back. | Full page shows the image and all its details; Back returns to the Library with the same filter. Editing and leaving asks first. | Pass | Back to Library keeps `q=coastline`; leaving with edits shows the dialog. |
| M1.16 | 5.1 | Download a Staff copy of `tromso-harbour-gps.jpg` from the panel and from the full page. Inspect the file's metadata. | The file has the current title, keywords and description, and keeps its GPS and place. | Pass | exiftool: title, description, alt text, keywords, GPS, City, Country all present. The app's Place field is empty although the file has City (city extraction is Story 3.10, cut). |

## Part 2: Jonas, Fjordkaffe AS (contact)

Log out, and log in as `jonas@fjordkaffe.example`.

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M2.1 | 4.4 | Log in. | Lands on My images with Fjordkaffe's own images (ticks, "Yours to download"), such as A3, A4 and A6. Ida's paid image from M1.9 is not here yet (it is not licensed), but shows in Find images at 90 USD. No staff navigation. | Pass | 9 own images: A3, A4, A6, A8, A10, A12 and the three location files. |
| M2.2 | 4.4 | Find images: filters and chips; search from the header search while on My images. | 16 seeded images plus Ida's new ones; filters and chips work; the header search opens Find images with the results. | Pass | 17 images (16 seeded + Ida's M1.9 image at 90 USD); Paid chip; header search from My images opens Find images. |
| M2.3 | 4.5 | Open the panels of A3 (own), A4 (own, free), A1 (free) and A5 (paid). | Own: Download. Free: Download with "Downloading accepts the licence terms." and "Read the terms". Paid: price and "License this image". | Pass | Own paid: "Licensed to you…"; own free: "Made for you."; A1: Download + terms note, "Read the terms" opens the text; A5: "License this image". |
| M2.4 | 5.3 | Download A1. | The file downloads; A1 now has the tick; it is a free licence. | Pass | Tick appears, "Licensed to you on 5 December 2026", count 9 → 10. |
| M2.5 | 5.2 | Download A3, A4 and `tromso-harbour-gps.jpg`. Inspect the files' metadata. | Client copies with title and description but no GPS, no City or Country. | Pass | exiftool: no GPS, City, Country or Location in any client copy; title, alt text, keywords kept. Title and keywords can still name the place ("Tromsø"). |
| M2.6 | 1.9 | License A5: tick the terms and Check out. | "Licence recorded"; A5 becomes "Yours to download". | Pass | "Licence recorded", 90 USD. |
| M2.7 | 5.4 | Open Licences. | The seeded licences plus A1 (Free) and A5, newest first; the terms open. | Pass | 11 rows, newest first; A4's download also recorded a free licence (A4 is free). |
| M2.8 | 1.8, 2.4 | Open the URL of A7 (Nordlys only) and `/library`. | A7 answers Not found; `/library` shows "No access" (no staff data). | Pass | A7 → "Not found"; `/library` → "No access" page. A7's thumbnail, preview and client copy answer 404, staff copy 403. |

## Part 3: Emil, Nordlys Sykkel AS (contact)

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M3.1 | 1.8 | Log in as `emil@nordlys.example`, open Find images. | Sees A7 as his own and 12 seeded images; does not see A4, A5, A6 or Ida's Fjordkaffe-only image. | Pass | 12 images, A7 his own; none of A4, A5, A6 or Ida's M1.9 image. Fjordkaffe's licences do not show for Nordlys. |
| M3.2 | 1.2 | Log in as `liv@gammelkunde.example`. | "Your account is not active. Contact the agency." | Pass | "Your account is not active. Contact the agency." |

## Part 4: Ida, clients, contacts and licences (staff)

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M4.1 | 2.1 | Clients: Add client with an invalid org number (e.g. `123`), then a valid one (e.g. `921 456 786` is taken by Fjordkaffe; try another nine digits). | Invalid: "Enter a valid org number: nine digits, …". Valid: the client is added. | Pass, with F3 | Invalid org number refused with the message; a valid one (987 654 325) saved. F3. |
| M4.2 | 2.1 | Set Nordlys Sykkel AS inactive; try to log in as Emil in a private window; set it active again. | Emil is refused while Nordlys is inactive, and can log in again after. | Pass | Emil refused while Nordlys was inactive; Nordlys set active again. |
| M4.3 | 2.2 | Add a contact to the new client; try again with `jonas@fjordkaffe.example`. | The first is added; the duplicate shows "This email is already used by another user." | Pass | Duplicate refused; new contact added with a setup link. |
| M4.4 | 2.3 | Copy the new contact's setup link, open it in a private window, set a password, log in. Then open the same link again. | The contact can log in. The reopened link shows "Link expired. Contact the agency for a new one." | Pass | Password under 12 characters refused; setting it logs the contact in; the reused link → "Link expired. Contact the agency for a new one."; login with the new password works. |
| M4.5 | 2.2 | Deactivate Emil as a contact, try to log in as Emil, activate him again. | Refused while inactive. | Pass | Emil refused while inactive; reactivated. |
| M4.6 | 1.9, 5.3, 5.5 | Licences. | The 8 seeded licences, plus Jonas's free downloads (A1, A4) and A5 at 90 USD at the top. | Pass | 11 rows: 8 seeded + A1 and A4 (Free download) + A5 (Purchase, 90 USD). |
| M4.7 | 5.5 | Filter by client, a date range and Paid only. | Rows narrow at once; A1 (Free) disappears with Paid only. | Pass | Paid only → 6; Nordlys + Paid only → "No licences match these filters."; From 2026-12-06 → none; 2026-12-05 to 2026-12-05 → 11. |

## Part 5: Per, another staff user

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M5.1 | 3.1 | Log in as `per@agency.example`, open Upload, open Ida's batch, publish one of its drafts. | Per can see and work on Ida's batch; the draft is published. | Pass | Per sees Ida's batch under Other staff ("Only Ida Berg can add files to this batch.") and published a draft. |

## Part 6: small screens

Use the browser's device mode. 360 px is a phone, 1024 px a tablet.

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M6.1 | 1.3 | Ida and Jonas at 360 px: open the navigation. | The navigation opens as a drawer; nothing overflows sideways. | Pass | Staff and contact: navigation fits, filter drawer opens, no sideways scroll. |
| M6.2 | 4.7 | Ida in Library and Jonas in Find images at 1024 px: select a tile. | Details open inline next to the tile; captions can be switched on. | Pass (staff) | Inline details under a full-row tile. Contact side not run by hand (covered by `walls.spec.ts`). F4. |
| M6.3 | 3.3, 3.6 | Ida on Upload at ≤ 1240 px: open a draft. | The draft editor shows as an accordion; the batch list is in the drawer. | Fail | Upload with a draft open scrolls sideways at 360 px (page 433 px wide). F5. |
| M6.4 | 4.3 | Ida: an image's full page at 360 px. | Image and details stack; readable without sideways scrolling. | Pass | No sideways scroll. |
| M6.5 | 5.4, 5.5 | Licences at 360 px, as Jonas and as Ida. | The table is readable (scrolls inside its box or stacks). | Pass | The table scrolls inside its own box; the page does not. |

## Part 7: stories merged without human review

Added 2026-12-07 for grading-check action 1: the stories merged after the 12-05 pass, most of them on CI alone (PRs #127–#132, #134–#138). Claude's code review of the same PRs is in [loop-pr-review.md](loop-pr-review.md); its findings R1–R3 are checked here too. Run Parts 1–6 first, or at least M1.2 (it makes the drafts M7.3 discards) and M2.4–M2.6 (Jonas's licences).

To read the action log (Story 6.1 has no page), run in a terminal:

```sh
docker compose exec db psql -U crm_dam -d crm_dam -c "select created_at, action, label from action_log order by created_at desc limit 20;"
```

| ID | Story | Steps | Expected | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| M7.1 | 2.7 | In a private window, log in as `kari@fjordkaffe.example` with a wrong password 10 times, then once more with the right password (`crm-dam-demo-2026`). | The first 10 say "Incorrect email or password. …"; the 11th says "Too many failed logins. Wait a few minutes and try again.", although the password is right (R3). | Pass | Ten wrong passwords for Kari (10 rows in `login_attempts`); the 11th, with the right password: "Too many failed logins. Wait a few minutes and try again." |
| M7.2 | 2.7 | Right after M7.1, log in as Jonas in the same window. | Jonas logs in: the limit is per email, not per browser. | Pass | Jonas logged in from the same window right after and landed on Overview. |
| M7.3 | 3.12 | As Ida, select a Ready draft from M1.2 in the Library and open the panel's more-actions menu → Discard draft. Choose Go back first, then do it again and confirm. | The dialog "Discard this draft?" names the image and says it cannot be undone; Go back keeps it; confirming removes it from the Library and the count drops by one. | Pass | Dialog "Discard this draft?" names the image and says it cannot be undone; Go back kept it; confirming took the Library from 27 to 26 images. |
| M7.4 | 3.12 | Open a draft's full page and discard it from there. Then open the more-actions menu of a published image. | The full page goes back to the Library (watch for a flash of "Not found", open item); a published image has no Discard draft. | Pass | Back on the Library (25 images). A page watcher saw no "Not found" text during the discard. A published image's menu offers only Archive (and Revoke licences when licensed). |
| M7.5 | 6.1 | Run the `psql` command above. | Newest first: the discards from M7.3–M7.4 (`image.discard`, with the image's title), the publishes and edits from Part 1, Jonas's downloads (`image.download`). No row holds a setup link, password or key. | Pass | `image.discard` ×2, `image.publish`, `image.access_change`, `image.upload` (filename as label) and Jonas's `image.download` (with his client). None of the 79 labels holds a link, token or password. A checkout writes no entry (FR-42a does not list it; the licence is the record). |
| M7.6 | 2.5 | Clients → Fjordkaffe AS. | The card shows the details, contacts, **Visible images** with "*n* images visible" (the same number as Jonas's Find images total), "Client's own" on own images, and **Licences** with A1, A4 and A5 from Part 2. A thumbnail opens the staff full page. | Pass | "19 images visible", 12 with "Client's own"; Jonas's Find images shows the same 19. Licences: 11 rows, as in the database. A thumbnail links to `/library/<id>`. |
| M7.7 | 2.5, 5.7 | Revoke one of Fjordkaffe's licences (from the image's more-actions menu), then open the card again. | The licence shows Revoked with who, when and why, as on the Licences tab. | Pass | "Revoked", "By Ida Berg on 7 December 2026, 09:15: …" with the reason. Free licence, so no "Credit flagged". |
| M7.8 | 2.6 | Settings → Staff users → Add staff user with Jonas's email, then with a new one (e.g. `test@agency.example`). Open the setup link in a private window, set a password, log in. | The duplicate says "This email is already used by another user."; the new user is added, the link works once, and the new user lands on the Library. | Pass | Duplicate: "This email is already used by another user." (name kept). New user added; setup link set the password and landed on Library; the link opened again → "Link expired. Contact the agency for a new one." F8. |
| M7.9 | 2.6 | As Ida, deactivate the new user while they are logged in, then reload their window. Reactivate them. | Their next request is refused; after Reactivate they can log in again. | Pass | Test Staff logged in on `127.0.0.1:3100` (its own cookies). Deactivate (one click, no confirmation): their next request went to the login page; logging in → "Your account is not active. Contact the agency." After Reactivate they logged in again. |
| M7.10 | 2.6 | Deactivate Per and the new user, so Ida is the only active staff user. Look at her row. | Ida's row says "The last active staff user cannot be deactivated." and cannot be deactivated. Reactivate Per afterwards. | Pass, with F6 | Ida's row says "The last active staff user cannot be deactivated.", but her Deactivate button stays enabled. Pressing it is refused: "You cannot deactivate the last active staff user. Add or reactivate another staff user first." No log entry for the refusal. F6. |
| M7.11 | 2.6 | Look at Ida's own row ("Ida Berg (you)") while Per is active. | Ida has a Deactivate button for herself (R1). Decide whether that is wanted; do not confirm it. | Pass (R1 open) | Ida has Deactivate on her own row. Test Staff pressed their own Deactivate: logged out at once to a plain login page with no message, and locked out until another staff user reactivates them. Decide R1. |
| M7.12 | 6.2 | Settings → Licence: try a price of `0`, `90,50` and an empty text, then save `95.50` with a changed text. | Each refusal shows its message under the field; the save shows "Licence settings saved." | Pass, with F7 | `0` → "Enter a price above 0 and at most 1000000, with up to 2 decimals after a point."; `90,50` and an empty text → both errors at once. `95.50` with a new text → "Licence settings saved." F7. |
| M7.13 | 6.2, DW-10 | Right after M7.12's save, type in a field, then undo the change. | "Licence settings saved." disappears at the first keystroke and stays hidden until the next save. | Pass | The saved message disappeared at the first keystroke and stayed hidden after the edit was undone. |
| M7.14 | 6.2 | As Jonas, add two paid images he has not licensed to the cart and check out. Open Licences, then a new licence's terms. | The price is 95.50 USD; the licence text is the new one. A5's licence from M2.6 still shows 90 USD and the old text. | Pass | Two images at 95.50 USD, total 191 USD; the checkout's terms and both new licences show text version 2. The Painting's licence from before keeps 90 USD and the old text. |
| M7.15 | 6.2 | As Ida, change the price back to 90 while an image is in Jonas's cart; Jonas then checks out. | The checkout stops and shows the price change for Jonas to confirm (open item: the message may read oddly). | Pass | "The price of Moon jellyfish close up has changed from 95.50 to 90 USD. Confirm to continue." with "Confirm new price"; confirming recorded the licence at 90 USD. |
| M7.16 | 5.8, DW-8 | On M7.14's checkout confirmation: "Download both as ZIP". Unzip the file. | One `images.zip` with one file per image; no GPS, City or Country in any of them (check with `exiftool`). | Pass | "Downloading 2 images as one ZIP."; `images.zip` with `low-tide-beach.jpg` and `p7-draft-three.jpg` (read in the page, not saved to disk). |
| M7.17 | 5.8, DW-6, DW-7 | As Jonas, Licences: tick one image, then three; download; then go Back in the browser and look at the button. | One tick: the button is disabled with "Tick at least two images to download them as one ZIP."; three: "Download 3 selected as ZIP" works. After Back, if the browser restored the ticks, the button counts them. | Pass | One tick: disabled with "Tick at least two images …"; three: "Download 3 selected as ZIP" gave one ZIP of three. `tromso-harbour-gps.jpg` in it has no GPS tag and no City (the original has both). After leaving the page and going Back, the 3 restored ticks were counted. |
| M7.18 | 5.8 | As Ida, revoke Jonas's licence on a ticked image that is not public (e.g. King crab, restricted to Nordlys). As Jonas, without reloading, download the same selection as a ZIP. | No ZIP: "One of these images is no longer available to download, so no ZIP was made. …". No new `image.download` rows (check with `psql`). | Pass | Revoking King crab (restricted to Nordlys) while it was ticked: "One of these images is no longer available to download, so no ZIP was made. Reload the page to see what you can download." No new `image.download` rows or licences. First tried with Archive, which is wrong: an archived image stays with its licence holders (FR-24, S3), so that ZIP was made. Step corrected. |
| M7.19 | DW-5 | Upload a file named `café.jpg` and one named `NUL.jpg`, publish both as Public and Free, and download them in one ZIP as Jonas. | The ZIP holds `café.jpg` and `_NUL.jpg`. | Pass | The ZIP holds `_NUL.jpg` and `café.jpg`. macOS gave the name in NFD (e + accent); the entry is NFC (`c3 a9`). |
| M7.20 | DW-4 | Settings → AI and Licence: save with a refused value, then inspect the field in the browser's developer tools (Elements, the input's `aria-describedby`). | It points to both the hint and the error message, each id once. | Pass | Licence price and the AI key field: `aria-describedby` lists the error and the hint once each. The staff-user form still lists the email error twice (DW-14, open). |
| M7.21 | 6.3 | As Ida, Settings → AI: choose Claude and save a made-up key. Upload one new image. Remove the saved key and upload another. Set the provider back to "Use environment default (Mock)" and upload a third. Check `metadata_generations` and the app log. | Only the last 4 characters show ("Key saved, ends in …"); the key is not in the page HTML, the log or the database in plain text. The made-up key fails with "the AI service did not accept the API key" (`auth`). With the saved key removed, the environment key applies (needs `ANTHROPIC_API_KEY` in `.env`) and Claude writes the metadata. Back on Mock, the placeholder metadata returns. | Pass | 12-07, `cda4c98`. "Key saved, ends in WXYZ"; the full key was in neither the HTML, the app log nor `ai_settings` (only `key_ciphertext`, `key_last4`). Upload 1: `claude` / `auth`, 202 ms. After Remove saved key ("The key from the environment applies again."), upload 2: `claude-haiku-5-5`, success, 2529 in / 503 out tokens, 3.7 s, title "Bright dining room with cat tree and city view". Upload 3: `mock`, success. The run used the `.env` key for the Claude success; afterwards Marthe saved her own key in Settings, and generation with it worked. |

## Findings

| ID | What happened | Severity | Decision | Issue / fix |
| --- | --- | --- | --- | --- |
| F1 | Upload, duplicate alert card at 1440 px: "90 USD per licence, ex VAT" runs past the card and the alert box. | Low | Fix (Marthe, 2026-12-08): D-137 | Fixed in PR #105 (12-05, after `e316494`); M1.4 on 12-07 saw the price wrap inside the card at 1568 px. |
| F2 | A published image whose AI generation failed keeps a red "Failed" tag in the Library, next to "Published"; Upload shows only "Published". The UX spec does not say which is right. | Low (decide) | Closed (Marthe, 2026-12-08): fixed in PR #107 and not seen on 12-07; D-137 | PR #107 (12-05). 12-07: not seen; the published `fail-hand.png` shows only "Published" in the Library. |
| F3 | Add client: after a refused save, the Account manager select shows "Choose a staff user" (DOM value empty) although nothing was changed; saving again is refused with "Choose an account manager from the active staff users." Text fields keep their values. Likely cause: React 19 resets a form with `action={formAction}` after each submit, and the controlled `<select>` is not re-synced. Other forms with a select may do the same. | Medium | Fix (Marthe, 2026-12-08): D-137 | Fixed in PR #104 (12-05, after `e316494`). |
| F4 | Library at 1024 px: selecting a tile that is not first in its row moves it to a full row further down; the page does not scroll, so the selected tile and its details are off-screen. | Low | Fix (Marthe, 2026-12-08): D-137 | Fixed in PR #108 (12-05, after `e316494`). |
| F5 | Upload at 360 px with a draft open: a long keyword chip ("mock perspective_composition") is wider than the panel, and the page scrolls sideways. | Medium | Fix (Marthe, 2026-12-08): D-137 | Fixed in PR #105 (12-05, after `e316494`). |
| F6 | Settings → Staff users: when Ida is the last active staff user, her Deactivate button stays enabled next to "The last active staff user cannot be deactivated." The server refuses it with a clear message, but the error box then pushes "New setup link" onto its own line. | Low | Fix (Marthe, 2026-12-07): with R1 | PR #143. Fixed on `fix/staff-status-guards`: no Deactivate on the last active staff user's row or your own row; the server still refuses both. |
| F7 | Settings → Licence: the price error says "at most 1000000" without grouping, while the text error says "20,000". | Low | Fix (Marthe, 2026-12-08): D-137 | Fixed on `fix/hand-test-findings`: the price limit reads "1,000,000". |
| F8 | Staff and contact Deactivate act on one click, with no confirmation, and a staff user can deactivate themselves (R1). The action log records `user.status_change` without saying which way. | Low (decide) | Accept for v1 (Marthe, 2026-12-08): Activate undoes a deactivation in one click, the action log has no page (D-127), and storing the direction would change the schema just before the freeze; D-137 | Self-deactivation (R1) fixed in PR #143; the rest is accepted. |

Notes that are not findings: the keyword count "(n of 15)" counts AI keywords only (EXPERIENCE.md); the Place field is not filled from an embedded City (Story 3.10, cut); a client copy's title and keywords can name a place, as its file name can (open item from 5.2); the "No access" page has no header, only "Go to your start page".
