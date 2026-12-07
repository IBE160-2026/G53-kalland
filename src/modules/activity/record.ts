import type { Tx } from "@/db/client";
import { ACTION_TYPES, actionLog } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";

// The recorded actions (FR-42a), as a fixed enum that the database checks too.
export const ACTIONS = ACTION_TYPES;

export type ActionType = (typeof ACTIONS)[number];

export type SubjectType = "image" | "licence" | "client" | "user" | "settings";

// One action as a module write function records it. `label` is the subject's text as it is now (a title,
// filename or name), so the entry still reads right after a rename or a discard. It never holds a secret.
export type ActionEntry = {
  actorId: string;
  action: ActionType;
  subjectType: SubjectType;
  subjectId: string;
  clientId?: string | null;
  imageId?: string | null;
  label: string;
};

// The only writer of action_log (AD-3, AD-20). Runs in the caller's transaction, after the caller asserted
// the role and wrote its change, so the action and its entry commit or roll back together. The time is the
// database's now(). There is no update or delete: the table refuses both. A write that changes nothing
// (the values it would write equal the stored ones) writes nothing and does not call record() at all
// (D-129); it still validates its input and refuses what it would refuse otherwise. saveImageEdits and
// saveAccess do not compare fields or access with the stored values: the Library panel sends only what
// changed, and saveAccess serves only the seed and the tests.
export async function record(tx: Tx, entry: ActionEntry): Promise<void> {
  await tx.insert(actionLog).values({
    tenantId: DEFAULT_TENANT_ID,
    actorId: entry.actorId,
    action: entry.action,
    subjectType: entry.subjectType,
    subjectId: entry.subjectId,
    clientId: entry.clientId ?? null,
    imageId: entry.imageId ?? null,
    label: entry.label,
  });
}
