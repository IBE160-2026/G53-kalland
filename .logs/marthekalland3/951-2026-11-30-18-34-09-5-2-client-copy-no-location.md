# 5-2-client-copy-no-location

## 2026-11-30 kl. 18:34 — marthekalland3

### Oppgave
Build Story 5.2 with `bmad-build`: contacts download client copies of their own images that carry the current agency fields and provably no location data (FR-34, FR-35, SC-6, NFR-10).

### Plan
- Worktree `story/5.2-client-copy-no-location` (D-016) after checking that no 5.2 branch or PR existed.
- Spec: `_bmad-output/implementation-artifacts/spec-5-2-contacts-download-client-copies-with-no-location-data.md` (approved by the user; about 1,800 tokens, kept whole).
- Implementation by a subagent from the spec, then three reviewers (blind hunter, edge-case hunter, verification gap), triage and patches.

### Resultat
- POST `/api/images/[id]/client-copy` (contact guard, Origin check) → `downloads.clientCopy` → `media.buildClientCopy`. This strips all metadata, copies the whitelist back from the original and writes the agency fields from the row. Then a fail-closed check (`findClientCopyLeaks`) looks for location tags, thumbnails/previews, maker notes, serial numbers and owner names. Images that are not own give 404.
- The panel's Download is enabled for own images (fetch + save, inline error for 404 and other failures). A1 keeps the placeholder until 5.3.
- The seed licenses the three location files to Fjordkaffe as free downloads (Fjordkaffe owns 9 images; staff see 8 licences).
- Review: 25 findings → 7 patched (incl. the login page saved as a file after an expired session), 17 rejected, 1 deferred.
- Verified: lint and typecheck are clean; 912 Vitest and 219 Playwright tests pass in a separate Compose project.
- Commits `ae838fb` (code), `89ec63f` (spec, triage, deferred work, sprint status); PR #91.

### Åpne punkter
- Decide: client copies keep the original file name (e.g. `tromso-harbour-gps.jpg`), which can reveal a place.
- Staff Licences shows a free licence as "0.00 USD" instead of "Free" (deferred-work.md; stories 5.3–5.5).
- Check story 5.2 by hand with `docker compose up` as Jonas: Download on A3/A4 and on a location file, and open the file in a metadata viewer (no GPS, City or thumbnail).
