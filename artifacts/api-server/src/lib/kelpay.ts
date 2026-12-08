import crypto from "crypto";
import { getMetaSetting, setMetaSetting } from "./metaDb";
import { logger } from "./logger";

// KECcel Payment Gateway (Kelpay) — https://pay.keccel.com/kelpay/v1
export const KELPAY_BASE_URL = "https://pay.keccel.com/kelpay/v1";

// Kelpay detects the mobile-money operator from the phone number, so no operator
// code is sent to the API. These are kept for display in the deposit form only.
export const KELPAY_OPERATORS = [
  { code: "ORANGE", name: "Orange Money" },
  { code: "MPESA", name: "M-Pesa" },
  { code: "AIRTEL", name: "Airtel Money" },
  { code: "AFRIMONEY", name: "AfriMoney" },
];

export interface KelpayConfig {
  merchantCode: string;
  apiToken: string;
  baseUrl: string;
  enabled: boolean;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  withdrawalFeeEnabled: boolean;
  minDeposit: number;
  maxDeposit: number;
  minWithdrawal: number;
  maxWithdrawal: number;
}

/** Explicit opt-in only — anything other than true/1/yes keeps the feature off. */
function isEnabled(value: string | null): boolean {
  return value === "true" || value === "1" || value === "yes";
}

function positiveAmount(value: string | null, fallback: number): number {
  const parsed = parseFloat(value ?? String(fallback));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function getKelpayConfig(): Promise<KelpayConfig | null> {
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
  ]);

  if (!merchantCode?.trim() || !apiToken?.trim()) return null;

  const minDeposit = positiveAmount(minDep, 1);
  const maxDeposit = positiveAmount(maxDep, 10000);
  const minWithdrawal = positiveAmount(minWith, 1);
  const maxWithdrawal = positiveAmount(maxWith, 10000);
  if (minDeposit > maxDeposit || minWithdrawal > maxWithdrawal) return null;

  return {
    merchantCode: merchantCode.trim(),
    apiToken: apiToken.trim(),
    baseUrl: (baseUrl || KELPAY_BASE_URL).replace(/\/$/, ""),
    enabled: isEnabled(enabled),
    depositsEnabled: isEnabled(depositsEnabled),
    withdrawalsEnabled: isEnabled(withdrawalsEnabled),
    // Default ON when unset (feature requested), admin can disable in settings.
    withdrawalFeeEnabled: withdrawalFeeEnabled === null ? true : isEnabled(withdrawalFeeEnabled),
    minDeposit,
    maxDeposit,
    minWithdrawal,
    maxWithdrawal,
  };
}

/**
 * Shared secret appended to every callback URL (?token=...). Generated lazily on
 * first use and persisted in the meta settings DB so it survives restarts.
 */
export async function getCallbackSecret(): Promise<string> {
  let secret = await getMetaSetting("kelpay_callback_secret");
  if (!secret) {
    secret = crypto.randomBytes(24).toString("hex");
    await setMetaSetting("kelpay_callback_secret", secret);
    logger.info("Generated Kelpay callback secret");
  }
  return secret;
}

/** Callback URL used by both deposits and payouts, with the shared secret token. */
export async function callbackUrl(): Promise<string> {
  const appUrl = (await getMetaSetting("app_url"))?.replace(/\/$/, "") || "http://localhost:8080";
  const token = await getCallbackSecret();
  return `${appUrl}/api/kelpay/callback?token=${encodeURIComponent(token)}`;
}

async function kelpayRequest(
  config: KelpayConfig,
  method: "GET" | "POST",
  path: string,
  body?: object
): Promise<{ ok: boolean; status: number; data: any }> {
  const url = `${config.baseUrl}${path}`;
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${config.apiToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    return { ok: res.ok, status: res.status, data };
  } catch (err: any) {
    logger.error({ err, url, method }, "Kelpay API request failed");
    throw new Error("Kelpay API unreachable");
  }
}

export interface KelpayDepositParams {
  reference: string;
  phoneNumber: string;
  amount: number;
  currency: string;
  description: string;
  callbackUrl: string;
}

/** POST /payment.asp — request a mobile-money payment from the customer. */
export function initiateDeposit(
  config: KelpayConfig,
  params: KelpayDepositParams
): Promise<{ ok: boolean; status: number; data: any }> {
  return kelpayRequest(config, "POST", "/payment.asp", {
    merchantcode: config.merchantCode,
    mobilenumber: params.phoneNumber,
    reference: params.reference,
    amount: params.amount.toFixed(2),
    currency: params.currency,
    description: params.description.slice(0, 120),
    callbackurl: params.callbackUrl,
  });
}

export interface KelpayPayoutParams {
  reference: string;
  phoneNumber: string;
  amount: number;
  currency: string;
  description: string;
  callbackUrl?: string;
}

/** POST /payout.asp — disburse funds to a mobile-money account. */
export function initiatePayout(
  config: KelpayConfig,
  params: KelpayPayoutParams
): Promise<{ ok: boolean; status: number; data: any }> {
  return kelpayRequest(config, "POST", "/payout.asp", {
    merchantcode: config.merchantCode,
    reference: params.reference,
    accounttype: "mobile",
    account: params.phoneNumber,
    amount: params.amount.toFixed(2),
    currency: params.currency,
    description: params.description.slice(0, 120),
    ...(params.callbackUrl ? { callbackurl: params.callbackUrl } : {}),
  });
}

/** POST /checktransaction.asp — status update for a deposit or payout (max 3 calls). */
export function checkTransaction(
  config: KelpayConfig,
  transactionId: string
): Promise<{ ok: boolean; status: number; data: any }> {
  return kelpayRequest(config, "POST", "/checktransaction.asp", {
    merchantcode: config.merchantCode,
    transactionid: transactionId,
  });
}

/** GET /getbalance.asp — merchant escrow balance for a currency. */
export function getBalance(
  config: KelpayConfig,
  currency: string
): Promise<{ ok: boolean; status: number; data: any }> {
  const query = new URLSearchParams({
    merchantcode: config.merchantCode,
    currency,
  });
  return kelpayRequest(config, "GET", `/getbalance.asp?${query.toString()}`);
}

/** Kelpay uses code 0 / "SUCCESS" for successful results. */
export function kelpaySucceeded(data: any): boolean {
  if (!data) return false;
  const code = data.code ?? data.Code;
  if (code === 0 || code === "0") return true;
  const status = String(data.transactionstatus ?? data.status ?? "").toUpperCase();
  return status === "SUCCESS" || status === "COMPLETED" || status === "ACCEPTED";
}

/** Normalise a Callback or CheckTransaction payload to our internal status. */
export function kelpayStatus(data: any): "COMPLETED" | "FAILED" | "PENDING" {
  if (kelpaySucceeded(data)) return "COMPLETED";
  const status = String(data.transactionstatus ?? data.status ?? "").toUpperCase();
  if (status === "FAILED" || status === "REJECTED" || String(data.code) === "1") return "FAILED";
  return "PENDING";
}
