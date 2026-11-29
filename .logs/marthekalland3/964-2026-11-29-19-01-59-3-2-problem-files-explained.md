# 3-2-problem-files-explained

## 2026-11-29 kl. 19:01 — marthekalland3

### Oppgave
Build Story 3.2 with `/bmad-build`: explain problem files on the Upload page. A byte-identical upload links to the existing image (card, "Remove from this list"), and a failed AI generation shows a plain reason per error category.

### Plan
- Worktree `../g53-kalland-3.2-problem-files-explained` on `story/3.2-problem-files-explained` (D-016).
- Spec: [spec-3-2-problem-files-are-explained-identical-files-and-ai-failures.md](../../_bmad-output/implementation-artifacts/spec-3-2-problem-files-are-explained-identical-files-and-ai-failures.md). User decisions: hand-filling a failed draft is left to 3.3; the seven failure reasons accepted as proposed; the ~1,900-token spec kept whole.
- Implementation by a subagent; review by three reviewers (Blind Hunter, Edge Case Hunter, Verification Gap); fixes sent back to the implementing agent.

### Resultat
- Commits `c60e8a5` feat(upload): explain identical files and AI failures [S-3.2] and `6be5092` docs(story): spec, review triage, deferred work and sprint status [S-3.2]. PR #75 open.
- `completeUpload` returns the existing image on a duplicate (`UploadRejected.existing`); `failureReason` is in `UploadRow` and the upload answer. New `duplicate-alert.tsx`; row and panel failure messages; `?duplicate=<row key>` selection.
- Review: 22 findings; 4 fixed (licence price loaded only when needed, paid-price e2e, per-mount row-key prefix, axe scan of the duplicate panel), 1 deferred, 17 rejected (spec triage log).
- Full suite on a clean stack: Vitest 620/620, Playwright 145/145; lint and typecheck clean.

### Åpne punkter
- Check story 3.2 by hand with `docker compose up`: upload the same file twice (link, card, Remove) and a `fail-*.png` (reason, publish).
- No test of a failed twin lookup (`existing: null` path) (deferred-work.md).
- Story 3.3 spec must include filling in a failed draft's fields by hand (3.2 AC 3).
- Accessibility pass (7.1/7.4): move focus after "Remove from this list"; "Open the existing image" has the same text on every duplicate row.
- The `crm-dam-test` stack from the 3.1 worktree is still running; stop it with `docker compose -p crm-dam-test --profile test down -v`.
