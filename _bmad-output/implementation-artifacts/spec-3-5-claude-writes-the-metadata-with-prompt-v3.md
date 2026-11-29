---
title: 'Story 3.5: Claude writes the metadata with prompt v3'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '74a03da8648e6283380a34edb3b99c2fb30975cc'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Only the mock provider exists; `AI_PROVIDER=claude` makes every generation fail as `unavailable`, so the app cannot produce real metadata (FR-12, FR-16a, NFR-1, NFR-4, AD-21, AD-22, D-017, D-021, PRD Open Question 3).

**Approach:** Add a Claude adapter in `src/modules/ai/providers/` that sends the existing prompt v3 and `OUTPUT_SCHEMA` to the model as structured output, maps the answer to `ProviderReply` and every failure to one `AiError` category, and register it in the provider list. A shared contract test suite runs against the mock and against Claude (recorded API responses, fake client, no network). Prompt v3 is then run once by hand on the pilot images and the results recorded.

## Boundaries & Constraints

**Always:** `@anthropic-ai/sdk` (exact version pin, like every dependency). Request: `model` from `AI_MODEL` (default `claude-haiku-5-5`), `output_config: { effort, format: { type: "json_schema", schema: OUTPUT_SCHEMA } }` with effort from `AI_EFFORT` (default `medium`; any value outside low|medium|high|xhigh|max falls back to `medium`), `system: SYSTEM_PROMPT`, one user message with the AI image (base64, `input.mediaType`) and the text `Output language: en.` plus `input.metadataText`. Client: `apiKey` from `ANTHROPIC_API_KEY` passed explicitly, `timeout: 30_000`, `maxRetries: 0`. Env read on every call (as the mock does). The adapter returns the model's text as `rawOutput`; parsing stays in `parseOutput`. The key never appears in logs, errors, `rawOutput` or `metadata_generations`.

**Never:** No change to the prompt text or `PROMPT_VERSION` unless the hand run shows a problem (then bump to v4). No thinking parameter (the model's default adaptive thinking), no streaming, no SDK retries, no `ai_settings` lookup (Story 6.3), no output checks (Story 3.8), no network in tests. The filename is never sent to Claude.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Success | `end_turn`, one text block with schema JSON | `{ rawOutput: text, usage: { input_tokens, output_tokens } }`; image gets the metadata | N/A |
| No key | `ANTHROPIC_API_KEY` empty | No request made | `auth` |
| Wrong key | 401 / 403 | Image fails with the `auth` reason | `auth` |
| Rate limit | 429 | | `rate_limit` |
| Timeout | No answer within 30 s (`APIConnectionTimeoutError`) | | `timeout` |
| Service down | 5xx, 529, connection error, other 4xx | | `unavailable` |
| Refusal | `stop_reason: "refusal"` | | `refused` |
| Cut off / no text | `stop_reason: "max_tokens"`, or no text block | Raw text kept | `invalid_output` |
| Bad JSON | Text outside the schema | (existing `parseOutput`) | `invalid_output` |

**Decisions (2026-11-29, user):**
- The hand run goes through the app: `AI_PROVIDER=claude` and the key in `.env`, the 20 pilot images uploaded on the Upload page as one batch, their `metadata_generations` rows exported with a documented `psql` command into `research/pilot-haiku-metadata-2026-10-28/runs/<date>-v3/`, and scored in a new "Prompt v3" section of `results.md`. No runner script.
- It happens in this session, after the tests pass; only Marthe starts it (it spends a few cents on her key). The PR includes the results, and one real v3 `rawOutput` replaces the hand-written success text in the recorded success fixture. This closes PRD Open Question 3.
- The spec is kept whole at ~1,700 tokens (user chose "keep").

</frozen-after-approval>

## Code Map

- `src/modules/ai/port.ts` -- `AiProvider`, `ProviderReply`, `AiError`, `AI_ERROR_CATEGORIES`. Unchanged.
- `src/modules/ai/prompt.ts` -- `SYSTEM_PROMPT` (v3, already holds the people and coordinates rules), `OUTPUT_SCHEMA`, `parseOutput`. Unchanged unless the hand run changes the prompt.
- `src/modules/ai/providers/mock.ts` -- pattern: factory with options read per call. `providers/index.ts` -- `PROVIDERS` registry; add `claude`.
- `src/modules/ai/generate.ts` -- logs `err: run.error` with its `cause`; the adapter must not put the SDK error (or anything holding the key) in `cause`/message beyond status and type.
- `src/modules/ai/ai.test.ts` -- existing mock and `generate` tests (env restored in `afterEach`).
- `src/modules/images/generation.ts:143` -- only caller; builds `metadataText` (already carries `COORDINATES_RULE`). Unchanged.
- `messages/en.json` `upload.failure.reason.*` -- one reason per category already exists.
- `compose.yaml` -- already passes `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`; test services force `mock`.
- `.env.example` lines 16–22 -- text still says "claude arrives with Story 3.5".
- Pilot: `_bmad-output/planning-artifacts/research/pilot-haiku-metadata-2026-10-28/` (`results.md`, `runs/*/raw/*.json` = real Messages API responses, shape for fixtures; images are local only, gitignored).

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, lockfile -- add `@anthropic-ai/sdk` (current release, exact pin).
- [x] `src/modules/ai/providers/claude.ts` -- `createClaudeProvider({ env, createClient })`: request as in Boundaries; error mapping per the matrix using the SDK's typed classes (check `APIConnectionTimeoutError` before `APIConnectionError`); `AiError` messages name status/type only.
- [x] `src/modules/ai/providers/index.ts` -- register `claude`.
- [x] `src/modules/ai/providers/recorded/*.json` -- Messages API responses in the pilot's shape: success (v3 schema with categories), refusal, max_tokens.
- [x] `src/modules/ai/providers/contract.test.ts` -- one suite run for the mock and for Claude (fake client replaying the recordings / throwing SDK errors): success reply parses with `parseOutput`; every failure is an `AiError` with a category from `AI_ERROR_CATEGORIES`. Claude-only: request shape (model, effort, schema, system v3, image, metadata text, no filename), client options (30 s, 0 retries, explicit key), every matrix row, env defaults/fallback, and the key absent from errors and captured logs through `generate`.
- [x] `.env.example`, `README.md` -- `AI_PROVIDER=claude` documented; story 3.5 line; test counts.
- [x] `research/pilot-haiku-metadata-2026-10-28/results.md` -- "Prompt v3" section: the `psql` export command, the procedure, and a scoring table like the pilot's (people images 07 etc. checked against the people rule). Marthe runs it; Claude prepares the command, then fills in the table from the export with her.
- [x] `src/modules/ai/providers/recorded/success.json` -- after the hand run, put one real v3 `rawOutput` in the text block.

**Acceptance Criteria:**
- Given `AI_PROVIDER=claude` and a key, when an image is uploaded, then a `metadata_generations` row records provider `claude`, the model, prompt `v3` and token usage.
- Given any Claude failure, when generation runs, then the image is Failed with its category's reason and the rest of the batch continues (existing FR-16a path).

## Implementation Notes

- `@anthropic-ai/sdk` pinned at 1.14.0 (latest on 2026-11-29).
- `max_tokens` is 16,000 (the spec leaves it open): the pilot's v2 answers used about 700 output tokens at `medium`, but thinking at `high`/`xhigh`/`max` can use up the pilot's 4,000. A cut-off answer is `invalid_output` with the raw text kept.
- The key is trimmed; a whitespace-only key is `auth` with no request. A refusal with no text keeps `stop_details` as JSON in `rawOutput`. Creating the client is inside the error mapping, so a constructor throw is `unavailable` without a cause.
- `model` on the Claude provider is a getter over `AI_MODEL`, so `generate` records the model the call actually used.
- Stop reasons other than `end_turn` and `refusal` (none expected without tools) are `invalid_output`, like `max_tokens`. Several text blocks are joined; structured output gives one.
- A non-SDK error from the client is `unavailable`, named by its error class only. No `AiError` from the adapter has a `cause`, so `generate`'s log line never carries an SDK error.
- The registry test of `generate` (in `contract.test.ts`) replaces the SDK's default export with a fake client and keeps the SDK's real error classes; it captures the real logger's output to check the key is absent.
- Hand run (2026-11-29): Marthe uploaded the 20 pilot images through the app (Claude, `claude-haiku-5-5`, medium, v3). 18 of 18 runs succeeded (median 4.1 s, $0.0007 per image); the people rule held on 07–09 and no place came from coordinates. Exported to `research/pilot-haiku-metadata-2026-10-28/runs/2026-11-29-v3/generations.json`; notes per image in `results.md`, scores left for Marthe. The prompt stays v3: the keyword and alt-text overruns are Story 3.8's output checks.
- `11.jpg` and `12.jpg` were refused at upload by a pre-existing bug in the media location check (`Chromaticity` ICC tags match "city"); issue #78 and a deferred-work entry; the user chose a separate fix branch and scoring 18 images.
- Before the run, Claude started the app on an empty dev database (it had assumed the volume was seeded), so the first-start seed sent the 22 sample photos to Claude; all 22 calls were refused 401 (the key was wrong), so nothing was generated or billed. The dev database was reset with the user's consent and seeded with the mock before the run.
- `recorded/success.json` now holds the real text and usage of `06.jpg` (2401 in, 1085 out); the tests expect its title and tokens.
- One full unit run failed 4 tests in one file right after a stack teardown; its log was not kept, and four runs before and after passed 722/722.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-29): Blind Hunter (BH), Edge Case Hunter (ECH), Verification Gap (VG).

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| BH1 | The hand-run procedure sends the 22 sample photos to Claude | medium | `docker-compose.yml:22` `SEED_ON_START` defaults to true; `seed.ts:124` runs `completeUpload` (and so generation) on an image-less database through the configured provider. The procedure asks for a database "without earlier uploads", which leads to an empty one: the photos go to Anthropic on Marthe's key, and the fail fixture stops failing | patch |
| BH2 + ECH1 + ECH5 | `createClient` runs outside the `try` | low | Real: a constructor throw skips `toAiError`, and `generate` logs it as `cause`, breaking the stated "no SDK error as cause". Rare (the SDK constructor throws only in odd environments), but moving one line into the `try` is a direct fix | patch |
| BH3 + ECH4 | `MAX_TOKENS` 4,000 is too low for `high`/`xhigh`/`max` | low | Real: `effortOf` accepts those levels, and thinking can use up 4,000 tokens, so images fail as `invalid_output`. The default is `medium`, which fits. Raising the constant to 16,000 (the SDK guidance for non-streaming calls) is direct; the 30 s timeout still bounds the call | patch |
| ECH3 | A whitespace-only key makes a request | low | Real (a trailing space in `.env`); `trim()` before the check is direct | patch |
| BH4 | The `recorded/` fixtures are written by hand, but the README says "recorded" | low | True for all three today; the success text gets a real v3 answer after the hand run, while refusal and cut-off stay hand-written. Correct wording is direct | patch |
| BH7 | A refusal loses its explanation | low | `toReply` ignores `stop_details`; with empty `content`, `rawOutput` is null, so the record says nothing about why. That matters for the people images in the hand run. Keeping `stop_details` as JSON in `rawOutput` when there is no text is direct | patch |
| BH9 | Stop reasons other than end_turn/refusal/max_tokens, and refusal raw text, are untested | low | No test for e.g. `pause_turn` or `null`, or for a refusal's `rawOutput`. Two test cases are direct | patch |
| BH10 | The registry `generate` test never checks what was sent | low | `sdk.create.mock.calls` is never inspected; the real wiring (`process.env`, `new Anthropic`) is not shown to omit the filename. One assertion is direct | patch |
| VG1 | A cut-off answer's raw text is never checked in the record | — (pre-verified gap) | Only the provider-level test checks `rawOutput`; nothing goes through `generate` → `record()` with an error carrying text | patch |
| ECH2 | Billed tokens are not recorded for refused or cut-off runs | low | True: `toReply` throws before usage is returned. Failures are rare, and the fix adds usage to `AiError` and changes `record()`, more than a direct fix | rejected (low) |
| BH5 | The story status is inconsistent and not ready for a PR | false | The workflow sets sprint status at the end of the build, and the hand run is planned for this session, before any PR; the README describes what the code does | rejected |
| BH6 | A rate limit drops `retry-after` and the request id | low | Retry is a staff action (Story 3.9) with no automatic back-off to feed; nothing reads it | rejected (low) |
| BH8 | The export query assumes one run per image | low | Each image is generated once in a fresh batch; retry (3.9) and Library re-generation do not exist yet | rejected (low) |
| BH11 | The SDK silently reads `ANTHROPIC_AUTH_TOKEN`/`ANTHROPIC_BASE_URL` | false | `docker-compose.yml` passes an explicit `environment` list (`x-app-env`) and has no `env_file`, so neither variable reaches the app container | rejected |
| BH12 | No D-xxx decision for the SDK and `max_tokens` | false | Decisions are process files written by `/wrap-up` in the main folder (D-013), never in a code diff | rejected |
| BH13 | "prompt v3" is hard-coded in the README and `.env.example` | low | A v4 bump edits those lines in the same change; nothing breaks | rejected (low) |

## Verification

**Commands:**
- `docker compose -p crm-dam-test --profile test down -v && docker compose -p crm-dam-test --profile test run --rm --build unit && docker compose -p crm-dam-test --profile test run --rm --build e2e` -- expected: all Vitest and Playwright tests pass, with no network calls to Anthropic.
- `npm run lint && npm run typecheck` (inside the unit container if the worktree has no `node_modules`) -- expected: clean.
