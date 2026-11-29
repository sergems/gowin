import { Router } from "express";
import { db, walletsTable, transactionsTable, usersTable } from "@workspace/db";
import { eq, desc, count, and, ilike, or, inArray } from "drizzle-orm";
import { requireAuth, requireAdminOrManager, type AuthRequest } from "../middlewares/auth";
import { CreditWalletBody, DebitWalletBody, GetMyTransactionsQueryParams, GetUserWalletParams } from "@workspace/api-zod";
import { notifyWalletCredit, notifyWalletDebit } from "../lib/notifications";
import { auditLog } from "../lib/audit";
import { formatWallet, getOrCreateUserWallet, getUserWallets, normalizeCurrency } from "../lib/wallets";

const router = Router();

router.get("/wallet", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const wallets = await getUserWallets(req.userId!);
  const usd = formatWallet(wallets.usd);
  const cdf = formatWallet(wallets.cdf);
  res.json({
    ...usd,
    wallets: [usd, cdf],
  });
});

router.get("/wallet/transactions", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const qp = GetMyTransactionsQueryParams.safeParse(req.query);
  const page = qp.success ? (qp.data.page ?? 1) : 1;
  const limit = qp.success ? (qp.data.limit ?? 20) : 20;
  const offset = (page - 1) * limit;
  const currencyParam = typeof req.query.currency === "string" ? normalizeCurrency(req.query.currency) : null;

  const wallets = await getUserWallets(req.userId!);
  const walletIds = currencyParam
    ? [currencyParam === "CDF" ? wallets.cdf.id : wallets.usd.id]
    : [wallets.usd.id, wallets.cdf.id];

  const where = inArray(transactionsTable.walletId, walletIds);
  const [totalResult] = await db.select({ count: count() }).from(transactionsTable).where(where);
  const transactions = await db
    .select()
    .from(transactionsTable)
    .where(where)
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  res.json({
    transactions: transactions.map((t) => ({
      ...t,
      amount: parseFloat(t.amount),
      currency: normalizeCurrency(t.currency),
    })),
    total: totalResult.count,
    page,
    limit,
  });
});

router.post("/wallet/credit", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreditWalletBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { userId, amount, description } = parsed.data;
  const currency = normalizeCurrency((parsed.data as any).currency, "USD");
  const wallet = await getOrCreateUserWallet(userId, currency);

  const newBalance = parseFloat(wallet.balance) + amount;
  await db.update(walletsTable).set({ balance: newBalance.toFixed(2) }).where(eq(walletsTable.id, wallet.id));
  await db.insert(transactionsTable).values({
    walletId: wallet.id,
    amount: amount.toFixed(2),
    currency,
    type: "credit",
    description,
  });
  notifyWalletCredit(wallet.userId, amount.toFixed(2), currency, description).catch(() => {});
  void auditLog({ req, action: "wallet.credit", entityType: "wallet", entityId: wallet.id, details: { targetUserId: userId, amount, currency, description } });

  res.json({ ...formatWallet({ ...wallet, balance: newBalance.toFixed(2) }) });
});

router.post("/wallet/debit", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const parsed = DebitWalletBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { userId, amount, description } = parsed.data;
  const currency = normalizeCurrency((parsed.data as any).currency, "USD");
  const wallet = await getOrCreateUserWallet(userId, currency);

  const newBalance = parseFloat(wallet.balance) - amount;
  if (newBalance < 0) {
    res.status(400).json({ error: "Insufficient balance" });
    return;
  }

  await db.update(walletsTable).set({ balance: newBalance.toFixed(2) }).where(eq(walletsTable.id, wallet.id));
  await db.insert(transactionsTable).values({
    walletId: wallet.id,
    amount: amount.toFixed(2),
    currency,
    type: "debit",
    description,
  });
  notifyWalletDebit(wallet.userId, amount.toFixed(2), currency, description).catch(() => {});
  void auditLog({ req, action: "wallet.debit", entityType: "wallet", entityId: wallet.id, details: { targetUserId: userId, amount, currency, description } });

  res.json({ ...formatWallet({ ...wallet, balance: newBalance.toFixed(2) }) });
});

router.get("/wallet/user/:userId", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const params = GetUserWalletParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const wallets = await getUserWallets(params.data.userId);
  const usd = formatWallet(wallets.usd);
  const cdf = formatWallet(wallets.cdf);
  res.json({ ...usd, wallets: [usd, cdf] });
});

router.get("/admin/transactions", requireAdminOrManager, async (_req, res): Promise<void> => {
  const req = _req as AuthRequest;
  const page = parseInt(String(req.query.page ?? "1"));
  const limit = 25;
  const offset = (page - 1) * limit;
  const typeFilter = req.query.type as string | undefined;
  const currencyFilter = typeof req.query.currency === "string" ? normalizeCurrency(req.query.currency) : undefined;
  const search = req.query.search as string | undefined;

  const where = and(
    typeFilter ? eq(transactionsTable.type as any, typeFilter) : undefined,
    currencyFilter ? eq(transactionsTable.currency, currencyFilter) : undefined,
    search
      ? or(
          ilike(usersTable.username, `%${search}%`),
          ilike(usersTable.email, `%${search}%`),
          ilike(transactionsTable.description, `%${search}%`)
        )
      : undefined
  );

  const rows = await db
    .select({
      tx: transactionsTable,
      user: {
        id: usersTable.id,
        username: usersTable.username,
        email: usersTable.email,
      },
    })
    .from(transactionsTable)
    .leftJoin(walletsTable, eq(walletsTable.id, transactionsTable.walletId))
    .leftJoin(usersTable, eq(usersTable.id, walletsTable.userId))
    .where(where)
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [totalResult] = await db
    .select({ count: count() })
    .from(transactionsTable)
    .leftJoin(walletsTable, eq(walletsTable.id, transactionsTable.walletId))
    .leftJoin(usersTable, eq(usersTable.id, walletsTable.userId))
    .where(where);

  const [deposits] = await db.select({ count: count() }).from(transactionsTable).where(eq(transactionsTable.type as any, "credit"));
  const [withdrawals] = await db.select({ count: count() }).from(transactionsTable).where(eq(transactionsTable.type as any, "debit"));
  const [betsPlaced] = await db.select({ count: count() }).from(transactionsTable).where(eq(transactionsTable.type as any, "bet_placed"));

  res.json({
    transactions: rows.map((r) => ({
      id: r.tx.id,
      walletId: r.tx.walletId,
      amount: parseFloat(r.tx.amount),
      currency: normalizeCurrency(r.tx.currency),
      type: r.tx.type,
      description: r.tx.description,
      createdAt: r.tx.createdAt,
      user: r.user,
    })),
    total: totalResult.count,
    page,
    limit,
    summary: {
      deposits: deposits.count,
      withdrawals: withdrawals.count,
      betsPlaced: betsPlaced.count,
    },
  });
});

export default router;
