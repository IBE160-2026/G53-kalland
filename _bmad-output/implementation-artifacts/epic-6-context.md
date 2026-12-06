# Epic 6 Context: Administration — settings and the action log

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give staff in-app control over the agency's settings (AI provider and key, licence price and text) and a record of who did what, and give contacts a view of their client's recent activity. The whole epic is bonus scope; each story has a fallback and the epic can be cut as one block. Current plan (2026-12-05): 6.3 moved from cut to the **top of the if-time list** (D-100), because the AI feature is central to the assignment, and today nothing in the UI shows that a real Claude provider exists or how to turn it on. 6.1 and 6.2 are if-time, further down the list. 6.4 and 6.5 stay cut for v1. Code freeze is the end of 2026-12-10. A story not merged by then keeps its fallback.

## Stories

- Story 6.1: Every important action is recorded (if time)
- Story 6.2: Staff set the licence price and text (if time)
- Story 6.3: Staff choose the AI provider and key in the app (if time, first after the committed stories, D-100)
- Story 6.4: Staff read the action log per user (cut for v1)
- Story 6.5: Contacts see their client's recent activity (cut for v1)

## Requirements & Constraints

- **AI settings (6.3):** staff choose the provider (mock or Claude) and the model, and can optionally override the API key. Environment variables stay the defaults and the mock stays the default provider, so the app still runs and tests pass with no key. Fallback if not shipped: environment variables only (`AI_PROVIDER`, `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`).
- **Secret handling (6.3, success criterion):** the browser only ever gets whether a key exists and its last 4 characters. The key never appears in a log line, a Server Action response or the page HTML. D-100 marks these tests as mandatory, because secret handling is where a small mistake costs the most.
- **Claude with no valid key:** generation fails per image with the `auth` reason, as for any AI failure, and the rest of the app keeps working.
- **Settings take effect per job:** the next generation job picks up changed settings. No restart is needed.
- **Licence settings (6.2):** price must be > 0 and text not empty, with inline field errors and nothing saved. A new price applies to paid images at once, and open cart lines are re-checked at checkout. A new text is a new immutable version and applies only to new licences. Existing licences keep their price and text version. No version number is shown anywhere.
- **Action log (6.1):** records upload, metadata edit, publish, draft discard, visibility/price change, archive/restore, revoke, download, client/user changes, setup link creation and settings changes, each with the user and the time. It is append-only: no one can edit it. A failed or rolled-back action leaves no entry.
- Every staff-only route must refuse contacts (403, no data). All UI strings go in the translation file (English v1).

## Technical Decisions

- **Ownership:** the `ai` module owns `ai_settings` (a standalone table, no relations) and `metadata_generations`. `licences` owns licence types and texts. `activity` owns `action_log`. Only the owning module writes its tables. Routes stay thin: guard, zod-parse, then call exactly one module write function. `ai` may call only `activity` (for settings-change entries).
- **Key encryption:** AES-256-GCM via `node:crypto`, keyed by `APP_ENCRYPTION_KEY`. The key is decrypted only inside the `ai` module and never logged or returned to the browser. The settings read model exposes `hasKey` + last 4 characters only. Building 6.3 re-adds `APP_ENCRYPTION_KEY` to `.env.example` and the README (PR #109 removed it as a placeholder) and adds an `ai_settings` migration.
- **Per-job resolution:** provider, model, effort and key resolve from `ai_settings` first, then the environment. Claude defaults: `claude-haiku-5-5`, effort medium (D-021). Timeout 30 s with `maxRetries: 0`. Error categories: `auth`, `rate_limit`, `timeout`, `unavailable`, `refused`, `invalid_output`. Providers live behind the single provider port and are registered in one list.
- **Transactions and log:** module write functions take `tx` first. The use-case owner opens the transaction. `activity.record(tx, entry)` is the only writer. An entry holds the actor, an action enum, `subjectType`/`subjectId` and optional `clientId`/`imageId` (no foreign keys), a snapshot label and a timestamp. The activity module exists only as an empty placeholder until 6.1 ships. If 6.1 is not built by the freeze, it is removed. So 6.3 must not depend on it.
- **Licences:** a paid image's price is its licence type's current price (images store only `free | paid`). Licences copy price, currency and text version id at grant time.

## UX & Interaction Patterns

- Staff reach Settings and the Action log from the account menu (avatar, top right). These pages have no context sidebar, and the sidebar toggle is hidden.
- The Settings page groups AI provider/model/key (key shown masked), licence price and text (inline errors, the note "applies to new licences only"), and later staff users.
- Use the Designsystemet components. A page header or panel footer has at most one primary button. A button is disabled only when a visible reason sits next to it. A double submit must never duplicate an action.
- The action log is a data table: newest first, 50 per page, times in Europe/Oslo, and an empty state of one muted sentence.
- In access controls, the Paid option shows the current licence price as read-only text and links to Settings.

## Cross-Story Dependencies

- 6.3 is independent of the other Epic 6 stories. It builds on the existing AI provider port, Claude adapter and mock (Epic 3: 3.5, 3.8, 3.9). If 6.1 has not shipped, there is no settings-change log entry yet.
- 6.2 and 6.3 share the Settings page, so whichever ships first creates it.
- 6.4 needs 6.1. 6.5 needs 6.1 and the client Overview (4.8).
- The README's "not in v1" row for FR-39 is removed when 6.3 ships. If 6.3 cannot be finished safely before the freeze, D-100's fallback is a read-only staff AI panel (provider, model, key set yes/no from the environment).
