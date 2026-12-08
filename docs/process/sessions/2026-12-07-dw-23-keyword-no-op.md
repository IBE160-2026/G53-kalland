# Session 2026-12-07: dw-23-keyword-no-op

- **Story/task:** DW-23 (from D-129, Story 6.1 action log, epic-6 retro item 2), and a whole-app security review before the 12-10 freeze
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (23:43–23:56)
- **Transcript:** [transcripts/2026-12-07-5458e899.md](../transcripts/2026-12-07-5458e899.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/920-2026-12-07-23-56-58-dw-23-keyword-no-op.md](../../../.logs/marthekalland3/920-2026-12-07-23-56-58-dw-23-keyword-no-op.md)
- **Branch and PR:** `fix/dw-23-keyword-no-op`, #171 (open). The new worktree `fix/security-hardening` holds `docs/security-review.md` only, uncommitted.
- **Commits:**
  - `933f09c` fix(images): a Library save that changes no keyword row records nothing (DW-23) [S-6.1]
  - `0ebb77a` docs(plan): DW-23 spec, close DW-23, add DW-25, README test count [S-6.1]
  - `3de0974` Logg: dw-23-keyword-no-op
  - `1cc490a` Logg: dw-23-keyword-no-op (decision number corrected to D-133)

While PR #170 waited for CI, Marthe asked what to do next. Claude listed the open items from the retros, `deferred-work.md` and `issues.md` and recommended DW-23 plus a whole-app security review. Marthe chose both, side by side. The security review ran as a read-only background subagent while DW-23 was built in its own worktree (bmad-build, oneshot route, spec [spec-dw-23-keyword-no-op.md](../../../_bmad-output/implementation-artifacts/spec-dw-23-keyword-no-op.md)).

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Next work while #170 waits: DW-23 and a whole-app security review (before the freeze), with planning-doc tidying and the sprint-status corrections after it | Accepted (Marthe: "do both side by side") | Both are pre-freeze items. The docs can wait |
| DW-23: lock first, then write keywords, then bump/record only on a real change (the `updateDraftField` pattern) | Accepted | An insert first fails on the foreign key for an unknown id, and lock-first keeps every refusal unchanged |
| Review: the "still processing" test sent a duplicate, so it could not show that the keyword writes were skipped | Accepted | Now sends a new keyword and a removal, and asserts the rows and `xmin` |
| Review: add tests for another image's keyword id, a letter-case change, and keyword rows in the no-op test | Accepted | The no-op decision now depends on the DELETE/INSERT `returning` and on their order |
| Review: the `record()` comment claimed the rule without exception | Accepted | A caveat now says `saveImageEdits`/`saveAccess` rely on callers sending only changes |
| Review: `if (!saved)` after the lock is unreachable, so remove it | Rejected (by Claude in triage) | It narrows the type, and `updateDraftField` keeps the same check |
| Review: the panel accepts a duplicate chip that disappears after Save | Deferred (DW-25) | This was there before this change, and it is UI work outside DW-23 |
| Security review: fix S1, S2, S3 and S6 on one `fix/security-hardening` branch, and accept S4 and S5 for v1 | Accepted (Marthe: "yes, start the security fix") | D-133 |

## Bugs found in AI-generated code
- The first version of the "still processing" test could not catch the bug it was meant to guard: it added a keyword the image already had, so the insert was a no-op whether or not the refusal came first. The Blind Hunter review found it. The test now adds a new keyword and removes an existing row, and asserts that the keyword rows and `xmin` are unchanged.
- The first version of the `record()` comment overclaimed after the "Known gap" sentence was removed. Found by review and fixed with a caveat.
- In the wrap-up, the first teacher log named the security decision D-131. Other sessions had already taken D-131 and D-132, which the `grep` before writing `decisions.md` showed. Corrected to D-133 in a second `Logg:` commit.
- The security review (of code from earlier sessions, mostly AI-written) found S1–S6. See D-133 and `docs/security-review.md`.

## Decisions
- [D-133](../decisions.md): security review before the freeze: fix S1, S2, S3 and S6, accept S4 and S5 for v1
- D-129 (applied; DW-23 closes its known gap)
