import { ClientSession, Db } from "mongodb";
import { getDb } from "@/lib/db/mongodb";

export type AuditEntityType =
  | "transaction"
  | "category"
  | "budget"
  | "account"
  | "recurring"
  | "planner"
  | "share"
  | "debt"
  | "preferences"
  | "user";

export type AuditAction =
  | "created"
  | "updated"
  | "deleted"
  | "archived"
  | "restored"
  | "generated";

export interface RecordAuditParams {
  userId: string;
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  db?: Db;
  session?: ClientSession;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const db = params.db ?? (await getDb());
  await db.collection("audit_logs").insertOne(
    {
      userId: params.userId,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      summary: params.summary,
      before: params.before ?? null,
      after: params.after ?? null,
      createdAt: new Date(),
    },
    params.session ? { session: params.session } : undefined
  );
}
