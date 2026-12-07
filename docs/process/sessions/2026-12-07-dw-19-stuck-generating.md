# Session 2026-12-07: dw-19-stuck-generating

- **Story/task:** DW-19 (pre-freeze review L1), Story 1.5 / AD-12; spec [spec-dw-19-stuck-generating](../../../_bmad-output/implementation-artifacts/spec-dw-19-stuck-generating.md)
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (21:54–22:03)
- **Transcript:** [transcripts/2026-12-07-93f413eb.md](../transcripts/2026-12-07-93f413eb.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/923-2026-12-07-22-04-06-dw-19-stuck-generating.md](../../../.logs/marthekalland3/923-2026-12-07-22-04-06-dw-19-stuck-generating.md)
- **Branch and PR:** `fix/dw-19-stuck-generating`, #165 (open)
- **Commits:**
  - `bdab494` fix(images): fail every generating image at startup, whatever its lease [S-1.5]
  - `aae5e5d` docs(plan): DW-19 spec, AD-12 startup rule, close DW-19 and add DW-24 [S-1.5]
  - `4e217b5` Logg: dw-19-stuck-generating

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Drop the lease condition from the startup WHERE | Accepted | The approach the user asked for in the task |
| Give `failInterruptedGenerations` a `Tx` argument and test it in a rolled-back transaction | Accepted | Otherwise the test fails other parallel test files' `generating` rows |
| Mock the function in `instrumentation.test.ts` | Accepted | `register()` would otherwise fail every `generating` row in the shared test DB |
| Run Vitest in its own Compose project with its own image tag, not the README command | Accepted | The README command's `down -v` would have stopped the other worktree's e2e run, and `--build` would have retagged its image |
| Review: lock wording, lease comment, test name, two more control rows | Accepted (patched) | Real, cheap fixes |
| Review: guard against a second app instance on the same DB | Rejected | AD-12 states one process, Compose runs one app container, and the image stays retryable |

The user did not reject or correct any suggestion in this session. The user picked "Two files, then all" when asked which tests to run.

## Bugs found in AI-generated code
- eslint flagged two unused parameters in the first version of the instrumentation mock. Fixed with a typed `vi.fn<…>()`.
- The Blind Hunter review found that the first test comment implied the rolled-back transaction leaves other files' rows alone throughout. In fact the UPDATE locks them until the rollback. The comment and spec now say so.
- The review also found that the instrumentation test's name promised more than it checked, and that the new test had only one control row. The test was renamed with `now` bounded on both sides, and `uploading` and `failed`/`timeout` controls were added.
- No test failures: Vitest passed 1422 of 1422 tests.

## Decisions
- [D-131](../decisions.md#d-131-at-startup-every-generating-image-fails-as-interrupted-whatever-its-lease): at startup every generating image fails as interrupted, whatever its lease
