import { Router } from "express";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, auditLogsTable, usersTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/auth";

const router = Router();

function parsePagination(req: any) {
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"), 10) || 50));
  const offset = Math.max(0, parseInt(String(req.query.offset ?? "0"), 10) || 0);
  return { limit, offset };
}

router.get("/admin/audit-logs", requireAdmin, async (req, res): Promise<void> => {
  const { limit, offset } = parsePagination(req);
  const action = typeof req.query.action === "string" ? req.query.action.trim() : "";
  const entityType = typeof req.query.entityType === "string" ? req.query.entityType.trim() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

  const conditions = [] as any[];
  if (action) conditions.push(ilike(auditLogsTable.action, `%${action}%`));
  if (entityType) conditions.push(eq(auditLogsTable.entityType, entityType));
  if (q) {
    conditions.push(or(
      ilike(auditLogsTable.action, `%${q}%`),
      ilike(auditLogsTable.entityType, `%${q}%`),
      ilike(auditLogsTable.entityId, `%${q}%`),
      ilike(usersTable.username, `%${q}%`),
    ));
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const base = db
    .select({
      id: auditLogsTable.id,
      actorId: auditLogsTable.actorId,
      actorRole: auditLogsTable.actorRole,
      action: auditLogsTable.action,
      entityType: auditLogsTable.entityType,
      entityId: auditLogsTable.entityId,
      details: auditLogsTable.details,
      ip: auditLogsTable.ip,
      createdAt: auditLogsTable.createdAt,
      actorUsername: usersTable.username,
    })
    .from(auditLogsTable)
    .leftJoin(usersTable, eq(auditLogsTable.actorId, usersTable.id))
    .where(where);

  const [{ value: total }] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(auditLogsTable)
    .leftJoin(usersTable, eq(auditLogsTable.actorId, usersTable.id))
    .where(where);

  const items = await base.orderBy(desc(auditLogsTable.createdAt)).limit(limit).offset(offset);
  res.json({ items, total, limit, offset });
});

export default router;
