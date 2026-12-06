import { and, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { actionLog } from "@/db/schema";
import { DEFAULT_TENANT_ID } from "@/db/tenant";
import { assertStaff, type Actor } from "@/modules/auth";
import { Validation } from "@/modules/shared/errors";
import type { ActionType, SubjectType } from "./record";

export type ActionLogEntry = {
  id: string;
  actorId: string;
  action: ActionType;
  subjectType: SubjectType;
  subjectId: string;
  clientId: string | null;
  imageId: string | null;
  label: string;
  createdAt: Date;
};

export type ActionLogQuery = { actorId?: string; subjectId?: string; limit?: number };

export const ACTION_LOG_DEFAULT_LIMIT = 50;
export const ACTION_LOG_MAX_LIMIT = 200;

const querySchema = z.object({
  actorId: z.uuid().optional(),
  subjectId: z.uuid().optional(),
  limit: z.int().min(1).max(ACTION_LOG_MAX_LIMIT).optional(),
});

// Staff only (FR-42a). The newest entries first, optionally for one actor or one subject. A bad id or a
// limit outside 1–200 is Validation.
export async function listActions(actor: Actor, query: ActionLogQuery = {}): Promise<ActionLogEntry[]> {
  assertStaff(actor);
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) throw new Validation();
  const { actorId, subjectId, limit = ACTION_LOG_DEFAULT_LIMIT } = parsed.data;
  const conditions: SQL[] = [eq(actionLog.tenantId, DEFAULT_TENANT_ID)];
  if (actorId) conditions.push(eq(actionLog.actorId, actorId));
  if (subjectId) conditions.push(eq(actionLog.subjectId, subjectId));
  const rows = await getDb()
    .select({
      id: actionLog.id,
      actorId: actionLog.actorId,
      action: actionLog.action,
      subjectType: actionLog.subjectType,
      subjectId: actionLog.subjectId,
      clientId: actionLog.clientId,
      imageId: actionLog.imageId,
      label: actionLog.label,
      createdAt: actionLog.createdAt,
    })
    .from(actionLog)
    .where(and(...conditions))
    .orderBy(desc(actionLog.createdAt), desc(actionLog.id))
    .limit(limit);
  return rows.map((row) => ({ ...row, subjectType: row.subjectType as SubjectType }));
}
