import { Router } from "express";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, usersTable, kelpayDepositsTable, betsTable } from "@workspace/db";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { auditLog } from "../lib/audit";

const router = Router();

function sinceDays(days: number) { const d = new Date(); d.setDate(d.getDate() - days); return d; }

async function getUsage(userId: number) {
  const [dep1, dep7, dep30, stake1, stake7, stake30, loss1, loss7, loss30] = await Promise.all([
    db.select({ total: sql<string>`coalesce(sum(${kelpayDepositsTable.amount}::numeric),0)` }).from(kelpayDepositsTable).where(and(eq(kelpayDepositsTable.userId, userId), eq(kelpayDepositsTable.walletCredited, true), gte(kelpayDepositsTable.createdAt, sinceDays(1)))),
    db.select({ total: sql<string>`coalesce(sum(${kelpayDepositsTable.amount}::numeric),0)` }).from(kelpayDepositsTable).where(and(eq(kelpayDepositsTable.userId, userId), eq(kelpayDepositsTable.walletCredited, true), gte(kelpayDepositsTable.createdAt, sinceDays(7)))),
    db.select({ total: sql<string>`coalesce(sum(${kelpayDepositsTable.amount}::numeric),0)` }).from(kelpayDepositsTable).where(and(eq(kelpayDepositsTable.userId, userId), eq(kelpayDepositsTable.walletCredited, true), gte(kelpayDepositsTable.createdAt, sinceDays(30)))),
    db.select({ total: sql<string>`coalesce(sum(${betsTable.stake}::numeric),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(1)), sql`${betsTable.status}!='void'`)),
    db.select({ total: sql<string>`coalesce(sum(${betsTable.stake}::numeric),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(7)), sql`${betsTable.status}!='void'`)),
    db.select({ total: sql<string>`coalesce(sum(${betsTable.stake}::numeric),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(30)), sql`${betsTable.status}!='void'`)),
    db.select({ stakes: sql<string>`coalesce(sum(case when ${betsTable.status}!='void' then ${betsTable.stake}::numeric else 0 end),0)`, payouts: sql<string>`coalesce(sum(case when ${betsTable.status}='won' then ${betsTable.potentialWin}::numeric when ${betsTable.status}='cashed_out' then ${betsTable.cashOutAmount}::numeric else 0 end),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(1)))),
    db.select({ stakes: sql<string>`coalesce(sum(case when ${betsTable.status}!='void' then ${betsTable.stake}::numeric else 0 end),0)`, payouts: sql<string>`coalesce(sum(case when ${betsTable.status}='won' then ${betsTable.potentialWin}::numeric when ${betsTable.status}='cashed_out' then ${betsTable.cashOutAmount}::numeric else 0 end),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(7)))),
    db.select({ stakes: sql<string>`coalesce(sum(case when ${betsTable.status}!='void' then ${betsTable.stake}::numeric else 0 end),0)`, payouts: sql<string>`coalesce(sum(case when ${betsTable.status}='won' then ${betsTable.potentialWin}::numeric when ${betsTable.status}='cashed_out' then ${betsTable.cashOutAmount}::numeric else 0 end),0)` }).from(betsTable).where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, sinceDays(30)))),
  ]);
  const loss = (r: any) => Math.max(0, parseFloat(r[0]?.stakes ?? "0") - parseFloat(r[0]?.payouts ?? "0"));
  return {
    deposits: { daily: parseFloat(dep1[0]?.total ?? "0"), weekly: parseFloat(dep7[0]?.total ?? "0"), monthly: parseFloat(dep30[0]?.total ?? "0") },
    stakes: { daily: parseFloat(stake1[0]?.total ?? "0"), weekly: parseFloat(stake7[0]?.total ?? "0"), monthly: parseFloat(stake30[0]?.total ?? "0") },
    losses: { daily: loss(loss1), weekly: loss(loss7), monthly: loss(loss30) },
  };
}

router.get("/profile/responsible-gambling", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [u] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  if (!u) { res.status(404).json({ error: "User not found" }); return; }
  const usage = await getUsage(req.userId!);
  res.json({
    limits: {
      depositLimitDaily: u.depositLimitDaily, depositLimitWeekly: u.depositLimitWeekly, depositLimitMonthly: u.depositLimitMonthly,
      lossLimitDaily: u.lossLimitDaily, lossLimitWeekly: u.lossLimitWeekly, lossLimitMonthly: u.lossLimitMonthly,
      stakeLimitDaily: u.stakeLimitDaily, stakeLimitWeekly: u.stakeLimitWeekly, stakeLimitMonthly: u.stakeLimitMonthly,
      selfExcludedUntil: u.selfExcludedUntil, coolOffUntil: u.coolOffUntil,
      termsAcceptedAt: u.termsAcceptedAt, ageVerified: u.ageVerified, rgUpdatedAt: u.rgUpdatedAt,
    },
    usage,
  });
});

const LIMIT_FIELDS = [
  "depositLimitDaily","depositLimitWeekly","depositLimitMonthly",
  "lossLimitDaily","lossLimitWeekly","lossLimitMonthly",
  "stakeLimitDaily","stakeLimitWeekly","stakeLimitMonthly",
] as const;

router.put("/profile/responsible-gambling", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [u] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  if (!u) { res.status(404).json({ error: "User not found" }); return; }
  const body = req.body ?? {};
  const patch: any = { rgUpdatedAt: new Date() };
  for (const f of LIMIT_FIELDS) {
    if (!(f in body)) continue;
    const v = body[f];
    if (v === null || v === "" || v === undefined) { patch[f] = null; continue; }
    const n = parseFloat(String(v));
    if (!Number.isFinite(n) || n < 0) { res.status(400).json({ error: `Invalid ${f}` }); return; }
    // Tightening is immediate; loosening/removing requires 24h since last RG update.
    const current = (u as any)[f] ? parseFloat((u as any)[f]) : null;
    const isLoosen = current !== null && (n === 0 ? false : n > current);
    const isRemove = current !== null && (v === null || v === "");
    if ((isLoosen || isRemove) && u.rgUpdatedAt && Date.now() - u.rgUpdatedAt.getTime() < 24 * 60 * 60 * 1000) {
      res.status(400).json({ error: "Limit increases/removals take effect after 24 hours. You can tighten limits immediately." });
      return;
    }
    patch[f] = n.toFixed(2);
  }
  await db.update(usersTable).set(patch).where(eq(usersTable.id, req.userId!));
  void auditLog({ req, action: "rg.limits_updated", entityType: "user", entityId: String(req.userId), details: patch });
  res.json({ ok: true });
});

router.post("/profile/self-exclude", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const days = parseInt(String(req.body?.days ?? ""), 10);
  const allowed = [1, 7, 30, 90, 180, 365, 3650];
  if (!allowed.includes(days)) { res.status(400).json({ error: "Invalid self-exclusion period" }); return; }
  const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await db.update(usersTable).set({ selfExcludedUntil: until, rgUpdatedAt: new Date() }).where(eq(usersTable.id, req.userId!));
  void auditLog({ req, action: "rg.self_excluded", entityType: "user", entityId: String(req.userId), details: { days, until } });
  res.json({ ok: true, selfExcludedUntil: until });
});

router.post("/profile/cool-off", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const hours = parseInt(String(req.body?.hours ?? ""), 10);
  const allowed = [24, 48, 72, 168];
  if (!allowed.includes(hours)) { res.status(400).json({ error: "Invalid cool-off period" }); return; }
  const until = new Date(Date.now() + hours * 60 * 60 * 1000);
  await db.update(usersTable).set({ coolOffUntil: until, rgUpdatedAt: new Date() }).where(eq(usersTable.id, req.userId!));
  void auditLog({ req, action: "rg.cool_off", entityType: "user", entityId: String(req.userId), details: { hours, until } });
  res.json({ ok: true, coolOffUntil: until });
});

export default router;
