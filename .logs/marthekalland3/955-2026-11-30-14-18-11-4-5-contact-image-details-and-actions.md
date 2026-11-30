# 4-5-contact-image-details-and-actions

## 2026-11-30 kl. 14:18 — marthekalland3

### Oppgave
Build Story 4.5 with `/bmad-build`: contacts see whether each image is theirs, free or for sale, and what they can do with it (FR-30, UX-DR-15/16/34/35), with the alt chain on every client image.

### Plan
- Spec: `_bmad-output/implementation-artifacts/spec-4-5-contacts-see-the-right-details-and-actions-for-each-image.md` (approved by the user; spec kept whole at ~2,000 tokens).
- User decisions: the client image page is the existing `?image=` deep link; Download stays disabled with "Downloads open soon." until Epic 5.
- Three panel layouts from the access flags (own / free A1 / buyable A2, A5); `altFor()` in images; `getActiveImageLicence()` in licences; `alt` prop on `WallTile`.
- Review with three agents (Blind Hunter, Edge Case Hunter, Verification Gap), then triage.

### Resultat
- Commits on `story/4.5-contact-image-details-and-actions`: `75d915f` (feature and tests), `20ea8cf` (clients.spec fix), `7acd722` (spec, triage, sprint status). PR #87.
- Verified: tsc and lint clean; unit 60 files / 842 tests; e2e 195/195.
- Review: 20 findings, 6 patched (the terms dialog was inside a `<p>`: now a `<div>`; two comments; three test gaps), 14 rejected with evidence in the spec's triage log.
- Fixed a latent bug in `tests/e2e/clients.spec.ts`: it matched the bare word "Active", which the contact row also shows.

### Åpne punkter
- Check story 4.5 by hand with `docker compose up` as Jonas: the own (A3, A4), free (A1) and paid (A5) panels, "Read the terms" on A1, and the panel at 360 px.
- E2e flakiness under parallel load: `find-images.spec.ts` "filters apply at once" failed 3 full runs in a row and then passed; a Library stale-tab save test failed once. Cause not found.
- Tiles without alt text read the title twice for screen readers (alt = title + the caption); kept because the UX requires an alt on every tile.
