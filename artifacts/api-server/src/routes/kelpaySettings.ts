import { Router } from "express";
import crypto from "crypto";
import { requireAdmin } from "../middlewares/auth";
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

// ── GET /admin/kelpay/settings ──────────────────────────────────────────────
router.get("/admin/kelpay/settings", requireAdmin, async (_req, res): Promise<void> => {
  const [
    merchantCode,
    apiToken,
    baseUrl,
    enabled,
    depositsEnabled,
    withdrawalsEnabled,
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
    minDeposit: minDep ?? "1",
    maxDeposit: maxDep ?? "10000",
    minWithdrawal: minWith ?? "1",
    maxWithdrawal: maxWith ?? "10000",
    appUrl: appUrl ?? "",
    callbackUrl: await callbackUrl(),
  });
});

// ── PUT /admin/kelpay/settings ──────────────────────────────────────────────
router.put("/admin/kelpay/settings", requireAdmin, async (req, res): Promise<void> => {
  const {
    merchantCode,
    apiToken,
    baseUrl,
    enabled,
    depositsEnabled,
    withdrawalsEnabled,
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
  if (minDeposit !== undefined) updates.push(setMetaSetting("kelpay_min_deposit", String(minDeposit)));
  if (maxDeposit !== undefined) updates.push(setMetaSetting("kelpay_max_deposit", String(maxDeposit)));
  if (minWithdrawal !== undefined) updates.push(setMetaSetting("kelpay_min_withdrawal", String(minWithdrawal)));
  if (maxWithdrawal !== undefined) updates.push(setMetaSetting("kelpay_max_withdrawal", String(maxWithdrawal)));

  await Promise.all(updates);
  res.json({ ok: true });
});

// ── POST /admin/kelpay/test — fire a real test deposit ─────────────────────
router.post("/admin/kelpay/test", requireAdmin, async (req, res): Promise<void> => {
  const { phone, amount, currency } = req.body;
  if (!phone) {
    res.status(400).json({ error: "phone is required" });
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
    const result = await initiateDeposit(config, {
      reference,
      phoneNumber: phone,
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

// ── POST /admin/kelpay/test-payout ─────────────────────────────────────────
router.post("/admin/kelpay/test-payout", requireAdmin, async (req, res): Promise<void> => {
  const { phone, amount, currency } = req.body;
  if (!phone) {
    res.status(400).json({ error: "phone is required" });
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
      phoneNumber: phone,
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

// ── GET /admin/kelpay/check/:transactionId ────────────────────────────────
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

// ── GET /admin/kelpay/balance ──────────────────────────────────────────────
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

export default router;
