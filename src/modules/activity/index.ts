// Public API of the activity module (AD-3, Story 6.1). Owns (writes) the tables: action_log (append-only).
// No update or delete function exists, and the database refuses both.
export { ACTIONS, record, type ActionEntry, type ActionType, type SubjectType } from "./record";
export { listActions, type ActionLogEntry, type ActionLogQuery } from "./log";
