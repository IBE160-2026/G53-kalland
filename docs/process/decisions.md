# Decision log

Important choices about technology, architecture, scope and way of working. New decisions are added at the bottom with the next free number. A decision that is replaced is marked **Status: Superseded by D-xxx** – it is not deleted. Entries up to D-007 were written in Norwegian before D-008 and are kept as recorded.

Template:

```markdown
## D-xxx: <short title>
- **Date:** YYYY-MM-DD
- **Status:** Accepted | Open | Superseded by D-xxx
- **Context:** Why did we have to decide something?
- **Alternatives:** What did we consider?
- **Decision:** What did we choose?
- **Rationale:** Why?
- **Consequences:** What does it mean going forward?
- **Trace:** commit/PR/story/session log
```

---

## D-001: BMad Method for planlegging
- **Dato:** 2026-09-11
- **Status:** Vedtatt
- **Kontekst:** Emnet forventer planleggingsdokumenter fra BMAD (brief, PRD, arkitektur, epics og stories) som sensor bruker for å spore koden tilbake til plan.
- **Beslutning:** BMad er installert i `_bmad/` med skills i `.claude/skills/`. Artefakter lagres i `_bmad-output/`.
- **Konsekvenser:** Planleggingsdokumenter oppdateres når planen endres, ikke bare ved oppstart.
- **Spor:** commit `176a867`

## D-002: Automatisk promptlogging via hook, committet med maskering
- **Dato:** 2026-10-15
- **Status:** Vedtatt
- **Kontekst:** Kriterium 1 krever lagrede prompts og KI-økter som kan knyttes til konkrete endringer.
- **Alternativer:** (a) Manuell kopiering av prompts. (b) Hook som logger lokalt (gitignoret), kun kuraterte øktlogger committes. (c) Hook som logger til repoet, med maskering av hemmeligheter.
- **Beslutning:** (c). En `UserPromptSubmit`-hook (`.claude/hooks/log-prompt.py`) skriver hver prompt til `docs/process/prompts/YYYY-MM-DD.md`. `/log-session` lager kuraterte øktoppsummeringer i `docs/process/sessions/`.
- **Begrunnelse:** Fullstendige, automatiske logger er sterkere bevis enn manuelle utdrag og glemmes ikke. Python i stedet for jq fordi det kjører likt på flere maskiner.
- **Konsekvenser:** Promptloggen committes sammen med arbeidet den hører til. Hooken fanger bare prompts, ikke svar; svar, korrigeringer og avvisninger dokumenteres med `/log-session`. Ikke lim inn ekte hemmeligheter i prompts selv om maskering finnes.
- **Spor:** branch `chore/process-setup`, [øktlogg 2026-10-15](sessions/2026-10-15-prosessoppsett.md)
- **Oppdatert 2026-10-16:** Utvidet av D-007. Claudes svar fanges nå også, i transkripsjoner, og `/log-session` er erstattet av `/wrap-up`.

## D-003: Norsk prosessdokumentasjon, engelske BMad-artefakter
- **Dato:** 2026-10-15
- **Status:** Superseded by D-008
- **Kontekst:** README og emnet er på norsk; BMad er konfigurert med `document_output_language = "English"`.
- **Beslutning:** `README.md`, `CLAUDE.md` og `docs/process/` skrives på norsk. BMad-artefakter i `_bmad-output/` forblir på engelsk.
- **Spor:** `_bmad/config.toml`

## D-004: Sensorveiledningen versjoneres ikke – sammendrag i stedet
- **Dato:** 2026-10-15
- **Status:** Vedtatt
- **Kontekst:** Sensorveiledningen (PDF) er emnemateriell, ikke gruppens arbeid.
- **Beslutning:** PDF-en ligger lokalt som `docs/process/sensorveiledning-ibe160-del1.pdf` og er gitignoret. Repoet inneholder i stedet sammendraget [`vurderingskriterier.md`](vurderingskriterier.md).
- **Konsekvenser:** Sammendraget må oppdateres hvis faglærer publiserer en ny versjon.

## D-005: Branch og pull request for alt arbeid, også som soloprosjekt
- **Dato:** 2026-10-15
- **Status:** Vedtatt
- **Kontekst:** Kriterium 1 og 3 ser etter branches, PR-er og spor av kodegjennomgang. Prosjektet har ett medlem.
- **Beslutning:** Hver story/oppgave får egen branch (`story/<id>-<slug>`, `chore/<slug>`, `fix/<slug>`) og merges via PR med en kort gjennomgangsnotat, også når det ikke finnes en annen reviewer.
- **Begrunnelse:** Gjør historikken lesbar per oppgave og gir et naturlig sted å dokumentere gjennomgang av KI-generert kode.

## D-006: Avgrensning av V1
- **Dato:** 2026-10-15
- **Status:** Superseded by D-009
- **Kontekst:** Tilbakemeldingen på product brief (`_bmad-output/planning-artifacts/briefs/brief-g53-kalland-2026-09-11/tilbakemelding-product-brief.md`) sier at V1 er stor for én person, at KI-metadata trenger testmodus/mock så sensor kan kjøre appen uten vår API-nøkkel, og at to suksesskriterier ikke er testbare.
- **Beslutning:** Ikke tatt ennå. Må avklares før PRD og arkitektur.

## D-007: Transkripsjoner per økt og `/wrap-up` som fast øktslutt
- **Dato:** 2026-10-16
- **Status:** Vedtatt
- **Kontekst:** Promptloggen (D-002) viser bare hva vi spurte om, ikke hva KI svarte. Kriterium 1 ser etter eksempler på at KI-forslag ble rettet eller avvist, og det sees best i selve samtalen. Avslutningen av en økt var dessuten flere manuelle steg som lett glemmes.
- **Alternativer:** (a) Bare kuraterte øktlogger, som før. (b) Committe rå JSONL-transkripsjoner. (c) Gjøre transkripsjonen om til markdown med bare bruker- og Claude-tekst, maskert.
- **Beslutning:** (c). `.claude/hooks/transcript-to-md.py` skriver `docs/process/transcripts/<dato for første melding>-<økt-ID>.md`. `/wrap-up` erstatter `/log-session`: den lager transkripsjonen, skriver øktloggen med lenke til den, oppdaterer beslutningsloggen, scanner prosessfilene for hemmeligheter og stopper ved treff, og committer og pusher prosessfilene. På `main` lager den en `docs/`-branch og PR. Maskeringen er flyttet til `.claude/hooks/redact.py`, så promptlogg, transkripsjoner og scan bruker de samme mønstrene. En `SessionEnd`-hook er sikkerhetsnett: den skriver transkripsjonen bare hvis `/wrap-up` ikke har laget den.
- **Begrunnelse:** Rå JSONL er uleselig for sensor og inneholder verktøyresultater med filinnhold. Verktøykall og thinking utelates fordi det viktige for sporbarheten er dialogen og vurderingene; commits viser hva som faktisk ble endret. Transkripsjonen lages inne i `/wrap-up`, fordi SessionEnd kjører først etter at `/wrap-up` har committet. Først lot vi hooken overskrive filen med de siste meldingene, men det ville gitt en ucommittet fil ved hver øktstart som neste `/wrap-up` committet på en tilfeldig branch, f.eks. en story-branch. Derfor overskriver hooken ikke.
- **Konsekvenser:** Repoet er offentlig, så alt som skrives i en økt blir publisert; maskering fanger kjente nøkkelformater, men ikke alt. Meldingene etter `/wrap-up` (godkjenning og commit-rapport) kommer ikke med i transkripsjonen; committen viser utfallet. Transkripsjonsformatet er ikke et dokumentert API, så scriptet har tester med en syntetisk fixture (`.claude/hooks/tests/`). Tidligere økter får ikke transkripsjoner i ettertid; logger skal ikke etterkonstrueres.
- **Spor:** branch `chore/session-transcripts`

## D-008: English as the working language of the repo
- **Date:** 2026-10-16
- **Status:** Accepted
- **Context:** D-003 split the repo into Norwegian process docs and English BMad artifacts, so the same project was documented in two languages and the commands, CLAUDE.md and hooks mixed both. Some sources are external and Norwegian: the teacher's feedback on the product brief and the grading guide (summarized in `vurderingskriterier.md`).
- **Alternatives:** (a) Keep D-003. (b) Translate everything, including external sources and historical logs. (c) English for everything we write; keep external Norwegian originals unchanged with an English translation next to them; leave historical logs as they are.
- **Decision:** (c). All docs, code, comments and commit messages are written in English. External Norwegian sources keep their original and get a translation as `<name>.en.md` (`docs/process/vurderingskriterier.en.md`, `_bmad-output/planning-artifacts/briefs/brief-g53-kalland-2026-09-11/tilbakemelding-product-brief.en.md`); CLAUDE.md and the commands point to the English versions. Prompt logs, session logs and transcripts written before this decision, and decision entries D-001–D-007, are not translated. The app's Norwegian UI strings and language packs are product content and are not covered.
- **Rationale:** One working language makes the repo consistent for Claude and readers, and matches the BMad output language. Originals of external sources are evidence of what we were actually told, so they are not edited; the translation is a convenience, and the original wins if they differ. Historical logs are process evidence and must not be rewritten afterwards (see D-007).
- **Consequences:** The hooks now write English headings: the prompt log marks sessions as ``session `xxxxxxxx` `` instead of ``økt `xxxxxxxx` ``, and `/wrap-up` accepts both when finding the session ID. The redaction mask stays `[MASKERT]` so the secret scan treats already-masked lines in older logs as clean, and the `passord` pattern stays because prompts may still contain Norwegian. The translations must be updated if the originals change.
- **Trace:** branch `chore/english-only`

## D-009: V1 scope after feedback on the product brief
- **Date:** 2026-10-16
- **Status:** Accepted
- **Context:** Resolves D-006. The teacher's feedback (`_bmad-output/planning-artifacts/briefs/brief-g53-kalland-2026-09-11/tilbakemelding-product-brief.en.md`) said v1 was too large for one person, that the AI metadata had no plan for running without our key, and that two success criteria could not be tested.
- **Alternatives:** (a) Keep the September scope. (b) Narrow v1 to the core flow and push everything else to later stages without regard for the data model. (c) Narrow v1 to the core flow, but let deferred features shape the v1 data model where retrofitting would force a rewrite.
- **Decision:** (c). v1 (December 2026) is the course deliverable on sample data, not the agency's production rollout: client register, upload with embedded metadata and AI metadata (all fields editable), exact-hash duplicate rejection with a filename warning, visibility × price, client dashboard with search, small unwatermarked previews of paid images, downloads and logged purchases. Versioning is a stretch goal; the data model supports it from day one. Stage 2: near-duplicates, backup, tenant and client branding, map view, more AI providers, Tripletex, Norwegian language pack. A deferred feature gets a v1 accommodation only if it is a field, a relation, or a convention that is free at the start and expensive to retrofit. The success criteria were replaced with seven checkable ones.
- **Rationale:** A stable core flow scores better than a large, half-finished one, and the agency's real rollout does not depend on the course deadline. The accommodation rule answers the wish to avoid rewrites without building speculative features.
- **Consequences:** Backup and filename-based rejection (September decisions) are reversed; this is logged as overrides in the brief's `.memlog.md`. The PRD builds on the revised brief and addendum. "Can be extended without a rewrite" is a design constraint, not a success criterion.
- **Trace:** issue #7, branch `docs/product-brief-feedback`, `brief.md` and `addendum.md` in the brief folder

## D-010: AI providers for image metadata
- **Date:** 2026-10-16
- **Status:** Accepted
- **Context:** The feedback asked which language model creates the metadata, what it costs, and how the examiner runs the app without our key.
- **Alternatives:** Cloud API (Gemini Flash), CLI tools (Claude Code, Codex, Gemini CLI), a local model via Ollama (Gemma 4 12B), and a mock. Building all three real families with fallback in v1 was considered and rejected as too much scope.
- **Decision:** One provider interface. v1 ships a mock provider (default for tests and the examiner) and the Claude Code CLI as the real provider. Codex and Gemini CLI, cloud APIs with a user-supplied key (Gemini Flash first) and a local Ollama model (Gemma 4 12B) come in stage 2. In v1, an AI failure leaves empty fields for manual editing; there is no fallback chain.
- **Rationale:** The agency already pays for Claude Code and Codex, so the CLI is the cheapest real provider for the agency. The mock makes the app runnable and testable without a key, subscription or local model.
- **Consequences:** The server needs the Claude Code CLI installed and logged in to use the real provider. Gemini's free tier may use submitted data, which must be considered before real agency images go through it.
- **Trace:** issue #7, `addendum.md` section "AI providers"

## D-011: Metadata is written into files on export, and GPS is stripped for clients
- **Date:** 2026-10-16
- **Status:** Accepted
- **Context:** Embedded metadata (EXIF, IPTC, XMP) can be wrong, and corrections must reach the image file itself. Writing edits into the stored file would change its hash on every edit.
- **Alternatives:** (a) Write on edit: change the stored file, and hash only the pixel data for duplicate detection. (b) Write on export: keep the stored original unchanged, use the database as the source of truth, and write current metadata into the copy that is downloaded.
- **Decision:** (b). GPS is kept internally (for a later map view) and stripped from every copy a client downloads.
- **Rationale:** The file hash stays stable, so exact duplicate detection keeps working, and a metadata edit does not blur what a file version is. Clients' copies do not reveal where, for example, a portrait was taken.
- **Consequences:** The stored file does not reflect current metadata; downstream documents must not assume it does. Export needs a metadata-writing step and a test that downloaded files carry edits and no GPS.
- **Trace:** issue #7, `addendum.md` section "Metadata handling"

## D-012: Automatic repo hygiene for issues and branches
- **Date:** 2026-10-16
- **Status:** Accepted
- **Context:** Issue #4 stayed open after PR #5 resolved it, because the PR did not reference the issue. Merged branches were also left behind locally and on GitHub.
- **Alternatives:** (a) Manual clean-up sessions now and then. (b) Let GitHub and git do it: closing keywords in PRs, the repo setting "Automatically delete head branches", and `fetch.prune`. (c) As (b), but a GitHub Actions workflow deletes the merged branch, since changing repo settings needs admin access, which the student account does not have (the API returns 404).
- **Decision:** (c). PRs that resolve an issue say `Closes #<n>`. `.github/workflows/delete-merged-branch.yml` deletes the head branch when a PR is merged. Locally, `fetch.prune` is on, and local branches whose remote is gone are deleted after pulling `main` (command in `CLAUDE.md`).
- **Rationale:** Issues and branches stay in sync with what is merged, with no extra manual step to forget.
- **Consequences:** A merged branch is gone from GitHub straight away, provided Actions are enabled for the organization (to be confirmed on the first merge). Work that continues after a merge goes on a new branch.
- **Trace:** issue #4, PR #5, branch `chore/repo-cleanup`

## D-013: Process files are committed separately from code
- **Date:** 2026-10-21
- **Status:** Accepted
- **Context:** `/wrap-up` committed the process files on whatever branch was checked out, so prompt logs and session logs ended up in the same branches and PRs as code. Process and code should be kept apart, in a single repo.
- **Alternatives:** (a) Keep committing process files together with code. (b) An orphan branch `process`, checked out as a worktree at `docs/process/` and never merged into `main`. (c) Keep `docs/process/` on `main`, but commit it only through its own `docs/process-<date>` PRs.
- **Decision:** (c). `/wrap-up` only writes documentation. The new `/commit-logs` commits everything uncommitted in `docs/process/` on `docs/process-<date>`, runs the secret scan, and merges it through its own PR; it runs only on `main`. Code commits never touch `docs/process/`; code PRs link to session logs and reference D-xxx. A workflow (`process-separation.yml`) fails any PR that mixes the two.
- **Rationale:** (b) was rejected: the examiner checks out the last commit on `main`, which would contain no process documents, every link between code and logs would cross branches (the grading guide's "partly implicit" level), and the orphan branch would lose the existing history. (c) keeps the logs in the examiner's checkout while the history shows the separation. `/commit-logs` runs on `main` because git refuses to switch branches when untracked local copies of files merged to `main` exist, even with identical content (tested); and it merges its own PR straight away so new prompts are never written into a file that `main` does not track yet.
- **Consequences:** Process files stay uncommitted between `/commit-logs` runs, possibly across several sessions. The grading criteria files stay in `docs/process/`, since the Norwegian original links to `decisions.md` and must not be edited.
- **Trace:** branch `chore/logging-rework`, session log 2026-10-21

## D-014: The teacher's sesjonslogg skill runs as a second log
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The teacher added the `sesjonslogg` skill and a Norwegian "Sesjonslogg" section to `CLAUDE.md` (commit `e4caf48`). The skill writes per-user logs and open items to `.logs/<user>/` and commits them right away on the current branch with `Logg: <title>`. That clashes with "never commit directly to `main`", "do not commit unless asked", the commit message convention, and the `process-separation` check, which would fail a `/commit-logs` PR carrying a log commit.
- **Alternatives:** (a) Replace `/wrap-up` with `sesjonslogg`. (b) Keep both, treat `.logs/` as process files and skip the skill's commit step, so only `/commit-logs` commits it (drafted first in this session, then rejected by the user, who wanted the teacher's skill to work exactly as set up). (c) Keep both unchanged and make room for the skill's own commits.
- **Decision:** (c). The skill and the teacher's `CLAUDE.md` section are left as they are. `CLAUDE.md` gets an exception: `Logg:` commits of `.logs/` are allowed on any branch, including local `main`, without asking. The `process-separation` workflow ignores `.logs/`, so log commits can ride along in code PRs and `/commit-logs` PRs. `sesjonslogg` runs before `/wrap-up`. `/wrap-up` and `/commit-logs` are unchanged.
- **Rationale:** The teacher's log works the way the teacher expects, and the teacher's updates pull in without conflicts. `docs/process/` keeps the full trace (prompts, transcripts, decisions) that the grading guide asks for. Log commits are separate commits, so code and logs stay apart in the history even when they share a PR.
- **Consequences:** Code PRs may contain `Logg:` commits. A log commit made on `main` stays local until the next `/commit-logs`, which branches from `main` and carries it along. If a later skill version changes how it commits, this decision must be checked again.
- **Trace:** commits `e4caf48`, `5afbf34`, branch `chore/sesjonslogg-integration`, PR #14, session log 2026-10-28

## D-015: Local reflection notes per session
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The assignment ends with a reflection report (template in `docs/reflections/reflection-report-template.en.md`). Notes written during the project make it easier to write, but the user wants them separate from the process logs. Everything typed in the chat is logged by the prompt hook and the transcript.
- **Alternatives:** (a) The user answers reflection questions in the chat at `/wrap-up`. (b) As (a), but the hooks filter out the answers. (c) `/wrap-up` adds an empty entry to a notes file, and the user writes in their own editor. For the location: a hidden `.reflections/` folder, or `docs/reflections/`. For versioning: commit the notes, or keep them local.
- **Decision:** (c). As the last step, `/wrap-up` appends an empty entry (date, session ID, link to the session log, six questions mapped to sections in the template) to `docs/reflections/notes.md` without reading earlier entries. The file is gitignored. Claude never reads, quotes or logs its content. The template (Norwegian original and English translation) is versioned in `docs/reflections/`. No separate `/reflect` command.
- **Rationale:** (a) would put the reflections in prompts and transcripts; (b) is fragile, and the text would still reach the model and the transcript. `docs/reflections/` keeps everything in the repo, as the user wanted, and outside `docs/process/`, which `/commit-logs` commits automatically. Keeping the notes local makes it easier to write honestly.
- **Consequences:** The notes have no backup through git; they are lost if the local clone is deleted. Whether to commit them is left open. Only the existence of the notes is part of the trace, not what they say.
- **Trace:** commit `abafdc9`, branch `chore/reflection-notes`, PR #18, session log 2026-10-28

## D-016: Parallel sessions in worktrees and a one-command session end
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The end-of-session routine took eight steps and many tokens, `/wrap-up` read the whole prompt log to find the session ID, showed the session log as a draft in the chat before writing it, ran the transcript script twice, and repeated what `sesjonslogg` had just written. The user also wants several sessions writing code at once, which the old setup did not handle: sessions in one folder share the checked-out branch, the session ID was taken from "the newest entry" in a shared prompt log, and `/commit-logs` switched branches while other sessions were writing prompt logs.
- **Alternatives:** For parallel work: (a) several sessions in one folder, (b) one git worktree per code session with process files spread over the worktrees, (c) one worktree per code session with all process files written in the main folder. For the session ID: (a) the newest transcript file, which picks the wrong session when several run, (b) printed by the prompt hook on `/wrap-up`. For the transcript: (a) `/wrap-up` writes it, the SessionEnd hook as a safety net, (b) only the SessionEnd hook, always overwriting. For the end of a session: separate steps, or one `/wrap-up` that also commits, pushes and opens the PR.
- **Decision:** One worktree per code session (`.claude/scripts/start.sh`), and the main folder stays on `main`; the hooks and `/wrap-up` find the main folder with `git rev-parse --git-common-dir` and write all process files there. The prompt hook prints the session ID and the main folder on `/wrap-up`. The SessionEnd hook alone writes the transcript and overwrites. `/wrap-up` shows one proposal (files, commit message, PR), commits, pushes and opens the PR after the user's ok, runs `sesjonslogg`, and writes a shorter session log directly (header with links, the AI-suggestion table, bugs, decisions) that links to the teacher's log instead of repeating it. Merging and cleanup are a script (`finish.sh`). `/commit-logs` becomes a script (`commit-logs.sh`) that commits on local `main` and pushes as `docs/process-<date>` without switching branch.
- **Rationale:** Worktrees give each session its own branch; one place for process files keeps `/commit-logs` simple and code branches free of `docs/process/`, so D-013 and its CI check stay as they are. The hook knows its own session, so nothing is guessed. A transcript written at the very end is complete (messages after `/wrap-up` used to be lost). Writing the session log once and reusing the PR text halves the text Claude writes. Fixed git and `gh` steps cost no tokens as scripts and behave the same every time. Not switching branch avoids the git error D-013 describes when files change mid-run.
- **Consequences:** Amends D-007 (the transcript is no longer made by `/wrap-up`), D-013 (`/commit-logs` commits on local `main`; it still reaches `main` only through a PR) and the routine in D-014. `CLAUDE.md` now lets `/wrap-up` commit, push and open a PR after one confirmation; it never merges. No transcript is written if Claude Code ends without the SessionEnd hook running; `transcript-to-md.py --session <id>` is the manual backup. The teacher's `.logs/` numbering can repeat across parallel sessions; that is left alone. Each worktree needs its own `.env` (copied by `start.sh`) and dependencies.
- **Trace:** branch `chore/parallel-sessions-logging`, session log 2026-10-28


## D-017: Claude API, not the Claude Code CLI, as the real metadata provider
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The brief named the Claude Code CLI on the agency's subscription as v1's real AI provider, because the agency already pays for Claude Code. Before the PRD, research checked whether that is allowed and practical for a web app backend.
- **Alternatives:** Claude Code CLI with subscription login; Claude API with an API key (Haiku-class vision model); Claude Agent SDK with an API key; Gemini Flash-Lite (paid tier); a local model through Ollama.
- **Decision:** v1 ships the mock provider (default) and a Claude API provider with an API key. The provider and key come from environment variables by default, documented in `.env.example`. An admin settings page can override them, with the key stored encrypted, masked and never logged, so the agency or an examiner can use their own key. The key comes from a Claude Console organisation linked to the agency's Team plan if the agency agrees, otherwise from the user's personal Console account.
- **Rationale:** Anthropic's terms reserve subscription (OAuth) login for ordinary use of Claude Code and ask products and services to use API keys, and Claude Code's recommended scripting mode (`--bare`) needs an API key anyway. Max and Team plans now include monthly API credits, and a ~1000 px image costs about $0.0003 on Haiku 5.5, so the cost argument for the CLI is gone. The API takes images directly with JSON output and clear errors. Weighted score: Claude API 465, Gemini Flash-Lite 425, Agent SDK 415, Ollama 325 out of 500. The CLI was cut on the terms gate.
- **Consequences:** The brief and addendum are updated. Norwegian-language quality is unverified, so a pilot of about 20 images comes before the architecture. CLI providers in stage 2 are only added if their terms allow backend use. Gemini's free tier must never be used with real images. The admin settings page is a new v1 requirement for the PRD.
- **Trace:** PR #22 (`docs/pre-prd-research`), `_bmad-output/planning-artifacts/research/technical-claude-cli-metadata-provider-2026-10-28/research.md`, session log 2026-10-28-pre-prd-research

## D-018: Client organisations, licences that survive changes, and a revoke action
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The brief treated a client as a single login, called acquisitions purchases, and left open whether a client keeps an image after staff change its visibility. These choices shape the data model and the access test matrix, so they were settled in a brainstorm before the PRD.
- **Alternatives:** One shared login per client vs an organisation with contacts; purchases owned by the user vs the organisation; free access always live vs kept once downloaded; licences never removable vs removable through a deliberate action; a temporary password vs a setup link for first login; "view as client" in v1 vs later.
- **Decision:** A client is an organisation with contacts. Access, licences and history belong to the organisation. A purchase is a licence: one type in v1 (standard commercial use) with one standard text, and a first free download records a 0 kr licence. Licences survive changes of visibility and price, archiving, and contacts leaving. Removing one is a separate revoke action with a warning, a required reason and "remove anyway", and the licence is marked revoked, never deleted. Images with licences are archived, not deleted, and permanent file deletion is out of v1. Admins create accounts. Contacts log in with email and password, setting the first password and resets through a single-use setup link. No 2FA in v1. "View as client" is a later feature.
- **Rationale:** The user's principle is that what a client has already received cannot be taken back, but rights problems or mistakes can force removal, so removal must be explicit and recorded. Organisation-level ownership matches how agency clients buy. Setup links work without sending email and upgrade to emailed links later without rework.
- **Consequences:** The brief's success criteria for the access matrix and the licence log are rewritten. The PRD adopts the truth table (A1–A10) and edge tests (S1–S15) in `brainstorm-intent.md`. The invoicing view shows only licences above 0 kr. Further licence types and full texts, a client-admin role, emailed links and file deletion move to later stages.
- **Trace:** PR #22 (`docs/pre-prd-research`), `_bmad-output/brainstorming/brainstorm-client-model-access-2026-10-28/brainstorm-intent.md`, session log 2026-10-28-pre-prd-research

## D-019: v1 runs by 2026-12-05
- **Date:** 2026-10-28
- **Status:** Superseded by D-026
- **Context:** The project plan assumed a mid-December deadline. The official IBE160 deadline is not set yet.
- **Alternatives:** Plan against mid-December; plan against an own, earlier target.
- **Decision:** v1 runs by Saturday 2026-12-05. Build in weeks 46–48, polish and freeze in week 49, and week 50 onwards as buffer, delivery and reflection report.
- **Rationale:** A couple of weeks of buffer before the likely deadline for adjustments and the reflection report (30 % of the final grade).
- **Consequences:** Planning must finish by about week 45. `project-plan.md` is updated; the official deadline stays an open item.
- **Trace:** commit `f5f7bfa`, PR #25, [session log](sessions/2026-10-28-haiku-pilot.md)

## D-020: Pilot images from Wikimedia Commons, CC0 or public domain, kept local
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The Haiku 5.5 pilot (D-017) needs about 20 images that may be used freely, with EXIF, GPS and IPTC cases.
- **Alternatives:** Own photos; Unsplash or Pexels (licences forbid resale and competing services); Wikimedia Commons CC0/PD. For storage: commit in the pilot folder, a new `sample-data/` folder, or local only.
- **Decision:** 20 CC0/PD images from Wikimedia Commons, selected by structured-data licence, without files labelled "(Unsplash)" or with clear brands. The images stay local (gitignored); `sources.md` lists author, licence and link and how to rebuild them.
- **Rationale:** Machine-checkable licences, Norwegian places with GPS, and no need to take photos now. Keeping them local leaves the repo light until the architecture decides where sample data lives.
- **Consequences:** `finish.sh` deletes the images with the worktree, so they must be moved out or rebuilt from `sources.md`. The app's seed images are decided separately.
- **Trace:** commit `09eee99`, PR #25, [session log](sessions/2026-10-28-haiku-pilot.md)

## D-021: Haiku 5.5 at medium effort for v1, with the AI provider kept swappable
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** D-017 chose the Claude API with a Haiku-class model, pending a pilot of Norwegian quality and latency. The pilot ran 90 calls on 20 images with two prompt versions, two effort levels and a Sonnet 5.5 comparison.
- **Alternatives:** Haiku 5.5 at `low` (median 3.4 s, too many language errors); Haiku 5.5 at `medium` (median 5.9 s, few errors); Sonnet 5.5 at `low` (similar language to Haiku `medium` on five images, about 15× the cost); Gemini Flash (not tested yet).
- **Decision:** v1 uses Claude Haiku 5.5 at effort `medium` with prompt v2 from the pilot. The user accepts the median latency of 5.9 s, above the pilot's 5 s target. Gemini Flash is tested later if there is time. The provider stays a setting: one provider interface, a provider-neutral and versioned prompt and output schema owned by the app, shared post-processing (keyword cap, alt-text length), reverse geocoding in the app instead of place names from the model, settings per provider, and provider/model/prompt version stored with each metadata record. v1 still ships only the mock and Claude providers (D-010, D-017).
- **Rationale:** At `medium`, Haiku's Norwegian is mostly "edit, not rewrite" at about $0.0007 per image; Sonnet did not write better for the extra cost. The user expects Gemini Flash may be better and faster, and the agency should be able to choose Claude, Google or a local model, so adding a provider must mean one adapter and not a rewrite.
- **Consequences:** The architecture must include the provider interface and the requirements listed in `results.md`. Whether metadata is generated during upload or in the background is open for the architecture. The pilot's 1–3 scores are still to be filled in by the user.
- **Trace:** PR #25 (`docs/haiku-pilot`, commit `2ac117c`), `_bmad-output/planning-artifacts/research/pilot-haiku-metadata-2026-10-28/results.md`, session log [2026-10-28-haiku-pilot-2](sessions/2026-10-28-haiku-pilot-2.md)

## D-022: The PRD changes the brief's v1, and grows it where the app needs it
- **Date:** 2026-10-28
- **Status:** Accepted
- **Context:** The teacher's feedback (2026-10-06) asked for a narrower v1 built around the core flow. Writing the PRD through user journeys showed that the brief's flow left out things a staff member or a client needs to actually use the app, and settled several details the brief left open or got wrong.
- **Alternatives:** Keep the brief's v1 exactly and log purchases directly from the image page; add the journey features to v1 with a ranked cut line; move them all to stage 2.
- **Decision:** The PRD (`_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-10-28/prd.md`) supersedes the brief where they differ. Added to v1: batch upload with batch settings and shared keywords, draft and publish with background generation and a one-editor-at-a-time lock on each image and batch, a cart and checkout without payment or invoices, a ZIP download, a client dashboard with My images and Find images, an action log, place names derived offline from GPS, and a fixed search test. Changed: the price comes from the licence type (USD, one type in v1) and the image is only free or paid; a filename match shows both images side by side and staff keep both or discard; client copies drop all location data (coordinates and structured place fields, refining D-011) but keep camera data and date taken; generated metadata is English in v1; accessibility follows the Norwegian public-sector rules (WCAG 2.1 A and AA). Dropped from v1: PDF invoices and the invoicing view (the staff transaction log can show paid licences only). Each FR is tagged spine, v1 or cut-first, and the cut-first items have a fallback.
- **Rationale:** The user's reasoning: these features must be included to make the app usable, and v1 is still narrower than the original brief (versioning, near-duplicates, branding and backups stay out). The cut line keeps the teacher's minimal flow safe if the schedule slips.
- **Consequences:** The brief gets a note that the PRD supersedes it. The access tests follow the PRD's access table. The data model stores a currency code on every price and treats licence types as records. Architecture must provide an offline reverse geocoder and an edit lock.
- **Trace:** PRD run folder `_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-10-28/` (`.memlog.md`, `review-rubric.md`), session log for 2026-10-28 PRD session

## D-023: A new PRD run with a rollout gate after v1
- **Date:** 2026-11-04
- **Status:** Accepted
- **Context:** The user asked to redo the PRD of 2026-10-28 at higher rigor, with the same product thinking, and to count the agency's real rollout alongside the graded deliverable. An audit against the inputs found gaps in that PRD, listed in the new addendum. The brainstorm's 72-hour setup link had also become 7 days in the PRD session with no decision recording it.
- **Alternatives:** A blank restart, an in-place update or validating first, against a new run with the old PRD as input. For rollout: build the rollout needs into v1, against a separate gate after v1. For place names: always sending them to the AI, against a per-batch setting. For publishing: requiring a title and alt text (the draft), against a warning only.
- **Decision:** The PRD in `_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-04/` replaces the PRD of 2026-10-28 and refines D-011 and D-022. (1) A Rollout Gate (RG-1 to RG-14) must be met before real data enters the system; v1 stays on sample data, so D-009 holds. The real library is expected to hold 5,000–50,000 images. (2) A per-batch setting decides whether the AI receives place names, on by default. (3) Images can be published with missing metadata, with a warning, though it is not recommended; pages fall back to the title or "Untitled image". An image cannot be published while it is uploading, queued or generating, and retry works on drafts only. (4) Clients search text and keywords only in v1. A later version adds map search, so every image keeps its coordinates and place name, and one rule decides whether a client may see them. Client copies stay free of location data even then. (5) Setup links expire after 7 days. (6) WCAG 2.1 A and AA is the project's own target, not a stated legal requirement, since Uutilsynet's page does not settle whether a gated B2B portal is covered (changes D-022).
- **Rationale:** The rollout gate, place-name setting, publishing rule, map search and library size are the user's decisions. The gate keeps v1 achievable by 2026-12-05 while recording what real use requires. Client copies stay location-free because a map needs no location in the files, and D-011's reason still applies.
- **Consequences:** The old PRD and the brief point to the new PRD, and the addendum maps old FR IDs to new ones. v1 gained requirements, and the 45–65 h estimate is out of date, so v1 must be re-estimated and the [v1] FRs ranked at sprint planning. Legal points in the rollout gate still need checking against primary sources. How client map search works is Open Question 5.
- **Trace:** PR #31 (`docs/prd-v2`, commit `67de10a`), PRD run folder (`.memlog.md`, `reconcile-inputs.md`, `review-rubric.md`), [session log](sessions/2026-11-04-prd-high-effort.md)

## D-024: Follow the accessibility target whatever the legal scope, and defer the remaining legal checks past v1
- **Date:** 2026-11-04
- **Status:** Accepted
- **Context:** The legal research of 2026-11-04 could not settle whether an invitation-only B2B portal falls under the universal-design rules. It suggested asking Uutilsynet in writing, asking Anthropic how its DPA applies to a Norwegian exporter, having a legal reviewer look at the unresolved questions, and re-checking the pending legislation before rollout. It also found that FR-19's warn-and-publish rule can fail WCAG 1.1.1, because an image can go live with its title or "Untitled image" as alt text.
- **Alternatives:** Ask Uutilsynet first and let the answer decide, against following the target either way. For alt text: block publishing when it is missing (Claude's recommendation), against keeping warn and publish.
- **Decision:** (1) The app follows NFR-5's WCAG 2.1 A and AA target whether or not the law covers the portal, so the Uutilsynet question is not needed. (2) FR-19 stays as decided in D-023: missing alt text warns and does not block. The PRD states this as a known exception to the target. (3) The remaining checks are out of scope for v1 and may be picked up later: Anthropic's DPA and retention, the legal reviewer's questions, and the re-check of Prop. 41 LS and the Norwegian AI Act bill.
- **Rationale:** The user's reasoning: accessibility matters to them regardless of the legal answer, and the other checks do not belong in this project's v1. The user kept warn and publish when asked directly, rejecting Claude's recommendation to block.
- **Consequences:** An image published without alt text can fail WCAG 1.1.1, so v1 does not fully meet its own target in that case. Staff review of AI alt text remains the main control. V1 stays on sample data (D-009), and the Rollout Gate still applies before real data enters the system, so the deferred questions remain unanswered there. RG-9 must be reworded, because it still asks for Uutilsynet's confirmation. NFR-5 and RG-9 change when the research recommendations are applied to the PRD with `bmad-prd`; the PRD has not been changed yet.
- **Trace:** Run folder `_bmad-output/planning-artifacts/research/domain-ai-images-privacy-accessibility-legal-2026-11-04/` (`research.md`, `.memlog.md`), `.logs/marthekalland3/990-2026-11-04-08-40-59-legal-research.md`, session log for the 2026-11-04 legal research session

## D-025: Apply the legal research to the PRD, with four conflicts resolved
- **Date:** 2026-11-04
- **Status:** Accepted
- **Context:** The legal research of 2026-11-04 recommended changes to the PRD (V-1, V-2, RG-3, RG-4, RG-5, RG-6, RG-9, new RG-15 and RG-16, NFR-3, the addendum table), and D-024 changed some of them. Four recommendations conflicted with existing text or with D-024.
- **Alternatives:** V-1: no names at all, against allowing names written in the image or given in metadata. RG-4: anonymise at once and list the retention periods beside it, against anonymising when the period ends. The checks D-024 defers: Open Questions only, against keeping them in the gate. RG-9: say nothing about FR-19, against management accepting the exception.
- **Decision:** (1) The prompt tells the model not to state or infer sensitive attributes and never to work out who a person is from their appearance. Names written in the image or given in metadata stay usable. (2) Records the law requires stay unchanged for their retention period and are anonymised when it ends; other licence records are anonymised at once. (3) The checks D-024 defers stay in the Rollout Gate (RG-3, RG-5, RG-6, RG-16). (4) FR-19 stays warn and publish, and management explicitly accepts NFR-5's known exception in RG-9 before rollout. The remaining recommendations are applied as the report states them, without the Uutilsynet question.
- **Rationale:** The user chose Claude's recommendation on all four. Names keep staff search working as in prompt v2. Immediate anonymising can't be squared with keeping invoices in their original format. Nothing in the gate is built for v1, and management can still accept skipping an item. Management's acceptance makes the legal cost of FR-19 a stated choice at rollout.
- **Consequences:** v1's prompt becomes v3, which has not been piloted, so Open Question 3 now asks for an English check that includes the pilot's images of people. RG-5's licensing block covers images whose subject is an identifiable person, and how incidental people are treated is left to the legal basis chosen in advance. Those two points, and the conditional wording of the WCAG 2.0 minimum in NFR-5, were Claude's calls, flagged to the user, who changed none of them.
- **Trace:** PR #34, commit `4184767`, [session log](sessions/2026-11-04-prd-legal-update.md), [legal research](../../_bmad-output/planning-artifacts/research/domain-ai-images-privacy-accessibility-legal-2026-11-04/research.md)

## D-026: Final deadline 2026-12-15, with about 130 hours for everything
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** D-019 set an own target of 2026-12-05. On 2026-11-18 planning was still running, with no code yet, and the teacher's PRD feedback asked for the hours actually available.
- **Alternatives:** Keep 2026-12-05 and cut scope hard; plan against the final deadline.
- **Decision:** v1 is planned against the final deadline, 2026-12-15. About 130 hours remain from 2026-11-18, covering the rest of planning, building, delivery and the reflection report. About 87 hours of that are for building. Coding starts 2026-11-22. The 2026-12-05 target no longer applies.
- **Rationale:** The user's own estimate of time left. The budget split (about 13 h planning, 7 h delivery, 10 h reflection report, 13 h buffer) was Claude's estimate, accepted by the user.
- **Consequences:** The PRD's Release Stages and priority table are built on this budget. `project-plan.md` still has the old calendar and should be updated at sprint planning.
- **Trace:** PR #37, commit `7654134`, [session log](sessions/2026-11-18-prd-feedback-revision.md), [PRD 2026-11-18](../../_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/prd.md)

## D-027: The app and its tests run in Docker
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** The teacher's PRD feedback asked which operating systems are supported, since NFR-1 promised a run from "a clean machine" and the metadata research had not tested Windows.
- **Alternatives:** Run on the host and list the supported systems; run everything in containers.
- **Decision:** The app, its tests and every tool they need (such as ExifTool) run in Docker with Compose v2. It is developed on macOS, and CI builds and tests it on x86 Linux. NFR-1 now starts from "a machine with Docker installed".
- **Rationale:** The user's choice. With containers the host system does not matter, and the README's commands are the same everywhere.
- **Consequences:** The reason the metadata research preferred `exiftool-vendored` (no hand install) no longer applies, so the architecture can choose the metadata library on its merits. The architecture must handle Windows line endings in scripts (`.gitattributes`) and differences between Apple Silicon and x86. Building the images needs network access; running does not.
- **Trace:** PR #37, commit `7654134`, [session log](sessions/2026-11-18-prd-feedback-revision.md), NFR-1 and the addendum's metadata contract

## D-028: IIM values are shortened safely, and XMP keeps the full value
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** IPTC-IIM limits fields in bytes (title 64, description 2000, keyword 64), and æøå take two bytes each in UTF-8. The 11-04 addendum left the shortening to the architecture, and the teacher asked for it to be settled before then.
- **Alternatives:** (A) XMP and EXIF only, no IIM. (B) Write IIM, shortened by the app. (C) Cap the agency fields at the IIM byte limits.
- **Decision:** B. The app shortens IIM values at the last whole word that fits, or at the last whole character if the first word alone is too long, so IIM always holds valid UTF-8 and is declared as UTF-8. A keyword over 64 bytes is left out of IIM only. XMP and EXIF always hold the full value. A is the fallback if time runs short.
- **Rationale:** Claude's recommendation, accepted by the user. B keeps FR-34's promise for about an hour of work. C was rejected because byte limits confuse staff.
- **Consequences:** FR-34 and SC-16 (a test with 40 "æ"). The rubric review caught that the first wording ("at a whole word") contradicted SC-16; it was fixed before the commit.
- **Trace:** PR #37, commit `7654134`, [session log](sessions/2026-11-18-prd-feedback-revision.md), FR-34, SC-16

## D-029: The spine is the MVP, the rest is ranked, and a checkpoint draws the cut line
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** The teacher's feedback (4.1, 4.5) said the [v1] FRs had no order and that compound tags such as "[spine; side-by-side is cut-first]" made stories unclear. The old 2026-11-22 checkpoint could not be met.
- **Alternatives:** The teacher's example MVP list, or the existing spine. For the tags: split FRs into a/b IDs, keep the IDs and split only in a table, or give the split parts new numbers.
- **Decision:** The spine is the minimum usable v1 (about 75 h). Five FRs are planned after it (FR-9, FR-14, FR-16b, FR-38a, FR-31; about 10.5 h). Ranks 6–22 are bonus, built in rank order only if hours remain, each with a fallback. FRs with two tags are split into a/b IDs. The tags are [spine], [planned], [bonus] and [stretch]. The checkpoint is 2026-11-30: if the spine runs, the cut line is drawn and the freeze date set; if not, a reduced spine applies. The first stories build a thin slice through the whole spine.
- **Rationale:** The user chose the spine as the MVP and the 30 November checkpoint. Claude proposed the ranking, and the user moved the cut line from after rank 6 to after rank 5, so FR-25 Revoke became a bonus. The freeze date is set at the checkpoint, at the user's wish, rather than Claude's suggested 2026-12-08. The thin slice and the reduced spine came from the rubric review.
- **Consequences:** Epics and stories follow the ranks. SCs for bonus FRs apply only if those FRs are built. Each cut at the checkpoint gets its own D-entry.
- **Trace:** PR #37, commit `7654134`, [session log](sessions/2026-11-18-prd-feedback-revision.md), the PRD's Release Stages

## D-030: The Rollout Gate moves to its own file
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** The teacher's feedback (4.2) said the Rollout Gate made up about a quarter of the PRD and hid what v1 must finish.
- **Alternatives:** Move it to the addendum; move it to its own `rollout-gate.md`.
- **Decision:** `rollout-gate.md` in the PRD run folder holds RG-1 to RG-16 in full and the questions for the agency. The PRD keeps one line per item with its owner.
- **Rationale:** Claude's recommendation, accepted by the user. The gate is a sign-off checklist for agency management and a legal reviewer, while the addendum holds background for UX and architecture.
- **Consequences:** The RG owners were drafted by Claude and accepted by the user. The parts that shape v1 stay in NFR-3 and NFR-9.
- **Trace:** PR #37, commit `7654134`, [session log](sessions/2026-11-18-prd-feedback-revision.md), [rollout-gate.md](../../_bmad-output/planning-artifacts/prds/prd-g53-kalland-2026-11-18/rollout-gate.md)

## D-031: Designsystemet as the UI component system
- **Date:** 2026-11-18
- **Status:** Accepted (settled by D-038: Designsystemet React)
- **Context:** The UX work (`bmad-ux`) needed a component library to design against. The user wanted Designsystemet (Digdir, designsystemet.no) and a custom theme on top of it. `architecture/technology.md` names shadcn/ui with Tailwind.
- **Alternatives:** Designsystemet with a custom theme; shadcn/ui as `technology.md` names it; no system.
- **Decision:** All UX mocks are built on Designsystemet (CSS 1.23.0, since 1.24.0 was less than two weeks old). The theme will be generated with its theme builder or `designsystemet.config.json`. The stack choice in `technology.md` is settled in the architecture step.
- **Rationale:** This was the user's choice. Its accessibility focus fits the PRD's WCAG 2.1 AA requirement, it ships CSS and React packages, and it is themeable.
- **Consequences:** `DESIGN.md` tokens will map to Designsystemet's theme tokens. Some components (tabs, dropdown placement, the character counter) need `@digdir/designsystemet-web` or `-react` at build time. If architecture keeps shadcn/ui, the UX spec must be reconciled.
- **Trace:** PR #38, commit `6f47061`, [session log](sessions/2026-11-18-ux-design-round-1-2.md), `_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/.memlog.md`

## D-032: Anthropic's frontend-design skill as a project skill
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** The user asked about adding more design skills for the UX stage and asked Claude to install `frontend-design` from Anthropic's skills repo. That repo's `example-skills` plugin bundles 12 skills.
- **Alternatives:** Install the whole `example-skills` plugin at user level; copy only `frontend-design` into `.claude/skills/`; use no extra skill.
- **Decision:** Only `frontend-design` (Apache-2.0, from `anthropics/skills` commit `e4bb5d9`, 2026-11-16) is copied into `.claude/skills/frontend-design/` with its licence. The Anthropic marketplace was also added to the user's Claude Code settings.
- **Rationale:** Claude's call, explained to the user afterwards. The bundle has a shadcn-based builder that clashes with D-031 and a second `skill-creator`. Keeping the skill in the repo makes it versioned and traceable.
- **Consequences:** The renderer subagents read the skill. Updates are manual: copy a newer version from the marketplace clone when needed.
- **Trace:** PR #38, commit `b3bfdbd`, [session log](sessions/2026-11-18-ux-design-round-1-2.md)

## D-033: Library edits are saved explicitly; upload drafts autosave
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** In UX round 2 the user rejected autosave in the Library inspector and asked for an Edit step and a Save changes button. When the spines were distilled, the subagent found that PRD FR-17 said "Edits are saved automatically".
- **Alternatives:** Update the PRD to match the UX; keep the PRD's autosave everywhere.
- **Decision:** An image in the Library is edited with view mode → Edit → Save changes or Cancel. Leaving with unsaved changes opens a dialog with Save changes, Discard and Keep editing. Drafts in the upload review keep autosave. The FR-18 edit lock starts when the user chooses Edit and ends on Save changes, Cancel or Discard, on leaving, or after 15 minutes idle. PRD FR-17 and FR-18 and the addendum are updated.
- **Rationale:** The user's choice: an extra step before changing an image that may already be published, and no silent saves. Upload drafts are work in progress, where saving as you type helps.
- **Consequences:** Two save models, by surface. Stories for FR-17 must cover both, plus the unsaved-changes dialog. SC-10 (edit locks) follows the new lock start.
- **Trace:** PR #40, commit `c627ed3`, [session log](sessions/2026-11-18-ux-design-round-3.md), `EXPERIENCE.md` "Editing and saving"

## D-034: No client ownership of public images in v1
- **Date:** 2026-11-18
- **Status:** Accepted
- **Context:** The user wanted staff to link clients to public images too, so that an image can belong to one client and still be for sale to others. In the PRD, only restricted images have a client list, and a public image is "own" only through a licence.
- **Alternatives:** A: staff grant a 0 USD licence ("Owned by"), which leaves the access table unchanged. B: a client list on public images, which changes FR-21 and access table rows A1–A3. C: leave it out of v1.
- **Decision:** C. Nothing is added to v1. If it comes later, A is the preferred model. The PRD addendum's data-model table now says a licence records how it came about (purchase, free download or granted by staff) and may have no contact.
- **Rationale:** The user expects very few real cases. A can be added later without changing the access rules, if the licence record allows it from the start.
- **Consequences:** The architecture step should give the licence record a source field and allow a licence without a contact. The inspector shows the client picker for Restricted only.
- **Trace:** PR #40, commit `c627ed3`, [session log](sessions/2026-11-18-ux-design-round-3.md), `.memlog.md`

## D-035: Licence text has no visible version; the accepted text is stored with each licence
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** The more-screens mock showed "Standard commercial use, text version 2" at checkout and on the receipt. The PRD (FR-33, FR-40) keeps "the licence text as accepted" but says nothing about version numbers. The mock's licence text was placeholder text written by the renderer.
- **Alternatives:** No visible version, with a snapshot per licence; a visible version number; an "updated <date>" label.
- **Decision:** No version number or date is shown anywhere. Each licence stores a snapshot of the text the contact accepted. In Settings, saving a new licence text says it applies to new licences only. The licence text in mocks, prototype and seed data is labelled sample text; the agency's legal reviewer writes the real text before launch (RG-6).
- **Rationale:** User's choice. Clients only need the text they accepted, which the snapshot gives them. A counter would add a field and a concept without a user need.
- **Consequences:** The licence record needs a text snapshot field (architecture). Seed data marks the text as a sample.
- **Trace:** PR #42, [session log](sessions/2026-11-20-ux-finalize-prototype.md), `_bmad-output/planning-artifacts/ux-designs/ux-g53-kalland-2026-11-18/.memlog.md`

## D-036: Shared batch metadata and a "Licensed images" concept are out of v1
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** When the user reviewed the clickable prototype, they asked for two things. First, batch settings that set the same title, description and alt text on every photo. Second, a clearer split for clients between "My images" and "Licensed images". Both would change the PRD: FR-9 and FR-11 for the first, and FR-28, FR-33 and the access wording for the second.
- **Alternatives:** Add both to v1; add them later.
- **Decision:** Both are out of v1. Batch settings stay as they are: visibility, price, the AI and place-name options, and batch keywords. Client navigation and access wording stay as in the PRD and the UX spines.
- **Rationale:** User's choice, to protect the remaining hours before the 2026-12-15 deadline.
- **Consequences:** No PRD change. Both can come back as "Later" items.
- **Trace:** PR #42, [session log](sessions/2026-11-20-ux-finalize-prototype.md), UX memlog entry of 2026-11-20

## D-037: No licence-type filter on staff Licences while v1 has one licence type
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** While reviewing the prototype, the user asked whether the staff Licences page needs a licence-type filter. v1 has one licence type, standard commercial use (FR-23).
- **Alternatives:** Show the filter disabled; hide it until a second licence type exists.
- **Decision:** Hide it. The Licences filters stay client, date range and paid only. A licence-type filter is added when a second licence type exists.
- **Rationale:** User's choice. A filter with one option adds no value, and a disabled control needs a reason next to it.
- **Consequences:** No PRD change. EXPERIENCE.md (IA, Licences row) records the rule. The Licences story should not build the filter.
- **Trace:** PR #43, [session log](sessions/2026-11-20-ux-prototype-feedback.md), UX memlog entry of 2026-11-20

## D-038: Next.js full-stack TypeScript with Designsystemet React
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** The architecture step had to choose the stack. The teacher advises one common, well-documented stack with local file storage, no more complex than needed. `technology.md` (the teacher's example) uses FastAPI + Next.js + Caddy + Redis + Supabase. The user had little FastAPI experience and no preference, wanted cheap or free options, and Vercel was mentioned in class. D-031 left Designsystemet vs shadcn/ui open.
- **Alternatives:** (A) Django 6.1 + HTMX + Designsystemet CSS and web components; (B) Next.js full-stack TypeScript + Designsystemet React; (C) FastAPI + React SPA; (D) FastAPI + HTMX.
- **Decision:** (B). One Next.js 16 app (Node 26 LTS) with Designsystemet React, a worker process from the same code and image, and PostgreSQL. ExifTool through `exiftool-vendored`, as the metadata research recommended for Node. Vercel is not a v1 target; hosting is chosen at RG-1.
- **Rationale:** The user's choice. Claude recommended (A), because Django has login, sessions, CSRF, translations and migrations built in. The user preferred (B) for correct-by-construction Designsystemet markup and ARIA, `exiftool-vendored`, and the many Next.js libraries and examples, and accepted building auth and access rules with them. (C) and (D) were ruled out: two codebases, or Django's built-ins lost. Vercel's 4.5 MB request limit and lack of a long-running worker do not fit 50 MB uploads or background generation.
- **Consequences:** Auth, CSRF on route handlers, the ORM, translations and the job queue are chosen and wired by us (D-039, D-040). Designsystemet versions follow the two-week rule (1.24.0, not 1.24.1). The spine must fix where access and session checks live (D-041).
- **Trace:** PR #45, `_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/.memlog.md`, [session log](sessions/2026-11-20-architecture-stack-and-boundaries.md)

## D-039: Own small session module instead of an auth library
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** Login has exact rules: no sign-up or email, staff-issued setup links (single-use, 7 days, a new link cancels the old), status checked on every request (S1, S2), a new password ends other sessions, 8 hours idle ends a session, and messages tested word for word.
- **Alternatives:** Better Auth (admin plugin, reset token used as setup link); an own module following the Lucia guide; Auth.js.
- **Decision:** An own module: a sessions table, a random token in an httpOnly cookie stored hashed, argon2 password hashes, a setup-link table. Only this module touches sessions, cookies, password hashes and setup links.
- **Rationale:** Claude's recommendation, accepted by the user. The feature set is small and exact, so a library would mostly be switched off and its default routes locked down. Auth.js pushes email-and-password login toward JWT, which cannot honour S1, S2 or "end other sessions" cleanly.
- **Consequences:** We own the security code and test each rule. A later switch to Better Auth stays at about half a day to a day, because only the auth module and its tables change.
- **Trace:** PR #45, [session log](sessions/2026-11-20-architecture-stack-and-boundaries.md)

## D-040: Drizzle as the database layer
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** The Next.js stack (D-038) needs an ORM and migrations on PostgreSQL.
- **Alternatives:** Drizzle; Prisma.
- **Decision:** Drizzle (`drizzle-orm`, `drizzle-kit` migrations).
- **Rationale:** Claude's recommendation, accepted by the user. The access rules and S5 (one active licence, as a partial unique index), `ON CONFLICT` for double submits and queue locking read most clearly close to SQL. Prisma's npm `latest` tag pointed to an 8.0 release candidate on 2026-11-20.
- **Consequences:** One data-access style across modules; the schema lives in TypeScript.
- **Trace:** PR #45, [session log](sessions/2026-11-20-architecture-stack-and-boundaries.md)

## D-041: A modular monolith with domain modules, built in vertical slices
- **Date:** 2026-11-20
- **Status:** Accepted
- **Context:** Every story follows the code organisation, and shared rules (the access table, one active licence, no location data in client copies) must exist once (NFR-2a).
- **Alternatives:** Domain modules (modular monolith); use-case slices as code structure; technical layers (`components/`, `services/`, `repositories/`).
- **Decision:** Domain modules in `src/modules/<domain>`, with stories delivered as vertical slices through routes and the modules they need. Five rules: routes are thin and only modules touch the database; a module's public API is its `index.ts`; one owning module per table; the `access` module alone decides what a client may see, download or buy; reads in Server Components, form changes through Server Actions, file traffic through Route Handlers that check the request origin themselves.
- **Rationale:** Proposed by Claude and accepted by the user after asking how it differs from vertical slices. Use-case slices would repeat the shared rules; technical layers spread one feature across many folders.
- **Consequences:** The architecture spine states these rules. The access module's exact shape is still open in the run's memlog.
- **Trace:** PR #45, [session log](sessions/2026-11-20-architecture-stack-and-boundaries.md)

## D-042: One access condition in SQL, and access tests through real routes
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** D-041 left the access module's shape open. Every client list, count, page and file must agree on what a client may see, and SC-1 promises tests "through the same routes users hit".
- **Alternatives:** One SQL condition "visible to client X" vs load images and decide with if/else per image; full matrix through routes vs module-level tests plus one representative route test per kind (which would have needed an SC-1 change).
- **Decision:** One SQL condition plus computed own/canDownload/canBuy, used by every client-facing read; client routes get a fixed `ClientImage` view with no location or staff fields. The A1–A13 matrix and read S-rules run as table-driven HTTP tests over one seed fixture; mutation S-rules run at the module function the Server Action calls, plus one browser test each. SC-1 is unchanged.
- **Rationale:** One place that can be wrong instead of one per page; lists, counts and pages cannot disagree. HTTP-level tests are cheap once the fixture and `loginAs` helper exist, and they back the most important criterion directly.
- **Consequences:** The first auth story builds the shared fixture and `loginAs`. Spine AD-6, AD-7.
- **Trace:** PR #47, [session log](sessions/2026-11-23-architecture-spine.md), [spine](../../_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md)

## D-043: The image table is the job queue for AI generation
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** FR-15 (background generation) is a bonus; without it images are processed while the upload page waits. Both must share one code path, and after a restart every image must end ready or failed.
- **Alternatives:** pg-boss or graphile-worker (own job tables) vs the image's own processing state as the queue.
- **Decision:** The worker claims queued images with `FOR UPDATE SKIP LOCKED` and a lease; generation runs in three steps (claim, call the provider outside any transaction, save only if the token matches and the image is still a draft). One `generateMetadata` function is called inline without FR-15 and by a worker service with it.
- **Rationale:** A queue library keeps a second record of job state that can drift from the image's state. The three-step shape came from the reviewer gate, which found that one transaction would hold a row lock through a 30 s call.
- **Consequences:** Without FR-15, interrupted images become failed at app start. Spine AD-12.
- **Trace:** PR #47, [session log](sessions/2026-11-23-architecture-spine.md), [spine](../../_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md)

## D-044: Local file storage behind one interface; client copies built on demand and checked for location data
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** FR-35/FR-36 forbid location data in anything a client receives; the addendum settles local storage for v1, with cheaper separate storage wanted later (RG-1).
- **Alternatives:** Cache client copies per metadata revision vs build on demand; trust the stripping step vs read every client file back against the location checklist.
- **Decision:** A `FileStore` interface used only by the media module, local disk in v1. Thumbnails and previews are made once with no metadata and checked once; client and staff copies are built per download (about a second for 50 MB, accepted by the user) and each client copy is checked before it is sent; a hit fails closed.
- **Rationale:** No stale copies or cache cleanup; an S3-compatible store later is one new implementation. The read-back check turns FR-36 into a testable guarantee.
- **Consequences:** Spine AD-15 to AD-17.
- **Trace:** PR #47, [session log](sessions/2026-11-23-architecture-spine.md), [spine](../../_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md)

## D-045: Place names from a committed GeoNames extract
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** FR-13 needs an offline place-name lookup; the addendum left the data set and its credit to the architecture.
- **Alternatives:** An npm offline geocoder (downloads GeoNames on first use, so network at runtime); Kartverket municipality boundaries (Norway only, needs PostGIS); a trimmed GeoNames extract.
- **Decision:** A kept script builds a compressed GeoNames extract (Norwegian populated places with municipality and county, world cities over 15,000), committed with its download date and loaded into Postgres by the migrate service; nearest place within a radius in SQL. GeoNames (CC BY 4.0) is credited in the README, beside the data and on the staff help page.
- **Rationale:** No network at runtime (D-027). GeoNames already has Norway's 15 counties from 2024, checked on 2026-11-23.
- **Consequences:** Spine AD-23.
- **Trace:** PR #47, [session log](sessions/2026-11-23-architecture-spine.md), [spine](../../_bmad-output/planning-artifacts/architecture/architecture-g53-kalland-2026-11-20/ARCHITECTURE-SPINE.md)

## D-046: Client copies keep the EXIF orientation tag
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Client copies keep the original pixels and only FR-35's whitelist of metadata. Orientation was not on the whitelist, so portrait camera photos would arrive sideways.
- **Alternatives:** Keep the Orientation tag; or rotate and re-encode the pixels, losing quality and the "original pixels untouched" rule.
- **Decision:** Keep EXIF Orientation as a technical tag. Derived files are auto-oriented before stripping. FR-35 updated, with an entry in the addendum's "Changes from the architecture".
- **Rationale:** Orientation is not location data; keeping it costs nothing and keeps downloads lossless.
- **Consequences:** The PRD edit was made directly, not through `bmad-correct-course` as the PRD's release-stages section asks; whether to run it is an open item.
- **Trace:** PR #47 (commit `4b030f6`), [session log](sessions/2026-11-23-architecture-spine.md)

## D-047: Generated keywords carry a category in prompt v3
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The UX groups generated keywords by FR-12's seven categories with "(n of 15)", but the pilot's output schema returns a flat keyword list.
- **Alternatives:** Add a category to the v3 output schema; or drop the grouping from the UX.
- **Decision:** The v3 schema returns keywords as `{term, category}`; categories are stored on AI keyword rows. Embedded, shared and hand-written keywords sit in their own group.
- **Rationale:** Cheap before the AI story is built, costly after; v3 is not piloted yet anyway.
- **Consequences:** Prompt v3 must be piloted before relying on it (PRD Open Question 3). EXPERIENCE.md updated. Spine AD-10, AD-21.
- **Trace:** PR #47, [session log](sessions/2026-11-23-architecture-spine.md)

## D-048: A paid image's price comes from its licence type
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** PRD FR-23/FR-40 price a paid image by its licence type, set in Settings; the UX showed an amount field on each image. The cart and checkout re-check must compare one price.
- **Alternatives:** Price on the licence type (PRD); or a per-image amount (UX), which needed a PRD change.
- **Decision:** An image stores only free or paid; the amount is the licence type's current price. The image's access controls show it read-only with a link to Settings. Cart lines store the licence type and the price the contact saw.
- **Rationale:** Follows the PRD and gives display, cart and checkout one source.
- **Consequences:** EXPERIENCE.md and DESIGN.md updated; the mockups and prototype still show the old field (the spec wins). Spine AD-18, AD-19.
- **Trace:** PR #47 (commit `4b030f6`), [session log](sessions/2026-11-23-architecture-spine.md)

## D-049: The architecture spine is final after a five-reviewer gate
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The spine is the contract every story builds against, mostly by Claude. A draft written by the same session that coached it misses its own holes.
- **Alternatives:** Finalize after a self-check; or run independent reviewers first.
- **Decision:** Five reviewer subagents ran in parallel (PRD reconcile, UX/addendum reconcile, checklist, version check, adversarial). All findings were fixed or put to the user, and the spine was marked final with AD-1 to AD-24. Versions are pinned at least two weeks old.
- **Rationale:** The reviewers found real holes the draft had: guards missing in Server Actions, a lost update that could give a revoked client access again, images stuck without FR-15, a wrong AI input size, three pins that broke the two-week rule, and starter defaults that fight the design.
- **Consequences:** Stories cite AD IDs. Next step: `bmad-create-epics-and-stories`.
- **Trace:** PR #47 (commit `edec73f`), [session log](sessions/2026-11-23-architecture-spine.md), review reports in `reviews/` next to the spine

## D-050: Epics start with a thin slice; stories run spine → planned → bonus inside each epic
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The PRD wants a thin slice through the whole spine first and a checkpoint on 2026-11-30 (SC-3 in mock mode), and it ranks the non-spine FRs for a cut line. BMad's epic rules want epics by user value that never depend on a later epic.
- **Alternatives:** Epics by area only (no slice, so the checkpoint flow comes late); epics by tier (spine / planned / bonus), which mixes unrelated features in one epic; a slice epic followed by area epics with tier order inside each.
- **Decision:** Epic 1 is the thin slice (9 stories, ending in the SC-3 e2e test). Epics 2–6 complete one area each (accounts, upload and metadata, finding images, licensing and downloads, administration); Epic 7 makes the app ready for the examiner. Inside each epic, stories run spine → planned → bonus with the PRD rank, and a separate build order in `epics.md` follows the tiers across epics. FR-38b (activity list) moved from Epic 4 to Epic 6 during story writing, because it lists downloads that only the action log (FR-42a) records.
- **Rationale:** Keeps the checkpoint question answerable early and lets the cut line be drawn by dropping stories at the bottom of the rank list, not by restructuring epics. Moving FR-38b avoids an epic depending on a later one; its rank (20, after FR-42a's 8) keeps the build order unchanged.
- **Consequences:** 7 epics, 56 stories, each with a "Traces to" line (FR / AD / UX-DR / SC, tag, estimate, fallback). Sprint planning must follow the build order, not the epic order. Epics 1, 3 and 4 all touch the Library Details panel; accepted, since later epics extend the slice instead of rebuilding it.
- **Trace:** PR #49 (commit `4854c8d`), [session log](sessions/2026-11-23-epics-and-stories.md), `_bmad-output/planning-artifacts/epics.md`

## D-051: Client search also matches alt text
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** PRD FR-28 said client search matches title, description and keywords; architecture AD-6 lists title, description, alt text and keywords. Found while extracting requirements for the epics.
- **Alternatives:** Keep the PRD wording and change AD-6; follow AD-6 and align the PRD.
- **Decision:** Follow AD-6. FR-28 now says title, description, alt text and keywords; a row in the PRD addendum's "Changes from the architecture" table records it.
- **Rationale:** Alt text is an agency field clients already see on the image page, so matching it reveals nothing, and one client field set keeps `buildSearchCondition` simple.
- **Consequences:** Story 4.4 tests client search over alt text. The PRD was edited directly, like FR-35 earlier, so it belongs in the open question of whether such alignments go through `bmad-correct-course`.
- **Trace:** PR #49 (commit `2d7c332`), [session log](sessions/2026-11-23-epics-and-stories.md)

## D-052: Story estimates exceed the PRD's spine budget; nothing is cut before the checkpoint
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Estimating each story (tests and the per-story routine included) puts the spine at about 99 h, against 75 h in the PRD and about 87 h of build time in total; Epic 1 alone is about 45 h against the PRD's 35–40 h before the checkpoint. Most of the gap is Epic 1 and UX surfaces the PRD's per-FR estimates did not price.
- **Alternatives:** Cut now (all bonus ranks and the UX cut candidates; the spine would still be about 92 h); or keep the stories and decide at the checkpoint with real hours.
- **Decision:** Cut nothing now. `epics.md` gets an hours table and three spine cut candidates with fallbacks: 3.6 Files that need you come first (~2.5 h), 4.7 Image walls adapt to the screen and the viewer (~2 h), and the drawer and breakpoint work in 1.3 (~2 h).
- **Rationale:** The estimates are rough on both sides. Epic 1's actual hours on 2026-11-30 show which estimates hold, and the PRD's checkpoint process (cut line by rank, reduced spine if the slice fails) already handles the outcome.
- **Consequences:** At the checkpoint, compare Epic 1's actual hours with ~45 h, then draw the cut line. Each cut gets its own D-entry; PRD changes go through `bmad-correct-course`.
- **Trace:** PR #49, [session log](sessions/2026-11-23-epics-and-stories.md), "Hours and cut candidates" in `epics.md`

## D-053: The tests run as their own Compose project, always on the mock, with a guarded test-database reset
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.1 needs one README test command that runs Vitest against a freshly migrated test database and Playwright against `app-test`, shows both outputs and fails when a test fails (NFR-1, AD-7). The spec preferred a single `docker compose up --exit-code-from e2e`. The review also found that test containers inherited `AI_PROVIDER` and a real `ANTHROPIC_API_KEY` from a local `.env`, and that the reset (which drops the schema) only checked that the test URL differed from `DATABASE_URL`.
- **Alternatives:** (A) one `compose up --exit-code-from e2e`; (B) two `compose run` steps in the dev project; (C) two `compose run` steps in a separate project `crm-dam-test`, preceded by `down -v`.
- **Decision:** (C). The README test command runs `down -v`, then `run --rm --build unit`, then `run --rm --build e2e`, all with `-p crm-dam-test --profile test`; CI runs the same steps plus lint and typecheck. Test file directories are tmpfs, so they are empty on every start. The test containers always use `AI_PROVIDER=mock` with an empty key. The reset refuses unless the target database name ends in `_test` and differs from `DATABASE_URL`.
- **Rationale:** (A) was tried: Compose aborted when Vitest exited 0, then hung after Playwright passed. A separate project has its own database volume, so a test run never stops or touches the dev stack. Forcing the mock keeps tests free and offline whatever `.env` holds; the `_test` rule is a positive check before a destructive reset.
- **Consequences:** The test command is one long line of three Compose calls; the test stack stays up after a run until `down -v`. Later stories add tests to the same `unit` and `e2e` services; access tests (AD-7) reuse the same reset.
- **Trace:** PR #51, Story 1.1, [spec](../../_bmad-output/implementation-artifacts/spec-1-1-the-app-starts-from-one-command.md), [session log](sessions/2026-11-23-1-1-app-starts-from-one-command.md)

## D-054: Log out is the one Server Action without a role guard
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The story 1.2 spec says every page, Server Action and Route Handler calls a guard first, except the public Login page, the root redirect and `/api/health`. Log out is a Server Action used by both roles. `requireStaff()` refuses contacts and `requireContact()` refuses staff. Both guards send an expired session to Login instead of letting the user leave.
- **Alternatives:** (A) no guard; Log out calls `auth.endCurrentSession()`, which acts only on the caller's own cookie; (B) a new `requireAnyRole()` guard used by Log out; (C) two Log out actions, one per role guard.
- **Decision:** (A). `endCurrentSession()` deletes the session behind the caller's cookie and clears the cookie, and does nothing without one. Log out is added to the spec rule's exceptions.
- **Rationale:** Log out takes no input, reads no data and can end only the sender's own session, so a guard would protect nothing. (B) and (C) add code whose only effect is to block logging out of an expired or deactivated session. The AI (bmad-build implementation subagent) proposed the exception; the user accepted it after the review.
- **Consequences:** Any other Server Action or Route Handler without a guard still breaks the rule. A new exception needs its own D-entry. If Log out later does more than end the caller's session (e.g. `images.releaseLocksOf`, AD-5), it must use the guard's Actor rather than trust the cookie alone.
- **Trace:** PR #53, Story 1.2, [spec](../../_bmad-output/implementation-artifacts/spec-1-2-staff-and-contacts-log-in-and-out.md) (Implementation Notes), `src/app/_components/actions.ts`, [session log](sessions/2026-11-23-1-2-staff-and-contacts-log-in-and-out.md)

## D-055: The Graphite theme is generated with the Designsystemet 1.24 CLI, with every DESIGN.md role pinned as an override, and the CSS is committed
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.3 requires the Graphite theme "generated from `designsystemet.config.json`". DESIGN.md's config sample uses the pre-1.24 nested shape (`main`/`support`), and the role values in DESIGN.md came from the 1.23 theme builder in the mockups. In a scratch run, the 1.24.0 CLI generated other values from the same base colours (accent-hover `#36393e` instead of `#1D1F24`, text `#2a2c2e` instead of `#202124`). The deprecated `@digdir/designsystemet-theme` package is no option (architecture review F9).
- **Alternatives:** (A) the 1.24 CLI with flat `colors`, status colours in `overrides.severity`, and every DESIGN.md Colors-table role pinned in `overrides.colors.<color>.<token>.light` plus `overrides.focus`; generated CSS committed; (B) accept the CLI's 1.24 values and update DESIGN.md to match; (C) hand-write the `--ds-*` variables in CSS, without the CLI.
- **Decision:** (A). New dev dependency `@digdir/designsystemet` 1.24.0 (CLI), script `npm run theme:build`; `src/styles/theme/graphite.css` is generated and committed, never edited by hand. `src/styles/theme/theme.test.ts` checks each role against the generated CSS. Also added: `@digdir/designsystemet-react` and `-css` 1.24.0 (stack table) and `@axe-core/playwright` 4.14.0 (pinned in the spine) for the axe scans.
- **Rationale:** (A) keeps both DESIGN.md (whose contrast table was checked against its values) and the AC's "generated from the config". (B) would change approved, contrast-checked colours. (C) breaks the AC and loses the generated full scales. Committing the CSS keeps builds reproducible and the diff reviewable. Claude found the shape and value differences while planning; the user approved the spec.
- **Consequences:** Changing a colour means editing the config and running `theme:build`, then committing both. Nothing in CI yet checks that the committed CSS matches the config (deferred in `deferred-work.md`). `designsystemet.config.json` sits in the repo root, which the CLI expects but CLAUDE.md's "no loose files in the root" does not list as an exception; still open.
- **Trace:** PR #54, Story 1.3, [spec](../../_bmad-output/implementation-artifacts/spec-1-3-staff-and-client-shells-in-the-graphite-theme.md), `designsystemet.config.json`, [session log](sessions/2026-11-23-story-1-3-shells.md)

## D-056: Story 1.3 ships Overview as a contact tab, with placeholder Upload and Find images pages
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.3's AC lists the tabs "built so far": staff Library and Upload, contacts Find images. `/upload` (1.4) and `/find-images` (1.8) did not exist yet, and contacts land on `/overview`, which the AC does not list, so their landing page would have no current tab.
- **Alternatives:** (A) the AC's tabs exactly, with placeholder pages; (B) the AC's tabs plus Overview for contacts, with placeholder pages; (C) only tabs whose pages exist (Library; Overview), adding Upload and Find images in 1.4 and 1.8.
- **Decision:** (B). Staff tabs Library and Upload; contact tabs Overview and Find images. `/upload` and `/find-images` are guarded placeholder pages with a one-line empty state until 1.4 and 1.8 replace them. Before filters exist, the Library sidebar holds a "Filters" heading and one muted line.
- **Rationale:** The user's choice of the three options Claude presented. It matches EXPERIENCE.md's IA (Overview is a main-nav tab), gives the landing page an `aria-current` tab, and lets the drawer AC be tested now.
- **Consequences:** Two placeholder pages and a placeholder sidebar line must be removed or replaced in stories 1.4, 1.8 and the Library filter story. Both placeholder pages are on the axe scan list and have cross-role 403 tests.
- **Trace:** PR #54, Story 1.3, [spec](../../_bmad-output/implementation-artifacts/spec-1-3-staff-and-client-shells-in-the-graphite-theme.md) (Decisions), [session log](sessions/2026-11-23-story-1-3-shells.md)

## D-057: Upload rows are created by a Server Action, then each file goes as a raw-body PUT, one at a time, outside the proxy
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** AD-11 requires the image row (`uploading`) before the file is sent, and AD-4 sends file traffic through Route Handlers. The architecture leaves the transport open (multipart or raw body, concurrency). Server Actions cap bodies at 1 MB, and the existing `src/proxy.ts` would cap request bodies at 10 MB (architecture review F11), while files may be 50 MB.
- **Alternatives:** Multipart POST with row creation in the same request; raw-body PUT per file; parallel or sequential sending; raising the proxy's body limit instead of excluding the route.
- **Decision:** A Server Action creates the batch (if needed) and all rows at once; the browser then sends each file as the raw `application/octet-stream` body of `PUT /api/images/<id>/file`, one file at a time. The route is excluded from the proxy matcher (anchored to exactly that path), and checks `Origin` against `APP_ORIGIN`.
- **Rationale:** A raw body streams straight to `tmp/` with the hash computed in-stream, never buffered; an abort surfaces as a stream error that triggers cleanup. Rows-first gives each file a visible row at once. Sequential sending keeps the first cut simple; the parallel queue is AD-13 / Story 3.1.
- **Consequences:** Story 3.1 replaces the sequential loop with the queue provider. Any future route under `/api/images/<id>/file` gets no request-path header from the proxy. A test uploads a > 10 MB PNG to prove the exclusion works.
- **Trace:** PR #56, Story 1.4, [spec](../../_bmad-output/implementation-artifacts/spec-1-4-staff-upload-an-image-and-the-library-stores-it-safely.md) (Design Notes), [session log](sessions/2026-11-23-story-1-4-upload.md)

## D-058: The Upload page keeps the current batch in the URL (`/upload?batch=<id>`)
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Until Story 3.1 adds sidebar batch lists, file rows only lived in the browser; a reload would empty the page although the drafts are stored.
- **Alternatives:** (a) browser-only rows, lost on reload; (b) the batch id in the URL, with the server rendering that batch's stored rows.
- **Decision:** (b), the user's choice. After the first file is added, the URL becomes `/upload?batch=<id>` (replace, no navigation). A reload renders the batch's stored rows; rows still `uploading` show the lost-connection message, since nothing sends them any more. Rejected files are not stored, so they do not survive a reload. A batch id that is not a UUID, does not exist or belongs to another staff user gives a fresh page.
- **Rationale:** Losing the list on reload looks like lost uploads. It costs one read function and one page branch.
- **Consequences:** Story 3.1's batch lists can link to the same URL.
- **Trace:** PR #56, Story 1.4, [spec](../../_bmad-output/implementation-artifacts/spec-1-4-staff-upload-an-image-and-the-library-stores-it-safely.md) (Decisions), [session log](sessions/2026-11-23-story-1-4-upload.md)

## D-059: Derived files are WebP (thumbnail ≤ 480 px, preview ≤ 800 px), and embedded metadata is read XMP first, then IPTC-IIM, then EXIF
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** AD-16 fixes the preview at ≤ 800 px and the ICC-only rule but gives no thumbnail size or format. The metadata research gives the write mapping per field but no read precedence.
- **Alternatives:** JPEG or PNG derived files per source type; a 52 px thumbnail (the file-row size only); other read orders.
- **Decision:** Thumbnail and preview are auto-oriented WebP that keep only the ICC profile, ≤ 480 px and ≤ 800 px on the long edge. Fields are read XMP → IIM → EXIF (title `dc:title` → `ObjectName`; description `dc:description` → `Caption-Abstract` → `ImageDescription`, keeping line breaks; alt text `AltTextAccessibility`, cut to 250; keywords `dc:subject` → `Keywords`, deduplicated case-insensitively), all stripped of control characters.
- **Rationale:** WebP keeps alpha for PNGs and stays small; 480 px serves the later image walls on high-density screens. XMP holds full values while IIM may be truncated (research § C).
- **Consequences:** Thumbnail responses are `image/webp`. Library wall stories can reuse the thumbnail as is.
- **Trace:** PR #56, Story 1.4, [spec](../../_bmad-output/implementation-artifacts/spec-1-4-staff-upload-an-image-and-the-library-stores-it-safely.md) (Code Map), [session log](sessions/2026-11-23-story-1-4-upload.md)

## D-060: The AI provider port carries the file name as its own field, and the AI input is made in memory
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** AD-21 defines the port input as AI image, media type, metadata text and output language. AD-22 makes the mock pick fixtures and fail on demand by file name, which is not in that input. AD-16 lists the AI input as a derived file but not where it lives.
- **Alternatives:** put the file name in the metadata text (a real model would get it too); key fixtures on the original's hash (the port receives the derived image, not the original); store the AI input under `derived/` at upload.
- **Decision:** The port input gains `filename`, read only by the mock; real adapters ignore it. Media makes the AI input (auto-oriented, ≤ 1568 px, sRGB JPEG, no metadata) in memory from the stored original for each run and never stores it. The mock fails as `unavailable`; an unknown `AI_PROVIDER` also fails as `unavailable` until the Claude adapter (Story 3.5).
- **Rationale:** File names can carry client names and are noise for a model; keeping the name out of the text keeps the Claude adapter clean. Making the input on demand avoids another stored file and lets retry (3.9) remake it.
- **Consequences:** Story 3.5's adapter must not forward `filename`. Seed fixtures in Story 1.7 are keyed by the seed image's file name.
- **Trace:** PR #57, Story 1.5, [spec](../../_bmad-output/implementation-artifacts/spec-1-5-uploaded-images-get-ai-metadata-from-the-mock-provider.md) (Design Notes), [session log](sessions/2026-11-23-story-1-5-ai-metadata.md)

## D-061: A Failed upload row shows the Failed tag only until Story 3.2
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.5 makes images end `failed` when generation fails; FR-16a wants a plain reason, and Story 3.2 owns the exact NFR-7 message with one reason per error category.
- **Alternatives:** the NFR-7 message with one generic reason now; all seven per-category reasons now.
- **Decision:** In Story 1.5 a Failed row shows the Failed tag, with the embedded title (or "Untitled image") over the file name and no message line. The failure reason is stored in `images.failure_reason`.
- **Rationale:** Keeps 1.5 to the AI pipeline; the reason copy is written once, in 3.2.
- **Consequences:** Until 3.2, staff see that generation failed but not why.
- **Trace:** PR #57, Story 1.5, [spec](../../_bmad-output/implementation-artifacts/spec-1-5-uploaded-images-get-ai-metadata-from-the-mock-provider.md) (Decisions), [session log](sessions/2026-11-23-story-1-5-ai-metadata.md)

## D-062: The restricted client list is cleared when an image leaves Restricted
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.6 review found that saving an image as Public or Internal kept its `image_clients` rows hidden; switching back to Restricted brought the old clients back with their old `addedAt`, so AD-6's "visible since" would be wrong for them. The spec did not settle it.
- **Alternatives:** keep the hidden list for convenience when switching back.
- **Decision:** `saveAccess` deletes the image's restricted list whenever visibility is saved as anything other than Restricted, and ignores `added`; re-added clients get a fresh `addedAt`.
- **Rationale:** Matches how `visibleToAllSince` is reset when an image leaves Public; no hidden state.
- **Consequences:** Staff re-pick clients after switching back to Restricted.
- **Trace:** PR #59, Story 1.6, [spec](../../_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md) (Decisions, Spec Change Log), [session log](sessions/2026-11-23-story-1-6-publish.md)

## D-063: The Library's unsaved-changes dialog is deferred to Story 3.4
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** UX-DR-20 asks for a "You have unsaved changes" dialog when leaving Library edit mode with changes; Story 1.6's ACs do not.
- **Alternatives:** build it in 1.6 (about 1 h more).
- **Decision:** Defer it to Story 3.4, when metadata fields join edit mode. Until then, selecting another tile or page while editing drops the edits without asking.
- **Rationale:** In 1.6 edit mode holds only three access controls; the dialog matters more once metadata is edited.
- **Consequences:** Logged in `deferred-work.md`; 3.4 must add it.
- **Trace:** PR #59, Story 1.6, [spec](../../_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md) (Decisions), [session log](sessions/2026-11-23-story-1-6-publish.md)

## D-064: The seed creates the licence type on every start
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The seed ran only on an empty `users` table, so databases seeded before Story 1.6 would never get the "Standard commercial use" licence type that paid prices come from.
- **Alternatives:** a data migration; requiring a database reset.
- **Decision:** `seedIfEmpty` calls `licences.ensureStandardLicenceType` before the users check. It is idempotent and serialised with an advisory lock.
- **Rationale:** Seed data goes through module functions (AD-3), never migrations; no reset needed for existing dev databases.
- **Consequences:** With `SEED_ON_START=true`, every start makes sure the licence type exists; the rest of the seed still runs only once.
- **Trace:** PR #59, Story 1.6, [spec](../../_bmad-output/implementation-artifacts/spec-1-6-staff-publish-an-image-with-its-visibility-and-price.md), [session log](sessions/2026-11-23-story-1-6-publish.md)

## D-065: The sample library uses the developer's own photos
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.7 needs 20–40 freely usable images in the repo (not Unsplash or Pexels). CLAUDE.md says not to commit large binary files.
- **Alternatives:** CC0 or public-domain images from other sources; releasing the own photos under CC0.
- **Decision:** The 22 seed images are the developer's own phone photos, at most 1600 px and under 500 KB each (8.1 MB in total). Camera metadata is stripped, except GPS, City and Country on the two location test files and an EXIF thumbnail on one file. The licence is "Photos by Marthe Kalland, © all rights reserved, used only as sample data in this repo". The originals stay outside the repo. The book-cover photo was dropped because its cover shows a swastika; photos with children (no clear faces), a signed painting and 3M samples were kept.
- **Rationale:** The story allows the user's own photos. The licence keeps the rights with the photographer, since CC0 cannot be taken back. The size budget keeps the repo small.
- **Consequences:** `fixture.test.ts` checks the budget (at most 40 files, under 500 KB each, at most 1600 px) and which files keep metadata. New seed images must follow `SOURCES.md`.
- **Trace:** PR #62, Story 1.7, [spec](../../_bmad-output/implementation-artifacts/spec-1-7-the-examiner-starts-with-a-sample-library.md), [session log](sessions/2026-11-23-1-7-sample-library.md)

## D-066: The image seed has its own gate, and `archiveImage` comes before Story 4.2
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The users seed runs only on an empty `users` table, so dev databases seeded earlier would never get the sample images. Access row A11 needs an archived image, archiving arrives in Story 4.2, and the seed may not write to the database directly.
- **Alternatives:** seed images only together with the users; leave A11 out until 4.2.
- **Decision:** `seedSampleLibrary` runs when the `images` table is empty, independent of the users check, under the seed's advisory lock. A minimal `archiveImage(actor, id)` in the images module (published → archived, one conditional update, no UI) seeds A11.
- **Rationale:** Existing dev databases get the library without a reset. The story's acceptance criteria name A11, and 4.2 can reuse the function for its UI.
- **Consequences:** The first start on an empty database takes about 40 s longer. An interrupted first start leaves a partial library until `docker compose down -v`. The e2e database is always seeded, so the empty Library page is no longer tested end to end (deferred-work.md).
- **Trace:** PR #62, Story 1.7, [spec](../../_bmad-output/implementation-artifacts/spec-1-7-the-examiner-starts-with-a-sample-library.md), [session log](sessions/2026-11-23-1-7-sample-library.md)

## D-067: The two location test images carry hand-written public positions
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** Story 1.7 needs a JPEG with GPS and city fields and a PNG with location data. The developer's phone photos (D-065) have GPS tags, but every one is empty, so no photo holds a real position.
- **Alternatives:** find other photos with real GPS; leave the location cases out of the seed.
- **Decision:** `IMG_20260720_144130024.jpg` gets Stortorget, Tromsø (69.6489 N, 18.9553 E) and City "Tromsø", Country "Norway". `IMG_20260720_122021652.png`, taken at Polaria, gets Polaria (69.6431 N, 18.9481 E) and the same place fields. Both positions are approximations of public places, written with `exiftool`. The PNG was converted from the JPEG with `pngquant` (256 colours) to stay about 1600 px and under 500 KB.
- **Rationale:** The empty tags mean nothing private is published, and public positions near where the photos were taken make the location tests realistic without revealing where the developer has been.
- **Consequences:** `SOURCES.md` should say that the positions were added as test data. Refines D-065, which reads as if the phone recorded the GPS.
- **Trace:** session log [2026-11-23-seed-image-prep-and-worktrees.md](sessions/2026-11-23-seed-image-prep-and-worktrees.md), Story 1.7, PR #62

## D-068: The client image page is the Find images wall with `?image=`, and access reads what it needs itself
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** The Story 1.8 ACs test an "image page" for 404, but the UX gives clients no separate image page (the Details panel opens on the wall). The access module must also price images and give the file routes a file without creating module cycles.
- **Alternatives:** a dedicated `/find-images/[id]` route; call `licences.currentLicenceType` from access; let the images module serve contact files.
- **Decision:** The client image page is `/find-images?image=<id>`, as in the staff Library; a hidden or bad id gives the global Not found page (404). Access reads the current licence type itself (same oldest-first query, with a test that the two agree), because licences will call access (AD-3). `ClientImage` carries the latest `fileVersionId`, and the file routes go from `getClientImage` straight to `media.openDerivedFile`.
- **Rationale:** Keeps "the panel never navigates away", gives one place that decides visibility, and avoids an access ↔ licences or access ↔ images cycle.
- **Consequences:** Story 1.9 adds the licence branch to `ownedBy` as one more `or` term. The Not found page is rendered outside the client shell.
- **Trace:** PR #64, Story 1.8, [spec](../../_bmad-output/implementation-artifacts/spec-1-8-a-contact-finds-the-images-their-client-may-see.md), [session log](sessions/2026-11-23-1-8-contact-finds-images.md)

## D-069: Own tiles show "Yours to download" before download exists
- **Date:** 2026-11-23
- **Status:** Accepted
- **Context:** A free image restricted to the contact's client (A4) is own. UX-DR-13/15 give own tiles a tick and "Yours to download", but download arrives only in Epic 5.
- **Alternatives:** show the tick with "Free" until download ships.
- **Decision:** The user chose to show the tick and "Yours to download" now; the panel has no Download button until Epic 5.
- **Rationale:** Matches the UX spec, so Epic 5 only adds the button.
- **Consequences:** Until Epic 5 the caption promises an action the panel does not offer yet.
- **Trace:** PR #64, Story 1.8, [session log](sessions/2026-11-23-1-8-contact-finds-images.md)

## D-070: Clients e2e runs last as its own Playwright project
- **Date:** 2026-11-25
- **Status:** Accepted
- **Context:** The Story 2.1 e2e test sets the seeded client Nordlys Sykkel AS inactive to prove that its logged-in contact is refused (S2). Other e2e specs log in as Nordlys's contact Emil, and Playwright runs specs in parallel, so they could fail while Nordlys is inactive.
- **Alternatives:** Use a factory-made client and contact instead of a seeded one; run the whole suite serially; give the clients spec its own Playwright project that depends on the `app` project.
- **Decision:** `clients.spec.ts` runs as a third Playwright project, `clients`, after `seeded library` and `app`. Its `try/finally` sets Nordlys active again even if an assertion fails.
- **Rationale:** The e2e test exercises the seeded data the examiner uses, keeps the rest of the suite parallel, and adds one line of config.
- **Consequences:** Any later spec that changes a seeded client's or user's status belongs in this last project, or must use factory rows. The README describes the three projects.
- **Trace:** Story 2.1, PR #68, commit `a3e8006`, session log `sessions/2026-11-25-story-2-1-staff-create-and-manage-clients.md`

## D-071: Contacts: phone on users, unique email as the double-submit guard
- **Date:** 2026-11-25
- **Status:** Accepted
- **Context:** Story 2.2 needs an optional phone for contacts, which the data model did not have, and contact creation must not make duplicates on a double submit (Conventions: Idempotency).
- **Alternatives:** Phone in a separate contact-details table, or on `users`. For idempotency: a form nonce stored on `users` (as `clients.form_nonce` in Story 2.1), or the existing unique index on `lower(email)`.
- **Decision:** A nullable `users.phone` column (migration 0008). The unique email is the natural key: a repeated submit is refused as a duplicate email and creates nothing. Add/Edit contact are their own pages, like Add/Edit client (chosen by the user at spec approval).
- **Rationale:** One column is the smallest change and stays with the table `accounts` owns. The conventions use a unique constraint where a natural key exists; a nonce is only for creates without one.
- **Consequences:** A double submit shows "This email is already used by another user." on the second request after the first succeeded. Staff users can also carry a phone if Story 2.6 needs it.
- **Trace:** Story 2.2, `story/2.2-staff-add-and-manage-contacts`, spec `spec-2-2-staff-add-and-manage-contacts.md`, session log `2026-11-25-story-2-2-staff-add-and-manage-contacts.md`

## D-072: Setup links: hashed single-use tokens in the path, shown on the Add contact page
- **Date:** 2026-11-25
- **Status:** Accepted
- **Context:** Story 2.3 needs a way for contacts to set their own password, and the app sends no email (FR-4, AD-5). Staff must see the link right after creating a contact, and the token is a credential that must never be stored or logged in clear.
- **Alternatives:** After Add contact, redirect to the client page and show the link under the new row as in the mockup (the token would have to survive the redirect, e.g. in a short-lived cookie, and would reappear on reload); keep the token in the URL fragment so the server never sees it (needs a client round trip to check the link on open).
- **Decision:** A `setup_links` table owned by auth stores only the SHA-256 of a 256-bit token, with `expires_at` (7 days), `used_at` and `cancelled_at`. Links are `${APP_ORIGIN}/setup/<token>`; Next's dev request log ignores `/setup/` paths and the page sends no Referer. Issuing a link locks the user row and cancels earlier unused links; using one is a conditional update. The Add contact page does not redirect after a save; it shows the link with Copy and "Back to <client>". "New setup link" on each contact row shows its link under the row.
- **Rationale:** The token only ever leaves the server in the action response, so no cookie or redirect carries it. Path tokens match the mockup and keep the page a plain server-rendered form. The row lock and conditional update are tested under parallel calls.
- **Consequences:** Story 2.6 reuses `issueSetupLink` for staff users. Used, cancelled and expired rows are kept. A check that Next's request log hides `/setup/` paths is deferred (deferred-work.md).
- **Trace:** Story 2.3, PR #70, `_bmad-output/implementation-artifacts/spec-2-3-contacts-set-their-password-from-a-setup-link.md`, session log `sessions/2026-11-25-story-2-3-contacts-set-password-from-setup-link.md`

## D-073: Role-separation guard tests discover routes and exports from the source
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 2.4 must prove that no contact reaches a staff route, action or module function, and keep catching new ones in later epics (AD-5, AD-7, S6). Story 2.1 left `accounts.createClient` exported with no Actor (deferred-work.md).
- **Alternatives:** A hand-kept list of staff URLs and functions (silently misses new ones); moving the seed-only functions out of the modules' public API (seed and test factories would reach into module internals); requiring client pages to hold none of the staff data names (cannot pass: the root layout sends the whole messages file, where they are keys); sending client pages only their own messages (a layout change outside the story).
- **Decision:**
  - The e2e test reads `src/app` and calls every staff page and staff Route Handler method as a contact (403, no data), with an Ida control. It checks every client page for staff data.
  - A Vitest test classifies every module export as staff-only, contact-only or exempt with a reason, and calls the role-checked ones with the wrong role.
  - Static tests require every Server Action and Route Handler method to start with its route group's guard.
  - `createClient`, `createUser`, `setPassword` and `ensureStandardLicenceType` stay exported as seed/test-only and exempt. A test fails if `src/app` imports them or any module's internal files (except `shared`).
  - Client pages may hold a staff data name only as often as the public Login page does (the user's choice in review).
- **Rationale:** Discovery from source makes a new unguarded route, action or export fail by name without anyone remembering to list it. The exemptions are checked, not trusted.
- **Consequences:**
  - New module exports must be classified, and new dynamic segments and client pages need a test value.
  - The e2e image copies `src/app`.
  - The seed clients carry staff notes.
  - The open item to send client pages only their own messages is in `issues.md`.
- **Trace:** Story 2.4, PR #73, `_bmad-output/implementation-artifacts/spec-2-4-contacts-can-never-reach-staff-routes-or-data.md`, session log `sessions/2026-11-29-2-4-contacts-never-reach-staff-routes.md`

## D-074: Upload batch workspace: derived batch names, any staff opens any batch, the upload queue in the staff layout
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 3.1 turns Upload into a batch workspace. Batches have no stored name until batch settings (Story 3.7, planned). The AC lets any staff user open any batch, while Story 1.4 only let the owner open their own. Uploads must keep going while staff visit other pages, and leaving the app while files upload must ask first.
- **Alternatives:**
  - Batch name:
    - A: derive it from the start time;
    - B: add a nullable `name` column now (a migration);
    - C: use the first file's name.
  - Adding files to another staff user's batch: allow it, or keep the owner rule.
  - Logging out during an upload, which the review found does not ask (a Server Action, so no `beforeunload`):
    - revert and replan with a browser confirm or a Designsystemet dialog;
    - or defer it.
- **Decision:**
  - Batches are named "Batch from 29 Nov, 10:31" in Oslo time, with the owner's name in front for other staff's batches. Nothing is stored (option A, the user's choice); Story 3.7 keeps this as the fallback.
  - Any staff user opens any batch, but only the owner adds files: other staff get no drop bar, and `createUploadRows`/`completeUpload` still refuse them.
  - The upload queue (`UploadQueueProvider`) lives in the staff layout and uploads with XHR to show a percentage per file. Closing or reloading the tab mid-upload asks first.
  - The to-do list, the progress legend and the batch list count with one pure function.
  - The logout prompt is deferred (the user's choice).
- **Rationale:**
  - A derived name needs no migration and changes nothing for 3.7.
  - Keeping the owner rule is the smallest change that meets the AC.
  - A layout-level provider is the only place where client state survives moving between staff pages.
  - The logout gap is narrow, and fixing it means replanning the shared shell, so it was deferred rather than reverting a passing implementation.
- **Consequences:**
  - `images.listBatches` is a new staff-only export.
  - `router.refresh()` runs after each uploaded file, on whichever staff page is open.
  - In `deferred-work.md`: the logout prompt, an upload timeout, an own upload running in a second tab, and an e2e test of the disabled Publish button.
- **Trace:** Story 3.1, PR #74, `_bmad-output/implementation-artifacts/spec-3-1-staff-follow-a-batch-on-the-upload-page.md`, session log `sessions/2026-11-29-3-1-follow-a-batch-on-upload-page.md`

## D-075: Story 3.2 scope and wording: failed drafts, failure reasons, duplicate selection
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 3.2's AC says a failed image's fields "can be filled in by hand", but field editing is Story 3.3. The AC also asks for "one plain reason per error category", without wording. The planning docs left both open. A rejected duplicate row exists only in the uploader's browser, so it cannot be selected through `?image=`.
- **Alternatives:** Hand-filling: (a) leave it to 3.3 and only prove that a failed draft can be published, or (b) build a minimal editor in 3.2. Duplicate selection: a URL key for the local row, or client-only state beside the URL selection.
- **Decision:** (a), chosen by the user; the 3.3 spec gets a failed-draft case. The seven reasons as proposed and accepted by the user: `auth` "the AI service did not accept the API key", `rate_limit` "the AI service is busy right now", `timeout` "the AI service took too long to answer", `unavailable` "the AI service could not be reached", `refused` "the AI service declined to describe this image", `invalid_output` "the AI service gave an answer that could not be used", `interrupted` "the app restarted before it finished". A duplicate row is selected with a browser-local `?duplicate=<row key>`.
- **Rationale:** A separate editor would duplicate 3.3's autosave and validation, roughly doubling a ~1.5 h story. A URL key keeps one selection model (the row link toggles it), and the key has no meaning after a reload, just like the rejected row itself (AD-11).
- **Consequences:** Story 3.3 must cover filling in a failed draft. The reasons are tested word for word in `uploads.test.ts`. Row keys carry a per-mount prefix, so a stale `?duplicate=` never matches a newer row.
- **Trace:** PR #75, [spec 3.2](https://github.com/IBE160-2026/G53-kalland/blob/main/_bmad-output/implementation-artifacts/spec-3-2-problem-files-are-explained-identical-files-and-ai-failures.md), [session log](sessions/2026-11-29-3-2-problem-files-explained.md)

## D-076: Place name as one `images.place_name` column, added in Story 3.3; a `slow` mock hook for tests
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 3.3's AC makes place name editable on Upload, but `images` had no place-name column. The architecture plans separate place, municipality, county and country columns for bonus Story 3.10 (GeoNames), which may be cut. Separately, the read-only state of a queued or generating draft could not be tested end to end, because the mock AI finishes at once and e2e tests have no database access.
- **Alternatives:** (1) Add one nullable `place_name` text column now. (2) Leave place name out of 3.3 until 3.10. For the test: a component test setup (none exists), or a mock hook.
- **Decision:** (1): migration `0010_place-name` adds a nullable `images.place_name`, edited by staff via `updateDraftField`; Story 3.10 later fills the same column and adds the other columns. `ClientImage` is unchanged, so clients never get it. The mock provider waits 4.5 s longer (`SLOW_EXTRA_MS`) when the file name contains `slow`, like the existing `fail` hook.
- **Rationale:** The user chose (1) so 3.3 meets its AC in full whether or not 3.10 is built. The hook is the smallest way to make the "Not ready" matrix row testable.
- **Consequences:** 3.10 must write `place_name` rather than add a competing column. A file named `*slow*` is slower with the mock in development too (documented in the README). Coordinates and place name stay staff-only.
- **Trace:** Story 3.3, spec `spec-3-3-staff-review-drafts-with-autosave.md`, commit `3d988d3`, PR #76, session log `sessions/2026-11-29-3-3-review-drafts-with-autosave.md`

## D-077: Library Save changes is one `saveImageEdits` call; access is sent only when it changed
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 3.4 adds the FR-17 metadata fields to the Library's Edit mode next to visibility, clients and price, which `saveAccess` already saved with the loaded `version`. Two saves with one version would conflict with each other, and the story asks for all changed fields in one call (AD-10).
- **Alternatives:** (1) Keep `saveAccess` and add a separate metadata save. (2) One `images.saveImageEdits` call that saves metadata and access in one transaction, always sending the access settings. (3) As (2), but sending access only when visibility, price or clients changed.
- **Decision:** (3). `saveImageEdits` runs one conditional UPDATE on `version` (metadata also requires processing ready or failed), then the shared internal `applyAccess`, keyword removals and adds. `saveAccess` stays as a thin wrapper for the seed. `saveAccessAction` is replaced by `saveImageEditsAction`. Save changes with nothing changed leaves edit mode without a write.
- **Rationale:** One call and one version per Save changes. Review found that (2) let a retry after a stale save write back another tab's visibility and price; sending access only when changed stops that, and skipping empty saves avoids needless version conflicts in other tabs, including Upload autosave.
- **Consequences:** Story 3.13 (edit locks) adds its lock check to `saveImageEdits` and `updateDraftField`. Browser back/forward is not guarded by the Unsaved-changes dialog (review, rejected as low).
- **Trace:** Story 3.4, spec `spec-3-4-staff-edit-any-image-in-the-library.md`, commits `73043bb`, `95ce1c4`, PR #77, session log `sessions/2026-11-29-3-4-edit-any-image-in-library.md`

## D-078: Claude adapter on the Anthropic SDK with max_tokens 16,000; prompt stays v3 after the hand run
- **Date:** 2026-11-29
- **Status:** Accepted
- **Context:** Story 3.5 adds the Claude provider behind the AD-21 port. The spec fixed the model, effort, timeout and retries (D-021, AD-21) but left the SDK version and `max_tokens` open, and the story asked for a hand run of prompt v3 on the pilot images (PRD Open Question 3).
- **Alternatives:** `max_tokens` 4,000 as in the pilot, or 16,000; a runner script or the app itself for the hand run; changing the prompt to v4 after the run, or keeping v3.
- **Decision:** `@anthropic-ai/sdk` pinned at 1.14.0, a new client per call with the key passed explicitly, 30 s timeout, `maxRetries: 0`, structured output with the app's schema, `max_tokens` 16,000. The hand run goes through the app (user's choice). The prompt stays v3.
- **Rationale:** Review showed that 4,000 tokens can be used up by thinking at `high`/`xhigh`/`max`; 16,000 leaves room while the 30 s timeout still bounds each call. The hand run (18 of 20 images) gave valid answers for all 18, kept the people rule on 07–09 and named no place from coordinates; the keyword and alt-text overruns are left to Story 3.8's output checks, which apply to every provider.
- **Consequences:** `AI_EFFORT` above `medium` works without cut-off answers but costs more per image. A prompt change later bumps `PROMPT_VERSION` to v4. Images 11 and 12 are run after the location-check fix (#78).
- **Trace:** PR #79, story 3.5 spec, session log [2026-11-29-3-5-claude-prompt-v3](sessions/2026-11-29-3-5-claude-prompt-v3.md)

## D-079: Library search uses ILIKE substring matching, measured at 500 images
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 4.1 had to choose the matching technique inside `buildSearchCondition` (AD-6): ILIKE or Postgres full-text. The deciding factor was the measured 1 s target at 500 images and 10 clients (NFR-4, SC-9).
- **Alternatives:** ILIKE `%term%` with no index; ILIKE with a `pg_trgm` GIN index (needs a migration); Postgres full-text (`tsvector`, needs a language configuration and a migration).
- **Decision:** ILIKE substring matching with escaped `\ % _`, AND over terms and OR over fields, with keywords matched through `EXISTS`. No index and no migration. `scripts/generate-scale-data.ts` (`npm run scale`) is the repeatable, manual check; it is not run in CI.
- **Rationale:** On 2026-11-30 (Docker on a MacBook, Postgres 18.7, 500 images, 4,418 keywords), the worst of 10 searches run 5 times each was 19 ms (ten one-letter terms); "drone city winter" took 17 ms. Substring matching finds part of a word ("win" → "winter") and needs no language configuration for Norwegian place names. Full-text would stem English words but miss partial words.
- **Consequences:** Story 4.4 reuses the same builder with the client field set. If the library grows well past the v1 scale, the next step is a `pg_trgm` GIN index (migration), measured with the same script before considering full-text. Story 7.2 records the README numbers.
- **Trace:** PR #83, story 4.1 spec (Implementation Notes), session log [2026-11-30-4-1-staff-search-and-filter](sessions/2026-11-30-4-1-staff-search-and-filter.md)

## D-080: Archive accepts finished drafts, and Archive and Restore need no confirmation
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 4.2's acceptance criterion says "a published or draft image" can be archived, but `archiveImage` only accepted published images. A draft that is still uploading, queued or generating holds a generation lease, and the generation save requires `status = 'draft'`. The more-actions menu also needed a rule on whether Archive and Restore ask first (UX-DR-46 lists the confirm dialogs).
- **Alternatives:** Archive any draft; archive published images only; archive drafts only once processing is `ready` or `failed`. For confirmation: a confirm dialog for Archive (or both), or none.
- **Decision:** Archive accepts a published image, or a draft whose processing is `ready` or `failed`; any other draft gets "This image is still being processed. Archive it when it is ready." Restore returns an image to published if `publishedAt` is set, else to draft (AD-8). Neither action has a confirm dialog; the status line says "Image archived" / "Image restored".
- **Rationale:** Archiving a draft mid-generation would leave it stuck in `generating` (the generation's save would no longer match the row). Both actions can be undone in one click, and UX-DR-46 does not list them among the dialogs, so a confirmation would only add a step.
- **Consequences:** On the Upload page an archived draft that was never published is counted under the batch's "Published" (`batch-progress.ts` maps `archived` → `published`); left as is for now and recorded as an open item. Story 3.12 (discard a draft) remains the only way to remove a never-published draft.
- **Trace:** PR #84, story 4.2 spec (Boundaries), session log [2026-11-30-4-2-archive-restore-and-access](sessions/2026-11-30-4-2-archive-restore-and-access.md)

## D-081: Staff views keep "None" for empty fields
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 4.3's acceptance criterion says "empty fields are left out" on the staff image page. The Library Details panel (Story 3.4) shows "None" for an empty description, alt text, keywords and date taken, and the image page reuses that panel, so both views change or neither does.
- **Alternatives:** (a) Leave empty fields out in the panel and the page, word for word as the criterion says. (b) Keep "None" in staff views, and apply "left out" to client views.
- **Decision:** (b). Staff views keep "None"; for staff, "left out" means no empty sections (Place and "How the metadata was made" stay hidden when empty). Client views leave empty fields out (EXPERIENCE.md, Story 4.5).
- **Rationale:** Staff need to see at a glance which metadata is missing before publishing; clients only need what is there.
- **Consequences:** Story 4.5's client panel leaves empty fields out; the staff panel and page do not.
- **Trace:** PR #85, story 4.3 spec (Boundaries), session log [2026-11-30-story-4-3-image-full-page](sessions/2026-11-30-story-4-3-image-full-page.md)

## D-082: The image page's Back keeps the Library place; the review change was applied on top
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** In Story 4.3's review, both the Blind Hunter and the Edge Case Hunter found that "Back to Library" always went to plain `/library`, so staff lost their search, filters, page and selected image. The spec did not say where Back goes (an intent gap). The BMad build workflow's rule for an intent gap is to undo the code and rebuild it from the amended spec.
- **Alternatives:** Back to plain `/library`, or back to the view it was opened from. For the process: a strict loopback (undo and rebuild), or apply the answer on top of the reviewed code.
- **Decision:** The open link carries the Library's search, filters and page; the page rebuilds the Back address from them with `libraryHref` (never a raw URL) and selects the image. A shared address with none of them backs to plain `/library`. The change was applied on top of the reviewed code, and the deviation from the workflow is recorded in the spec's Spec Change Log.
- **Rationale:** Opening an image from a search is the everyday use, and losing the search costs staff time. Everything else had passed review and the full test suites, so rebuilding it would only repeat work.
- **Consequences:** Library tiles always carry `page`, so the open link from the wall does too. In a later story, an intent gap found in review may likewise be settled on top when the rest of the change has passed review; this is decided per case and recorded in the spec.
- **Trace:** PR #85, story 4.3 spec (Spec Change Log, review finding 1), session log [2026-11-30-story-4-3-image-full-page](sessions/2026-11-30-story-4-3-image-full-page.md)

## D-083: The client Price filter filters by the image's price tier
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 4.4 adds a Price filter (Free / Paid) for contacts. A client sees its own paid images (A3, A6, A8, A10, A12) as "Yours to download", not with a price, so it was unclear which choice they should match.
- **Alternatives:** (a) by the image's price tier; (b) by what the client would pay, so own images match neither; (c) three choices, Free, Paid and Yours.
- **Decision:** (a). Free = free tier and Paid = paid tier, also for own images.
- **Rationale:** It is simple and works like the staff Library filter. "Only my images" already covers the own-image view.
- **Consequences:** An own paid image appears under "Paid" on My images and Find images. Tested in `access.test.ts` and `my-images.spec.ts`.
- **Trace:** Story 4.4, PR #86, `spec-4-4-contacts-browse-my-images-and-find-images.md` (frozen block), session log 2026-11-30-4-4-contacts-browse-my-images-and-find-images

## D-084: Wall tiles stay links with toggle-button semantics
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 4.7 and EXPERIENCE.md describe the wall tile as a button with `aria-pressed` (and `aria-expanded` at ≤ 1240 px). The tiles were links with `aria-current`, and the Library's unsaved-changes guard works by catching clicks on same-origin links.
- **Alternatives:** A real `<button>` that navigates with `router.push` and dispatches the Library leave event; keep plain links with `aria-current`.
- **Decision:** The tile stays an `<a href>` with `role="button"`, `aria-pressed`, `aria-expanded` at ≤ 1240 px and a Space handler. At ≤ 1240 px the selected tile's href closes the details. The guard skips a pressed tile unless it is expanded.
- **Rationale:** It meets the UX's toggle-button pattern while keeping the existing guard, deep links and middle-click without a second navigation path.
- **Consequences:** Tests find tiles with `getByRole("button")` in the "Images" list. Own tiles' names contain "Yours to download", so loose `name: "Download"` locators must be exact.
- **Trace:** story 4.7, PR #89, commit `776c05c`, [session log](sessions/2026-11-30-4-7-image-walls-adapt.md)

## D-085: Staff copy metadata comes only from the image row; place name in XMP only
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 5.1 writes the current metadata into a staff copy (FR-34, AD-16, D-028). Three choices were left open: where the single `images.place_name` (D-076) goes, what happens to tags in the original that hold an older value for a field staff can edit, and how a failed download is shown.
- **Alternatives:**
  - Place name: also in IIM `Sub-location` (2:92), or in `XMP-iptcExt:LocationCreated`.
  - Old tags: overwrite only the mapped tags, or replace and clear every alternate tag of a row field.
  - Failed download: a plain `<a download>` link, or a fetch-based download that shows an in-app error.
- **Decision:**
  - Place name goes to `XMP-iptcCore:Location` only.
  - Every tag the original carries for a row field is set from the row or removed: all date tags (EXIF, XMP, IIM), all EXIF GPS and `XMP-exif:GPS*` tags, and any IIM in a PNG. Other location tags (City, Country, Sub-location) are kept, since a staff copy carries all location.
  - The button is a plain download link; in v1 a failed download shows only the browser's message.
- **Rationale:**
  - IIM Sub-location allows only 32 bytes, so shortening would mangle Norwegian place names.
  - Replacing alternate tags makes the copy read back as the row in any tool, which the review found was not true at first.
  - A failed staff copy is rare (a broken original or a deleted image), and an in-app message needs a new download component.
- **Consequences:** Story 5.2 reuses `shortenToBytes`, `attachmentDisposition` and the tag mapping for client copies. The in-app download error is an open item to decide.
- **Trace:** PR #90, story 5.1 spec (Boundaries, Review Triage Log), session log [2026-11-30-5-1-staff-download-staff-copy](sessions/2026-11-30-5-1-staff-download-staff-copy.md)

## D-086: Client copies are rebuilt from a whitelist and checked fail-closed; the access check sits in downloads
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 5.2 lets contacts download client copies that must carry the current agency fields and no location (FR-34, FR-35, SC-6, NFR-10). The spec planned `images.getClientCopySource` to call `access.getClientImage`, but `access` already imports `images`, and AD-3 forbids import cycles.
- **Alternatives:**
  - Building the copy: remove only the known location tags, or strip all metadata and copy back a whitelist.
  - Trusting the strip: trust it as is, or check every finished copy before sending it.
  - The access check: let `images` call `access` (an import cycle), or pass a branded access result, or let `downloads` ask `access` and pass the result on.
- **Decision:**
  - The copy runs `-all=`, then `-tagsFromFile @` with a fixed whitelist: copyright, creator, credit, camera and lens make/model, exposure, ICC profile and EXIF Orientation.
  - The agency fields and date taken are then written from the row in a second ExifTool write. GPS and place name are never written.
  - `findClientCopyLeaks` checks every copy for location tags, thumbnails and previews, maker notes, serial numbers and owner names. A hit gives a 500 with a plain message, nothing is sent, and the temp file is deleted.
  - `downloads.clientCopy` calls `getClientImage` (null gives 404) and passes `{ id, own }` to `images.getClientCopySource`, which asserts the contact role and answers 404 when the image is not own.
  - The download is a POST with an Origin check; the panel fetches it and shows an inline error.
- **Rationale:**
  - A whitelist removes location data that no list of known tags would name. ExifTool's removal is incomplete for some formats, so only a check of the finished copy proves SC-6.
  - Keeping the check in `downloads` follows AD-3 without new public surface. Its only caller is `downloads`.
- **Consequences:**
  - Story 5.3 reuses `buildClientCopy` for the free first download, and 5.8 for ZIP downloads.
  - Code that passes a made-up `{ own: true }` to `getClientCopySource` would skip the access check. The review rejected a branded type as extra surface (Review Triage Log #8).
  - Open: client copies keep the original file name.
- **Trace:** PR #91, story 5.2 spec (Implementation Notes, Review Triage Log), session log [2026-11-30-5-2-client-copy-no-location](sessions/2026-11-30-5-2-client-copy-no-location.md)

## D-087: The seed's three location files are licensed to Fjordkaffe as free downloads
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** SC-6 asks that the seed's GPS JPEG, thumbnail JPEG and location PNG are downloaded by a contact and checked. In the seed they were public and free with no licence (row A1), so no contact owned them and the 5.2 route answered 404.
- **Alternatives:**
  - Test SC-6 at media level only, and leave the route test until 5.3.
  - Have the test create a licence.
  - License the files to Fjordkaffe in the seed.
- **Decision:** The seed licenses the three files to Fjordkaffe AS through `grantLicence`, as `free_download` at 0 USD by Jonas.
- **Rationale:**
  - The SC-6 check runs through the real route and the real seed files.
  - Nothing else depended on the files being unowned. Row A1 (`jellyfish-tank.jpg`) still covers a free image that is not owned.
- **Consequences:**
  - Fjordkaffe owns 9 images, and staff see 8 licences on a fresh start (README and the My images tests updated).
  - Staff Licences shows these licences as "0.00 USD" (deferred to 5.3–5.5).
  - Story 5.3 should check that its free licences match these seed rows.
- **Trace:** PR #91, story 5.2 spec, session log [2026-11-30-5-2-client-copy-no-location](sessions/2026-11-30-5-2-client-copy-no-location.md)

## D-088: A free first download builds the copy and grants the licence in one locked transaction
- **Date:** 2026-11-30
- **Status:** Accepted
- **Context:** Story 5.3 records a free licence on the first download of a free image (FR-23). AD-19 orders it as build and check the copy, then grant, then stream, and S5 asks for exactly one active licence when two contacts of one client download at once. The 4.5 panel showed a disabled Download on free images (A1) until this story.
- **Alternatives:**
  - Build the copy first, then lock, re-check access and grant.
  - Take the lock and transaction only for free images the client holds no licence for.
  - One path for every client download: one transaction under the client's advisory lock, with the copy built inside it.
- **Decision:** One path. `downloads.clientCopy` takes the client's advisory lock (the one checkout uses), re-checks access in the transaction, builds and checks the copy, calls `licences.grantFreeLicence` for a free image (idempotent), commits, then streams. A failed build, grant or commit records nothing and deletes the copy. The disabled placeholder is removed; A1 and A4 without a licence show the terms note.
- **Rationale:**
  - A licence is recorded only for a copy that passed its location check, as AD-19 orders.
  - One code path for free and paid downloads; the lock plus the partial unique index give S5.
  - Holding the lock and a connection for the few hundred ms of an ExifTool build is acceptable with a handful of contacts.
- **Consequences:**
  - One client's downloads and checkouts run one at a time, also for paid own images. Revisit if downloads become slow or many (review finding 6 in the 5.3 spec, rejected for now).
  - E2e tests on the shared seed must not download free images the client holds no licence for (A1, A4, A7), since that records a licence. `free-download.spec.ts` uses a fresh client and image.
- **Trace:** PR #92, story 5.3 spec, session log [2026-11-30-5-3-free-licence](sessions/2026-11-30-5-3-free-licence.md)

## D-089: The client Licences tab lives at `/licence-history`
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** Story 5.4 adds the client's licence history. The UX prototype uses `/licences` for both roles, but the staff Licences tab (`(staff)/licences`, Story 1.9) already owns that URL, and two Next.js route groups cannot serve the same path.
- **Alternatives:** One shared `/licences` page that branches on the role; another client path such as `/our-licences` or `/client-licences`.
- **Decision:** The client page is `src/app/(client)/licence-history/page.tsx` at `/licence-history`; only its nav tab label says "Licences".
- **Rationale:** A shared page would mix the staff layout (with the upload queue) and the client layout, and blur the role separation the guard tests read from the route tree. "Licence history" matches the story title and FR-33.
- **Consequences:** Links to the client's licences (e.g. a later "See all licences" from Overview or the checkout confirmation) point to `/licence-history`. The role-separation, shell and a11y tests list the path.
- **Trace:** Story 5.4, PR #94, [sessions/2026-12-01-licence-history.md](sessions/2026-12-01-licence-history.md)

## D-090: How the staff transaction log filters dates, prices and an inverted range
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** Story 5.5 adds filters for client, date range and "Paid only" to the staff Licences tab. The PRD (FR-41) names the filters but not how a date or "paid" is decided.
- **Alternatives:** Dates: the UTC day of `created_at`, or the Europe/Oslo day. Paid: `source = purchase`, or price above 0. Inverted range: an error with no rows, an empty table, or ignoring the range with a message.
- **Decision:** A licence's date is its Europe/Oslo calendar day, both ends inclusive; the bounds are turned into instants so the `created_at` index is used. "Paid only" means `priceMinor > 0`. When From is after To, the range is not applied and the To field says so (as the UX prototype does).
- **Rationale:** Staff think in local days; a UTC day would move licences granted after 23:00 (00:00 in summer) to the wrong day. Price is what billing cares about and matches the prototype. Ignoring a broken range keeps the table useful while the message tells staff why.
- **Consequences:** The filters live in the URL (`?client=&from=&to=&paid=1&page=`) and bad values are dropped. The 50-per-page `TablePagination` is ready for the client licence history, which still has no paging (deferred work).
- **Trace:** Story 5.5, PR #95, [session log 2026-12-01](sessions/2026-12-01-staff-filter-transaction-log.md)

## D-091: NFR-7 message 7 ("locked") is cut with Story 3.13
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** Story 7.1 pins the NFR-7 messages word for word. Message 7 ("locked") belongs to the account-lockout flow of Story 3.13, which is cut, so no route can show it.
- **Alternatives:** (a) Pin it anyway as an unused string. (b) Cut it with 3.13.
- **Decision:** (b). `src/messages.test.ts` checks the other NFR-7 messages; "locked" is excluded and noted in the spec.
- **Rationale:** A pinned message with no route proves nothing and is dead text.
- **Consequences:** If 3.13 comes back, it adds the message and its test.
- **Trace:** S-7.1, PR #96, [session log](sessions/2026-12-01-7-1-accessibility.md)

## D-092: Claude walks the keyboard pass; three findings left open
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** The 7.1 spec froze that Marthe walks the keyboard pass. Marthe asked Claude to do it instead, through Claude in Chrome. The pass found six issues.
- **Alternatives:** (a) Marthe walks it by hand. (b) Claude walks it and records the method and its limits. Of the findings: fix all now, or fix the cheap ones and leave the rest open.
- **Decision:** (b), recorded as such in `docs/accessibility.md` and the spec. Three findings fixed; three left open: the Details panel comes after every tile in the tab order, focus restarts at the top after the header search, and a duplicate `aria-describedby` id in six forms.
- **Rationale:** The panel order needs a UX decision ("Go to details" link or focus on open); the other two are low impact and not shown to break a screen reader.
- **Consequences:** No screen reader was used; that and the open items stay listed in `docs/accessibility.md` and `.logs/marthekalland3/issues.md`. The walk changed dev data once (an accidental publish, reverted).
- **Trace:** S-7.1, PR #96, [session log](sessions/2026-12-01-7-1-accessibility.md)

## D-093: How NFR-4's AI timing is measured
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** Story 7.2 needs Claude's time per image and per batch of 100, measured once with a key. Uploads and generation run one file at a time (`completeUpload` generates inline), so a batch takes about the sum of its images.
- **Alternatives:** Batch: (a) a script uploads a folder into its own database, or (b) Marthe uploads 100 files by hand on the Upload page. Images: Marthe's own photos, 100 free photos from the web, or variants of the 22 sample images. Who runs it: Marthe, or Claude with the key from `.env`.
- **Decision:** (a) `npm run ai-timing -- <folder>` uploads the first 100 JPEG/PNG files as Ida, one at a time through `createUploadRows` + `completeUpload`, into `crm_dam_ai_timing` and a temporary file folder, and exits 1 on a missed target. Images: first Marthe's own photos, then changed by Marthe to 100 photos Claude collected from Openverse (CC0 or public domain mark, never committed; Wikimedia Commons refused the anonymous script). Claude ran it with the key from `.env`. For a batch of another size the 15-minute target scales to 9 s per file sent to the provider.
- **Rationale:** Repeatable, keeps the dev library clean, and measures the same server path as the Upload page. Free photos let anyone repeat the run; scaling the target lets a smaller trial run be judged fairly.
- **Consequences:** The browser upload itself is not timed. Result recorded in the README: median 3.1 s, slowest 7.7 s, batch 6 min 14 s, 0 failed. `WORKER_CONCURRENCY` turned out to be unused (deferred).
- **Trace:** S-7.2, PR #98, [session log](sessions/2026-12-01-7-2.md)

## D-094: The cut line is drawn: every ranked FR is cut and takes its fallback
- **Date:** 2026-12-01
- **Status:** Accepted; the cut line partly superseded by D-096
- **Context:** The PRD's 2026-11-30 checkpoint was to draw the cut line and set the freeze date (D-029, D-052). It was not done at the checkpoint. Story 7.3 needs the README to say which ranked FRs were cut and which SCs shrank. None of ranks 1–22 is built.
- **Alternatives:** (a) Draw it now: every unbuilt rank is cut. (b) Cut ranks 6–22 and keep the planned ranks 1–5 as "not yet built", updating the README as each one ships. (c) Pause 7.3 and build planned ranks first.
- **Decision:** (a). All of ranks 1–22 take their PRD fallback, FR-43 (stretch) is not built, and the README's "What v1 does not include" lists them with the SCs that shrank. The freeze date is not set yet.
- **Rationale:** Marthe's choice, with two weeks to the deadline: it keeps 7.3 the last spine story, and the README tells the examiner exactly what v1 is. The fallbacks in the README were checked in code: FR-10b's own fallback (a plain warning) was never built, and FR-18 refuses a stale save rather than "last save wins".
- **Consequences:** A rank built later must update the README's cut list. The PRD, epics and `sprint-status.yaml` still show the cut stories as planned or backlog; bringing them in line goes through `bmad-correct-course` (`deferred-work.md`). The freeze date still needs its own decision.
- **Trace:** S-7.3, PR #100, [session log](sessions/2026-12-01-readme-fresh-clone.md)

## D-095: Contacts land on My images, and the Overview page is removed
- **Date:** 2026-12-01
- **Status:** Superseded by D-105
- **Context:** FR-38a (the client dashboard, rank 4) is cut by D-094. Its fallback is "the contact lands on My images", but contacts still landed on `/overview`, an empty placeholder page with its own tab.
- **Alternatives:** (a) Apply the fallback in Story 7.3. (b) Keep Overview, and have the README say it is empty in v1.
- **Decision:** (a). Contacts land on `/my-images` (after login, a setup link and the client wordmark). The Overview page, its tab and its strings are removed, so `/overview` answers Not found.
- **Rationale:** Marthe chose to apply the fallback so the examiner never lands on an empty page. Removing the tab and page as well was Claude's proposal in the spec, approved with it: once nobody lands there, an empty tab is dead UI.
- **Consequences:** If FR-38a is built later, it brings back its own page and tab. The axe scan list and UJ-3 in `docs/accessibility.md` start at My images.
- **Trace:** S-7.3, PR #100 (`8f39097`), [session log](sessions/2026-12-01-readme-fresh-clone.md)

## D-096: The cut line moves to after rank 6, with an if-time list, and the freeze is 2026-12-10
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** D-094 cut all ranks 1–22 and left the freeze date open. After the spine was merged (PR #100), the actual hours were measured: about 30 hours of active session time against ~99 h estimated. Marthe has Thursday 12-03 for hand tests and cleanup and Friday to Sunday (12-04 to 12-06) for building.
- **Alternatives:** (a) Keep D-094: nothing more is built. (b) Build ranks in strict PRD order until the freeze. (c) Commit ranks 1–6 in an adjusted order, keep a short if-time list, and cut the risky ranks.
- **Decision:** (c). Committed: 3.7 → 3.8 → 3.9 → 5.6 → 5.7 → 4.8. If time: 3.12 → 2.7 → 6.1 → 2.5 → 5.8 → 2.6 → 6.2. Cut for v1: 3.10, 3.11, 3.13, 3.14, 3.15, 6.3, 6.4, 6.5, 7.4 and FR-43. Code freeze at the end of 2026-12-10; a story not merged by then keeps its fallback.
- **Rationale:** The measured pace leaves room. 5.7 moves ahead of 4.8 because revoke adds access-rule tests (S11–S14), and 4.8 re-adds a page D-095 just removed. The cheapest if-time stories go first. Worker, locks, geocoder and encrypted keys are too risky this late. Marthe chose the freeze date (Claude's suggestion) and kept 2.6 and 6.2 as if-time; Claude proposed the order, which Marthe accepted.
- **Consequences:** Each story that ships updates the README's cut list. At the freeze, the final cut list is recorded in a D-entry. The placeholders for stories cut for v1 (`src/worker/`, `src/modules/places/`, `data/places/`, `WORKER_CONCURRENCY`, `APP_ENCRYPTION_KEY`) are removed on 12-03; `src/modules/activity/` goes too if 6.1 is not built. PRD, `epics.md`, `sprint-status.yaml` and `project-plan.md` are updated through the Sprint Change Proposal.
- **Trace:** [Sprint Change Proposal](../../_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-01.md), branch `docs/correct-course-2026-12-01`, [session log](sessions/2026-12-01-after-the-spine.md)

## D-097: The project plan's calendar was not followed; re-planning waited until the pace was known
- **Date:** 2026-12-01
- **Status:** Accepted
- **Context:** `project-plan.md` (2026-10-28) planned v1 by 2026-12-05 and the build in weeks 46–48. It was not updated when D-026 moved the target to 2026-12-15. Planning ran to 2026-11-23, the spine was built in five days, and the 2026-11-30 checkpoint was not held as its own step.
- **Alternatives:** (a) Re-plan at every slip. (b) Build as far as possible and re-plan once actual hours exist.
- **Decision:** (b), as it was done in practice, recorded now. `project-plan.md` is marked superseded and gets a "What actually happened" section and the plan to the deadline.
- **Rationale:** Marthe's choice. The estimates had already slipped once, and a re-plan on those estimates would have been as unreliable as the first; measured hours give a real basis for the cut line.
- **Consequences:** The deviation is material for the reflection report. From now on the calendar in the Sprint Change Proposal and `project-plan.md` is the plan. Stories were not turned into GitHub issues; traceability goes through branches, `[S-x.y]` tags and story specs.
- **Trace:** [Sprint Change Proposal](../../_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-01.md), branch `docs/correct-course-2026-12-01`, [session log](sessions/2026-12-01-after-the-spine.md)

## D-098: A published image no longer shows the Failed tag in the Library
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Manual test finding F2: an image whose AI generation failed kept the "Failed" tag in the Library after staff filled in its metadata by hand and published it. The spec does not say which processing tag a published image shows. UX builder choice (i) says a failed draft filled in by hand counts as ready, and AD-8 allows retry only on drafts.
- **Alternatives:** (a) Keep showing Failed. (b) Set `processingState = ready` on publish. (c) Hide the Failed tag in the display once the image has been published (`publishedAt` set), and keep the stored state.
- **Decision:** (c). The Library tile and Details panel derive the tag through one helper, `processingTag()`; a draft that was never published keeps Failed. The Processing "Failed" filter still finds these images, as history.
- **Rationale:** A failure on a published image cannot be acted on (AD-8), so the tag is noise. (b) would add a state transition AD-8 does not define and erase the failure from the data. `publishedAt` rather than `status` keeps an archived, once-published image from getting the tag back. Claude's subagent proposed the rule; Marthe asked for it to be recorded and chose to keep the filter as is.
- **Consequences:** Upload still shows Failed on a failed draft filled in by hand (open item). The filter can match an image whose tile shows no Failed tag.
- **Trace:** PR #107, branch `fix/library-failed-tag-published`, [session log](sessions/2026-12-05-manual-test-fixes.md)

## D-099: Independent fixes run as parallel subagents from one chat, each in its own worktree
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** The 2026-12-05 manual test pass left six independent fixes. D-016 already lets parallel sessions run in their own worktrees. Marthe asked to run the fixes as parallel subagents from one chat instead of one session each.
- **Alternatives:** (a) One session per fix, one after the other. (b) One session per fix in parallel (D-016). (c) One chat that starts one subagent per fix, each making its worktree with `start.sh`, with one proposal per branch and one ok before anything is committed.
- **Decision:** (c), Marthe's choice. Final verification is a full test run per branch one at a time, by the coordinating chat, before the proposals.
- **Rationale:** One place to review and approve six branches, and the fixes do not depend on each other. The parallel runs showed why the sequential check is needed: `docker-compose.yml` hard-codes the image tags `crm-dam-app:local` and `crm-dam-e2e:local`, so a separate Compose project name does not isolate the stacks; the agents overwrote each other's images, one overwrote another's file in the shared scratchpad, and the load (average 11–35) caused timeouts that had nothing to do with the fixes.
- **Consequences:** Agents' own full-suite results are not evidence; the sequential rerun is. Until the image tags can be overridden, parallel agents should use their own tags through an override file outside the repo and their own scratchpad folder. PRs that change the same README test count conflict when they merge.
- **Trace:** PRs #104–#109, [session log](sessions/2026-12-05-manual-test-fixes.md)

## D-100: Story 6.3 (AI settings in the app) moves from cut to the top of the if-time list
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** D-096 cut 6.3 (FR-39, AI provider and API key in Settings) as too risky this late because of encrypted key storage. While opening the app on 2026-12-05, Marthe asked whether the AI was implemented and where the key is set: the app ran the mock provider, and nothing in the UI shows that a real Claude provider exists or how to turn it on. In v1 it is only possible through `.env` (`AI_PROVIDER`, `ANTHROPIC_API_KEY`). An examiner clicking through will likely meet the same question.
- **Alternatives:** (a) Keep 6.3 cut; the README documents `.env`. (b) Add 6.3 ahead of the committed stories, as the first story after the spine. (c) Add 6.3 at the top of the if-time list, after the six committed stories. (d) A read-only AI panel for staff (provider, model, "API key set: yes/no" from the environment), with no stored key.
- **Decision:** (c), Marthe's choice after Claude recommended it over (b). Committed, unchanged: 3.7 → 3.8 → 3.9 → 5.6 → 5.7 → 4.8. If time: 6.3 → 3.12 → 2.7 → 6.1 → 2.5 → 5.8 → 2.6 → 6.2. Cut for v1: 3.10, 3.11, 3.13, 3.14, 3.15, 6.4, 6.5, 7.4 and FR-43. The freeze stays at the end of 2026-12-10.
- **Rationale:** 6.3 makes the AI feature, central to the assignment, visible and switchable in the app, and its design is already fixed (AD-21: AES-256-GCM with `APP_ENCRYPTION_KEY`, the key masked to its last 4 characters, settings read per job with the environment as fallback). The estimate is ~2 h, and the spine ran at about a third of its estimates. It does not go ahead of the committed stories: 5.7 carries access-rule tests (S11–S14), which weigh more than a settings page that an examiner without a key will mostly run with the mock. Claude flagged that secret handling is where a small mistake costs most (a key in a log line, a Server Action response or the page HTML), so the story's SC-12 tests are not optional. Option (d) stays a possible fallback if 6.3 cannot be finished safely before the freeze.
- **Consequences:** Partly reverses D-096 for 6.3. Building it re-adds `APP_ENCRYPTION_KEY` (removed with the placeholders in PR #109) to `.env.example` and the README, and adds an `ai_settings` migration. The build-order comment in `sprint-status.yaml` and the README's cut list are updated to match on a `docs/` branch; the README row for FR-39 goes when 6.3 ships. If 6.3 is not merged by the freeze, it keeps its fallback (environment variables only).
- **Trace:** Story 6.3 in [epics.md](../../_bmad-output/planning-artifacts/epics.md), D-096, branch `docs/6.3-if-time`, the 2026-12-05 session log for this session

## D-101: Batch settings: owner-only editing, AI and place-name edits for later files, no stored batch name
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 3.7 (FR-9) lets staff set batch settings once and apply changed visibility, price or keywords to the batch's drafts. The story did not say who may edit the settings, or whether AI on/off and place names can change after the batch starts. Earlier code comments expected a stored batch name to arrive "with batch settings (Story 3.7)", but the story does not ask for one.
- **Alternatives:**
  - Any staff user may edit the settings, the same as editing drafts (FR-8).
  - The edit form offers only visibility, price and keywords, so AI and place names are fixed once the batch starts.
  - Add a stored batch name.
- **Decision:**
  - Only the batch owner sees "Edit batch settings" and may save; other staff see the summary, and a direct save is Forbidden.
  - The edit form also offers AI on/off and place names on/off, but they change the batch defaults for files added later only. `applyBatchSettings` never changes them on existing images, and the confirm dialog says so.
  - Batches keep no stored name; the page names them from owner and time (decided 2026-11-29).
- **Rationale:** Owner-only editing matches "only the owner adds files", and prevents one staff user from overwriting another's drafts by accident. Changing AI or place names on images already generated would mean regenerating them, which retry (Story 3.9) handles. A name is not in FR-9's scope.
- **Consequences:** Story 3.9's retry must read the image's own `aiEnabled` and `placeNamesToAi`, never the batch's. A batch name, if wanted later, needs its own story.
- **Trace:** story S-3.7, PR #113, [session log](sessions/2026-12-05-batch-settings.md), spec `_bmad-output/implementation-artifacts/spec-3-7-staff-set-batch-settings-once-for-a-whole-shoot.md`

## D-102: Generated keywords: proper nouns decided by evidence in the same output
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 3.8 (FR-14) says generated keywords are lower case except proper nouns, decided by one tested function. Models capitalise common words too ("Sunset"), so the keyword's own capitals are not enough, and the app has no dictionary of names.
- **Alternatives:**
  - Evidence in the same output: a word keeps its capital when the output's title or description writes it the same way somewhere other than the start of a sentence; all-caps and inner-capital words also keep their case.
  - By category: only `place` keywords keep their case.
- **Decision:** Evidence in the same output (`isProperNoun` in `src/modules/ai/checks.ts`). Two seed fixtures that had "Tromsø" only as a keyword now name Tromsø mid-sentence in their mock descriptions, so the seed library keeps the capital.
- **Rationale:** It needs no dictionary and follows what the model itself wrote in prose. The category rule would keep "Beach" capitalised and lower-case brands under `object`.
- **Consequences:** A proper noun named only in the keywords, or only at a sentence start, is lower-cased (the recorded Claude answer stores "norway"). A Title Case title would let common words keep capitals; prompt v3 asks for sentence case, so this was left as an open item. Search ignores case, so finding images is not affected.
- **Trace:** story S-3.8, PR #115, [session log](sessions/2026-12-05-metadata-checks.md), spec `_bmad-output/implementation-artifacts/spec-3-8-generated-metadata-is-checked-before-it-is-saved.md`

## D-103: Retry generates inline, and staff-written text is not sent as embedded metadata
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 3.9 (FR-16b) lets staff retry one failed image or all failed images in a batch. v1 has no worker (AD-12), and a failed draft may already have fields that staff edited, which the generation input labelled as "Embedded metadata from the file".
- **Alternatives:**
  - Retry: (a) one Server Action that queues the failed drafts and generates them one after another inside the request; (b) queue first, then generate per image from the browser, so each row updates as it finishes.
  - Input: (a) send title, description and alt text whatever their source; (b) send them only when their source is `embedded`.
- **Decision:** Retry (a) and input (b). `retryFailedImages` in `src/modules/images/generation.ts` moves the failed drafts to `queued` in one conditional UPDATE and runs `generateMetadata` on each image it moved. `buildMetadataText` sends only `embedded` text fields.
- **Rationale:** (a) needs no second action and cannot leave images `queued` because a tab closed; with the mock it is instant. Staff-written text is not embedded metadata, and the result keeps staff fields anyway (SC-7).
- **Consequences:** With Claude, a batch retry can take up to 30 s per image while the button shows a pending label. If the request dies, images still `queued` become `failed`/`interrupted` at the next app start. Rows do not show progress until the retry is done.
- **Trace:** story S-3.9, branch `story/3.9-retry-failed`, [session log](sessions/2026-12-05-retry-failed.md), spec `_bmad-output/implementation-artifacts/spec-3-9-staff-retry-failed-images.md`

## D-104: E2e tests may write to the test database for states no page can make, and buy as fresh contacts
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 5.6 needs an e2e test of the NFR-7 price-change message, but no page can change a licence price before Epic 6. A checkout also takes every line of the contact's cart, and Playwright runs spec files in parallel, so tests buying as the same fixture contact could check out each other's lines.
- **Alternatives:** Change the shared licence price (breaks parallel tests); edit a hidden form field as in Story 1.9 (the cart form no longer carries prices); test the message at module level only.
- **Decision:** `tests/e2e/db.ts` may write directly to the e2e test database (`DATABASE_URL` on the `e2e` service) only for states no page can make yet; every rule is still checked through the real pages. E2e tests that buy use a new client's contact; only `role-separation.spec.ts` buys as Jonas and Emil, once each.
- **Rationale:** Keeps the NFR-7 message tested word for word in the browser without touching data other tests read.
- **Consequences:** Remove `setCartLinePrice` once Settings (6.2) can change the price through a page. The SC-3 test checks the new contact's name in the staff log instead of Jonas Fjell.
- **Trace:** Story 5.6, PR #117, [session log](sessions/2026-12-05-cart.md)

## D-105: The client Overview comes back as the contact landing page
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** D-095 applied the FR-38a fallback (contacts land on My images) and removed `/overview`. D-096 then committed Story 4.8 (FR-38a), which needs the page back.
- **Alternatives:** (a) Bring back `/overview` as the landing page with its tab, and revert D-095's landing, tests and docs. (b) Build the dashboard sections on My images and keep it as the landing page.
- **Decision:** (a), as Story 4.8 says. Contacts land on `/overview` after login, after a setup link, from the client wordmark and from `/`. The page has New for the client (up to 24), Your images (12) and Licences (5); there is no activity section, since 6.5 is cut. "Visible since" is the latest of `publishedAt`, `visibleToAllSince` and the client's `addedAt` (AD-6). An agency licence date does not count.
- **Rationale:** The story and UX-DR-38 specify a separate landing page. The section sizes and the heading come from Claude's spec, following the mockup; Marthe approved the spec as proposed. Leaving out the licence date was Claude's triage call, raised with Marthe and not yet answered.
- **Consequences:** D-095 is superseded. The README, `docs/accessibility.md` and the landing tests point to `/overview` again. Two test gaps are in `deferred-work.md`: the New empty state on the real page, and a licence row for an image that is no longer visible (with 5.7).
- **Trace:** S-4.8, PR #118 (`6c421ee`), [session log](sessions/2026-12-05-client-overview.md)

## D-106: Revoke from the shared Details panel; credit flag for any paid licence
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 5.7 (FR-25) asks for revoking from the image page "for one client or for all holders", and for a revoked paid licence to be flagged for a possible credit (S13). The client card (Story 2.5), the other entry point in the PRD, is not built.
- **Alternatives:** A revoke section only on the image page; separate "revoke for this client" and "revoke for all" actions; flagging only purchases (`source = 'purchase'`) for credit.
- **Decision:** "Revoke licences" sits in the more-actions menu of the shared Details panel, so it is on both the image page and the Library panel. One danger dialog lists the image's active licences, all ticked, and requires a reason. The credit flag is set for every revoked licence with a price above 0. Revoking also removes the client from the image's restricted list and bumps the image's `version`, in the same transaction.
- **Rationale:** Matches the UX prototype, and ticking covers both "one client" and "all holders" with one dialog. Every licence with a price was paid for or billed; no app path creates a priced staff grant.
- **Consequences:** `activeLicenceCount` is replaced by `listActiveImageLicences`. A client card built later (2.5) can reuse `revokeLicences`. A refund or credit amount is not part of v1.
- **Trace:** PR #119, commit `c544f2a`, [spec-5-7](../../_bmad-output/implementation-artifacts/spec-5-7-staff-revoke-a-licence.md), [session log](sessions/2026-12-05-revoke-licence.md)

## D-107: AI settings override the environment field by field; saved key rules
- **Date:** 2026-12-05
- **Status:** Accepted
- **Context:** Story 6.3 (FR-39) stores the AI provider, model, effort and an API key in the app, with the environment variables staying the defaults. The story did not say how a saved value and the environment combine, how the key form behaves, which characters a key may have, or whether Compose ships an encryption key.
- **Alternatives:**
  - Saved settings replace the environment as a whole, or override it one field at a time.
  - Model as free text, or as a select list.
  - No `APP_ENCRYPTION_KEY` default in Compose, or a fixed local-only one.
  - Any non-empty key, or 8–500 printable ASCII characters.
- **Decision:**
  - One `ai_settings` row per tenant. Each field is a saved value or "Use environment default" (null), so the row overrides `AI_PROVIDER`, `AI_MODEL`, `AI_EFFORT` and `ANTHROPIC_API_KEY` one field at a time. Settings are read on every generation.
  - The model is a select list: Haiku 5.5, Sonnet 5.5 or Opus 5.5 (Marthe's choice).
  - Compose ships a fixed, local-only `APP_ENCRYPTION_KEY`, like the DB password, documented as "replace for real use". The default applies only when the variable is unset (`${VAR-…}`), so setting it empty turns key saving off (Marthe's choice).
  - A saved key must be 8–500 printable ASCII characters. The key field is never pre-filled; leaving it empty keeps the saved key, and only "Remove saved key" clears it. A saved key that can't be decrypted counts as no key, so Claude fails with `auth`.
- **Rationale:** Overriding field by field keeps "environment variables stay the defaults" literal and lets staff change only the provider while the key stays in `.env`. A select list removes typos that would make every image fail. The local default lets an examiner save a key without editing `.env`. The 8-character minimum keeps the 4 characters shown from being most of a short key, and a non-ASCII key would fail in the HTTP header. An empty field never wipes a key by accident, and the plaintext never makes a round trip to the browser.
- **Consequences:** `.env.example` lists 12 variables again (re-adds `APP_ENCRYPTION_KEY`, removed in PR #109). Changing `APP_ENCRYPTION_KEY` makes a saved key unreadable until it is entered again. No action-log entry for settings changes until Story 6.1.
- **Trace:** story S-6.3, PR #122, [session log](sessions/2026-12-05-ai-settings.md), spec `_bmad-output/implementation-artifacts/spec-6-3-staff-choose-the-ai-provider-and-key-in-the-app.md`

## D-108: Discard draft is offered only in the Library menu and is a hard delete
- **Date:** 2026-12-06
- **Status:** Accepted, amended by D-111 (a discard now leaves an action log entry)
- **Context:** Story 3.12 (FR-20) lets staff permanently discard a draft that was never published, but does not say where the action sits, whether archived drafts can be discarded, or whether a trace is kept.
- **Alternatives:** Discard on the Upload page as well; allow discarding archived images that were never published; a soft delete or an audit log line for each discard.
- **Decision:** "Discard draft" is offered only in the Library Details panel's More actions menu (panel and full page), for a `draft` with `publishedAt` null that is ready or failed. Archived images are refused; staff restore them first. The image row is hard-deleted, the foreign-key cascades remove its file version, keywords, client list and generation records, and media then deletes its files. No audit log line is written.
- **Rationale:** The UX direction mockup puts "archive, discard draft" in the details panel's more-actions menu, next to Archive. Keeping the rule to "a draft" matches the story's acceptance criteria. Freeing the hash for a re-upload (SC-12) needs the file version row gone. No other staff action writes an audit log in v1.
- **Consequences:** A discard cannot be undone or traced afterwards. Staff who find a bad draft on the Upload page open it in the Library to discard it. An empty batch stays after its last image is discarded.
- **Trace:** Story 3.12, PR #124, [spec](../../_bmad-output/implementation-artifacts/spec-3-12-staff-discard-a-draft-that-was-never-published.md), [session log](sessions/2026-12-06-discard-draft.md)

## D-109: Experiment: the if-time stories run unattended with bmad-loop on their own branch
- **Date:** 2026-12-06
- **Status:** Accepted (experiment)
- **Context:** The committed stories, 6.3 and 3.12 are merged, and 12-07 to 12-10 remain before the code freeze. Marthe wants to test how well Claude can build the rest of the if-time list (2.7 → 6.1 → 2.5 → 5.8 → 2.6 → 6.2, D-100) with no human in the loop. That conflicts with the usual workflow: the user approves every spec and every `/wrap-up` proposal before anything is committed.
- **Alternatives:** Semi-autonomous: Claude stops for spec approval and the wrap-up ok, and implements and reviews on its own in between. Or keep building story by story by hand.
- **Decision:** Run the `bmad-loop` orchestrator, one story per run in the order above, with `gates.mode = "none"`, `scm.isolation = "worktree"` and `target_branch = "chore/auto-loop"`. Each story is built and reviewed by `bmad-build-auto` sessions in its own worktree and branch, checked with the README's full test command (Playwright with `--retries=1` in the loop only, because of the known flaky `find-images` filter test), and merged locally into `chore/auto-loop`, never into `main`. Sessions run with `--permission-mode bypassPermissions`. Nothing reaches `main` until Marthe has reviewed the branch and decided, story by story, what to keep through normal PRs.
- **Rationale:** A separate integration branch keeps `main` and the freeze plan safe whatever the loop does, and makes the experiment easy to compare and throw away. The loop's run journals, specs with their review triage, and the prompt logs record what the AI decided on its own, which is process evidence in itself.
- **Consequences:** Specs and review triage are not approved by a human before commit; the review of `chore/auto-loop` replaces those approvals. The loop's setup (hooks, relay script) lives only on `chore/auto-loop`. Stories that fail or escalate are parked for `bmad-loop resolve`. The run outcome and Marthe's assessment get their own session log and, for any story kept, a D-entry.
- **Trace:** `chore/auto-loop` commit `e57385b`, `.bmad-loop/` run journals in `../g53-kalland-auto-loop`

## D-110: A contact selects several images for a ZIP on the Licences tab only
- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** Story 5.8 (FR-37) ran unattended in the bmad-loop experiment (D-109). Its review found that a selection on the Licences tab only reaches licensed images, so own images without a licence (restricted free images) cannot be put in a ZIP from the UI. The loop stopped with an intent gap and three questions: where to select, whether unlicensed own images must be selectable, and whether to keep the Licences-tab selection.
- **Alternatives:** A checkbox per tile or a selection mode on My images; a "Download all n on this page as ZIP" on My images.
- **Decision:** Select on the client Licences tab only, with a ZIP button on the checkout confirmation as well. Own images without a licence are not selectable in the UI for v1. The ZIP route still accepts a free image without a licence and records its free licence, proven by route tests. The ZIP library is `yazl` 3.3.1, as the architecture names for FR-37. Chosen by Marthe on Claude's recommendation.
- **Rationale:** It is the smallest change before the 12-10 freeze: the server side and the Licences-tab UI were already built and tested in the loop's first attempt. Multi-select on image walls would break the single-select tile pattern and has no UX design.
- **Consequences:** A contact given many restricted free images still downloads them one at a time until each has a licence. The re-run starts from the attempt-1 code and adds four small fixes from its first review.
- **Trace:** Story 5.8, `spec-5-8-contacts-download-several-images-as-one-zip.md` (Spec Change Log 2026-12-06), bmad-loop run `20261206-124719-8241`, D-109

## D-111: A discarded draft leaves an entry in the action log (amends D-108)
- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** D-108 made discarding a draft a hard delete with "no audit log line", because no staff action wrote an audit log in v1. Story 6.1 (built by bmad-loop, D-109) added the action log, and its spec lists `image.discard` among the recorded actions; the loop's code records it. The review of `chore/auto-loop` found the contradiction, which no decision covered.
- **Alternatives:** Keep D-108 as written and take `image.discard` out of 6.1; or keep the logging and amend D-108.
- **Decision:** Keep the logging. A discard is still a hard delete of the image and its files, but it writes one `image.discard` entry (actor, image id, title or filename as the label) in the same transaction. The entry outlives the image, since the log has no foreign keys.
- **Rationale:** FR-42a and the epic 6 context name a draft discard as an important action; the entry holds no image data, so it does not undo the point of a hard delete (SC-12: the hash is free for a re-upload). Claude's recommendation in the review; Marthe accepted the plan.
- **Consequences:** D-108's "No audit log line is written" and "cannot be traced afterwards" no longer hold. Ships with the Story 6.1 PR. The README line saying draft discarding is not built is fixed in that PR.
- **Trace:** Story 6.1, spec-6-1 (Spec Change Log 2026-12-06), [session log](sessions/2026-12-06-auto-loop-review.md)

## D-112: Action log entries keep what changed in a `details` column
- **Date:** 2026-12-06
- **Status:** Superseded by D-115
- **Context:** The review of Story 6.1 (D-109) found that an entry holds only a label: a status change does not say deactivate or reactivate, a licence settings save has no prices, a revoke has no reason, and a ZIP download looks like a single one. The table is append-only, so details cannot be added to old entries later, and FR-42b (the log view, Story 6.4) will need them.
- **Alternatives:** Add the column later in a new migration (entries written until then have none); one column per detail; a nullable `jsonb` column.
- **Decision:** A nullable `details jsonb`, added in migration 0017 itself, before it reaches `main`. `record` takes an optional typed `ActionDetails`: the new status for client, contact and user status changes; reason and credit flag for a revoke; currency, price before and after, and the new text version for licence settings (only what changed); staff or client copy, single or ZIP, for a download. Null for other actions, and never a secret.
- **Rationale:** Editing 0017 now costs nothing, since no database outside test and review stacks has it. One `jsonb` column keeps the table narrow while the actions need different fields. Claude's recommendation; Marthe chose to start with it.
- **Consequences:** Ships in the Story 6.1 PR, with the snapshots 0017–0019 updated. Whether `image.access_change` gets details (old and new visibility and price) is open.
- **Trace:** Story 6.1, spec-6-1 (Spec Change Log 2026-12-06), [session log](sessions/2026-12-06-auto-loop-review.md)

## D-113: The loop's stories reach `main` one PR at a time, in build order, after a human review
- **Date:** 2026-12-06
- **Status:** Accepted
- **Context:** D-109 left open how the six stories bmad-loop built on `chore/auto-loop` reach `main`. The review (code review with an acceptance audit per spec, the README tests, manual browser tests) found no broken acceptance criterion, but migrations 0017–0019 and the code of 6.1, 2.6, 6.2 and 5.8 depend on each other, Drizzle applies only migrations newer than the last one applied, and each story had review findings of its own.
- **Alternatives:** Merge `chore/auto-loop` into `main` as one PR; drop the experiment and rebuild by hand; one story PR each.
- **Decision:** Keep all six stories. Each goes to `main` as its own `story/<x>` PR, cherry-picked from the loop commit onto a fresh worktree, in the order 2.7 → 6.1 → 2.5 → 2.6 → 6.2 → 5.8, with that story's review fixes, the commit message reworded to `[S-x.y]`, and changes outside the story taken out. The out-of-scope find-images test fix went first, as its own PR. `chore/auto-loop` itself never gets a PR.
- **Rationale:** Story PRs keep the usual traceability (story, tests, AI suggestions) and keep the migrations in timestamp order. The fixes are small, so this fits before the 12-10 freeze.
- **Consequences:** PR #126 (test fix) and #127 (2.7) are merged. The rest follow in later sessions. Smaller findings go to `deferred-work.md`.
- **Trace:** D-109, PR #126, PR #127, [session log](sessions/2026-12-06-auto-loop-review.md)

## D-114: The loop's remaining stories land on `main` without human review; CI is the gate
- **Date:** 2026-12-06
- **Status:** Accepted (amends D-109 and D-113)
- **Context:** D-109 kept everything bmad-loop built off `main` until Marthe had reviewed it. D-113 then set the route: one story PR at a time, with each story's review fixes and a human review. 2.7 went that way (#127). Four days remain before the 12-10 freeze, and stories 6.1, 2.5, 5.8, 2.6 and 6.2 were still on `chore/auto-loop`.
- **Alternatives:** Follow D-113 (human review and review fixes per story, in later sessions); or leave the stories off `main`, so they take their PRD fallback.
- **Decision:** Land the five stories in the order 6.1 → 2.5 → 5.8 → 2.6 → 6.2, fully automated. Claude cherry-picks each loop commit onto a fresh worktree from `main` and resolves text conflicts. It may make a minimal fix so the README tests pass, then opens the PR and merges with `finish.sh`, all without asking in between. There are no human walkthroughs and no code review: the README test command and CI are the gate. A story is skipped if a conflict needs a product decision, if tests still fail after a minimal fix, or if CI fails twice.
- **Rationale:** Marthe's choice, given in the task prompt for this session. It tests how far the loop's output gets with CI as the only check, and it gets the stories onto `main` before the freeze.
- **Consequences:**
  - All five are merged (#128–#132), and none was skipped.
  - The review fixes D-113 meant to ship with them did not ship, and neither did D-112's `details` column: 0017 is on `main` without it, so adding it now needs a new migration. Both are open items.
  - This entry was meant to be D-111, but that number was taken by a parallel session. The five commit messages say D-111; the PR descriptions were corrected to D-114.
- **Trace:** PRs #128–#132, D-109, D-112, D-113, [session log](sessions/2026-12-06-land-auto-loop-stories.md)

## D-115: The action log gets no `details` column in v1 (supersedes D-112)
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** D-112 added a `details` column to the action log, but migration 0017 reached `main` without it when the loop's stories were landed (D-114). The column work was left uncommitted in `../g53-kalland-auto-loop`. Adding it now needs a new migration, four days before the code freeze (D-096).
- **Alternatives:** A new migration 0020 with the ported work and tests; leave the question open.
- **Decision:** Drop it. The uncommitted work is kept as `stash@{0}` in the auto-loop worktree, not landed.
- **Rationale:** No v1 page shows the log (Story 6.4 is cut), so the details have no reader yet, and a schema change this close to the freeze adds risk for no visible gain.
- **Consequences:** Entries written in v1 hold only a label. If Story 6.4 is built later, details can only be added for new entries. The question whether `image.access_change` gets details is moot.
- **Trace:** session log `sessions/2026-12-07-auto-sweep.md`

## D-116: The loop stories' review findings are fixed by an unattended `bmad-loop sweep`
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** The loop stories 5.8, 2.6 and 6.2 reached `main` without their review findings fixed (D-114). Marthe asked for the fixes to be done automatically too.
- **Alternatives:** Fix each by hand with `bmad-build`; one sweep over the whole ledger, including the 51 older entries.
- **Decision:** The findings were added to `deferred-work.md` as DW-8 to DW-11, and `bmad-loop sweep --no-prompt` built them, with the open DW entries, on `chore/auto-sweep`. The older entries were moved aside in a branch-only commit, so the sweep did not convert and open them. Each bundle reached `main` as its own `fix/` PR, merged on green CI with no human review, as in D-114. Questions the triage raised were answered by Marthe (DW-9: keep the 2.6 decision).
- **Rationale:** Keeps the experiment of D-109 going on a small, well-scoped set of fixes, with `main` protected by one PR per fix and CI.
- **Consequences:** PRs #134–#138 came from the sweep, and #139 (DW-11) was done by hand. `chore/auto-sweep` and its branch-only commits (the ledger move and the `user_skill_level` line in `_bmad/config.toml`) are never merged. DW-1, DW-2 and the review's new entries DW-12 to DW-15 stay open.
- **Trace:** PRs #134–#139; session log `sessions/2026-12-07-auto-sweep.md`

## D-117: The final cut list for v1 is recorded before the freeze
- **Date:** 2026-12-07
- **Status:** Accepted (completes D-096)
- **Context:** D-096 drew the cut line on 2026-12-01 and asked for the final cut list to be recorded at the freeze (end of 2026-12-10). By 2026-12-07 every committed and if-time story was merged, and no more stories are planned before the freeze. The grading check of 2026-12-07 found `sprint-status.yaml` still showing the cut stories as plain `backlog` and every epic as `in-progress`.
- **Alternatives:** Wait until the freeze to record it; add a `cut` status to `sprint-status.yaml` (not one of BMad's statuses, so the status view and bmad-loop would not know it).
- **Decision:** Record it now, on Marthe's request. Built for v1: the spine and ranks 1–6, 8, 9, 11, 12, 13, 14, 17 and 21 (Stories 3.7, 3.8, 3.9, 4.8, 5.6, 5.7, 6.1, 2.5, 2.6, 3.12, 6.2, 6.3, 5.8, 2.7). Cut, with the PRD fallback: ranks 7, 10, 15, 16, 18, 19, 20, 22 (Stories 3.10, 3.11, 3.13, 3.14, 3.15, 6.4, 6.5, 7.4) and FR-43. In `sprint-status.yaml` the cut stories keep `backlog` with a "cut for v1" comment; epics 1, 2, 4 and 5 are `done`, and epics 3, 6 and 7 stay `in-progress`, marked closed for v1. The PRD, `epics.md` and `project-plan.md` get a final note each.
- **Rationale:** The planning documents should show the scope the app has, and nothing is left to build before the freeze. Keeping BMad's own statuses avoids breaking the tools that read the file.
- **Consequences:** Until the freeze, only fixes and documentation. If a cut story were built after all, this entry would need a successor.
- **Trace:** `docs/final-cut-list` branch, [grading check 2026-12-07](grading-checks/2026-12-07.md), D-096, D-100, D-109, D-114

## D-118: A staff user cannot deactivate themselves, and Settings hides Deactivate where the server refuses it
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** A staff user could deactivate themselves: their sessions ended at once and they were locked out until a colleague reactivated them. Setting a status the user already had still wrote a `user.status_change` entry. The Story 2.6 review had rejected changing both, and the unattended deferred-work sweep closed DW-9 on that basis. Neither decision was made by a person. Claude's review of the PRs merged without human review (`docs/loop-pr-review.md`, R1) and the Part 7 hand test (M7.11, F6) brought it up again. The Settings page also kept Deactivate enabled for the last active staff user, which the server always refuses.
- **Alternatives:** Keep the 2.6 behaviour and record it as accepted; refuse only on the server and keep the buttons; hide only the buttons.
- **Decision:** Marthe chose to fix R1, F6 and R5. `setStaffStatus` refuses self-deactivation with a plain message (`staffUsers.errors.self`). A status the user already has changes nothing, ends no session and records nothing. Settings shows no Deactivate on the viewer's own row or on the last active staff user's row, which keeps its note. The server still refuses both. The unused `setUserStatus` is removed (R5). This reverses the Story 2.6 review's choice and replaces DW-9's sweep resolution.
- **Rationale:** One click should not lock an agency user out. The log should record changes, not repeated clicks. The UI should not offer an action the server always refuses. A choice made by an unattended AI session needs a human decision before it stands.
- **Consequences:** Contacts and clients keep their earlier status behaviour; R1 named only staff users. R2–R4, R6–R9, F7 and F8 are still to be decided.
- **Trace:** `fix/staff-status-guards`, PR #143; `docs/review-loop-prs`, PR #144; [session log](sessions/2026-12-07-staff-status-guards.md); spec-2-6; DW-9

## D-119: Open deferred-work items are fixed by one subagent per item, and e2e is verified one branch at a time
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Six deferred-work items were open three days before the freeze (DW-1, DW-2, DW-12 to DW-15). Marthe asked to do "each one with sub agents". Claude started six subagents at once, each in its own worktree with its own Compose project name. All test stacks still build the same image tags (`crm-dam-app:local`, `crm-dam-e2e:local`), so a parallel build could replace another stack's image, and the load gave 5-second login timeouts. No parallel e2e result could be trusted.
- **Alternatives:** One session fixing the items in turn; bundling them in one PR; bmad-loop's unattended sweep (D-109), which had left these items over its bundle limit.
- **Decision:** One worktree, branch, commit and PR per item, built by a subagent that does not commit. Claude reviews the diffs, re-runs unit and e2e one branch at a time, and opens the PRs only after Marthe's ok. Parallel runs are fine for writing the code and for unit tests; e2e verification is sequential until each stack gets its own image tags. Flaky e2e tests found on the way are recorded (DW-16) instead of retried silently.
- **Rationale:** Small PRs are easy to review and to trace to a DW item; the human gate before commit keeps D-114's CI-only merging from repeating. Sequential runs gave clean results (284/284) where the parallel ones failed in unrelated tests.
- **Consequences:** PRs that change the README's test count conflict with each other and must be rebased in merge order. Running e2e stacks side by side needs distinct image tags first (open item).
- **Trace:** PRs #146–#152; [session log](sessions/2026-12-07-dw-fixes-subagents.md); deferred-work DW-1, DW-2, DW-12–DW-16; D-016, D-109, D-114

## D-120: The mock's hold and release hook replaces the slow delay in the e2e tests
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Two e2e tests need an image that is still generating when a second tab opens. They relied on the mock waiting 9 s longer for a `slow` file name, and failed now and then on slow runners (DW-16).
- **Alternatives:** A longer delay (makes the failure rarer, not gone, and slows the suite); a test-only HTTP route or environment flag to release the mock (more surface in the app, must be kept out of production); a hold released by a second upload, inside the mock only.
- **Decision:** A file name starting with `hold-<token>` stays generating until the mock generates a file starting with `release-<token>`, capped at 30 s after the mock delay (half the 60 s generation lease). The `slow` hook is removed. The tests' second tab reloads until the server shows the row as Generating. The third flaky test, `walls.spec.ts:99`, is split off as DW-17 (Marthe's choice).
- **Rationale:** The test decides when generation ends, so no timing window is left; the hook stays in the mock (AD-22) with no new route or flag.
- **Consequences:** Uploads in dev and demo whose names start with `hold-` or `release-` behave specially with the mock (documented in the README). Each test run leaves one extra `release-…` draft per held test.
- **Trace:** PR #154, `spec-dw-16-flaky-e2e.md`, [session log](sessions/2026-12-07-dw-16-flaky-e2e.md)

## D-121: A pre-freeze review of `main` sets the order of the remaining work before the freeze
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** The epic 3 and 6 retros asked for a narrow code review of the merged code before the freeze (end of 2026-12-10), weighted towards the boundaries between stories that no single story session saw both sides of. Several known items (#78, R2–R9 in `docs/loop-pr-review.md`, the retro actions) were also still open, with three days left.
- **Alternatives:** Review only the diffs of the latest PRs; review without a spec (12 subagents); keep fixing the open items in the order they were found.
- **Decision:** `bmad-code-review` reviewed the files as they stand on `main` (`1207d2d`), as full-file diffs in four groups (access, licences and downloads, auth and accounts, upload), with an Acceptance Auditor against each group's stories in `epics.md` (Marthe's choice): 16 subagents. Claude triaged every finding against the code. The one must-fix (M1, revoked licences shown as active on the client Overview) is fixed on `fix/overview-revoked-licences`. Marthe accepted this order for the rest: (1) #78, (2) a decision session for A1–A4, the R3 addition, R2–R9 and the Log-out gap, (3) one no-op rule for the action log, (4) DW-19, (5) DW-21, (6) R7, (7) DW-20 after the freeze.
- **Rationale:** What a user or examiner can hit comes first, then decisions only Marthe can make (cheap, and they count for process), then tests and tidying. Reviewing whole files found a bug at a story boundary (4.8 vs 5.7) that the per-story reviews could not see.
- **Consequences:** A1–A4 in `docs/pre-freeze-review.md` stay proposals until Marthe decides them. DW-19 to DW-21 are open in `deferred-work.md`. Only fixes and documentation until the freeze (D-117).
- **Trace:** PR #158, [docs/pre-freeze-review.md](../pre-freeze-review.md), [session log](sessions/2026-12-07-pre-freeze-review.md), epic 3 and 6 retros, D-117

## D-122: Fix dev dependency vulnerabilities with npm overrides, not downgrades
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** A security check before the freeze ran `npm audit`. Production dependencies had no findings; dev dependencies had 10 (1 critical in `cross-spawn`, Windows only; 9 moderate in `esbuild` under drizzle-kit's `@esbuild-kit/*` and in `glob`/`minimatch` under designsystemet's style-dictionary). drizzle-kit 0.31.11 and designsystemet are already at their latest versions, so no upgrade removes them, and `npm audit fix --force` would downgrade drizzle-kit to 0.18.1 and designsystemet to 1.5.1.
- **Alternatives:** Fix only the critical finding and accept the 9 moderate ones as a documented risk (Claude's first proposal); `npm audit fix --force`; npm `overrides`.
- **Decision:** `npm audit fix` without `--force` (`cross-spawn` 7.1.2, `minimatch` 11.0.10), plus exact-version `overrides` in `package.json`: `esbuild` 0.25.12 under `@esbuild-kit/core-utils` and `glob` 14.0.8 under `@bundled-es-modules/glob`. Marthe chose to fix all findings rather than accept them.
- **Rationale:** drizzle-kit 0.31 never loads `@esbuild-kit` (it uses `tsx`) and already uses esbuild 0.25.12 itself; glob 14.0.8 keeps the `glob/raw` export that style-dictionary uses and brings a patched minimatch. Verified with `npm audit` (0 vulnerabilities), a byte-identical `theme:build`, `drizzle-kit generate` (no schema changes), lint, typecheck and 1403 Vitest tests in Docker.
- **Consequences:** The overrides pin exact versions and must be removed once drizzle-kit drops `@esbuild-kit` or style-dictionary moves to glob ≥14.0.6. The commit message of `fabb265` says D-121 because a parallel session took that number before this entry was written; PR #157's title and description say D-122.
- **Trace:** commit `fabb265`, PR #157, [session log](sessions/2026-12-07-npm-audit-fix.md)

## D-123: The location checklist matches whole words of tag names
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** The AD-17 location checklist (`LOCATION_TAG`, Story 1.4) matched tag names as substrings. The ICC `chrm` tags that thumbnails, previews and client copies keep (`ICC-chrm:ChromaticityChannels`, …) contain "city", so photos with such a profile could not be uploaded (#78); pilot images 11 and 12 were refused in the Story 3.5 hand run.
- **Alternatives:** Keep substring matching and exclude the known false positive (for example "city" not preceded by "chromati"); match whole words of the tag name, as the issue proposed.
- **Decision:** `isLocationTag()` splits a tag name into words (group separators, hyphens, camelCase and letter/digit boundaries) and matches the same checklist words (gps, location, city, province, state, country, thumbnail image, preview image) as whole words. `gps` also matches at the start of a word, because ExifTool glues it to a following capital run (`GPSDOP`, `GPSHPositioningError`). `IDENTIFYING_TAG` is unchanged.
- **Rationale:** Whole words remove the whole class of substring false positives (Chromaticity, WebStatement), not just the one found. The review pass showed that pure word splitting lost `GPSDOP`, hence the `gps` prefix rule.
- **Consequences:** A location word glued to another word in all lower case (a hypothetical `gpslatitude`) is no longer caught. ExifTool names its tags in CamelCase, derived files keep only the ICC profile and client copies keep only the FR-35 whitelist, so the fail-closed check still covers every tag those files can carry. `ExifIFD:SubjectLocation` still matches "location", as before.
- **Trace:** commit `7129a0d`, PR #160, issue #78, [spec](../../_bmad-output/implementation-artifacts/spec-gh-78-location-check-chromaticity.md), [session log](sessions/2026-12-07-location-check-chromaticity.md), AD-17

## D-124: v1 accepts four account risks that follow from one trusted staff role
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** The review of the loop PRs (R2 in `docs/loop-pr-review.md`) and the pre-freeze review (A2, A3, A4 in `docs/pre-freeze-review.md`) found four account behaviours that no D-entry covered: (R2) any staff user can take over another staff account by changing its email and making a setup link; (A2) deactivating a contact or client ends no sessions and cancels no setup links, so both work again if staff reactivate the account; (A3) changing an email keeps the account's sessions and password; (A4) a deactivated account manager blocks edits of their clients until another manager is chosen.
- **Alternatives:** For each, a small `fix/` branch before the freeze: refuse email changes and setup links on colleagues (R2), delete sessions and open setup links at deactivation (A2), end sessions on an email change (A3), allow saving with the unchanged inactive manager (A4).
- **Decision:** Accept all four for v1 (Marthe's choice of Claude's recommendation in the decision session). The README says that every staff user is fully trusted in v1 and that an admin role comes later. An email change is for the same person (FR-2); to hand an account over, staff deactivate it and add a new one. Reactivating an account is a deliberate staff act that also restores its earlier sessions and unused links. The A4 refusal says what to do.
- **Rationale:** Every case needs a staff user acting on purpose. Deactivation is already enforced on every request and at every redeem, so a deactivated account can do nothing. Each fix touches auth or accounts code three days before the freeze, for a risk that v1's single staff role makes inherent.
- **Consequences:** The README's "What v1 does not include" gets a security note. The Decision cells for R2, A2, A3 and A4 are filled in. An admin role, ending sessions at deactivation and reassigning clients belong to a later version.
- **Trace:** [docs/loop-pr-review.md](../loop-pr-review.md) R2, [docs/pre-freeze-review.md](../pre-freeze-review.md) A2–A4, D-121, FR-2, Story 2.6

## D-125: The per-email login limit and its lockout are accepted for v1
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Story 2.7 (NFR-2b) refuses every login for an email after 10 failures in 15 minutes, including the right password. Anyone who knows a user's email can keep them out (R3), and setting a new password from a setup link does not clear the limit (R3+, pre-freeze review), so the user is refused again after logging out.
- **Alternatives:** Clear the limit when a password is set from a setup link (small `fix/` branch); count per email and IP address.
- **Decision:** Accept both for v1 (Marthe's choice of Claude's recommendation) and note it in the README.
- **Rationale:** This is the usual trade-off of a per-email limit: it stops guessing one password from many addresses, at the price of a lockout that ends on its own after 15 minutes. A per-IP count needs trusted proxy headers, which v1 does not configure.
- **Consequences:** The README's security note names the lockout. The Decision cells for R3 and R3+ are filled in.
- **Trace:** [docs/loop-pr-review.md](../loop-pr-review.md) R3, [docs/pre-freeze-review.md](../pre-freeze-review.md) R3+, NFR-2b, Story 2.7, D-121

## D-126: Three lock windows in licences and downloads are accepted for v1
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** (A1) Revoke does not take the client's advisory lock, so a ZIP or copy whose access check ran just before the revoke committed may still finish. (R6) Checkout does not take the licence-type lock, so a price or text saved within the same milliseconds can grant a licence at the old price or with a newer text than the contact read. (R4) A ZIP holds the client's lock and one transaction while it builds up to 200 copies, so the same client's checkouts and downloads wait until it is written.
- **Alternatives:** Revoke takes the client lock, and checkout takes the licence-type lock and compares the text version (about 1–2 h plus tests); build ZIP copies outside the transaction.
- **Decision:** Accept all three for v1 (Marthe's choice of Claude's recommendation). R4 also gets a deferred-work entry (DW-22) for after v1.
- **Rationale:** A revoke or a price change governs later access and checkouts. The A1 and R6 windows are milliseconds wide, and the licence record is correct either way. The 200-image cap bounds the R4 wait, and only the same client waits. Each fix changes a core write path of the all-or-nothing ZIP or checkout just before the freeze.
- **Consequences:** The Decision cells for A1, R4 and R6 are filled in; DW-22 is open in `deferred-work.md`. Updated 2026-12-08 after PR #172 (D-134): the same client is no longer made to wait during a ZIP; its other downloads and checkouts are refused as busy and the contact clicks again. The 200-image cap now bounds how long they are refused.
- **Trace:** [docs/pre-freeze-review.md](../pre-freeze-review.md) A1, [docs/loop-pr-review.md](../loop-pr-review.md) R4, R6, Stories 5.3, 5.6, 5.7, 5.8, 6.2, D-121

## D-127: SC-8 is shown with a database query, since the action log has no page
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Story 6.1 records every important action, but the log's page (FR-42b, Story 6.4) is cut (D-117), so SC-8 can only be shown from the database (R9).
- **Alternatives:** A ready-to-run `psql` query in the README for the examiner.
- **Decision:** Accept (Marthe's choice of Claude's recommendation). Part 7 of the manual test plan checks the log with `psql`, and the reflection report says so.
- **Rationale:** The recording is delivered and tested; only the view is cut, and the README already says SC-8 has no page to read it.
- **Consequences:** The R9 Decision cell is filled in. The reflection report mentions it.
- **Trace:** [docs/loop-pr-review.md](../loop-pr-review.md) R9, SC-8, FR-42b, D-117

## D-128: Log out asks first while files upload (Story 3.1 gap)
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Story 3.1's AC "leaving the app while files upload asks first" does not cover Log out. Log out is a Server Action form outside the upload provider, so the queue is dropped without asking. The gap was deferred to Story 3.11, which D-117 cut, so it had no home (epic-3 retro S3, action 5).
- **Alternatives:** Record it as an accepted v1 deviation, with no code change.
- **Decision:** Fix it before the freeze on a `fix/` branch: Log out asks first while files upload, like the other ways of leaving, with an e2e test (Marthe's choice of Claude's recommendation).
- **Rationale:** It is a user-facing miss of a declared acceptance criterion, and the fix is expected to be small (about 1 h with its test).
- **Consequences:** A `fix/` branch is added to the pre-freeze work after the no-op rule (D-129). The epic-3 retro's open item S3 closes with it.
- **Trace:** Story 3.1 AC 3, [epic-3 retro](../../_bmad-output/implementation-artifacts/epic-3-retro-2026-12-07.md) S3 and action 5, D-117, D-121

## D-129: A write that changes nothing records nothing in the action log
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** Write functions disagreed on whether a save that changes nothing is an action (epic-6 retro P1). `setStaffStatus` (D-118), the licence settings and `removeAiKey` with no key write and record nothing. `setContactStatus`, `setClientStatus` and identical re-saves of AI settings, clients and contacts record an entry, and so do `updateDraftField` for a duplicate keyword add or an empty remove, and `applyBatchSettings` for unchanged drafts, including drafts still uploading that are later deleted (pre-freeze review). FR-42a does not say which is right.
- **Alternatives:** Every accepted save records an entry (would undo part of D-118); write the current mixed behaviour down with no code change.
- **Decision:** One rule (Marthe's choice of Claude's recommendation): a write that changes nothing writes nothing and records nothing. The rule goes into the contract comment of `record()` (`src/modules/activity/record.ts`), and the functions above that record a no-op are fixed on a `fix/` branch with tests.
- **Rationale:** It matches the newest decisions (D-118, licence settings) and keeps the log a list of changes, which is what SC-8 asks for. A version bump with no change would also refuse a parallel save for nothing.
- **Consequences:** FR-42a is read as "every important change". The fix is item 3 of the D-121 order.
- **Trace:** [epic-6 retro](../../_bmad-output/implementation-artifacts/epic-6-retro-2026-12-07.md) P1 and action 2, [docs/pre-freeze-review.md](../pre-freeze-review.md), D-118, FR-42a, Story 6.1

## D-130: Epics 3 and 6 are accepted for v1 with open items, over the retros' verdicts
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** The epic 3 and 6 retrospectives rejected both epics because stories were unfinished (3.10, 3.11, 3.13–3.15; 6.4, 6.5). Every one of them was cut for v1 by D-117, and each retro left the override to Marthe.
- **Alternatives:** Keep both verdicts as rejected, with the cut stories listed as open.
- **Decision:** Override both to "accepted with open items" on the grounds of D-117 (Marthe's choice of Claude's recommendation). The open items are the retros' remaining actions: the hand tests (epic-3 action 9, epic-6 action 3), the planning-docs reconciliation (epic-3 action 10), the test isolation after the freeze (epic-3 action 12) and the two process lessons (epic-6 actions 4 and 5).
- **Rationale:** The verdicts measured the epics against their full story lists; v1's scope is the list after D-117, and every story in it is done with CI green.
- **Consequences:** The override is noted in both retros and in `sprint-status.yaml`. Epics 3, 6 and 7 stay `in-progress` there, since the cut stories stay in the backlog for a later version.
- **Trace:** [epic-3 retro](../../_bmad-output/implementation-artifacts/epic-3-retro-2026-12-07.md), [epic-6 retro](../../_bmad-output/implementation-artifacts/epic-6-retro-2026-12-07.md), D-117

## D-131: At startup every generating image fails as interrupted, whatever its lease
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** DW-19 (pre-freeze review L1): AD-12 failed a `generating` image at app start only when its 60 s lease had run out, so after a restart within 60 s of a claim the image stayed `generating` and no edit, publish, retry or discard path accepted it.
- **Alternatives:** Keep the lease check and let a later restart clean up; or add a path that accepts `generating` images.
- **Decision:** Without the FR-15 worker the app is one process, so at app start every `queued` and every `generating` image becomes `failed` ("interrupted"), whatever its lease (Marthe's approach, given in the task). The lease is still written at claim, for a future FR-15 worker. To test it on the shared parallel test database, `failInterruptedGenerations` takes a `Tx` and its test runs in a transaction that is rolled back; `instrumentation.test.ts` mocks it (Claude's choice, not changed by Marthe).
- **Rationale:** Nothing claimed before a start of a single process can still be running. The rolled-back test and the mock keep the new rule from failing other test files' `generating` rows.
- **Consequences:** AD-12's startup rule is changed. Running a second app instance against the same database would fail its live generations (the image stays retryable). No test file now changes another's `queued` rows, so three test lists can include `queued` again (DW-24).
- **Trace:** PR #165 (`bdab494`, `aae5e5d`), [spec-dw-19-stuck-generating](../../_bmad-output/implementation-artifacts/spec-dw-19-stuck-generating.md), [session log](sessions/2026-12-07-dw-19-stuck-generating.md), DW-19, DW-24

## D-132: Log out while files upload asks in an app dialog, and "Log out anyway" cancels the uploads
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** D-128 said Log out should ask first while files upload, but not how, nor what confirming does. Review pass 1 of the fix showed that a dialog alone was not enough: after "Log out anyway" the file being sent was still stored and the waiting files were still sent (each refused) after logout, while the dialog said they were not added. The dialog could also read "0 files" if the uploads ended while it was open.
- **Alternatives:** The browser's own `confirm()`; keep the queue as it is and reword the text to "may not be added"; keep the dialog open with an "All files have uploaded" text when the count reaches 0.
- **Decision:** An app dialog in the Unsaved-changes style, "Stay on this page" primary and focused, "Log out anyway" secondary. "Log out anyway" aborts the file being sent and drops the waiting files before logging out. The dialog closes as Stay when the count reaches 0. (Marthe's choices of Claude's recommendations.)
- **Rationale:** It matches the app's other confirm dialogs and NFR-5a; the text "not added to the batch" is then true for every file, and nothing is sent after the session ends.
- **Consequences:** The upload queue context gains `cancelUploads()`, and the provider wraps the staff `Shell`, so the shared account menu imports from the staff upload module. The epic-3 retro's open item S3 closes with PR #166.
- **Trace:** D-128, Story 3.1 AC 3, [spec](../../_bmad-output/implementation-artifacts/spec-d-128-logout-upload-guard.md), PR #166, [session log](sessions/2026-12-07-logout-upload-guard.md)

## D-133: Security review before the freeze: fix S1, S2, S3 and S6, accept S4 and S5 for v1
- **Date:** 2026-12-07
- **Status:** Accepted
- **Context:** A read-only whole-app security review ran on `main` before the 12-10 freeze. It found no access-rule leak and no injection. There are six findings ([docs/security-review.md](../security-review.md) on `fix/security-hardening`). S1 (medium): every client copy and ZIP holds one of the 10 pooled database connections while it waits for the client's advisory lock, so one contact sending about 10 parallel ZIPs makes every other user's request time out. This undercuts D-126's rationale for R4 ("only the same client waits"). S2: `safeReturnTo` can return `//evil.com`; it cannot be used today only because login checks it twice. S3: no `frame-ancestors`/`X-Frame-Options` header (clickjacking of staff actions). S4: sessions have only an 8-hour idle timeout and no absolute lifetime. S5: login is limited only per email, and `login_attempts` rows for other emails are never cleaned up. S6: Compose publishes the app on all interfaces with seeded demo users whose password is in the README.
- **Alternatives:** Fix all six before the freeze; accept all as v1 risks; fix the cheap and the medium ones and accept the rest.
- **Decision:** Fix S1, S2, S3 and S6 on `fix/security-hardening` before the freeze. Accept S4 and S5 for v1. The informational note (no explicit sharp `limitInputPixels`) is still open. (Marthe's choice of Claude's recommendation.)
- **Rationale:** S1 can take the whole app down for every user, and a try-lock that answers "busy" instead of queueing is a contained change. S2, S3 and S6 are one-line fixes or close to it. S4 is bounded by the idle timeout, and sessions end on password change and deactivation. S5's real fix (a per-IP limit) needs a trusted proxy header, which belongs to the rollout gate (RG-1), and D-125 already covers the per-email lockout.
- **Consequences:** `fix/security-hardening` gets S1, S2, S3 and S6 with tests. The Decisions table in `docs/security-review.md` records each choice. S1's fix changes the R4 situation in D-126, so update D-126's consequences when it merges.
- **Trace:** session log [2026-12-07-dw-23-keyword-no-op](sessions/2026-12-07-dw-23-keyword-no-op.md), D-124, D-125, D-126, DW-22

## D-134: The client lock never waits: a second copy, ZIP or checkout of one client is refused as busy
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** D-133 decided to fix S1 with a try-lock. The security review named only client copies and ZIPs, but checkout takes the same advisory lock on the client (AD-19). Left queueing, a checkout would still hold a pooled connection while a long ZIP runs, so parallel checkouts could use up the pool the same way.
- **Alternatives:** Try-lock only in copy and ZIP; keep waiting but cap parallel copies per process outside the pool; retry the try-lock on the server outside the transaction; refuse in all three.
- **Decision:** Copy, ZIP and checkout all take the client's lock with `pg_try_advisory_xact_lock`. A taken lock is `Conflict`: downloads answer 409 `errors.downloadBusy`, checkout returns `errors.checkoutBusy`, and the buttons and form show a "try again in a moment" message. No retry on the server. AD-19 now says these "never run at the same time; a second one is refused as busy". (Marthe approved the spec with this.)
- **Rationale:** No request waits while it holds a connection, so one client cannot block the pool for others. S5 (one active licence per client and image) still holds because the grants still never run at the same time.
- **Consequences:** Two contacts of one client who download or check out at the same moment: one gets the busy message and clicks again. While a large ZIP builds, the same client's other downloads and checkouts are refused, which makes DW-22 (build copies outside the lock) more valuable after v1. D-126's R4 rationale changes from "the same client waits" to "the same client is refused"; update D-126 when PR #172 merges.
- **Trace:** PR #172, `fix/security-hardening` f29275b, spec-security-hardening-s1-s2-s3-s6.md, AD-19, D-133, session log [2026-12-08-security-hardening](sessions/2026-12-08-security-hardening.md)

## D-135: A duplicate keyword is refused with a message instead of a silent clear
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** DW-25 claimed the Library panel adds a keyword chip that is already there in another letter case. The night session found that `KeywordChips.add` already refused it, on Upload, in the Library and in the batch settings, but silently: the input was just cleared, so staff could not tell why nothing happened.
- **Alternatives:** Keep the silent clear and close DW-25 as not reproducible; show a message.
- **Decision:** Show a message (Marthe). The input keeps the typed text, is marked invalid and shows "The keyword {k} is already in the list." (with the chip's own spelling) until it changes. The wording avoids "this image" because the batch settings use the same component.
- **Rationale:** A refusal with no feedback looks like a broken button. The same pattern is used for the other inline field errors.
- **Consequences:** One shared change covers all three places. `epics.md` (Story 3.3 AC) and `EXPERIENCE.md` (keyword chip) describe the message. DW-25 is closed.
- **Trace:** PR #173, `fix/dw-25-keyword-case` 290e2f4, 04fd0db, DW-25, session log [2026-12-08-overnight-tasks](sessions/2026-12-08-overnight-tasks.md)

## D-136: A fresh-clone run of the README is the last step of the project
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** The plan (D-096) put a fresh-clone README re-run somewhere in 12-11 to 12-15. A run on 12-08 (`6782d36`) passed, and the README record was updated with it. Fixes after the freeze can still change the build, the start-up or the test counts.
- **Alternatives:** Treat the 12-08 run as the final check; re-run once after the freeze; re-run as the very last action before hand-in.
- **Decision:** The 12-08 run updates the README record now. A last fresh-clone run (build, start, the README's test command, and the walk-through by hand) is the final thing done in the project, after every other change, and its result goes into the README.
- **Rationale:** The examiner starts from a fresh clone, so the last commit must be the one that was checked that way.
- **Consequences:** Nothing is merged after that run except the README record it produces. If anything else changes, the run is repeated.
- **Trace:** `docs/readme-fresh-clone-12-08`, session log [2026-12-08-overnight-tasks](sessions/2026-12-08-overnight-tasks.md), D-096

## D-137: The last pre-freeze fix list: F1, F3, F4, F5, F7, the sharp pixel limit, DW-20 and a time-boxed look at DW-17/18; F8 is accepted
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** After the grading check (2026-12-07), the hand tests and the security review, these items had no decision: the findings F1–F8 in `docs/manual-test-plan.md` (F6 was fixed on `fix/staff-status-guards`), R8 in `docs/loop-pr-review.md`, the security review's note on sharp's decoded image size, DW-17, DW-18 and DW-20 in `deferred-work.md`, and the M1.3 and M1.10 test steps.
- **Alternatives:** For each item: fix it before the freeze or accept it for v1. For F8: a confirmation, or a confirmation plus the direction in the action log (new action types or a migration). For M1.10: change the step, or make the header search live.
- **Decision:** (Marthe's choices, all on Claude's recommendation.) Fix before the freeze: F1 (the licence line wraps inside the duplicate alert), F3 (a refused save keeps the chosen select value, in every form with a select), F4 (the selected Library tile and its details scroll into view), F5 (long keyword chips stay inside the panel at 360 px), F7 (the price limit reads "1,000,000"), the sharp limit (`limitInputPixels` of 100 MP and a fixed `concurrency`, with a clear message), and DW-20 (the staff copy drops the original's leftover date and place tags). DW-17 and DW-18 get one hour with repeated runs and traces; if no cause is found, they stay open as accepted flakes. Accept for v1: F8 (Activate undoes a deactivation in one click, the action log has no page (D-127), and storing the direction would change the schema just before the freeze). F2 is closed as not seen (12-07). R8 is closed: DW-13 fixed it. The test plan changes M1.3 to use a higher `MOCK_DELAY_MS` and M1.10 to say the header search applies on Enter.
- **Rationale:** F3 and F5 are Medium and hit staff in normal use; the others are small and contained. The sharp limit makes memory use predictable for a cheap change. F8's full fix touches the append-only action log, the riskiest kind of change this late. Search on Enter is a plain GET search, as the UX spec has it.
- **Consequences:** Code goes in three branches: `fix/hand-test-findings` (F1, F3, F4, F5, F7, and the Decision cells and test steps in the two docs), `fix/sharp-input-limits` and `fix/dw-20-staff-copy-tags`, plus `fix/dw-17-18-flaky-e2e` for the time-boxed look. The worktrees of the unattended loop (`../g53-kalland-auto-sweep`, `../g53-kalland-auto-loop`) are removed; their local branches are kept as history.
- **Trace:** `docs/manual-test-plan.md` Findings, `docs/loop-pr-review.md` R8, `docs/security-review.md` (note), DW-17, DW-18, DW-20, grading check 2026-12-07, session log for 2026-12-08 (finish-v1)

## D-138: v1 closes on 2026-12-08, two days before the planned freeze
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** D-096 set the code freeze at the end of 2026-12-10 and the deadline at 2026-12-15. Every committed and if-time story is merged (D-117), and the remaining items fit in one day.
- **Alternatives:** Keep working until the 12-10 freeze; close v1 today.
- **Decision:** Finish v1 today: the D-137 fixes, Marthe's own hand test of Part 7, `/grading-check`, and then the last fresh-clone run (D-136) as the final step. If something is still unfinished tonight, the 12-10 freeze from D-096 still applies to it.
- **Rationale:** The plan has no work left that needs the extra days, and closing early leaves time for the reflection report before the deadline.
- **Consequences:** D-136's last fresh-clone run happens today, after the last code merge. After it, only the README record it produces is merged.
- **Trace:** D-096, D-117, D-136, D-137, session log for 2026-12-08 (finish-v1)

## D-139: F1, F3, F4 and F5 were already fixed; D-137's fix list is corrected, and F7 shows "1,000,000"
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** D-137 listed F1, F3, F4 and F5 as code fixes for `fix/hand-test-findings`, and closed F2 as not seen. Planning that branch found all five already fixed on 12-05, after that day's test build `e316494`: F3 in PR #104, F1 and F5 in PR #105, F2 in PR #107, F4 in PR #108. The test plan's "Issue / fix" column had never been filled in, so the findings looked open. F7 also reverses a Story 6.2 review patch, which turned grouping off because the price field refuses commas.
- **Alternatives:** For F1/F3/F4/F5: record them as fixed and rely on their e2e tests, or also re-check them by hand. For F7: "1,000,000" as D-137 says, or keep "1000000" and accept F7.
- **Decision:** (Marthe's choices, both on Claude's recommendation.) F1, F3, F4 and F5 are recorded as fixed with their PRs. There is no new code or hand re-check for them. F2's Decision names PR #107. F7 shows "1,000,000".
- **Rationale:** Re-fixing merged work would be duplicate work, and each fix has its own e2e test (the 12-07 M1.4 check also covers F1 at 1568 px). "1,000,000" matches "20,000", and the message and hint already say to use a point for decimals.
- **Consequences:** `fix/hand-test-findings` holds only F7 and the docs. The "Consequences" of D-137 for that branch are read with this correction. Someone who types "1,000,000" into the price field is refused with the same message.
- **Trace:** PR #178 (`a6460e2`, `b725681`), [spec-hand-test-findings](../../_bmad-output/implementation-artifacts/spec-hand-test-findings.md), D-137, [session log](sessions/2026-12-08-hand-test-findings.md)

## D-140: The Licences tab's ZIP checkboxes are not restored after Back, ending DW-7's restored-tick count (DW-18)
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** In the D-137 time box, DW-18 turned out to be a race in the app, not in the test. After Back, Chromium restores the ticked ZIP checkboxes 2–10 ms after `pageshow` with no event, so the read on mount (DW-7) could come first and leave ticked boxes next to "Download 0 selected as ZIP" (1 of 30 runs).
- **Alternatives:** Re-read the form on each animation frame for about a second after mount (keeps the restored ticks, but still timing-based); `autocomplete="off"` on the checkboxes (no restore at all); no code change, with DW-18 kept as an accepted flake.
- **Decision:** (Marthe's choice, on Claude's recommendation.) `autocomplete="off"` on the Licences tab's ZIP checkboxes. When Back reloads the page, the boxes and the count are both empty; a back/forward cache restore keeps both. The read on mount stays, because it also counts boxes ticked before hydration.
- **Rationale:** It is the only option that does not depend on timing. Ticks lost on Back are a minor inconvenience, while a count that disagrees with the boxes is a visible bug.
- **Consequences:** DW-7's restored-tick behaviour is superseded; M7.17 in `docs/manual-test-plan.md` expects the new behaviour and its Back step needs a new hand check. The e2e test asserts the empty state and the attribute. A test for ticks before hydration is deferred (`deferred-work.md`).
- **Trace:** DW-7, DW-18, D-137, `_bmad-output/implementation-artifacts/spec-dw-17-18-flaky-e2e.md`, branch `fix/dw-17-18-flaky-e2e`, session log for 2026-12-08 (dw-17-18-flaky-e2e)

## D-141: A page reached with Back may show data from when it was loaded (F9), accepted for v1
- **Date:** 2026-12-08
- **Status:** Accepted
- **Context:** The 12-08 hand test (F9) revoked a licence while the contact had the Licences tab open. After in-app navigation and Back, the tab still showed the licence as active and tickable; a reload showed "Removed by the agency". Next.js reuses its client copy of a page on back/forward navigation, so every contact page (Find images, My images, Overview, Licences) behaves the same way, as does a page that is simply left open.
- **Alternatives:** Accept for v1; make the Licences tab reload its data when reached with Back (about 1 h and an e2e test for Back); do it on every contact page (about 2 h, an extra server request on each Back, new e2e tests).
- **Decision:** Accept for v1 (Marthe's choice of Claude's recommendation). No code change.
- **Rationale:** The server checks access again on every download, ZIP and checkout, so a stale page cannot hand out a file or a licence (M7.18: no ZIP, no log entry). The refusal already says "Reload the page to see what you can download." A fix on freeze day would touch every contact page and the Back behaviour that DW-18's flaky test came from.
- **Consequences:** The F9 Decision cell in `docs/manual-test-plan.md` points here. If it matters after v1, a client component can refresh the page data on back/forward navigation.
- **Trace:** `docs/manual-test-plan.md` F9, M7.17, M7.18, PR #181, session log for 2026-12-08 (finish-v1)

## D-142: One process-only PR may be merged after the final README record
- **Date:** 2026-12-08
- **Status:** Accepted (narrows D-136)
- **Context:** D-136 says nothing is merged after the last fresh-clone run except the README record it produces. That record was merged as PR #186 (`6ca9b9f`), but the session that ran it still had to write its session log (`/wrap-up`) and its transcript (`/exit`), which reach `main` only through a `/commit-logs` PR.
- **Alternatives:** Run `/wrap-up` and `/commit-logs` before merging the README record (the transcript is only written at `/exit`, so it would still be missing); leave this session's log and transcript off `main`; allow one process-only PR after the record.
- **Decision:** Marthe allowed one last `/commit-logs` PR after the README record. It may only touch `docs/process/` and `.logs/` (the `Logg:` commits), checked by the `process-separation` workflow.
- **Rationale:** Process files do not change the build, the start-up or the tests, so the fresh-clone record still holds for every file the examiner runs, and leaving out the last session's log would leave a gap in the trail for criterion 1.
- **Consequences:** Any change outside `docs/process/` and `.logs/` after `6ca9b9f` means repeating the fresh-clone run (D-136).
- **Trace:** PR #186, session log [2026-12-08-loop-pr-review](sessions/2026-12-08-loop-pr-review.md), D-136

## D-143: One last process-only PR may be merged on or before the deadline
- **Date:** 2026-12-08
- **Status:** Accepted (narrows D-142)
- **Context:** D-142 allowed one process-only PR after the final README record, and PR #187 used it. Sessions after that (this one, the reflection-report sessions up to the 12-15 deadline) still write prompt logs, session logs and transcripts in `docs/process/`.
- **Alternatives:** Leave the last sessions off `main`; allow one more `/commit-logs` PR at the end.
- **Decision:** (Marthe's choice, on Claude's recommendation.) One last `/commit-logs` PR, touching only `docs/process/` and `.logs/`, may be merged on or before 2026-12-15. It comes after the repeated fresh-clone run of D-144.
- **Rationale:** Process files do not change the build, the start-up or the tests (as D-142 argues), and the trail for criterion 1 stays complete.
- **Consequences:** Any change outside `docs/process/` and `.logs/` after the repeated fresh-clone record still means another fresh-clone run (D-136).
- **Trace:** D-142, PR #187, [session log](sessions/2026-12-08-security-pentest.md)

## D-144: Pen test findings: P1 and P5 are fixed after the v1 close, P2–P7 accepted for v1
- **Date:** 2026-12-08
- **Status:** Accepted (reopens D-138 for this fix)
- **Context:** A gray-box penetration test of the running app (`docs/security-pentest.md`) found P1 (Medium): the app answered any `Host` header, so a DNS-rebinding page could log in with the public demo password in the victim's browser and use the app on 127.0.0.1, which undid S6 (D-133). It also found two low (P2, P3) and four informational findings (P4–P7). v1 had closed the same day (D-138), with the fresh-clone record as the last step (D-136).
- **Alternatives:** Report only, with every finding accepted; fix the high and critical findings and accept the rest; fix everything. For the Host rule: an exact match with `APP_ORIGIN` plus Next's `__NEXT_PRIVATE_ORIGIN` set to `APP_ORIGIN` in Compose (B), or `APP_ORIGIN`'s host and `localhost` on the server's port (A).
- **Decision:** (Marthe's choices, on Claude's recommendations.) Fix serious findings and accept the rest. P1 was rated Medium, under that line, but Marthe approved fixing it together with P5 (`poweredByHeader: false`). The proxy answers 421 unless `Host` is `APP_ORIGIN`'s host or `localhost` on the server's port (A). P2–P7 are accepted for v1. Marthe accepted repeating the fresh-clone run after the merge.
- **Rationale:** The fix is small and restores what S6 was meant to give. An exact match broke Log out and SC-3 in the e2e stack, because Next renders a redirecting action's target by fetching it from itself at `localhost:3000`; a rebound page always sends the attacker's name, so accepting `localhost` keeps P1 fixed. B relies on an internal Next variable and would make a real deployment call itself through its public address.
- **Consequences:** The fresh-clone run (D-136) is repeated after PR #188 is merged, and the README record is updated; D-143's last process PR follows it. A reverse proxy in front of the app must pass the original `Host` on (`.env.example`). AD-4 in the architecture spine states the Host rule.
- **Trace:** PR #188 (`95d0809`, `0fe98ae`), `docs/security-pentest.md`, `_bmad-output/implementation-artifacts/spec-pentest-p1-host-header-check.md`, D-133, D-136, D-138, [session log](sessions/2026-12-08-security-pentest.md)

## D-145: The reflection report may be added in its own PR after the final fresh-clone run
- **Date:** 2026-12-08
- **Status:** Superseded by D-146 (narrowed D-136)
- **Context:** After PR #188 (D-144) the fresh-clone run is repeated as the project's last step (D-136). Marthe writes the reflection report (part 2) after that run, outside the repo folder so the writing is not logged, and wants it in the repo with a link from the README. D-136 allows nothing after the run except its README record, and D-142/D-143 allow only process files (`docs/process/`, `.logs/`). `/commit-logs` cannot carry the report, and an untracked file outside `docs/process/` stops it.
- **Alternatives:** Write the report first and run the fresh-clone check after it; hand the report in outside the repo only; allow one documentation-only PR after the run.
- **Decision:** (Marthe's plan, adjusted on Claude's recommendation.) One PR on `docs/reflection-report` may be merged after the final fresh-clone run. It adds only `docs/reflections/reflection-report.md` and one README line linking to it. After it come the last `/grading-check` and then D-143's last `/commit-logs` PR.
- **Rationale:** A Markdown file and a README link do not change the build, the start-up or the tests, so the fresh-clone record still holds for everything the examiner runs, as D-142 argues for process files. Writing the report after the run lets it reflect the finished state.
- **Consequences:** Any other change outside `docs/process/` and `.logs/` after the final run means repeating it. Claude advised leaving the student ID and email the template asks for out of the repo copy; that is Marthe's call. The `process-separation` workflow sees the report PR as a non-process PR, so it must not touch `docs/process/`.
- **Trace:** D-136, D-142, D-143, D-144, PR #189, [session log](sessions/2026-12-08-fresh-clone-final.md)

## D-146: The reflection report is not added to the repo
- **Date:** 2026-12-08
- **Status:** Accepted (supersedes D-145)
- **Context:** D-145 allowed one PR after the final fresh-clone run to add the reflection report and a README link to it, and PR #190 was opened for it. Marthe then received the message that the reflection report is not supposed to be in the repo.
- **Alternatives:** None: the report has to stay out of the repo.
- **Decision:** (Marthe's instruction.) PR #190 is closed without merging, and its branch `docs/reflection-report` and its worktree are deleted. The report is handed in separately. `main` keeps only the template in `docs/reflections/`, as before.
- **Rationale:** The course's instruction. `main` never held the report, so nothing on `main` changes, and the fresh-clone record (D-136) still holds.
- **Consequences:** The remaining steps are the last `/grading-check`, then D-143's last `/commit-logs` PR. The repo is public, so PR #190's page still shows the report's text as a closed PR; removing that would need GitHub support.
- **Trace:** D-145, PR #190 (closed, not merged)

## D-147: The reflection report's figures are added to `docs/process/`, the report is not
- **Date:** 2026-12-11
- **Status:** Accepted (narrows D-146, extends D-143)
- **Context:** The reflection report is to be handed in as one Markdown file, and the examiner may read it with Claude. A single `.md` file cannot carry its 13 figures and 6 screenshots: relative links break, and images embedded as base64 make the file about 1.6 MB of text that Claude cannot see as images and that may be cut off. D-146 keeps the report out of the repo, and D-143's last process PR (#191) is already merged.
- **Alternatives:** Hand in the `.md` with broken image links and rely on the alt text; embed the images as base64; put the figures in a separate public repository; add only the figures to this repo and link to them.
- **Decision:** (Marthe's choice.) The figures and screenshots, and nothing of the report's text, are added to `docs/process/report-figures/` in one more process-only PR. The handed-in report links to them by commit-pinned URLs, and also describes each figure in text so a reader that does not load images gets the same content.
- **Rationale:** The figures are evidence of the process (commits, decisions, suggestions, specs, tests) drawn from files already in the repo. Keeping them in `docs/process/` changes neither the build, the start-up nor the tests, so the fresh-clone record (D-136) still holds, as D-142 argues for process files. The repo is public, so the links work without logging in.
- **Consequences:** The report's text still stays out of the repo (D-146). The six screenshots add about 1 MB of JPEG files. This PR is opened by hand rather than by `/commit-logs`, so the untracked transcript from 2026-12-08 is not part of it.
- **Trace:** D-136, D-142, D-143, D-146, PR #191
