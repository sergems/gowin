import { Router } from "express";
import crypto from "crypto";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db, kelpayDepositsTable, withdrawalsTable, webhookLogsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/auth";
import { normalizeDRCPhone } from "../lib/phone";
import { getMetaSetting, setMetaSetting } from "../lib/metaDb";
import {
  getKelpayConfig,
  initiateDeposit,
  initiatePayout,
  checkTransaction,
  getBalance,
  callbackUrl,
  KELPAY_BASE_URL,
} from "../lib/kelpay";

const router = Router();

// â”€â”€ GET /admin/kelpay/settings â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get("/admin/kelpay/settings", requireAdmin, async (_req, res): Promise<void> => {
  const [
    merchantCode,
    apiToken,
    baseUrl,
    enabled,
    depositsEnabled,
    withdrawalsEnabled,
    withdrawalFeeEnabled,
    minDep,
    maxDep,
    minWith,
    maxWith,
    appUrl,
  ] = await Promise.all([
    getMetaSetting("kelpay_merchant_code"),
    getMetaSetting("kelpay_api_token"),
    getMetaSetting("kelpay_base_url"),
    getMetaSetting("kelpay_enabled"),
    getMetaSetting("kelpay_deposits_enabled"),
    getMetaSetting("kelpay_withdrawals_enabled"),
    getMetaSetting("kelpay_withdrawal_fee_enabled"),
    getMetaSetting("kelpay_min_deposit"),
    getMetaSetting("kelpay_max_deposit"),
    getMetaSetting("kelpay_min_withdrawal"),
    getMetaSetting("kelpay_max_withdrawal"),
    getMetaSetting("app_url"),
  ]);

  res.json({
    hasToken: !!apiToken,
    merchantCode: merchantCode ?? "",
    baseUrl: baseUrl || KELPAY_BASE_URL,
    enabled: enabled === "true" || enabled === "1" || enabled === "yes",
    depositsEnabled: depositsEnabled === "true" || depositsEnabled === "1" || depositsEnabled === "yes",
    withdrawalsEnabled: withdrawalsEnabled === "true" || withdrawalsEnabled === "1" || withdrawalsEnabled === "yes",
    withdrawalFeeEnabled: withdrawalFeeEnabled === null ? true : (withdrawalFeeEnabled === "true" || withdrawalFeeEnabled === "1" || withdrawalFeeEnabled === "yes"),
    minDeposit: minDep ?? "1",
    maxDeposit: maxDep ?? "10000",
    minWithdrawal: minWith ?? "1",
    maxWithdrawal: maxWith ?? "10000",
    appUrl: appUrl ?? "",
    callbackUrl: await callbackUrl(),
  });
});

// â”€â”€ PUT /admin/kelpay/settings â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.put("/admin/kelpay/settings", requireAdmin, async (req, res): Promise<void> => {
  const {
    merchantCode,
    apiToken,
    baseUrl,
    enabled,
    depositsEnabled,
    withdrawalsEnabled,
    withdrawalFeeEnabled,
    minDeposit,
    maxDeposit,
    minWithdrawal,
    maxWithdrawal,
  } = req.body;

  const updates: Promise<void>[] = [];

  if (typeof merchantCode === "string" && merchantCode.trim()) {
    updates.push(setMetaSetting("kelpay_merchant_code", merchantCode.trim()));
  }
  if (typeof apiToken === "string" && apiToken.trim()) {
    updates.push(setMetaSetting("kelpay_api_token", apiToken.trim()));
  }
  if (typeof baseUrl === "string" && baseUrl.trim()) {
    updates.push(setMetaSetting("kelpay_base_url", baseUrl.trim().replace(/\/$/, "")));
  }
  if (typeof enabled === "boolean") updates.push(setMetaSetting("kelpay_enabled", String(enabled)));
  if (typeof depositsEnabled === "boolean") {
    updates.push(setMetaSetting("kelpay_deposits_enabled", String(depositsEnabled)));
  }
  if (typeof withdrawalsEnabled === "boolean") {
    updates.push(setMetaSetting("kelpay_withdrawals_enabled", String(withdrawalsEnabled)));
  }
  if (typeof withdrawalFeeEnabled === "boolean") {
    updates.push(setMetaSetting("kelpay_withdrawal_fee_enabled", String(withdrawalFeeEnabled)));
  }
  if (minDeposit !== undefined) updates.push(setMetaSetting("kelpay_min_deposit", String(minDeposit)));
  if (maxDeposit !== undefined) updates.push(setMetaSetting("kelpay_max_deposit", String(maxDeposit)));
  if (minWithdrawal !== undefined) updates.push(setMetaSetting("kelpay_min_withdrawal", String(minWithdrawal)));
  if (maxWithdrawal !== undefined) updates.push(setMetaSetting("kelpay_max_withdrawal", String(maxWithdrawal)));

  await Promise.all(updates);
  res.json({ ok: true });
});

// â”€â”€ POST /admin/kelpay/test â€” fire a real test deposit â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.post("/admin/kelpay/test", requireAdmin, async (req, res): Promise<void> => {
  const { phone, amount, currency } = req.body;
  if (!phone) {
    res.status(400).json({ error: "phone is required" });
    return;
  }

  const config = await getKelpayConfig();
  if (!config) {
    res.status(503).json({ error: "Kelpay is not configured â€” add a merchant code and API token first" });
    return;
  }
  const normalizedPhone = normalizeDRCPhone(phone);
  if (!normalizedPhone) {
    res.status(400).json({ error: "Invalid DRC mobile number" });
    return;
  }


  const reference = `GWTEST${crypto.randomUUID().slice(0, 12)}`;
  const testAmount = parseFloat(amount ?? "1");
  const testCurrency = currency ?? "USD";
  try {
    const result = await initiateDeposit(config, {
      reference,
      phoneNumber: normalizedPhone,
      amount: testAmount,
      currency: testCurrency,
      description: "GoWin Test Payment",
      callbackUrl: await callbackUrl(),
    });
    res.json({
      reference,
      phone,
      amount: testAmount,
      currency: testCurrency,
      httpStatus: result.status,
      ok: result.ok,
      kelpayStatus: result.data?.description ?? null,
      response: result.data,
    });
  } catch (err: any) {
    res.status(502).json({ error: "Payment provider unavailable" });
  }
});

// â”€â”€ POST /admin/kelpay/test-payout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.post("/admin/kelpay/test-payout", requireAdmin, async (req, res): Promise<void> => {
  const { phone, amount, currency } = req.body;
  if (!phone) {
    res.status(400).json({ error: "phone is required" });
    return;
  }
  const normalizedPhone = normalizeDRCPhone(phone);
  if (!normalizedPhone) {
    res.status(400).json({ error: "Invalid DRC mobile number" });
    return;
  }

  const config = await getKelpayConfig();
  if (!config) {
    res.status(503).json({ error: "Kelpay is not configured — add a merchant code and API token first" });
    return;
  }

  const reference = `GWTEST${crypto.randomUUID().slice(0, 12)}`;
  const testAmount = parseFloat(amount ?? "1");
  const testCurrency = currency ?? "USD";
  try {
    const result = await initiatePayout(config, {
      reference,
      phoneNumber: normalizedPhone,
      amount: testAmount,
      currency: testCurrency,
      description: "GoWin Test Payout",
      callbackUrl: await callbackUrl(),
    });
    res.json({
      reference,
      phone,
      amount: testAmount,
      currency: testCurrency,
      httpStatus: result.status,
      ok: result.ok,
      kelpayStatus: result.data?.description ?? null,
      response: result.data,
    });
  } catch (err: any) {
    res.status(502).json({ error: "Payment provider unavailable" });
  }
});

// â”€â”€ GET /admin/kelpay/check/:transactionId â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get("/admin/kelpay/check/:transactionId", requireAdmin, async (req, res): Promise<void> => {
  const config = await getKelpayConfig();
  if (!config) {
    res.status(503).json({ error: "Kelpay is not configured" });
    return;
  }
  try {
    const result = await checkTransaction(config, req.params.transactionId as string);
    res.json({ httpStatus: result.status, ok: result.ok, response: result.data });
  } catch (err: any) {
    res.status(502).json({ error: "Payment provider unavailable" });
  }
});

// â”€â”€ GET /admin/kelpay/balance â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
router.get("/admin/kelpay/balance", requireAdmin, async (req, res): Promise<void> => {
  const config = await getKelpayConfig();
  if (!config) {
    res.status(503).json({ error: "Kelpay is not configured" });
    return;
  }
  const currency = (req.query.currency as string) || "USD";
  try {
    const result = await getBalance(config, currency);
    res.json({ httpStatus: result.status, ok: result.ok, response: result.data });
  } catch (err: any) {
    res.status(502).json({ error: "Payment provider unavailable" });
  }
});

// ── GET /admin/kelpay/reconciliation — stuck payments & recent webhook logs ─
router.get("/admin/kelpay/reconciliation", requireAdmin, async (_req, res): Promise<void> => {
  const stuckDeposits = await db
    .select()
    .from(kelpayDepositsTable)
    .where(
      and(
        eq(kelpayDepositsTable.walletCredited, false),
        sql`${kelpayDepositsTable.status} IN ('PENDING', 'ACCEPTED')`,
        lt(kelpayDepositsTable.createdAt, sql`now() - interval '10 minutes'`),
      ),
    )
    .orderBy(desc(kelpayDepositsTable.createdAt))
    .limit(100);

  const stuckWithdrawals = await db
    .select()
    .from(withdrawalsTable)
    .where(
      and(
        sql`${withdrawalsTable.status} IN ('pending', 'approved', 'clerk_review', 'processing')`,
        lt(withdrawalsTable.createdAt, sql`now() - interval '10 minutes'`),
      ),
    )
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(100);

  const recentWebhooks = await db
    .select()
    .from(webhookLogsTable)
    .orderBy(desc(webhookLogsTable.createdAt))
    .limit(50);

  const failedDeposits = await db
    .select()
    .from(kelpayDepositsTable)
    .where(eq(kelpayDepositsTable.status, "FAILED"))
    .orderBy(desc(kelpayDepositsTable.createdAt))
    .limit(50);

  res.json({
    stuckDeposits: stuckDeposits.map((d) => ({ ...d, amount: parseFloat(d.amount) })),
    stuckWithdrawals: stuckWithdrawals.map((w) => ({ ...w, amount: parseFloat(w.amount) })),
    recentWebhooks,
    failedDeposits: failedDeposits.map((d) => ({ ...d, amount: parseFloat(d.amount) })),
  });
});

export default router;

