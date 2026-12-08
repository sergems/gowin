import { Router } from "express";
import { and, eq, lt, sql } from "drizzle-orm";
import {
  db,
  kelpayDepositsTable,
  walletsTable,
  transactionsTable,
  webhookLogsTable,
  withdrawalsTable,
  usersTable,
} from "@workspace/db";
import { processReferralReward } from "../lib/referral";
import { notifyPayoutCompleted, notifyPayoutFailed, notifyDepositCompleted } from "../lib/notifications";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rateLimit";
import {
  getKelpayConfig,
  initiateDeposit,
  checkTransaction,
  kelpayStatus,
  kelpaySucceeded,
  callbackUrl,
  getCallbackSecret,
  KELPAY_OPERATORS,
} from "../lib/kelpay";
import { getUsdToCdfRate, getCacheInfo } from "../lib/exchangeRate";
import { logger } from "../lib/logger";
import { normalizeDRCPhone } from "../lib/phone";
import { auditLog } from "../lib/audit";
import { checkDepositLimits } from "../lib/responsibleGambling";

const router = Router();

// Kelpay allows at most three CheckTransaction calls per transaction.
const MAX_STATUS_CHECKS = 3;

// ── GET /kelpay/operators ──────────────────────────────────────────────────
router.get("/kelpay/operators", async (_req, res): Promise<void> => {
  res.json({ operators: KELPAY_OPERATORS });
});

// ── GET /kelpay/exchange-rate — live USD→CDF rate (1h cache) ──────────────
router.get("/kelpay/exchange-rate", async (_req, res): Promise<void> => {
  const rate = await getUsdToCdfRate();
  const info = getCacheInfo();
  res.json({ rate, cachedAt: info.cachedAt, isFallback: info.isFallback });
});

// ── GET /kelpay/config — public config (enabled, limits) ──────────────────
router.get("/kelpay/config", async (_req, res): Promise<void> => {
  const config = await getKelpayConfig();
  if (!config) {
    res.json({ enabled: false, depositsEnabled: false, withdrawalsEnabled: false });
    return;
  }
  res.json({
    enabled: config.enabled,
    depositsEnabled: config.depositsEnabled,
    withdrawalsEnabled: config.withdrawalsEnabled,
    withdrawalFeeEnabled: config.withdrawalFeeEnabled,
    withdrawalFeePercent: 2.5,
    minDeposit: config.minDeposit,
    maxDeposit: config.maxDeposit,
    minWithdrawal: config.minWithdrawal,
    maxWithdrawal: config.maxWithdrawal,
    operators: KELPAY_OPERATORS,
  });
});

// ── POST /kelpay/deposits — initiate a deposit ────────────────────────────
router.post("/kelpay/deposits", requireAuth, rateLimit({ windowMs: 5 * 60 * 1000, max: 5, message: "Too many deposit attempts. Please wait a few minutes." }), async (req: AuthRequest, res): Promise<void> => {
  if (["agent", "branch_admin", "payout", "manager", "payment_clerk"].includes(req.userRole!)) {
    res.status(403).json({ error: "Staff accounts cannot deposit funds" });
    return;
  }

  const { amount, currency, accountType, phoneNumber: rawPhone } = req.body;
  const parsedAmount = parseFloat(amount);

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({ error: "Invalid amount" });
    return;
  }
  if (!currency || !["CDF", "USD"].includes(currency)) {
    res.status(400).json({ error: "Currency must be CDF or USD" });
    return;
  }

  // Resolve phone from the user's profile account, or accept a direct number.
  let phoneNumber: string;
  let operator: string | null = null;

  if (accountType === "primary" || accountType === "secondary") {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
    const u = user as any;
    if (accountType === "secondary") {
      if (!u?.secondaryPhoneNumber) {
        res.status(400).json({ error: "No secondary payment account set. Add one in your profile." });
        return;
      }
      phoneNumber = u.secondaryPhoneNumber;
      operator = u.secondaryMobileOperator ?? null;
    } else {
      if (!u?.phoneNumber) {
        res.status(400).json({ error: "No primary payment account set. Please set your phone number in your profile." });
        return;
      }
      phoneNumber = u.phoneNumber;
      operator = u.mobileOperator ?? null;
    }
  } else {
    if (typeof rawPhone !== "string" || !rawPhone.trim()) {
      res.status(400).json({ error: "Valid phone number required" });
      return;
    }
    phoneNumber = rawPhone.trim();
  }

  const normalizedPhone = normalizeDRCPhone(phoneNumber);
  if (!normalizedPhone) {
    res.status(400).json({ error: "Invalid DRC mobile number. Use a valid Congolese number (+243…) on a supported mobile-money network." });
    return;
  }
  phoneNumber = normalizedPhone;

  const config = await getKelpayConfig();
  if (!config || !config.enabled || !config.depositsEnabled) {
    res.status(503).json({ error: "Mobile money deposits are not currently available" });
    return;
  }

  const rate = await getUsdToCdfRate();
  const minForCurrency = currency === "CDF" ? config.minDeposit * rate : config.minDeposit;
  const maxForCurrency = currency === "CDF" ? config.maxDeposit * rate : config.maxDeposit;

  if (parsedAmount < minForCurrency || parsedAmount > maxForCurrency) {
    const fmt = (n: number) => currency === "CDF"
      ? `${Math.round(n).toLocaleString()} CDF`
      : `${n} USD`;
    res.status(400).json({ error: `Amount must be between ${fmt(minForCurrency)} and ${fmt(maxForCurrency)}` });
    return;
  }

  let [wallet] = await db
    .select()
    .from(walletsTable)
    .where(eq(walletsTable.userId, req.userId!))
    .then((rows) => rows.filter((w) => w.currency === currency));

  if (!wallet) {
    const [newWallet] = await db
      .insert(walletsTable)
      .values({ userId: req.userId!, balance: "0.00", currency })
      .returning();
    wallet = newWallet;
  }

  const rgBlock = await checkDepositLimits(req.userId!, parsedAmount, currency);
  if (rgBlock) { res.status(403).json({ error: rgBlock }); return; }

  // Idempotency: reuse a recent identical pending deposit to prevent double-submit.
  const [recent] = await db
    .select()
    .from(kelpayDepositsTable)
    .where(
      and(
        eq(kelpayDepositsTable.userId, req.userId!),
        eq(kelpayDepositsTable.amount, parsedAmount.toFixed(2)),
        eq(kelpayDepositsTable.currency, currency),
        eq(kelpayDepositsTable.phoneNumber, phoneNumber),
        eq(kelpayDepositsTable.walletCredited, false),
        sql`${kelpayDepositsTable.status} IN ('PENDING', 'ACCEPTED')`,
        sql`${kelpayDepositsTable.createdAt} > now() - interval '3 minutes'`,
      ),
    )
    .limit(1);
  if (recent) {
    res.status(200).json({
      depositId: recent.depositId,
      status: recent.kelpayStatus ?? recent.status,
      amount: parseFloat(recent.amount),
      currency: recent.currency,
      phoneNumber: recent.phoneNumber,
      operator: recent.operator,
      reused: true,
    });
    return;
  }

  const depositId = crypto.randomUUID();

  const [deposit] = await db
    .insert(kelpayDepositsTable)
    .values({
      depositId,
      userId: req.userId!,
      walletId: wallet.id,
      amount: parsedAmount.toFixed(2),
      currency,
      phoneNumber,
      operator,
      status: "PENDING",
    })
    .returning();

  try {
    const result = await initiateDeposit(config, {
      reference: depositId,
      phoneNumber,
      amount: parsedAmount,
      currency,
      description: "GoWin Deposit",
      callbackUrl: await callbackUrl(),
    });

    const kelpayStatusValue = String(result.data?.description ?? (result.ok ? "REQUEST_ACCEPTED" : "REJECTED"));

    await db
      .update(kelpayDepositsTable)
      .set({
        status: kelpaySucceeded(result.data) ? "ACCEPTED" : result.ok ? "PENDING" : "FAILED",
        kelpayStatus: kelpayStatusValue,
        kelpayResponse: result.data as any,
        kelpayTransactionId: result.data?.transactionid ?? null,
        updatedAt: new Date(),
      })
      .where(eq(kelpayDepositsTable.id, deposit.id));

    if (!result.ok) {
      await recordDepositFailed(deposit.id);
      void auditLog({ req, action: "deposit.failed", entityType: "kelpay_deposit", entityId: deposit.id, details: { depositId, amount: parsedAmount, currency, phoneNumber, reason: result.data?.description } });
      const errMsg = result.data?.description ?? "Kelpay rejected the request";
      res.status(400).json({ error: errMsg, details: result.data });
      return;
    }

    void auditLog({ req, action: "deposit.initiated", entityType: "kelpay_deposit", entityId: deposit.id, details: { depositId, amount: parsedAmount, currency, phoneNumber } });
    res.status(201).json({
      depositId,
      status: kelpayStatusValue,
      amount: parsedAmount,
      currency,
      phoneNumber,
      operator,
    });
  } catch {
    await db
      .update(kelpayDepositsTable)
      .set({ status: "FAILED", updatedAt: new Date() })
      .where(eq(kelpayDepositsTable.id, deposit.id));
    await recordDepositFailed(deposit.id);
    res.status(502).json({ error: "Payment provider unavailable. Please try again." });
  }
});

// ── GET /kelpay/deposits/:depositId — poll deposit status ─────────────────
router.get("/kelpay/deposits/:depositId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const depositId = req.params.depositId as string;

  const [deposit] = await db
    .select()
    .from(kelpayDepositsTable)
    .where(eq(kelpayDepositsTable.depositId, depositId))
    .limit(1);

  if (!deposit) {
    res.status(404).json({ error: "Deposit not found" });
    return;
  }
  if (deposit.userId !== req.userId) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  if (!deposit.walletCredited && deposit.status !== "FAILED") {
    const config = await getKelpayConfig();
    const ageMs = Date.now() - new Date(deposit.createdAt).getTime();
    if (config && deposit.kelpayTransactionId && ageMs > 10_000) {
      // Atomically reserve one status check. If the cap was already reached (or
      // another request claimed the check), skip the provider call entirely.
      const [claimed] = await db
        .update(kelpayDepositsTable)
        .set({ statusCheckCount: sql`${kelpayDepositsTable.statusCheckCount} + 1` })
        .where(
          and(
            eq(kelpayDepositsTable.id, deposit.id),
            eq(kelpayDepositsTable.walletCredited, false),
            lt(kelpayDepositsTable.statusCheckCount, MAX_STATUS_CHECKS),
          ),
        )
        .returning();

      if (claimed) {
        try {
          const result = await checkTransaction(config, deposit.kelpayTransactionId);
          const status = kelpayStatus(result.data);
          const updateFields: Record<string, any> = {
            kelpayStatus: String(result.data?.transactionstatus ?? result.data?.description ?? status),
            kelpayResponse: result.data as any,
            updatedAt: new Date(),
          };
          if (status !== "PENDING") updateFields.status = status;
          await db
            .update(kelpayDepositsTable)
            .set(updateFields)
            .where(eq(kelpayDepositsTable.id, deposit.id));

          if (status === "COMPLETED") await creditDeposit(deposit.id);
          if (status === "FAILED") await recordDepositFailed(deposit.id);
        } catch (err: any) {
          logger.error({ err }, "Kelpay deposit status check failed");
        }
      }
    }
  }

  const [fresh] = await db
    .select()
    .from(kelpayDepositsTable)
    .where(eq(kelpayDepositsTable.id, deposit.id))
    .limit(1);

  res.json({
    depositId,
    status: fresh.walletCredited ? "COMPLETED" : fresh.status,
    amount: parseFloat(fresh.amount),
    currency: fresh.currency,
    phoneNumber: fresh.phoneNumber,
    operator: fresh.operator,
  });
});

/** Credit a deposit's wallet exactly once via a conditional claim. */
async function creditDeposit(depositRowId: number): Promise<void> {
  const credited: { row?: typeof kelpayDepositsTable.$inferSelect } = {};

  await db.transaction(async (tx) => {
    // Claim the credit first — only one caller can flip wallet_credited=false→true.
    const [claimed] = await tx
      .update(kelpayDepositsTable)
      .set({ walletCredited: true, status: "COMPLETED", updatedAt: new Date() })
      .where(
        and(
          eq(kelpayDepositsTable.id, depositRowId),
          eq(kelpayDepositsTable.walletCredited, false),
        ),
      )
      .returning();
    if (!claimed) return;
    credited.row = claimed;

    const [wallet] = await tx
      .select()
      .from(walletsTable)
      .where(eq(walletsTable.id, claimed.walletId))
      .limit(1);
    if (!wallet) throw new Error("Wallet not found for deposit");

    // Numeric SQL increment — no read-modify-write of the balance.
    await tx
      .update(walletsTable)
      .set({ balance: sql`${walletsTable.balance} + ${claimed.amount}` })
      .where(eq(walletsTable.id, wallet.id));
    await tx.insert(transactionsTable).values({
      walletId: wallet.id,
      amount: claimed.amount,
      currency: (claimed.currency === "CDF" ? "CDF" : "USD"),
      type: "credit",
      description: `Mobile Money Deposit (${claimed.currency}) — ${claimed.phoneNumber}`,
    });
  });

  const row = credited.row;
  if (!row) return;
  notifyDepositCompleted(row.userId, row.amount, row.currency ?? "USD", row.id).catch(() => {});
  processReferralReward(row.userId, parseFloat(row.amount), (row.currency === "CDF" ? "CDF" : "USD")).catch((err) =>
    logger.error({ err }, "processReferralReward failed"),
  );
  void auditLog({ actorId: row.userId, actorRole: "user", action: "deposit.completed", entityType: "kelpay_deposit", entityId: row.id, details: { depositId: row.depositId, amount: row.amount, currency: row.currency } });
}

/** Record a failed deposit in transaction history exactly once. */
async function recordDepositFailed(depositRowId: number): Promise<void> {
  const [deposit] = await db
    .select()
    .from(kelpayDepositsTable)
    .where(eq(kelpayDepositsTable.id, depositRowId))
    .limit(1);
  if (!deposit || deposit.walletCredited) return;
  if (deposit.status !== "FAILED") return;

  const marker = ` [deposit:${deposit.depositId}]`;
  const [existing] = await db
    .select({ id: transactionsTable.id })
    .from(transactionsTable)
    .where(
      and(
        eq(transactionsTable.walletId, deposit.walletId),
        sql`${transactionsTable.description} LIKE ${"%" + marker}`,
      ),
    )
    .limit(1);
  if (existing) return;

  await db.insert(transactionsTable).values({
    walletId: deposit.walletId,
    amount: deposit.amount,
    type: "deposit_failed",
    description: `Failed mobile money deposit (${deposit.currency}) — ${deposit.phoneNumber}${marker}`,
  });
  void auditLog({ actorId: deposit.userId, actorRole: "user", action: "deposit.failed", entityType: "kelpay_deposit", entityId: deposit.id, details: { depositId: deposit.depositId, amount: deposit.amount, currency: deposit.currency, status: deposit.kelpayStatus } });
}

// ── POST /kelpay/callback — gateway pushes the transaction result here ─────
// Kelpay expects a plain "OK" acknowledgement (not JSON). The shared secret is
// appended as ?token=... by callbackUrl(); unsigned callbacks are rejected.
router.post("/kelpay/callback", async (req, res): Promise<void> => {
  const token = String(req.query.token ?? "");
  const expected = await getCallbackSecret();
  if (!token || token !== expected) {
    res.status(401).type("text/plain").send("Unauthorized");
    return;
  }

  const payload = req.body ?? {};
  const reference = String(payload.reference ?? "");
  const transactionId = String(payload.transactionid ?? "");
  const status = kelpayStatus(payload);

  const [log] = await db
    .insert(webhookLogsTable)
    .values({
      eventType: reference || transactionId ? "KELPAY_CALLBACK" : "UNKNOWN",
      payload: payload as any,
      processed: false,
    })
    .returning({ id: webhookLogsTable.id });

  try {
    if (reference) {
      const [deposit] = await db
        .select()
        .from(kelpayDepositsTable)
        .where(eq(kelpayDepositsTable.depositId, reference))
        .limit(1);

      if (deposit) {
        const updateFields: Record<string, any> = {
          kelpayStatus: String(payload.description ?? payload.transactionstatus ?? status),
          kelpayResponse: payload as any,
          kelpayTransactionId: transactionId || deposit.kelpayTransactionId,
          updatedAt: new Date(),
        };
        // PENDING is not a promotion — never turn a pending deposit into ACCEPTED.
        if (status !== "PENDING") updateFields.status = status;
        await db
          .update(kelpayDepositsTable)
          .set(updateFields)
          .where(eq(kelpayDepositsTable.id, deposit.id));

        if (status === "COMPLETED") await creditDeposit(deposit.id);
        if (status === "FAILED") await recordDepositFailed(deposit.id);
      } else {
        const [withdrawal] = await db
          .select()
          .from(withdrawalsTable)
          .where(eq(withdrawalsTable.kelpayPayoutId, reference))
          .limit(1);
        if (withdrawal) await handlePayoutCallback(withdrawal.id, status, payload, transactionId);
      }
    } else if (transactionId) {
      const [withdrawal] = await db
        .select()
        .from(withdrawalsTable)
        .where(eq(withdrawalsTable.kelpayTransactionId, transactionId))
        .limit(1);
      if (withdrawal) await handlePayoutCallback(withdrawal.id, status, payload, transactionId);
    }

    await db
      .update(webhookLogsTable)
      .set({ processed: true })
      .where(eq(webhookLogsTable.id, log.id));
    res.status(200).type("text/plain").send("OK");
  } catch (err: any) {
    // Leave the log unprocessed so an operator can investigate, and let Kelpay retry.
    logger.error({ err }, "Kelpay callback processing error");
    res.status(500).type("text/plain").send("ERROR");
  }
});

/** Settle a payout callback by claiming the processing withdrawal exactly once. */
async function handlePayoutCallback(
  withdrawalId: number,
  status: "COMPLETED" | "FAILED" | "PENDING",
  payload: any,
  transactionId: string
): Promise<void> {
  if (status === "PENDING") return;

  const completed = status === "COMPLETED";
  const claimed: { row?: typeof withdrawalsTable.$inferSelect } = {};

  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(withdrawalsTable)
      .set({
        status: completed ? "completed" : "failed",
        kelpayStatus: String(payload.description ?? payload.transactionstatus ?? status),
        kelpayResponse: payload as any,
        kelpayTransactionId: transactionId || undefined,
        updatedAt: new Date(),
      })
      .where(
        and(eq(withdrawalsTable.id, withdrawalId), eq(withdrawalsTable.status, "processing")),
      )
      .returning();
    if (!row) return;
    claimed.row = row;

    if (!completed) {
      // Refund exactly once, together with the status claim.
      const wallets = await tx
        .select()
        .from(walletsTable)
        .where(eq(walletsTable.userId, row.userId));
      const wallet = wallets.find((w) => w.currency === (row.currency ?? "USD"));
      if (wallet) {
        await tx
          .update(walletsTable)
          .set({ balance: sql`${walletsTable.balance} + ${row.amount}` })
          .where(eq(walletsTable.id, wallet.id));
        await tx.insert(transactionsTable).values({
          walletId: wallet.id,
          amount: row.amount,
          currency: (row.currency ?? wallet.currency ?? "USD") as any,
          type: "credit",
          description: `Kelpay payout failed — refund for withdrawal #${row.id}`,
        });
      }
    }
  });

  const row = claimed.row;
  if (!row) return;
  if (completed) {
    notifyPayoutCompleted(row.userId, row.amount, row.currency ?? "USD", row.id).catch(() => {});
  } else {
    notifyPayoutFailed(row.userId, row.amount, row.currency ?? "USD", row.id).catch(() => {});
  }
}

export default router;
