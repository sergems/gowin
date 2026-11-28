import { and, eq, gte, sql } from "drizzle-orm";
import { db, usersTable, kelpayDepositsTable, betsTable } from "@workspace/db";
import { getUsdToCdfRate } from "./exchangeRate";

export type RgLimits = {
  depositLimitDaily: string | null;
  depositLimitWeekly: string | null;
  depositLimitMonthly: string | null;
  lossLimitDaily: string | null;
  lossLimitWeekly: string | null;
  lossLimitMonthly: string | null;
  stakeLimitDaily: string | null;
  stakeLimitWeekly: string | null;
  stakeLimitMonthly: string | null;
  selfExcludedUntil: Date | null;
  coolOffUntil: Date | null;
  termsAcceptedAt: Date | null;
  ageVerified: boolean;
  rgUpdatedAt: Date | null;
};

export function rgBlockReason(user: Pick<RgLimits, "selfExcludedUntil" | "coolOffUntil">): string | null {
  const now = Date.now();
  if (user.selfExcludedUntil && user.selfExcludedUntil.getTime() > now) {
    return `Account is self-excluded until ${user.selfExcludedUntil.toISOString().slice(0, 10)}. Withdrawals remain available; betting and deposits are blocked.`;
  }
  if (user.coolOffUntil && user.coolOffUntil.getTime() > now) {
    return `Account is in cool-off until ${user.coolOffUntil.toISOString()}. Betting and deposits are temporarily blocked.`;
  }
  return null;
}

async function sumCompletedDepositsUsd(userId: number, since: Date): Promise<number> {
  const rows = await db
    .select({ amount: kelpayDepositsTable.amount, currency: kelpayDepositsTable.currency })
    .from(kelpayDepositsTable)
    .where(and(
      eq(kelpayDepositsTable.userId, userId),
      eq(kelpayDepositsTable.walletCredited, true),
      gte(kelpayDepositsTable.createdAt, since),
    ));
  const rate = await getUsdToCdfRate();
  return rows.reduce((sum, r) => {
    const amt = parseFloat(r.amount);
    if (!Number.isFinite(amt)) return sum;
    return sum + (r.currency === "CDF" ? amt / rate : amt);
  }, 0);
}

async function sumStakes(userId: number, since: Date): Promise<number> {
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${betsTable.stake}::numeric), 0)` })
    .from(betsTable)
    .where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, since), sql`${betsTable.status} != 'void'`));
  return parseFloat(row?.total ?? "0");
}

async function sumNetLoss(userId: number, since: Date): Promise<number> {
  // Net loss = stakes - payouts on settled bets in period.
  const [row] = await db
    .select({
      stakes: sql<string>`coalesce(sum(case when ${betsTable.status} != 'void' then ${betsTable.stake}::numeric else 0 end),0)`,
      payouts: sql<string>`coalesce(sum(case when ${betsTable.status} = 'won' then ${betsTable.potentialWin}::numeric when ${betsTable.status} = 'cashed_out' then ${betsTable.cashOutAmount}::numeric else 0 end),0)`,
    })
    .from(betsTable)
    .where(and(eq(betsTable.userId, userId), gte(betsTable.createdAt, since)));
  const stakes = parseFloat(row?.stakes ?? "0");
  const payouts = parseFloat(row?.payouts ?? "0");
  return Math.max(0, stakes - payouts);
}

function sinceDays(days: number): Date { const d = new Date(); d.setDate(d.getDate() - days); return d; }

export async function checkDepositLimits(userId: number, amount: number, currency = "USD"): Promise<string | null> {
  const [u] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!u) return "User not found";
  const block = rgBlockReason(u as any);
  if (block) return block;
  const rate = await getUsdToCdfRate();
  const amountUsd = currency === "CDF" ? amount / rate : amount;
  const checks: Array<[string | null | undefined, number, string]> = [
    [u.depositLimitDaily, 1, "daily deposit limit"],
    [u.depositLimitWeekly, 7, "weekly deposit limit"],
    [u.depositLimitMonthly, 30, "monthly deposit limit"],
  ];
  for (const [limit, days, label] of checks) {
    if (!limit) continue;
    const lim = parseFloat(limit);
    if (!Number.isFinite(lim) || lim <= 0) continue;
    const used = await sumCompletedDepositsUsd(userId, sinceDays(days));
    if (used + amountUsd > lim) return `This deposit exceeds your ${label} (${lim.toFixed(2)} USD). Used: ${used.toFixed(2)} USD.`;
  }
  return null;
}

export async function checkBetLimits(userId: number, stake: number): Promise<string | null> {
  const [u] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!u) return "User not found";
  const block = rgBlockReason(u as any);
  if (block) return block;
  const stakeChecks: Array<[string | null | undefined, number, string]> = [
    [u.stakeLimitDaily, 1, "daily stake limit"],
    [u.stakeLimitWeekly, 7, "weekly stake limit"],
    [u.stakeLimitMonthly, 30, "monthly stake limit"],
  ];
  for (const [limit, days, label] of stakeChecks) {
    if (!limit) continue;
    const lim = parseFloat(limit);
    if (!Number.isFinite(lim) || lim <= 0) continue;
    const used = await sumStakes(userId, sinceDays(days));
    if (used + stake > lim) return `This bet exceeds your ${label} (${lim.toFixed(2)}). Used: ${used.toFixed(2)}.`;
  }
  const lossChecks: Array<[string | null | undefined, number, string]> = [
    [u.lossLimitDaily, 1, "daily loss limit"],
    [u.lossLimitWeekly, 7, "weekly loss limit"],
    [u.lossLimitMonthly, 30, "monthly loss limit"],
  ];
  for (const [limit, days, label] of lossChecks) {
    if (!limit) continue;
    const lim = parseFloat(limit);
    if (!Number.isFinite(lim) || lim <= 0) continue;
    const used = await sumNetLoss(userId, sinceDays(days));
    if (used + stake > lim) return `This bet may exceed your ${label} (${lim.toFixed(2)}). Current net loss: ${used.toFixed(2)}.`;
  }
  return null;
}
