import { Router } from "express";
import { db, usersTable, walletsTable, withdrawalsTable, branchesTable, transactionsTable } from "@workspace/db";
import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { requireAuth, requireAdmin, requireAdminOrManager, requirePaymentClerk, type AuthRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rateLimit";
import { getKelpayConfig, initiatePayout, checkTransaction, kelpayStatus, callbackUrl } from "../lib/kelpay";
import { getUsdToCdfRate } from "../lib/exchangeRate";
import { normalizeDRCPhone } from "../lib/phone";
import { notifyPayoutCompleted, notifyPayoutFailed, notifyWithdrawalApproved, notifyWithdrawalRejected } from "../lib/notifications";
import { logger } from "../lib/logger";
import { auditLog } from "../lib/audit";
import crypto from "crypto";

const router = Router();
const MAX_STATUS_CHECKS = 3;
const WITHDRAWAL_FEE_RATE = 0.025; // 2.5% admin fee

function calcWithdrawalFee(grossAmount: number): { feeAmount: number; netAmount: number } {
  const feeAmount = Math.round(grossAmount * WITHDRAWAL_FEE_RATE * 100) / 100;
  const netAmount = Math.round((grossAmount - feeAmount) * 100) / 100;
  return { feeAmount, netAmount };
}

type WithdrawalRow = typeof withdrawalsTable.$inferSelect;

function pagination(req: { query: Record<string, unknown> }): { limit: number; offset: number; page: number } {
  const page = Math.max(parseInt(String(req.query.page ?? "1"), 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? "50"), 10) || 50, 1), 200);
  return { page, limit, offset: (page - 1) * limit };
}

/**
 * Atomically claim a processing withdrawal as failed and refund the wallet once.
 * The status transition and the refund happen in one transaction; a second
 * caller cannot claim the same withdrawal.
 */
async function restoreWallet(
  withdrawalId: number,
  extra: Partial<typeof withdrawalsTable.$inferInsert> = {},
): Promise<WithdrawalRow | null> {
  const result: { row?: WithdrawalRow } = {};
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(withdrawalsTable)
      .set({ ...extra, status: "failed", updatedAt: new Date() })
      .where(and(eq(withdrawalsTable.id, withdrawalId), eq(withdrawalsTable.status, "processing")))
      .returning();
    if (!claimed) return;
    result.row = claimed;

    const wallets = await tx.select().from(walletsTable).where(eq(walletsTable.userId, claimed.userId));
    const wallet = wallets.find((w) => w.currency === (claimed.currency ?? "USD"));
    if (wallet) {
      await tx
        .update(walletsTable)
        .set({ balance: sql`${walletsTable.balance} + ${claimed.amount}` })
        .where(eq(walletsTable.id, wallet.id));
      await tx.insert(transactionsTable).values({
        walletId: wallet.id,
        amount: claimed.amount,
        currency: (claimed.currency ?? wallet.currency ?? "USD") as any,
        type: "credit",
        description: `Kelpay payout failed — refund for withdrawal #${claimed.id}`,
      });
    }
  });
  const row = result.row ?? null;
  if (row) void auditLog({ actorId: row.userId, actorRole: "user", action: "withdrawal.payout_failed", entityType: "withdrawal", entityId: row.id, details: { amount: row.amount, currency: row.currency } });
  return row;
}

/** Claim a payout for processing from the approved state exactly once. */
async function claimForPayout(
  withdrawal: WithdrawalRow,
  fields: Partial<typeof withdrawalsTable.$inferInsert>,
): Promise<WithdrawalRow | null> {
  const [claimed] = await db
    .update(withdrawalsTable)
    .set({ ...fields, status: "processing", updatedAt: new Date() })
    .where(and(eq(withdrawalsTable.id, withdrawal.id), eq(withdrawalsTable.status, "approved")))
    .returning();
  return claimed ?? null;
}

// Resolve the phone number from the user's profile based on accountType.
// Kelpay detects the operator from the number, so an operator is not required.
function resolvePaymentAccount(user: any, accountType?: string): { phoneNumber: string; operator: string | null } | null {
  const type = accountType === "secondary" ? "secondary" : "primary";
  if (type === "secondary") {
    if (!user.secondaryPhoneNumber) return null;
    return { phoneNumber: user.secondaryPhoneNumber, operator: user.secondaryMobileOperator ?? null };
  }
  if (!user.phoneNumber) return null;
  return { phoneNumber: user.phoneNumber, operator: user.mobileOperator ?? null };
}

// ── User: request a withdrawal ──────────────────────────────────────────────
router.post("/wallet/withdrawal-request", requireAuth, rateLimit({ windowMs: 10 * 60 * 1000, max: 3, message: "Too many withdrawal requests. Please wait before trying again." }), async (req: AuthRequest, res): Promise<void> => {
  if (["agent", "branch_admin", "payout", "payment_clerk"].includes(req.userRole!)) {
    res.status(403).json({ error: "Staff accounts cannot request withdrawals" });
    return;
  }
  const { amount, currency, accountType } = req.body;
  const parsedAmount = parseFloat(amount);
  const walletCurrency: string = currency && ["CDF", "USD"].includes(currency) ? currency : "USD";

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({ error: "Invalid withdrawal amount" });
    return;
  }

  const config = await getKelpayConfig();
  if (!config || !config.enabled || !config.withdrawalsEnabled) {
    res.status(503).json({ error: "Mobile money withdrawals are not currently available" });
    return;
  }
  const rate = await getUsdToCdfRate();
  const minForCurrency = walletCurrency === "CDF" ? config.minWithdrawal * rate : config.minWithdrawal;
  const maxForCurrency = walletCurrency === "CDF" ? config.maxWithdrawal * rate : config.maxWithdrawal;
  if (parsedAmount < minForCurrency || parsedAmount > maxForCurrency) {
    const fmt = (n: number) => walletCurrency === "CDF" ? `${Math.round(n).toLocaleString()} CDF` : `${n} USD`;
    res.status(400).json({ error: `Amount must be between ${fmt(minForCurrency)} and ${fmt(maxForCurrency)}` });
    return;
  }

  const [activeWithdrawal] = await db
    .select({ id: withdrawalsTable.id })
    .from(withdrawalsTable)
    .where(
      and(
        eq(withdrawalsTable.userId, req.userId!),
        eq(withdrawalsTable.currency, walletCurrency),
        sql`${withdrawalsTable.status} IN ('pending', 'approved', 'clerk_review', 'processing')`,
      ),
    )
    .limit(1);
  if (activeWithdrawal) {
    res.status(409).json({ error: "You already have an active withdrawal in this currency. Wait for it to complete before requesting another." });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  // Resolve payment account from profile
  const account = resolvePaymentAccount(user, accountType);
  if (!account) {
    if (accountType === "secondary") {
      res.status(403).json({ error: "No secondary payment account set. Add one in your profile." });
    } else {
      res.status(403).json({ error: "No primary payment account set. Please set your phone number and mobile operator in your profile." });
    }
    return;
  }

  const normalizedPhone = normalizeDRCPhone(account.phoneNumber);
  if (!normalizedPhone) {
    res.status(400).json({ error: "Invalid DRC mobile number. Add a valid Congolese number (+243…) on a supported mobile-money network in your profile." });
    return;
  }

  // Find the wallet for the requested currency
  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, req.userId!));
  const wallet = wallets.find((w) => w.currency === walletCurrency);
  if (!wallet) {
    res.status(404).json({ error: `No ${walletCurrency} wallet found` });
    return;
  }

  const feeEnabled = config.withdrawalFeeEnabled !== false;
  const { feeAmount, netAmount } = feeEnabled
    ? calcWithdrawalFee(parsedAmount)
    : { feeAmount: 0, netAmount: parsedAmount };
  if (netAmount <= 0) {
    res.status(400).json({ error: "Withdrawal amount is too small after admin fee" });
    return;
  }

  // Conditional debit: never let two concurrent requests overspend the balance.
  const [debited] = await db
    .update(walletsTable)
    .set({ balance: sql`${walletsTable.balance} - ${parsedAmount.toFixed(2)}` })
    .where(and(eq(walletsTable.id, wallet.id), sql`${walletsTable.balance} >= ${parsedAmount.toFixed(2)}`))
    .returning();
  if (!debited) {
    res.status(400).json({ error: "Insufficient funds" });
    return;
  }

  const [withdrawal] = await db
    .insert(withdrawalsTable)
    .values({
      userId: req.userId!,
      amount: parsedAmount.toFixed(2),
      feeAmount: feeAmount.toFixed(2),
      netAmount: netAmount.toFixed(2),
      bankDetails: normalizedPhone,
      status: "pending",
      currency: walletCurrency,
      phoneNumber: normalizedPhone,
      operator: account.operator,
    })
    .returning();

  await db.insert(transactionsTable).values({
    walletId: wallet.id,
    amount: parsedAmount.toFixed(2),
    currency: walletCurrency,
    type: "debit",
    description: feeAmount > 0
      ? `Withdrawal request #${withdrawal.id} (admin fee ${feeAmount.toFixed(2)} ${walletCurrency})`
      : `Withdrawal request #${withdrawal.id}`,
  });

  void auditLog({ req, action: "withdrawal.requested", entityType: "withdrawal", entityId: withdrawal.id, details: { amount: parsedAmount, feeAmount, netAmount, currency: walletCurrency, phoneNumber: normalizedPhone } });
  res.status(201).json({ ...withdrawal, amount: parseFloat(withdrawal.amount), feeAmount, netAmount });
});

// ── User: list own withdrawals ───────────────────────────────────────────────
router.get("/wallet/withdrawals", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const { limit, offset } = pagination(req as any);
  const where = eq(withdrawalsTable.userId, req.userId!);
  const withdrawals = await db
    .select()
    .from(withdrawalsTable)
    .where(where)
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(limit)
    .offset(offset);
  const [{ count: total }] = await db.select({ count: count() }).from(withdrawalsTable).where(where);

  res.setHeader("X-Total-Count", String(total));
  res.json(withdrawals.map((w) => ({ ...w, amount: parseFloat(w.amount) })));
});

// ── Admin: list all withdrawals (optional ?status= filter) ──────────────────
router.get("/admin/withdrawals", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const statusFilter = req.query.status as string | undefined;
  const { limit, offset, page } = pagination(req as any);
  const where = statusFilter ? eq(withdrawalsTable.status, statusFilter as any) : undefined;

  const rows = await db
    .select({
      withdrawal: withdrawalsTable,
      user: {
        id: usersTable.id,
        publicId: usersTable.publicId,
        username: usersTable.username,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        email: usersTable.email,
      },
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(usersTable.id, withdrawalsTable.userId))
    .where(where)
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ count: total }] = await db
    .select({ count: count() })
    .from(withdrawalsTable)
    .where(where);

  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Limit", String(limit));
  res.json(
    rows.map((r) => ({
      ...r.withdrawal,
      amount: parseFloat(r.withdrawal.amount),
      user: r.user,
    }))
  );
});

// ── Admin: update withdrawal status ─────────────────────────────────────────
router.patch("/admin/withdrawals/:id", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const { status, adminNote } = req.body;
  const validTransitions: Record<string, string[]> = {
    pending: ["approved", "rejected"],
    approved: ["paid", "clerk_review"],
    clerk_review: ["processing"],
  };

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!withdrawal) {
    res.status(404).json({ error: "Withdrawal not found" });
    return;
  }

  const allowed = validTransitions[withdrawal.status] ?? [];
  if (!allowed.includes(status)) {
    res.status(400).json({ error: `Cannot transition from '${withdrawal.status}' to '${status}'` });
    return;
  }

  // Atomic transition — reject concurrent status changes on the same row.
  const [claimed] = await db
    .update(withdrawalsTable)
    .set({ status: status as any, adminNote: adminNote ?? withdrawal.adminNote, updatedAt: new Date() })
    .where(and(eq(withdrawalsTable.id, id), eq(withdrawalsTable.status, withdrawal.status)))
    .returning();
  if (!claimed) {
    res.status(409).json({ error: "Withdrawal status changed concurrently — please refresh" });
    return;
  }

  // If rejected, refund the balance once with a transaction row.
  if (status === "rejected" && !withdrawal.betId) {
    const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, withdrawal.userId));
    const wallet = wallets.find((w) => w.currency === (withdrawal.currency ?? "USD"));
    if (wallet) {
      await db.transaction(async (tx) => {
        await tx
          .update(walletsTable)
          .set({ balance: sql`${walletsTable.balance} + ${withdrawal.amount}` })
          .where(eq(walletsTable.id, wallet.id));
        await tx.insert(transactionsTable).values({
          walletId: wallet.id,
          amount: withdrawal.amount,
          currency: (withdrawal.currency ?? wallet.currency ?? "USD") as any,
          type: "credit",
          description: `Withdrawal #${withdrawal.id} rejected — refund`,
        });
      });
    }
  }

  // If a payout claim is marked paid, credit the branch balance in withdrawal currency
  if (status === "paid" && withdrawal.branchId) {
    const [branch] = await db.select().from(branchesTable).where(eq(branchesTable.id, withdrawal.branchId)).limit(1);
    if (branch) {
      const wCurrency = (withdrawal.currency ?? "USD") === "CDF" ? "CDF" : "USD";
      const currentUsd = parseFloat(branch.balance as any ?? "0");
      const currentCdf = parseFloat((branch as any).balanceCdf ?? "0");
      const update = wCurrency === "CDF"
        ? { balanceCdf: String(currentCdf + parseFloat(withdrawal.amount)) }
        : { balance: String(currentUsd + parseFloat(withdrawal.amount)) };
      await db
        .update(branchesTable)
        .set(update as any)
        .where(eq(branchesTable.id, withdrawal.branchId));
    }
  }

  void auditLog({ req, action: `withdrawal.${status}`, entityType: "withdrawal", entityId: id, details: { from: withdrawal.status, to: status, amount: withdrawal.amount, currency: withdrawal.currency } });
  // Notify user of approval / rejection
  if (status === "approved") {
    notifyWithdrawalApproved(
      withdrawal.userId,
      withdrawal.amount,
      withdrawal.currency ?? "USD",
      id
    ).catch(() => {});
  } else if (status === "rejected") {
    notifyWithdrawalRejected(
      withdrawal.userId,
      withdrawal.amount,
      withdrawal.currency ?? "USD",
      id
    ).catch(() => {});
  }

  res.json({ ...claimed, amount: parseFloat(claimed.amount) });
});

// ── Admin: directly trigger a Kelpay payout for an approved withdrawal ─────
router.post("/admin/withdrawals/:id/kelpay-payout", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!withdrawal) { res.status(404).json({ error: "Withdrawal not found" }); return; }
  if (withdrawal.status !== "approved") {
    res.status(400).json({ error: `Withdrawal must be in 'approved' state (currently '${withdrawal.status}')` });
    return;
  }

  const phoneNumber = normalizeDRCPhone(withdrawal.phoneNumber ?? withdrawal.bankDetails);
  if (!phoneNumber) { res.status(400).json({ error: "Invalid DRC mobile number on this withdrawal" }); return; }

  const config = await getKelpayConfig();
  if (!config || !config.withdrawalsEnabled) {
    res.status(503).json({ error: "Mobile money payouts are not currently available" });
    return;
  }

  const payoutId = crypto.randomUUID();
  const claimed = await claimForPayout(withdrawal, { kelpayPayoutId: payoutId });
  if (!claimed) {
    res.status(409).json({ error: "Withdrawal was already claimed for payout" });
    return;
  }

  try {
    const payoutAmount = parseFloat((withdrawal as any).netAmount ?? withdrawal.amount);
    const result = await initiatePayout(config, {
      reference: payoutId,
      phoneNumber,
      amount: payoutAmount,
      currency: withdrawal.currency ?? "USD",
      description: "GoWin Payout",
      callbackUrl: await callbackUrl(),
    });

    const kelpayStatusValue = String(result.data?.description ?? (result.ok ? "ACCEPTED" : "REJECTED"));

    if (!result.ok) {
      await restoreWallet(id, { kelpayStatus: kelpayStatusValue, kelpayResponse: result.data as any });
      res.status(400).json({
        error: result.data?.description ?? "Kelpay rejected the payout",
        details: result.data,
      });
      return;
    }

    await db.update(withdrawalsTable).set({
      kelpayStatus: kelpayStatusValue,
      kelpayResponse: result.data as any,
      kelpayTransactionId: result.data?.transactionid ?? null,
      updatedAt: new Date(),
    }).where(eq(withdrawalsTable.id, id));

    const [updated] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
    res.json({ ...updated, amount: parseFloat(updated.amount) });
  } catch {
    logger.error("Admin Kelpay payout failed");
    await restoreWallet(id);
    res.status(502).json({ error: "Payment provider unreachable. Balance restored." });
  }
});

// ── Admin/Clerk: poll Kelpay payout status for a withdrawal ──────────────
async function pollPayoutStatus(req: AuthRequest, res: any): Promise<void> {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!withdrawal || !withdrawal.kelpayPayoutId) {
    res.status(404).json({ error: "No Kelpay payout found" });
    return;
  }

  // Only a processing withdrawal can transition to completed/failed.
  if (withdrawal.status !== "processing" || !withdrawal.kelpayTransactionId) {
    res.json({ status: withdrawal.status, kelpayStatus: withdrawal.kelpayStatus });
    return;
  }

  const config = await getKelpayConfig();
  if (!config) {
    res.json({ status: withdrawal.status, kelpayStatus: withdrawal.kelpayStatus });
    return;
  }

  // Reserve a check atomically; skip the provider call once the cap is reached.
  const [claimedCheck] = await db
    .update(withdrawalsTable)
    .set({ statusCheckCount: sql`${withdrawalsTable.statusCheckCount} + 1` })
    .where(
      and(
        eq(withdrawalsTable.id, id),
        eq(withdrawalsTable.status, "processing"),
        lt(withdrawalsTable.statusCheckCount, MAX_STATUS_CHECKS),
      ),
    )
    .returning();
  if (!claimedCheck) {
    res.json({ status: withdrawal.status, kelpayStatus: withdrawal.kelpayStatus });
    return;
  }

  try {
    const result = await checkTransaction(config, withdrawal.kelpayTransactionId);
    const apiStatus = kelpayStatus(result.data);

    if (apiStatus === "PENDING") {
      res.json({ status: withdrawal.status, kelpayStatus: apiStatus, details: result.data });
      return;
    }

    const kelpayFields = {
      kelpayStatus: String(result.data?.transactionstatus ?? result.data?.description ?? apiStatus),
      kelpayResponse: result.data as any,
    };

    if (apiStatus === "COMPLETED") {
      const [completed] = await db
        .update(withdrawalsTable)
        .set({ ...kelpayFields, status: "completed", updatedAt: new Date() })
        .where(and(eq(withdrawalsTable.id, id), eq(withdrawalsTable.status, "processing")))
        .returning();
      if (completed) {
        void auditLog({ actorId: completed.userId, actorRole: "user", action: "withdrawal.payout_completed", entityType: "withdrawal", entityId: completed.id, details: { amount: completed.amount, currency: completed.currency } });
        notifyPayoutCompleted(completed.userId, completed.amount, completed.currency ?? "USD", completed.id).catch(() => {});
      }
      res.json({ status: completed?.status ?? withdrawal.status, kelpayStatus: apiStatus, details: result.data });
      return;
    }

    const refunded = await restoreWallet(id, kelpayFields);
    if (refunded) {
      notifyPayoutFailed(refunded.userId, refunded.amount, refunded.currency ?? "USD", refunded.id).catch(() => {});
    }
    res.json({ status: refunded?.status ?? withdrawal.status, kelpayStatus: apiStatus, details: result.data });
  } catch {
    logger.error("Kelpay payout status check failed");
    res.json({ status: withdrawal.status, kelpayStatus: withdrawal.kelpayStatus });
  }
}

router.get("/admin/withdrawals/:id/payout-status", requireAdminOrManager, async (req: AuthRequest, res): Promise<void> => {
  await pollPayoutStatus(req, res);
});

router.get("/clerk/withdrawals/:id/payout-status", requirePaymentClerk, async (req: AuthRequest, res): Promise<void> => {
  await pollPayoutStatus(req, res);
});

// ── Payment Clerk: list approved withdrawals ────────────────────────────────
router.get("/clerk/withdrawals", requirePaymentClerk, async (req: AuthRequest, res): Promise<void> => {
  const statusFilter = (req.query.status as string) || "approved";
  const { limit, offset, page } = pagination(req as any);
  const where = eq(withdrawalsTable.status, statusFilter as any);

  const rows = await db
    .select({
      withdrawal: withdrawalsTable,
      user: {
        id: usersTable.id,
        publicId: usersTable.publicId,
        username: usersTable.username,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        email: usersTable.email,
        phoneNumber: usersTable.phoneNumber,
      },
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(usersTable.id, withdrawalsTable.userId))
    .where(where)
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ count: total }] = await db.select({ count: count() }).from(withdrawalsTable).where(where);

  res.setHeader("X-Total-Count", String(total));
  res.setHeader("X-Page", String(page));
  res.setHeader("X-Page-Limit", String(limit));
  res.json(
    rows.map((r) => ({
      ...r.withdrawal,
      amount: parseFloat(r.withdrawal.amount),
      user: r.user,
    }))
  );
});

// ── Payment Clerk: authorise payout ─────────────────────────────────────────
router.post("/clerk/withdrawals/:id/authorize", requirePaymentClerk, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!withdrawal) {
    res.status(404).json({ error: "Withdrawal not found" });
    return;
  }
  if (withdrawal.status !== "approved") {
    res.status(400).json({ error: "Only approved withdrawals can be authorised" });
    return;
  }

  const phoneNumber = normalizeDRCPhone(withdrawal.phoneNumber ?? withdrawal.bankDetails);

  if (!phoneNumber) {
    res.status(400).json({ error: "Invalid DRC mobile number on this withdrawal. The user must set a valid payment account in their profile." });
    return;
  }

  const config = await getKelpayConfig();
  if (!config || !config.withdrawalsEnabled) {
    res.status(503).json({ error: "Mobile money payouts are not currently available" });
    return;
  }

  const payoutId = crypto.randomUUID();
  const claimed = await claimForPayout(withdrawal, {
    kelpayPayoutId: payoutId,
    clerkId: req.userId!,
    clerkNote: req.body.note ?? null,
    clerkActionedAt: new Date(),
  });
  if (!claimed) {
    res.status(409).json({ error: "Withdrawal was already claimed for payout" });
    return;
  }

  try {
    const payoutAmount = parseFloat((withdrawal as any).netAmount ?? withdrawal.amount);
    const result = await initiatePayout(config, {
      reference: payoutId,
      phoneNumber,
      amount: payoutAmount,
      currency: withdrawal.currency ?? "USD",
      description: "GoWin Payout",
      callbackUrl: await callbackUrl(),
    });

    const kelpayStatusValue = String(result.data?.description ?? (result.ok ? "ACCEPTED" : "REJECTED"));

    if (!result.ok) {
      await restoreWallet(id, { kelpayStatus: kelpayStatusValue, kelpayResponse: result.data as any });
      res.status(400).json({ error: result.data?.description ?? "Kelpay rejected the payout", details: result.data });
      return;
    }

    await db
      .update(withdrawalsTable)
      .set({
        kelpayStatus: kelpayStatusValue,
        kelpayResponse: result.data as any,
        kelpayTransactionId: result.data?.transactionid ?? null,
        updatedAt: new Date(),
      })
      .where(eq(withdrawalsTable.id, id));

    const [updated] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
    res.json({ ...updated, amount: parseFloat(updated.amount) });
  } catch {
    logger.error("Kelpay payout initiation failed");
    await restoreWallet(id);
    res.status(502).json({ error: "Payment provider unavailable. Payout cancelled, balance restored." });
  }
});

// ── Payment Clerk: reject payout ─────────────────────────────────────────────
router.post("/clerk/withdrawals/:id/reject", requirePaymentClerk, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, id)).limit(1);
  if (!withdrawal) {
    res.status(404).json({ error: "Withdrawal not found" });
    return;
  }
  if (withdrawal.status !== "approved") {
    res.status(400).json({ error: "Only approved withdrawals can be rejected by the clerk" });
    return;
  }

  const [claimed] = await db
    .update(withdrawalsTable)
    .set({
      status: "rejected",
      clerkId: req.userId!,
      clerkNote: req.body.reason ?? null,
      clerkActionedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(withdrawalsTable.id, id), eq(withdrawalsTable.status, "approved")))
    .returning();
  if (!claimed) {
    res.status(409).json({ error: "Withdrawal status changed concurrently — please refresh" });
    return;
  }

  const wallets = await db.select().from(walletsTable).where(eq(walletsTable.userId, withdrawal.userId));
  const wallet = wallets.find((w) => w.currency === (withdrawal.currency ?? "USD"));
  if (wallet) {
    await db.transaction(async (tx) => {
      await tx
        .update(walletsTable)
        .set({ balance: sql`${walletsTable.balance} + ${withdrawal.amount}` })
        .where(eq(walletsTable.id, wallet.id));
      await tx.insert(transactionsTable).values({
        walletId: wallet.id,
        amount: withdrawal.amount,
        currency: (withdrawal.currency ?? wallet.currency ?? "USD") as any,
        type: "credit",
        description: `Withdrawal rejected by payment clerk — refunded`,
      });
    });
  }

  notifyWithdrawalRejected(
    withdrawal.userId,
    withdrawal.amount,
    withdrawal.currency ?? "USD",
    id
  ).catch(() => {});

  res.json({ ok: true, message: "Withdrawal rejected and balance restored" });
});

export default router;
