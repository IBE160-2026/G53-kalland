# Session 2026-12-07: pre-freeze-decisions

- **Story/task:** D-121 pre-freeze order, item 2 (decision session); Story 3.1, Story 6.1, epic 3 and 6 retros
- **Prompts:** [prompts/2026-12-07.md](../prompts/2026-12-07.md) (19:54–20:09)
- **Transcript:** [transcripts/2026-12-07-36e668f1.md](../transcripts/2026-12-07-36e668f1.md) (written when the session ends)
- **Task, plan, result and open items:** [.logs/marthekalland3/924-2026-12-07-20-11-11-pre-freeze-decisions.md](../../../.logs/marthekalland3/924-2026-12-07-20-11-11-pre-freeze-decisions.md)
- **Branch and PR:** `docs/pre-freeze-decisions`, #162 (open); also `/commit-logs` PR #161 (merged, `ae41073`)
- **Commits:**
  - `d044b50` docs(review): record the pre-freeze decisions D-124 to D-130 [S-3, S-6]
  - `34884c4` Logg: pre-freeze-decisions

The session began with `/bmad-help`. It found every v1 story done and #78 merged, and pointed to `docs/pre-freeze-review.md`'s priority list rather than the BMad catalog for what comes next. The twelve open items were put to Marthe in three rounds of multiple-choice questions, each with Claude's recommended option first. Marthe chose the recommendation every time.

## AI suggestions and our assessment
| AI suggested | We did | Why |
|---|---|---|
| Accept R2, A2, A3, A4 for v1 (one trusted staff role) | Accepted | Each needs a staff user acting on purpose; fixes would touch auth code before the freeze (D-124) |
| Accept R3 and R3+ (login lockout) | Accepted | Usual trade-off of a per-email limit; lock ends after 15 min (D-125) |
| Accept A1, R6, R4 and defer R4 | Accepted | Millisecond windows, licence record stays correct; 200 cap bounds R4 (D-126) |
| Accept R9, show SC-8 via psql | Accepted | Recording is delivered and tested; only the view is cut (D-127) |
| Fix the Log out gap rather than accept it | Accepted | User-facing AC miss, small fix (D-128) |
| One no-op rule: no change, no entry | Accepted | Matches D-118 and licence settings (D-129) |
| Override the epic 3 and 6 verdicts | Accepted | Every unfinished story was cut by D-117 (D-130) |

Every option was offered with a recommendation, and none was rejected or corrected. That is a weakness as evidence: the decisions rest on Claude's framing of each finding. The rationale for each one comes from the review documents written in earlier sessions.

## Bugs found in AI-generated code
None. This session made no code changes.

## Decisions
[D-124](../decisions.md#d-124-v1-accepts-four-account-risks-that-follow-from-one-trusted-staff-role), [D-125](../decisions.md#d-125-the-per-email-login-limit-and-its-lockout-are-accepted-for-v1), [D-126](../decisions.md#d-126-three-lock-windows-in-licences-and-downloads-are-accepted-for-v1), [D-127](../decisions.md#d-127-sc-8-is-shown-with-a-database-query-since-the-action-log-has-no-page), [D-128](../decisions.md#d-128-log-out-asks-first-while-files-upload-story-31-gap), [D-129](../decisions.md#d-129-a-write-that-changes-nothing-records-nothing-in-the-action-log), [D-130](../decisions.md#d-130-epics-3-and-6-are-accepted-for-v1-with-open-items-over-the-retros-verdicts)
