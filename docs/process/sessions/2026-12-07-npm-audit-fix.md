# Session 2026-12-07: npm-audit-fix

- **Story/task:** – (dependency security fix, D-122)
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (18:00–18:27)
- **Transcript:** [transcripts/2026-12-07-9930e4ad.md](../transcripts/2026-12-07-9930e4ad.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/926-2026-12-07-18-27-38-npm-audit-fix.md](../../../.logs/marthekalland3/926-2026-12-07-18-27-38-npm-audit-fix.md)
- **Branch and PR:** `chore/npm-audit-fix`, #157 (merged)
- **Commits:** `fabb265` chore(deps): fix npm audit findings with patch updates and overrides [D-121] (the decision is D-122, see below)

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Three security steps: `/security-review` on the reviewed branch, a whole-app pass before the freeze, `npm audit` and an optional gitleaks scan | Adjusted: only `npm audit` was run in this session; the other two are open items | Marthe chose to start with `npm audit` |
| Running `/security-review` in parallel with the running code review is fine, but not with `--fix`, and in its own session in the branch's worktree | Accepted | Both are read-only |
| `npm audit fix` without `--force` for the critical `cross-spawn` finding; record the 9 moderate dev findings as an accepted risk in a decision | Rejected (the second half) | Marthe asked how to fix all 9 without breaking anything instead of accepting them |
| Do not use `npm audit fix --force` (it downgrades drizzle-kit to 0.18.1 and designsystemet to 1.5.1) | Accepted | Breaking downgrades three days before the freeze |
| npm `overrides`: esbuild 0.25.12 under `@esbuild-kit/core-utils`, glob 14.0.8 under `@bundled-es-modules/glob` | Accepted | Claude showed drizzle-kit 0.31 never loads `@esbuild-kit`, and glob 14.0.8 keeps the `glob/raw` export style-dictionary uses; theme build, drizzle-kit, lint, typecheck and 1403 Vitest tests unchanged |
| Run the unit tests under a separate Compose project (`crm-dam-audit`) instead of the README's `crm-dam-test`, whose `down -v` would have wiped a parallel session's test database | Accepted | The test stack has no host ports, so it can run in isolation |

## Bugs found in AI-generated code
None. One process slip: the commit and PR used D-121, which a parallel session (pre-freeze review) took before this decision was written. The merged commit message cannot be changed; the PR title and description were corrected to D-122.

## Decisions
- [D-122](../decisions.md): fix dev dependency vulnerabilities with npm overrides, not downgrades
