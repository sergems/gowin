import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useGetMyWallet, useGetMyTransactions } from "@workspace/api-client-react";
import { useLocation, useSearch, Link } from "wouter";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Wallet as WalletIcon, ArrowDownRight, ArrowUpRight, History as HistoryIcon,
  Minus, Ticket, Clock, CheckCircle2, XCircle, Banknote, Phone, AlertTriangle,
  Smartphone, Loader2, ChevronDown, CheckCircle,
} from "lucide-react";
import { format } from "date-fns";
import { isValidDRCMobileNumber, normalizeDRCPhone } from "@/lib/phone";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { StatusBadge } from "@/components/StatusBadge";
import { friendlyError } from "@/lib/friendlyError";

async function postWalletAction(path: string, token: string | null, body: object) {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// Preset amounts are always defined in USD; the CDF side shows the same values
// converted at the live rate and rounded to the nearest 100 CDF.
const USD_QUICK_AMOUNTS = [2, 5, 10, 50, 100];
const quickAmounts = (currency: string, rate: number) =>
  currency === "CDF"
    ? USD_QUICK_AMOUNTS.map((usd) => Math.round((usd * rate) / 100) * 100)
    : USD_QUICK_AMOUNTS;

const DRC_OPERATOR_NAMES: Record<string, string> = {
  VODACOM_MPESA_COD: "M-Pesa (Vodacom)",
  AIRTEL_COD: "Airtel Money",
  ORANGE_COD: "Orange Money",
};

function operatorLabel(code: string | null) {
  if (!code) return null;
  return DRC_OPERATOR_NAMES[code] ?? code.replace(/_/g, " ");
}

interface Withdrawal {
  id: number;
  amount: number;
  feeAmount?: number | string | null;
  netAmount?: number | string | null;
  currency: string;
  bankDetails: string;
  phoneNumber: string | null;
  status: string;
  adminNote: string | null;
  kelpayStatus: string | null;
  createdAt: string;
}

interface KelpayConfig {
  enabled: boolean;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  withdrawalFeeEnabled?: boolean;
  withdrawalFeePercent?: number;
  minDeposit: number;
  maxDeposit: number;
  minWithdrawal: number;
  maxWithdrawal: number;
  operators: { code: string; name: string; currencies: string[] }[];
}

interface UserProfile {
  phoneNumber: string | null;
  mobileOperator: string | null;
  secondaryPhoneNumber: string | null;
  secondaryMobileOperator: string | null;
}

// ── Account Selector Component ────────────────────────────────────────────
function AccountSelector({
  profile,
  selected,
  onChange,
}: {
  profile: UserProfile;
  selected: "primary" | "secondary";
  onChange: (v: "primary" | "secondary") => void;
}) {
  const { t } = useSiteSettings();
  // Kelpay derives the operator from the number, so a phone number is enough.
  const hasPrimary = !!profile.phoneNumber;
  const hasSecondary = !!profile.secondaryPhoneNumber;

  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground uppercase tracking-wider">{t("wallet.payment_account")}</Label>
      <div className="grid gap-2">
        {hasPrimary && (
          <button
            type="button"
            data-premium-account
            aria-pressed={selected === "primary"}
            onClick={() => onChange("primary")}
            className={`flex items-center gap-3 p-3 border text-left ${
              selected === "primary"
                ? "border-primary/70 bg-primary/[0.07]"
                : "border-border bg-accent/20 hover:border-primary/40"
            }`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              selected === "primary" ? "bg-primary/20 text-primary" : "bg-accent text-muted-foreground"
            }`}>
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">{t("wallet.primary")}</p>
              <p className="font-mono text-sm font-semibold truncate">{profile.phoneNumber}</p>
              {profile.mobileOperator && <p className="text-xs text-muted-foreground">{operatorLabel(profile.mobileOperator)}</p>}
            </div>
            {selected === "primary" && <CheckCircle className="w-4 h-4 text-primary shrink-0" />}
          </button>
        )}
        {hasSecondary && (
          <button
            type="button"
            data-premium-account
            aria-pressed={selected === "secondary"}
            onClick={() => onChange("secondary")}
            className={`flex items-center gap-3 p-3 border text-left ${
              selected === "secondary"
                ? "border-sky-400/70 bg-sky-400/[0.07]"
                : "border-border bg-accent/20 hover:border-sky-400/40"
            }`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              selected === "secondary" ? "bg-sky-400/20 text-sky-400" : "bg-accent text-muted-foreground"
            }`}>
              <Phone className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">{t("wallet.secondary")}</p>
              <p className="font-mono text-sm font-semibold truncate">{profile.secondaryPhoneNumber}</p>
              {profile.secondaryMobileOperator && <p className="text-xs text-muted-foreground">{operatorLabel(profile.secondaryMobileOperator)}</p>}
            </div>
            {selected === "secondary" && <CheckCircle className="w-4 h-4 text-sky-400 shrink-0" />}
          </button>
        )}
        {!hasPrimary && (
          <div className="flex items-start gap-3 p-3 rounded-lg border border-amber-500/40 bg-amber-500/5">
            <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-500">{t("wallet.no_payment_account")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("wallet.no_payment_account_desc")}{" "}
                <Link href="/profile" className="text-primary underline">{t("nav.profile")}</Link>
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Wallet() {
  const { token, user } = useAuth();
  const { toast } = useToast();
  const { formatCurrency, formatMoney, parseAmount, t } = useSiteSettings();
  const { data: wallet, isLoading: isWalletLoading } = useGetMyWallet() as any;
  const [txCurrency, setTxCurrency] = useState<"USD" | "CDF">("USD");
  const { data: transactionsData, isLoading: isTransactionsLoading } = useQuery({
    queryKey: ["/api/wallet/transactions", txCurrency],
    queryFn: async () => {
      const res = await fetch(`/api/wallet/transactions?currency=${txCurrency}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load transactions");
      return res.json();
    },
    enabled: !!token,
  }) as any;
  const wallets: any[] = Array.isArray((wallet as any)?.wallets) ? (wallet as any).wallets : (wallet ? [wallet] : []);
  const usdWallet = wallets.find((w) => w.currency === "USD") ?? wallet;
  const cdfWallet = wallets.find((w) => w.currency === "CDF");
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  const searchStr = useSearch();

  const isRestrictedRole = ["agent", "branch_admin", "payout", "payment_clerk"].includes(user?.role ?? "");

  const [activeTab, setActiveTab] = useState<"mobile" | "voucher" | "withdraw">(() => {
    const tab = new URLSearchParams(searchStr).get("tab");
    return tab === "voucher" || tab === "withdraw" ? tab : "mobile";
  });
  // "Try again" on the deposit status page returns here with ?tab=mobile.
  useEffect(() => {
    const tab = new URLSearchParams(searchStr).get("tab");
    if (tab === "mobile") setActiveTab("mobile");
  }, [searchStr]);
  const [voucherCode, setVoucherCode] = useState("");
  const [isRedeeming, setIsRedeeming] = useState(false);

  // Withdrawal state
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawCurrency, setWithdrawCurrency] = useState("USD");
  const [withdrawAccountType, setWithdrawAccountType] = useState<"primary" | "secondary">("primary");

  // Mobile Money deposit state
  const [depositAmount, setDepositAmount] = useState("");
  const [depositCurrency, setDepositCurrency] = useState("USD");
  const [depositPhone, setDepositPhone] = useState("");

  const transactions = transactionsData?.transactions || [];

  // Load user profile for phone/operator data
  const { data: profile } = useQuery<UserProfile>({
    queryKey: ["/api/profile"],
    queryFn: async () => {
      const res = await fetch("/api/profile", {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      return res.json();
    },
    staleTime: 30_000,
  });

  // Prepopulate deposit number from profile (local 9 digits; +243 shown separately).
  useEffect(() => {
    if (depositPhone) return;
    const raw = profile?.phoneNumber;
    const normalized = normalizeDRCPhone(raw);
    if (normalized) setDepositPhone(normalized.slice(3));
  }, [profile?.phoneNumber, depositPhone]);

  const { data: withdrawals = [], isLoading: isWithdrawalsLoading } = useQuery<Withdrawal[]>({
    queryKey: ["/api/wallet/withdrawals"],
    queryFn: async () => {
      const res = await fetch("/api/wallet/withdrawals", {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
  });

  const { data: kpConfig } = useQuery<KelpayConfig>({
    queryKey: ["/api/kelpay/config"],
    queryFn: async () => {
      const res = await fetch("/api/kelpay/config");
      return res.json();
    },
    staleTime: 60_000,
  });

  const { data: exchangeRate } = useQuery<{ rate: number; isFallback: boolean }>({
    queryKey: ["/api/kelpay/exchange-rate"],
    queryFn: async () => {
      const res = await fetch("/api/kelpay/exchange-rate");
      return res.json();
    },
    staleTime: 60 * 60 * 1000,
    enabled: !!kpConfig?.enabled,
  });

  const usdToCdf = exchangeRate?.rate ?? 2800;
  const depositMax = depositCurrency === "CDF"
    ? Math.round((kpConfig?.maxDeposit ?? 10000) * usdToCdf)
    : (kpConfig?.maxDeposit ?? 10000);
  const depositMin = depositCurrency === "CDF"
    ? Math.round((kpConfig?.minDeposit ?? 1) * usdToCdf)
    : (kpConfig?.minDeposit ?? 1);

  // Kelpay derives the operator from the phone number, so only the number matters.

  const depositMutation = useMutation({
    mutationFn: async () => {
      const normalized = normalizeDRCPhone(`+243${depositPhone}`);
      const res = await fetch("/api/kelpay/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: parseFloat(depositAmount),
          currency: depositCurrency,
          phoneNumber: normalized ?? `+243${depositPhone.replace(/\D/g, "")}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Deposit initiation failed");
      return data as { depositId: string };
    },
    onSuccess: (data) => {
      navigate(`/wallet/deposit/${data.depositId}`);
    },
    onError: (e: any) => toast({ title: t("wallet.deposit_failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/wallet/withdrawal-request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: parseFloat(withdrawAmount),
          currency: withdrawCurrency,
          accountType: withdrawAccountType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Withdrawal request failed");
      return data;
    },
    onSuccess: () => {
      toast({ title: t("wallet.withdrawal_requested"), description: t("wallet.submitted_for_review"), variant: "success" });
      setWithdrawAmount("");
      queryClient.invalidateQueries({ queryKey: ["/api/wallet"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wallet/withdrawals"] });
    },
    onError: (e: any) => toast({ title: t("wallet.request_failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const handleRedeemVoucher = async () => {
    if (!voucherCode.trim()) return;
    setIsRedeeming(true);
    try {
      const res = await fetch("/api/wallet/redeem-voucher", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ code: voucherCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Redemption failed");
      toast({ title: t("wallet.voucher_redeemed"), description: `${formatCurrency(data.amount)} ${t("wallet.added_to_wallet")}.` });
      setVoucherCode("");
      queryClient.invalidateQueries({ queryKey: ["/api/wallet"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wallet/transactions"] });
    } catch (e: any) {
      toast({ title: t("wallet.redemption_failed"), description: friendlyError(e), variant: "destructive" });
    } finally {
      setIsRedeeming(false);
    }
  };

  // Which account is selected for withdrawal
  const selectedWithdrawAccount = withdrawAccountType === "secondary"
    ? { phone: profile?.secondaryPhoneNumber, operator: profile?.secondaryMobileOperator }
    : { phone: profile?.phoneNumber, operator: profile?.mobileOperator };

  // Kelpay needs a valid DRC mobile-money number; it detects the operator from it.
  const depositPhoneNormalized = normalizeDRCPhone(`+243${depositPhone}`);
  const depositAccountReady = !!depositPhoneNormalized;
  const withdrawAccountReady = isValidDRCMobileNumber(selectedWithdrawAccount.phone);

  const depositAmountNum = parseFloat(depositAmount);
  const depositError = !depositAmount
    ? ""
    : !Number.isFinite(depositAmountNum) || depositAmountNum <= 0
      ? t("wallet.invalid_amount")
      : depositAmountNum < depositMin
        ? t("wallet.min_amount").replace("{min}", depositMin.toLocaleString())
        : depositAmountNum > depositMax
          ? t("wallet.max_amount").replace("{max}", depositMax.toLocaleString())
          : "";

  const withdrawAmountNum = parseFloat(withdrawAmount);
  const selectedWithdrawWallet = withdrawCurrency === "CDF" ? cdfWallet : (usdWallet ?? wallet);
  const availableBalance = Number(selectedWithdrawWallet?.balance ?? 0);
  const withdrawFeeRate = kpConfig?.withdrawalFeeEnabled === false ? 0 : 0.025;
  const withdrawFeeAmount = Number.isFinite(withdrawAmountNum) && withdrawAmountNum > 0
    ? Math.round(withdrawAmountNum * withdrawFeeRate * 100) / 100
    : 0;
  const withdrawNetAmount = Number.isFinite(withdrawAmountNum) && withdrawAmountNum > 0
    ? Math.round((withdrawAmountNum - withdrawFeeAmount) * 100) / 100
    : 0;
  const withdrawError = !withdrawAmount
    ? ""
    : !Number.isFinite(withdrawAmountNum) || withdrawAmountNum <= 0
      ? t("wallet.invalid_amount")
      : withdrawAmountNum > availableBalance
        ? t("wallet.insufficient_balance")
        : withdrawNetAmount <= 0
          ? t("wallet.amount_too_small_after_fee")
          : "";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight mb-0.5">{t("wallet.title")}</h1>
        <p className="text-xs text-muted-foreground">
          {isRestrictedRole ? t("wallet.desc_restricted") : t("wallet.desc")}
        </p>
      </div>

      {/* Balance cards */}
      {isWalletLoading ? (
        <div className="h-20 bg-accent/50 rounded-xl animate-pulse" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {[usdWallet, cdfWallet].filter(Boolean).map((w: any) => (
            <Card key={w.currency} data-premium-card="balance" className={w.currency === "USD" ? "border-primary/30" : "border-amber-500/40"}>
              <CardContent className="p-5 sm:p-6">
                <div className="relative flex flex-col items-center text-center gap-2">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${w.currency === "USD" ? "bg-primary/15 border border-primary/30 text-primary" : "bg-amber-500/15 border border-amber-500/40 text-amber-400"}`}>
                    <WalletIcon className="w-5 h-5" />
                  </div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-[0.2em]">
                    {w.currency} {isRestrictedRole ? t("wallet.balance_allocated") : t("wallet.balance")}
                  </p>
                  <h2 className="balance-amount text-3xl sm:text-4xl font-bold text-foreground leading-none">
                    {formatMoney(w.balance ?? 0, w.currency)}
                  </h2>
                  {(w?.bonusBalance ?? 0) > 0 && (
                    <div className="flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs">
                      <span className="text-amber-400/80">{t("wallet.bonus_label")}</span>
                      <span className="font-semibold text-amber-400">{formatMoney(w?.bonusBalance ?? 0, w.currency)}</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Action Tabs — hidden for staff */}
      {!isRestrictedRole && (
        <Card data-premium-card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div
              className="grid grid-cols-3 gap-1.5 rounded-xl border border-border/70 bg-background/40 p-1.5"
              role="tablist"
              aria-label={t("wallet.actions")}
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "mobile"}
                aria-controls="wallet-tabpanel"
                id="wallet-tab-mobile"
                data-premium-tab
                onClick={() => setActiveTab("mobile")}
                className={`flex items-center justify-center gap-1.5 text-xs font-semibold ${
                  activeTab === "mobile"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" /> {t("wallet.tab_deposit")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "voucher"}
                aria-controls="wallet-tabpanel"
                id="wallet-tab-voucher"
                data-premium-tab
                onClick={() => setActiveTab("voucher")}
                className={`flex items-center justify-center gap-1.5 text-xs font-semibold ${
                  activeTab === "voucher"
                    ? "bg-amber-500 text-white"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                }`}
              >
                <Ticket className="w-3.5 h-3.5 shrink-0" /> {t("wallet.tab_voucher")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "withdraw"}
                aria-controls="wallet-tabpanel"
                id="wallet-tab-withdraw"
                data-premium-tab
                onClick={() => setActiveTab("withdraw")}
                className={`flex items-center justify-center gap-1.5 text-xs font-semibold ${
                  activeTab === "withdraw"
                    ? "bg-destructive text-destructive-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                }`}
              >
                <Minus className="w-3.5 h-3.5 shrink-0" /> {t("wallet.withdraw")}
              </button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4" id="wallet-tabpanel" role="tabpanel" aria-labelledby={`wallet-tab-${activeTab}`}>

            {/* ── Mobile Money Deposit ── */}
            {activeTab === "mobile" && (
              <div className="space-y-4">
                {(!kpConfig?.enabled || !kpConfig.depositsEnabled) ? (
                  <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <Smartphone className="w-10 h-10 text-muted-foreground/40" />
                    <p className="text-muted-foreground">{t("wallet.mm_not_available")}</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                      <Smartphone className="w-5 h-5 text-primary shrink-0" />
                      <p className="text-sm text-muted-foreground">{t("wallet.mm_desc")}</p>
                    </div>

                    {/* Currency selector */}
                    <div className="grid grid-cols-2 gap-2.5" role="group" aria-label={t("wallet.deposit_currency")}>
                      {["USD", "CDF"].map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          data-premium-chip
                          aria-pressed={depositCurrency === cur}
                          onClick={() => { setDepositCurrency(cur); setDepositAmount(""); }}
                          className={`text-sm font-semibold border ${
                            depositCurrency === cur
                              ? "border-primary/70 bg-primary/10 text-primary"
                              : "border-border bg-accent/20 text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          {cur === "CDF" ? "CDF" : "USD ($)"}
                        </button>
                      ))}
                    </div>

                    {/* Exchange rate for CDF */}
                    {depositCurrency === "CDF" && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-accent/40 border border-border text-xs text-muted-foreground">
                        <span>{t("wallet.mm_rate")} <strong className="text-foreground">1 USD = {usdToCdf.toLocaleString(undefined, { maximumFractionDigits: 0 })} CDF</strong></span>
                        {exchangeRate?.isFallback && <span className="text-amber-400">({t("wallet.mm_estimated")})</span>}
                        <span className="ml-auto">{t("wallet.mm_max")} <strong className="text-foreground">{depositMax.toLocaleString()} CDF</strong></span>
                      </div>
                    )}

                    {/* Quick amounts — USD presets converted to CDF at the live rate */}
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" role="group" aria-label={t("wallet.quick_deposit_amounts")}>
                      {quickAmounts(depositCurrency, usdToCdf).map((amt, i) => {
                        const selected = depositAmount === String(amt);
                        return (
                          <button
                            key={amt}
                            type="button"
                            data-premium-chip
                            data-selected={selected}
                            aria-pressed={selected}
                            onClick={() => setDepositAmount(String(amt))}
                            className={`flex flex-col items-center justify-center leading-tight tabular-nums border ${
                              selected
                                ? "border-primary/70 bg-primary/[0.12] text-primary"
                                : "border-border bg-accent/20 text-foreground hover:border-primary/40"
                            }`}
                          >
                            <span className="text-xs sm:text-sm font-semibold">
                              {depositCurrency === "CDF" ? amt.toLocaleString() : `$${amt}`}
                            </span>
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {depositCurrency === "CDF" ? `≈ $${USD_QUICK_AMOUNTS[i]}` : "USD"}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">{t("wallet.mm_amount")} ({depositCurrency})</Label>
                      <Input
                        type="number" min={depositMin}
                        placeholder={`Min ${depositMin.toLocaleString()} — Max ${depositMax.toLocaleString()}`}
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        className="text-lg font-semibold"
                      />
                      {depositError && <p className="text-xs text-destructive" role="alert">{depositError}</p>}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">{t("wallet.mm_phone")}</Label>
                      <div className="flex">
                        <span className="inline-flex items-center px-3 rounded-l-md border border-r-0 border-input bg-accent/40 text-sm font-mono text-muted-foreground">+243</span>
                        <Input
                          type="tel"
                          inputMode="numeric"
                          placeholder="812345678"
                          value={depositPhone}
                          onChange={(e) => {
                            let v = e.target.value.replace(/\D/g, "");
                            if (v.startsWith("0")) v = v.slice(1);
                            if (v.length > 9) v = v.slice(0, 9);
                            setDepositPhone(v);
                          }}
                          className="rounded-l-none font-mono"
                          maxLength={10}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">{t("wallet.mm_phone_hint")}</p>
                    </div>

                    <Button
                      data-premium-btn
                      className="w-full text-base"
                      disabled={!!depositError || !depositAmount || !depositAccountReady || depositMutation.isPending}
                      onClick={() => {
                        const n = depositPhoneNormalized ? `+${depositPhoneNormalized}` : `+243${depositPhone}`;
                        if (window.confirm(`${t("wallet.mm_deposit_btn")}: ${depositAmount} ${depositCurrency} to ${n}?`)) depositMutation.mutate();
                      }}
                    >
                      {depositMutation.isPending ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {t("wallet.mm_initiating")}</>
                      ) : (
                        <><Smartphone className="w-4 h-4 mr-2" /> {t("wallet.mm_deposit_btn")}</>
                      )}
                    </Button>

                    {depositAccountReady && (
                      <p className="text-xs text-muted-foreground text-center">
                        {t("wallet.push_sent_to")}{" "}
                        <strong className="text-foreground font-mono break-all">+{depositPhoneNormalized}</strong>
                      </p>
                    )}
                    {!!depositPhone && !depositAccountReady && (
                      <p className="text-xs text-destructive text-center">{t("wallet.invalid_drc_number")}</p>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── Voucher ── */}
            {activeTab === "voucher" && (
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-16 h-16 rounded-full bg-amber-500/15 flex items-center justify-center">
                  <Ticket className="w-8 h-8 text-amber-500" />
                </div>
                <div className="text-center">
                  <p className="font-semibold mb-1">{t("wallet.redeem_title")}</p>
                  <p className="text-sm text-muted-foreground">{t("wallet.redeem_desc")}</p>
                </div>
                <div className="flex gap-3 w-full max-w-sm">
                  <Input
                    placeholder={t("wallet.voucher_placeholder")}
                    value={voucherCode}
                    onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === "Enter" && handleRedeemVoucher()}
                    className="font-mono tracking-widest text-center uppercase"
                    maxLength={20}
                  />
                  <Button
                    variant="amber"
                    data-premium-btn
                    onClick={handleRedeemVoucher}
                    disabled={isRedeeming || !voucherCode.trim()}
                    className="px-6"
                  >
                    {isRedeeming ? t("wallet.redeeming") : t("wallet.redeem")}
                  </Button>
                </div>
              </div>
            )}

            {/* ── Withdraw ── */}
            {activeTab === "withdraw" && (
              <div className="space-y-4">
                {/* Currency selector */}
                <div className="grid grid-cols-2 gap-2.5" role="group" aria-label={t("wallet.withdrawal_currency")}>
                  {["USD", "CDF"].map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      data-premium-chip
                      aria-pressed={withdrawCurrency === cur}
                      onClick={() => { setWithdrawCurrency(cur); setWithdrawAmount(""); }}
                      className={`text-sm font-semibold border ${
                        withdrawCurrency === cur
                          ? "border-destructive/70 bg-destructive/10 text-destructive"
                          : "border-border bg-accent/20 text-muted-foreground hover:border-destructive/40"
                      }`}
                    >
                      {cur === "CDF" ? "CDF" : "USD ($)"}
                    </button>
                  ))}
                </div>

                {/* Account selector for withdrawal */}
                <AccountSelector
                  profile={profile ?? { phoneNumber: null, mobileOperator: null, secondaryPhoneNumber: null, secondaryMobileOperator: null }}
                  selected={withdrawAccountType}
                  onChange={(v) => setWithdrawAccountType(v)}
                />

                {/* Quick amounts — same USD presets, converted for CDF */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" role="group" aria-label={t("wallet.quick_withdrawal_amounts")}>
                  {quickAmounts(withdrawCurrency, usdToCdf).map((amt, i) => {
                    const selected = withdrawAmount === String(amt);
                    return (
                      <button
                        key={amt}
                        type="button"
                        data-premium-chip
                        data-selected={selected}
                        aria-pressed={selected}
                        onClick={() => setWithdrawAmount(String(amt))}
                        className={`flex flex-col items-center justify-center leading-tight tabular-nums border ${
                          selected
                            ? "border-destructive/70 bg-destructive/[0.12] text-destructive"
                            : "border-border bg-accent/20 text-foreground hover:border-destructive/40"
                        }`}
                      >
                        <span className="text-xs sm:text-sm font-semibold">
                          {withdrawCurrency === "CDF" ? amt.toLocaleString() : `$${amt}`}
                        </span>
                        <span className="text-[10px] font-normal text-muted-foreground">
                          {withdrawCurrency === "CDF" ? `≈ $${USD_QUICK_AMOUNTS[i]}` : "USD"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <Input
                  type="number" min="1"
                  placeholder={t("wallet.withdrawal_amount")}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="text-lg font-semibold"
                />
                {Number.isFinite(withdrawAmountNum) && withdrawAmountNum > 0 && withdrawFeeRate > 0 && (
                  <div className="rounded-md border border-border bg-accent/30 p-3 space-y-1.5 text-sm">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>{t("wallet.admin_fee")}</span>
                      <span className="font-medium text-foreground">
                        {withdrawCurrency === "CDF" ? `${withdrawFeeAmount.toLocaleString()} CDF` : `$${withdrawFeeAmount.toFixed(2)}`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">{t("wallet.you_will_receive")}</span>
                      <span className="font-semibold text-primary">
                        {withdrawCurrency === "CDF" ? `${withdrawNetAmount.toLocaleString()} CDF` : `$${withdrawNetAmount.toFixed(2)}`}
                      </span>
                    </div>
                  </div>
                )}
                {withdrawError && <p className="text-xs text-destructive" role="alert">{withdrawError}</p>}

                <Button
                  variant="destructive"
                  data-premium-btn
                  onClick={() => withdrawMutation.mutate()}
                  disabled={withdrawMutation.isPending || !!withdrawError || !withdrawAmount || !withdrawAccountReady}
                  className="w-full text-base shadow-[0_10px_24px_-14px_rgba(239,68,68,0.9)]"
                >
                  {withdrawMutation.isPending
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {t("wallet.mm_submitting")}</>
                    : t("wallet.request_withdrawal")}
                </Button>

                {withdrawAccountReady && (
                  <p className="text-xs text-muted-foreground">
                    {t("wallet.payout_to")}{" "}
                    <strong className="text-foreground font-mono break-all">{selectedWithdrawAccount.phone}</strong>{" "}
                    {t("wallet.via")} <strong className="text-foreground">{operatorLabel(selectedWithdrawAccount.operator ?? null)}</strong>
                  </p>
                )}
                {!!selectedWithdrawAccount.phone && !withdrawAccountReady && (
                  <p className="text-xs text-destructive">{t("wallet.invalid_drc_number")}</p>
                )}
                <p className="text-xs text-muted-foreground">{t("wallet.withdrawal_desc")}</p>
              </div>
            )}

          </CardContent>
        </Card>
      )}

      {/* Withdrawal History */}
      {!isRestrictedRole && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Banknote className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-bold tracking-tight">{t("wallet.my_withdrawals")}</h2>
          </div>
          {isWithdrawalsLoading ? (
            <div className="space-y-2">{[1, 2].map((i) => <div key={i} className="h-14 bg-accent/50 rounded-lg animate-pulse" />)}</div>
          ) : withdrawals.length === 0 ? (
            <div className="py-6 text-center border border-dashed border-border rounded-xl">
              <p className="text-sm text-muted-foreground">{t("wallet.no_withdrawals")}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {withdrawals.map((w) => (
                <div key={w.id} data-premium-row className="flex items-center justify-between p-3 border border-border bg-card">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                      <span className="font-bold text-sm">{formatMoney(w.amount, w.currency ?? "USD")}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent text-muted-foreground font-medium">{w.currency ?? "USD"}</span>
                      <StatusBadge status={w.status} />
                    </div>
                    {Number(w.feeAmount) > 0 && (
                      <p className="text-[10px] text-muted-foreground">
                        {t("wallet.admin_fee")}: {formatMoney(Number(w.feeAmount), w.currency ?? "USD")} · {t("wallet.you_will_receive")}: {formatMoney(Number(w.netAmount ?? w.amount), w.currency ?? "USD")}
                      </p>
                    )}
                    <p className="text-[10px] text-muted-foreground break-all truncate max-w-full" title={w.phoneNumber ?? w.bankDetails ?? ""}>{w.phoneNumber ?? w.bankDetails}</p>
                    <p className="text-[10px] text-muted-foreground">{format(new Date(w.createdAt), "PP p")}</p>
                    {w.kelpayStatus && (
                      <p className="text-[10px] text-muted-foreground">Kelpay: <span className="font-mono font-semibold">{w.kelpayStatus}</span></p>
                    )}
                    {w.status === "rejected" && w.adminNote && (
                      <p className="text-[10px] text-destructive mt-0.5">{t("wallet.withdrawal_reason")}: {w.adminNote}</p>
                    )}
                    {w.status === "rejected" && <p className="text-[10px] text-primary font-medium">{t("wallet.refunded")}</p>}
                  </div>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ml-2 ${
                    w.status === "completed" || w.status === "paid" ? "bg-primary/20 text-primary" :
                    w.status === "approved" ? "bg-blue-500/20 text-blue-500" :
                    w.status === "rejected" || w.status === "failed" ? "bg-destructive/20 text-destructive" :
                    w.status === "processing" ? "bg-sky-400/20 text-sky-400" :
                    "bg-amber-500/20 text-amber-500"
                  }`}>
                    {(w.status === "completed" || w.status === "paid") ? <Banknote className="w-4 h-4" /> :
                     w.status === "approved" ? <CheckCircle2 className="w-4 h-4" /> :
                     (w.status === "rejected" || w.status === "failed") ? <XCircle className="w-4 h-4" /> :
                     w.status === "processing" ? <Loader2 className="w-4 h-4 animate-spin" /> :
                     <Clock className="w-4 h-4" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Transaction History */}
      {!isRestrictedRole && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <HistoryIcon className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold tracking-tight">{t("wallet.transaction_history")}</h2>
            </div>
            <div className="flex rounded-md border border-border overflow-hidden">
              {(["USD", "CDF"] as const).map((c) => (
                <button key={c} type="button" onClick={() => setTxCurrency(c)} className={`px-2.5 py-1 text-xs font-semibold ${txCurrency === c ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground"}`}>{c}</button>
              ))}
            </div>
          </div>
          {isTransactionsLoading ? (
            <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-12 bg-accent/50 rounded-lg animate-pulse" />)}</div>
          ) : transactions.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-border rounded-xl">
              <p className="text-sm text-muted-foreground">{t("wallet.no_tx_get_started")}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {transactions.map((tx: any) => {
                const isFailed = tx.type === "deposit_failed";
                const isCredit = !isFailed && ["credit", "bet_won", "bet_refund", "voucher_redeem"].includes(tx.type);
                return (
                  <div key={tx.id} data-premium-row className="flex items-center justify-between p-2.5 border border-border bg-card hover:bg-accent/20">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${isFailed ? "bg-destructive/15 text-destructive" : isCredit ? "bg-primary/20 text-primary" : "bg-destructive/20 text-destructive"}`}>
                        {isFailed ? <XCircle className="w-3.5 h-3.5" /> : isCredit ? <ArrowDownRight className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">{tx.description.replace(/\s*\[deposit:[^\]]+\]$/, "")}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {format(new Date(tx.createdAt), "PP p")} · <span className={`uppercase opacity-70 ${isFailed ? "text-destructive" : ""}`}>{isFailed ? t("status.failed") : tx.type.replace(/_/g, " ")}</span>
                        </p>
                      </div>
                    </div>
                    <div className={`text-sm font-bold shrink-0 ml-2 ${isFailed ? "text-destructive/80" : isCredit ? "text-primary" : "text-destructive"}`}>
                      {isFailed ? "" : isCredit ? "+" : "−"}{formatMoney(Math.abs(Number(tx.amount)), tx.currency || txCurrency)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
