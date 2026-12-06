import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./accounts.ts";

// The fixed list of recorded actions (FR-42a). The database check below repeats it.
export const ACTION_TYPES = [
  "image.upload",
  "image.metadata_edit",
  "image.access_change",
  "image.publish",
  "image.discard",
  "image.archive",
  "image.restore",
  "image.download",
  "licence.revoke",
  "client.create",
  "client.update",
  "client.status_change",
  "contact.create",
  "contact.update",
  "contact.status_change",
  "staff.create",
  "staff.update",
  "user.status_change",
  "setup_link.create",
  "settings.ai_update",
  "settings.ai_key_remove",
  "settings.licence_update",
] as const;

// Owned by the activity module (AD-3, Story 6.1). Append-only: activity.record is the only writer, and a
// trigger in the migration refuses every UPDATE and DELETE. The actor, subject, client and image ids have no
// foreign keys, so an entry outlives a discarded image; `label` is the subject's text as it was at the time.
export const actionLog = pgTable(
  "action_log",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    actorId: uuid("actor_id").notNull(),
    action: text("action", { enum: ACTION_TYPES }).notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    clientId: uuid("client_id"),
    imageId: uuid("image_id"),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("action_log_actor_id_created_at_idx").on(t.actorId, t.createdAt.desc()),
    index("action_log_created_at_idx").on(t.createdAt.desc(), t.id.desc()),
    check("action_log_action_check", sql.raw(`"action" in (${ACTION_TYPES.map((action) => `'${action}'`).join(", ")})`)),
  ],
);
