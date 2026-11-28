import { useEffect, useRef, useState } from "react";
import { useRoute, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMyWalletQueryKey } from "@workspace/api-client-react";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2, RefreshCw, Wallet, Copy, Check } from "lucide-react";
import { Link } from "wouter";

type DepositStatus = "PENDING" | "ACCEPTED" | "COMPLETED" | "FAILED" | "DUPLICATE_IGNORED";

interface DepositState {
  depositId: string;
  status: DepositStatus;
  amount: number;
  currency: string;
  phoneNumber?: string;
  operator?: string;
}

export default function DepositStatusPage() {
  const [, params] = useRoute("/wallet/deposit/:depositId");
  const { token } = useAuth();
  const { formatCurrency, t } = useSiteSettings();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();

  const depositId = params?.depositId;
  const [deposit, setDeposit] = useState<DepositState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [polling, setPolling] = useState(true);
  const [copied, setCopied] = useState(false);
  // Responses can arrive out of order — ignore anything except the newest request.
  const requestSeq = useRef(0);

  const fetchStatus = async () => {
    if (!depositId || !token) return;
    const seq = ++requestSeq.current;
    try {
      const res = await fetch(`/api/kelpay/deposits/${depositId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (seq !== requestSeq.current) return;
      if (!res.ok) {
        setError(data.error ?? t("deposit.not_found"));
        setPolling(false);
        return;
      }
      setDeposit(data);
      if (data.status === "COMPLETED" || data.status === "FAILED" || data.status === "DUPLICATE_IGNORED") {
        setPolling(false);
      }
      if (data.status === "COMPLETED") {
        queryClient.invalidateQueries({ queryKey: getGetMyWalletQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["/api/wallet"] });
      }
    } catch (err) {
      if (seq !== requestSeq.current) return;
      console.error("Failed to check deposit status", err);
      setError(t("deposit.status_unavailable"));
      setPolling(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, [depositId]);

  useEffect(() => {
    if (!polling) return;
    const interval = setInterval(() => {
      fetchStatus();
    }, 4000);
    const timeout = setTimeout(() => {
      setPolling(false);
    }, 5 * 60 * 1000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [polling, depositId]);

  const status = deposit?.status ?? "PENDING";
  const isComplete = status === "COMPLETED";
  const isDuplicate = status === "DUPLICATE_IGNORED";
  const isFailed = status === "FAILED" || isDuplicate;
  const isPending = !isComplete && !isFailed;

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-black tracking-tight mb-2">{t("deposit.title")}</h1>
        <p className="text-muted-foreground">{t("deposit.desc")}</p>
      </div>

      <Card className={`border-2 ${isComplete ? "border-primary/40 bg-primary/5" : isFailed ? "border-destructive/40 bg-destructive/5" : "border-border"}`}>
        <CardContent className="p-8 flex flex-col items-center gap-5 text-center">
          {isPending && (
            <>
              <div className="w-20 h-20 rounded-full bg-amber-500/15 flex items-center justify-center">
                <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
              </div>
              <div>
                <h2 className="text-2xl font-bold mb-1">{t("deposit.waiting")}</h2>
                <p className="text-muted-foreground text-sm">
                  {t("deposit.waiting_desc")} {deposit?.operator?.replace(/_/g, " ") ?? t("deposit.provider")}.
                </p>
              </div>
            </>
          )}
          {isComplete && (
            <>
              <div className="w-20 h-20 rounded-full bg-primary/15 flex items-center justify-center">
                <CheckCircle2 className="w-10 h-10 text-primary" />
              </div>
              <div>
                <h2 className="text-2xl font-bold mb-1">{t("deposit.success_title")}</h2>
                <p className="text-muted-foreground text-sm">
                  {t("deposit.success_desc")} {deposit ? formatCurrency(deposit.amount) : ""} {deposit?.currency}.
                </p>
              </div>
            </>
          )}
          {isFailed && (
            <>
              <div className="w-20 h-20 rounded-full bg-destructive/15 flex items-center justify-center">
                <XCircle className="w-10 h-10 text-destructive" />
              </div>
              <div>
                <h2 className="text-2xl font-bold mb-1">{t(isDuplicate ? "deposit.duplicate_title" : "deposit.failed_title")}</h2>
                <p className="text-muted-foreground text-sm">{t(isDuplicate ? "deposit.duplicate_desc" : "deposit.failed_desc")}</p>
              </div>
            </>
          )}
          {error && (
            <p className="text-destructive text-sm">{error}</p>
          )}

          {deposit && (
            <div className="w-full text-sm rounded-lg bg-background border border-border p-4 space-y-2 text-left">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("deposit.amount")}</span>
                <span className="font-bold">{formatCurrency(deposit.amount)} {deposit.currency}</span>
              </div>
              {deposit.phoneNumber && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("deposit.phone")}</span>
                  <span className="font-mono break-all text-right truncate max-w-[180px]" title={deposit.phoneNumber}>{deposit.phoneNumber}</span>
                </div>
              )}
              {deposit.operator && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("deposit.operator")}</span>
                  <span>{deposit.operator.replace(/_/g, " ")}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("deposit.status")}</span>
                <span className={`font-semibold ${isComplete ? "text-primary" : isFailed ? "text-destructive" : "text-amber-500"}`}>
                  {status}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-muted-foreground">{t("deposit.ref")}</span>
                <button
                  type="button"
                  className="font-mono text-xs truncate max-w-[180px] inline-flex items-center gap-1 hover:text-foreground"
                  onClick={async () => { if (!depositId) return; await navigator.clipboard.writeText(depositId); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                  title={depositId}
                >
                  <span className="truncate">{depositId}</span>
                  {copied ? <Check className="w-3 h-3 text-primary shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-3 w-full flex-col sm:flex-row">
            {isPending && (
              <Button variant="outline" className="flex-1" onClick={fetchStatus}>
                <RefreshCw className="w-4 h-4 mr-2" /> {t("deposit.refresh")}
              </Button>
            )}
            {(isComplete || isFailed) && (
              <Link href="/wallet" className="flex-1">
                <Button className="w-full">
                  <Wallet className="w-4 h-4 mr-2" /> {t("deposit.go_to_wallet")}
                </Button>
              </Link>
            )}
            {isFailed && (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => navigate("/wallet?tab=mobile")}
              >
                {t("deposit.try_again")}
              </Button>
            )}
            {isFailed && (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => navigate("/wallet")}
              >
                {t("deposit.close")}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {isPending && (
        <p className="text-center text-xs text-muted-foreground">
          {t("deposit.auto_refresh_note")}
        </p>
      )}
    </div>
  );
}
