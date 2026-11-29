import { and, eq } from "drizzle-orm";
import { db, walletsTable } from "@workspace/db";

export const SUPPORTED_CURRENCIES = ["USD", "CDF"] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export function normalizeCurrency(value: unknown, fallback: SupportedCurrency = "USD"): SupportedCurrency {
  return value === "CDF" ? "CDF" : value === "USD" ? "USD" : fallback;
}

export async function getOrCreateUserWallet(userId: number, currency: SupportedCurrency) {
  const [existing] = await db
    .select()
    .from(walletsTable)
    .where(and(eq(walletsTable.userId, userId), eq(walletsTable.currency, currency)))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(walletsTable)
    .values({ userId, currency, balance: "0.00", bonusBalance: "0.00", bonusRolloverRemaining: "0.00" })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [after] = await db
    .select()
    .from(walletsTable)
    .where(and(eq(walletsTable.userId, userId), eq(walletsTable.currency, currency)))
    .limit(1);
  if (!after) throw new Error("Failed to create wallet");
  return after;
}

export async function getUserWallets(userId: number) {
  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, userId));
  const byCurrency = new Map(wallets.map((w) => [normalizeCurrency(w.currency), w]));
  const usd = byCurrency.get("USD") ?? await getOrCreateUserWallet(userId, "USD");
  const cdf = byCurrency.get("CDF") ?? await getOrCreateUserWallet(userId, "CDF");
  return { usd, cdf, all: [usd, cdf] };
}

export function formatWallet(w: any) {
  return {
    id: w.id,
    userId: w.userId,
    balance: parseFloat(w.balance),
    currency: normalizeCurrency(w.currency),
    bonusBalance: parseFloat(w.bonusBalance ?? "0"),
    bonusRolloverRemaining: parseFloat(w.bonusRolloverRemaining ?? "0"),
  };
}
