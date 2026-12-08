# Session 2026-12-08: overnight-tasks

- **Story/task:** DW-25 (Stories 3.3/3.4), epic-3 retro items 10 and 11, fresh-clone README check (Story 7.3), watching PR #172
- **Prompts:** [prompts/2026-12-08.md](../prompts/2026-12-08.md) (00:37–00:53)
- **Transcript:** [transcripts/2026-12-08-8bf00d60.md](../transcripts/2026-12-08-8bf00d60.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/918-2026-12-08-00-53-56-overnight-tasks.md](../../../.logs/marthekalland3/918-2026-12-08-00-53-56-overnight-tasks.md)
- **Branch and PR:** `fix/dw-25-keyword-case`, #173 (open); `docs/retro-tidy-ups`, #174 (open, CI green); `docs/readme-fresh-clone-12-08`, #175 (open)
- **Commits:**
  - `b8181b7` test(library): a keyword already shown in another letter case adds no chip (DW-25) [S-3.4]
  - `cdb9ba4` docs(plan): close DW-25 as not reproducible [S-3.4]
  - `3774141` docs(plan): reconcile planning docs with the as-built epic 3 (epic-3 retro items 10, 11) [S-3.12]
  - `290e2f4` feat(upload): a duplicate keyword is refused with a message instead of a silent clear (D-135) [S-3.4]
  - `04fd0db` docs(plan): DW-25 resolution, epics and EXPERIENCE.md for the duplicate-keyword message (D-135) [S-3.4]
  - `521bc53` docs(readme): fresh-clone record from the 2026-12-08 run, last run at the end (D-136) [S-7.3]

Marthe went to bed while PR #172 waited for CI. Claude offered four tasks it could do unattended, and she picked all four with "push + open PRs, never merge". The work ran without her. Nothing was merged by Claude. She merged #172 herself.

Fresh-clone check: it ran twice, each time with its own Compose project names (`crm-dam-fresh`, `crm-dam-fresh-test`) so the dev and test volumes stayed untouched, and with `up -d --wait` instead of a foreground `up`.
- On `b4fbf99`, all tests passed, but 286 Playwright tests ran against the README's 285.
- On `6782d36` (main after #172): build 71 s, healthy in 45 s, 6 users and 22 images, 1460 Vitest tests (93 files) and 288 Playwright tests in 214 s. This matches the README.
- The SC-3/SC-4 walk by hand was not done.

Follow-up after the summary. Claude had left Marthe two questions. She answered "yes" to a message for a duplicate keyword, and said the README record can be done today, with a last fresh-clone run as the final thing in the project.
- On #173, `KeywordChips.add` now keeps the typed text, marks the input invalid and shows "The keyword {k} is already in the list." (D-135).
- Local run of the change: lint, typecheck and 1446 Vitest tests passed, and both keyword e2e tests passed. One known intermittent e2e failure, DW-18 (`checkout.spec.ts:308`), stopped the 14 tests that depend on it. CI runs the whole suite.
- #175 puts the 12-08 run in the README record (D-136).

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| The four night tasks, with push and PRs but no merge | Accepted by Marthe (all four) | CI runs overnight, and she reviews and merges with `finish.sh` |
| DW-25 ledger: refuse the duplicate in the panel with the keyword field's message | Not done; closed as not reproducible | `KeywordChips.add` already refuses it before `addKeyword` runs. A message instead of a silent clear is a UX choice for Marthe (open item) |
| DW-23 review finding 8 ("`addKeyword` does not compare existing chips") | Found to be wrong | The review read `addKeyword` alone and missed the check one level up |
| Leave the silent clear as it was (close DW-25 with only a test) | Adjusted by Marthe: show a message (D-135) | A refusal with no feedback looks like a broken button |
| Message "This image already has the keyword {k}." | Changed by Claude before commit | The batch settings use the same component, so "this image" would be wrong there |
| Update the README fresh-clone record now, or wait for a re-run after the freeze | Marthe: now, and a last run as the final step (D-136) | The examiner starts from a fresh clone of the last commit |
| Retro: drop `WORKER_CONCURRENCY` "or mark it FR-15 only" | Dropped, with one sentence naming FR-15 | The epics list says "exactly these in `.env.example`" |
| Change the conditional "With FR-15 …" worker sentences and `epic-1-context.md` | Not done | They are conditional or a snapshot, and still correct |
| Run the fresh clone under the README's own project names | Adjusted: own project names | `crm-dam-test` had a leftover database container, and `crm-dam` holds Marthe's dev data |

## Bugs found in AI-generated code
- None in code. One wrong review finding (DW-25, from the DW-23 Blind Hunter review). Reading `KeywordChips` and the existing Upload e2e test showed it was wrong, and a Library e2e check now pins the behaviour.
- The README Playwright count was one short on `b4fbf99`. The fresh-clone run found it, and PR #172 had already corrected it.

## Decisions
- [D-135](../decisions.md#d-135-a-duplicate-keyword-is-refused-with-a-message-instead-of-a-silent-clear): a duplicate keyword is refused with a message.
- [D-136](../decisions.md#d-136-a-fresh-clone-run-of-the-readme-is-the-last-step-of-the-project): a fresh-clone run of the README is the last step of the project.
