import { db, auditLogsTable } from "@workspace/db";
import type { AuthRequest } from "../middlewares/auth";
import { logger } from "./logger";

export async function auditLog(params: {
  req?: AuthRequest;
  actorId?: number | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: unknown;
}): Promise<void> {
  try {
    const ipHeader = params.req?.headers?.["x-forwarded-for"];
    const ip = Array.isArray(ipHeader) ? ipHeader[0] : ipHeader?.split(",")[0]?.trim() || params.req?.ip || null;
    await db.insert(auditLogsTable).values({
      actorId: params.actorId ?? params.req?.userId ?? null,
      actorRole: params.actorRole ?? params.req?.userRole ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId == null ? null : String(params.entityId),
      details: (params.details ?? null) as any,
      ip,
    });
  } catch (err) {
    logger.warn({ err, action: params.action }, "audit log failed");
  }
}
