import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/contexts/ConfirmContext";
import { format } from "date-fns";
import { Search, CheckCircle2, XCircle, Clock, HelpCircle, Hash, Ticket } from "lucide-react";
import { friendlyError } from "@/lib/friendlyError";

// ── Outcome helper ─────────────────────────────────────────────────────────────
function selectionOutcome(sel: any): "won" | "lost" | "pending" | "unknown" {
  const f = sel.fixture;
  const s0: string = sel.selection ?? "";
  const isUp = s0 === "Home 1UP" || s0 === "Home 2UP" || s0 === "Away 1UP" || s0 === "Away 2UP";
  // 1UP/2UP: once locked in live (upWon), it is permanently a win regardless
  // of the final score, and regardless of whether the fixture has finished yet.
  if (isUp && sel.upWon) return "won";
  if (!f || f.status === "cancelled") return "unknown";
  if (f.status !== "finished" || f.scoreHome == null || f.scoreAway == null) return "pending";
  const h = f.scoreHome, a = f.scoreAway, total = h + a;
  const m: string = sel.market ?? "", s: string = sel.selection ?? "";
  if (isUp) {
    const diff = h - a;
    const met = s === "Home 1UP" ? diff >= 1 : s === "Home 2UP" ? diff >= 2 : s === "Away 1UP" ? diff <= -1 : diff <= -2;
    return met ? "won" : "lost";
  }
  if (m === "1X2" || m === "Match Result") {
    const r = h > a ? "Home" : a > h ? "Away" : "Draw";
    return s === r ? "won" : "lost";
  }
  if (m === "Double Chance") {
    const win = (s === "1X" && h >= a) || (s === "X2" && a >= h) || (s === "12" && h !== a);
    return win ? "won" : "lost";
  }
  if (m === "Both Teams To Score") {
    const both = h > 0 && a > 0;
    return (s === "Yes") === both ? "won" : "lost";
  }
  const ou = m.match(/^Over\/Under (\d+(?:\.\d+)?)$/);
  if (ou) {
    const line = parseFloat(ou[1]!);
    if (s.startsWith("Over"))  return total > line ? "won" : "lost";
    if (s.startsWith("Under")) return total < line ? "won" : "lost";
  }
  return "unknown";
}

function OutcomeIcon({ outcome }: { outcome: ReturnType<typeof selectionOutcome> }) {
  if (outcome === "won")     return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
  if (outcome === "lost")    return <XCircle className="w-4 h-4 text-destructive shrink-0" />;
  if (outcome === "pending") return <Clock className="w-4 h-4 text-yellow-400/70 shrink-0" />;
  return <HelpCircle className="w-4 h-4 text-muted-foreground/40 shrink-0" />;
}

const STATUS_VARIANT: Record<string, any> = {
  won: "default", lost: "destructive", pending: "secondary", void: "outline",
};

// ── Bet Verifier ───────────────────────────────────────────────────────────────
function BetVerifier() {
  const { token } = useAuth();
  const { formatMoney, t } = useSiteSettings();
  const [code, setCode] = useState("");
  const [submitted, setSubmitted] = useState("");

  const { data: result, isLoading, error } = useQuery<any>({
    queryKey: ["branch-bet-lookup", submitted],
    queryFn: async () => {
      const res = await fetch(`/api/branch/bets/lookup/${submitted}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Lookup failed");
      return res.json();
    },
    enabled: submitted.length === 6,
    retry: false,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length !== 6) return;
    setSubmitted(trimmed);
  };

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Hash className="w-4 h-4 text-primary" />
        <h2 className="font-bold text-base">{t("admin.bets.verify_title")}</h2>
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <Input
          value={code}
          onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
          placeholder={t("admin.bets.code_ph")}
          className="font-mono tracking-widest uppercase max-w-xs"
          maxLength={6}
        />
        <Button type="submit" disabled={code.trim().length !== 6 || isLoading} className="gap-2">
          <Search className="w-4 h-4" />
          {isLoading ? t("admin.bets.looking_up") : t("admin.bets.verify")}
        </Button>
      </form>

      {submitted && !isLoading && (
        result === null || error ? (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-4 py-3">
            <XCircle className="w-4 h-4 shrink-0" />
            {t("admin.bets.not_found")} <span className="font-mono font-bold ml-1">{submitted}</span> {t("admin.bets.at_branch")}.
          </div>
        ) : result?.ticketType === "lottery" ? (
          /* ── Lottery ticket result ──────────────────────────────────── */
          <div className="border border-sky-400/30 rounded-xl overflow-hidden">
            <div className="h-0.5 w-full" style={{ background: "linear-gradient(90deg,#8b5cf6,#a78bfa)" }} />
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-accent/20 border-b border-border/60">
              <div className="flex items-center gap-3">
                <Ticket className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="font-mono text-lg font-black tracking-widest text-sky-400">{result.code}</span>
                <span className="text-muted-foreground text-sm">{result.game?.emoji} {result.game?.name ?? "Lottery"}</span>
                <Badge variant={STATUS_VARIANT[result.status] ?? "outline"} className="uppercase text-xs">{result.status}</Badge>
                <span className="text-[10px] font-bold bg-sky-400/20 text-sky-400 border border-sky-400/30 px-2 py-0.5 rounded">LOTTO</span>
              </div>
              <div className="flex gap-4 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.col_user")}</div>
                  <div className="font-semibold">{result.username ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.col_stake")}</div>
                  <div className="font-bold">{formatMoney(Number(result.stake), result.currency || "USD")}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{result.status === "won" ? "Prize" : t("admin.bets.to_win")}</div>
                  <div className={`font-black ${result.status === "won" ? "text-sky-400" : ""}`}>
                    {result.status === "won" && result.prizeAmount != null
                      ? formatMoney(Number(result.prizeAmount), result.currency || "USD")
                      : formatMoney(Number(result.potentialWin), result.currency || "USD")}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.placed")}</div>
                  <div className="text-sm">{format(new Date(result.createdAt), "dd MMM yyyy, HH:mm")}</div>
                </div>
              </div>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div>
                <div className="text-xs text-muted-foreground/70 uppercase tracking-wider mb-2">Numbers picked</div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {(result.numbers ?? []).map((n: number) => {
                    const winSet = new Set<number>(result.draw?.winningNumbers ?? []);
                    const settled = result.draw?.status === "settled";
                    const matched = settled && winSet.has(n);
                    const color = result.game?.color ?? "#8b5cf6";
                    return (
                      <div key={n} className="w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center border-2 shrink-0"
                        style={matched ? { backgroundColor: color, borderColor: color, color: "#fff" } : { background: "transparent", borderColor: "hsl(var(--border))", color: "hsl(var(--muted-foreground))" }}>
                        {n}
                      </div>
                    );
                  })}
                  {(result.bonusNumbers ?? []).length > 0 && (
                    <>
                      <span className="text-muted-foreground text-xs mx-0.5">+</span>
                      {(result.bonusNumbers ?? []).map((n: number) => {
                        const bonusSet = new Set<number>(result.draw?.bonusNumbers ?? []);
                        const settled = result.draw?.status === "settled";
                        const matched = settled && bonusSet.has(n);
                        return (
                          <div key={`b${n}`} className="w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center border-2 shrink-0"
                            style={matched ? { backgroundColor: "#f59e0b", borderColor: "#f59e0b", color: "#fff" } : { background: "transparent", borderColor: "hsl(var(--border))", color: "hsl(var(--muted-foreground))" }}>
                            {n}
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
              {result.draw?.status === "settled" && (result.draw?.winningNumbers ?? []).length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground/70 uppercase tracking-wider mb-2">Winning numbers</div>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {(result.draw.winningNumbers ?? []).map((n: number) => {
                      const matched = (result.numbers ?? []).includes(n);
                      const color = result.game?.color ?? "#8b5cf6";
                      return (
                        <div key={n} className="w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center border-2 shrink-0"
                          style={matched ? { backgroundColor: color, borderColor: color, color: "#fff" } : { background: "transparent", borderColor: "hsl(var(--border))", color: "hsl(var(--muted-foreground))" }}>
                          {n}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {result.odds && (
                <div className="text-xs text-muted-foreground">
                  Odds: <span className="font-mono font-bold text-foreground">{result.odds}</span>
                  {result.playType && <span className="ml-3">Play type: <span className="font-semibold">{result.playType}</span></span>}
                </div>
              )}
            </div>
          </div>
        ) : result && (
          /* ── Sports bet result ─────────────────────────────────────── */
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-accent/20 border-b border-border/60">
              <div className="flex items-center gap-3">
                <span className="font-mono text-lg font-black tracking-widest text-primary">{result.code}</span>
                <span className="text-muted-foreground text-sm">{t("admin.bets.col_bet")} #{result.id}</span>
                <Badge variant={STATUS_VARIANT[result.status] ?? "outline"} className="uppercase text-xs">
                  {result.status}
                </Badge>
              </div>
              <div className="flex gap-6 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.agent")}</div>
                  <div className="font-semibold">{result.agentUsername ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.col_stake")}</div>
                  <div className="font-bold">{formatMoney(Number(result.stake), result.currency || "USD")}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{result.status === "won" ? t("admin.bets.won") : t("admin.bets.to_win")}</div>
                  <div className={`font-black ${result.status === "won" ? "text-primary" : ""}`}>
                    {formatMoney(Number(result.potentialWin), result.currency || "USD")}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("admin.bets.placed")}</div>
                  <div className="text-sm">{format(new Date(result.createdAt), "dd MMM yyyy, HH:mm")}</div>
                </div>
              </div>
            </div>

            <div className="divide-y divide-border/40">
              {result.selections?.map((sel: any) => {
                const outcome = selectionOutcome(sel);
                const score = sel.fixture?.status === "finished" && sel.fixture?.scoreHome != null
                  ? `${sel.fixture.scoreHome} – ${sel.fixture.scoreAway}`
                  : null;
                return (
                  <div key={sel.id} className={`flex items-center justify-between px-5 py-3 text-sm ${
                    outcome === "won" ? "bg-emerald-500/5" : outcome === "lost" ? "bg-destructive/5" : ""
                  }`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <OutcomeIcon outcome={outcome} />
                      <div className="min-w-0">
                        <div className="font-semibold">{sel.selection}</div>
                        <div className="text-muted-foreground text-xs truncate">
                          {sel.fixture?.homeTeam?.name ?? "—"} vs {sel.fixture?.awayTeam?.name ?? "—"}
                          {score && <span className="ml-2 font-mono font-bold text-foreground">[{score}]</span>}
                        </div>
                        <div className="text-xs uppercase tracking-wider text-muted-foreground/60 mt-0.5">{sel.market}</div>
                      </div>
                    </div>
                    <div className="text-right ml-4 shrink-0">
                      <div className="text-xs text-muted-foreground">{t("admin.bets.col_odds")}</div>
                      <div className="font-bold text-primary">{Number(sel.odds).toFixed(2)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────
export default function BranchBetsPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();
  const { formatMoney, t } = useSiteSettings();
  const queryClient = useQueryClient();

  const headers = { Authorization: `Bearer ${token}` };

  const [page, setPage] = useState(1);
  const pageSize = 20;
  const { data, isLoading } = useQuery<{ bets: any[] }>({
    queryKey: ["branch-bets"],
    queryFn: () => fetch("/api/branch/bets?limit=500", { headers }).then(r => r.json()),
    refetchInterval: 60_000,
  });

  const allBets = data?.bets ?? [];
  const totalPages = Math.max(1, Math.ceil(allBets.length / pageSize));
  const bets = allBets.slice((page - 1) * pageSize, page * pageSize);

  const handleVoid = async (betId: number) => {
    if (!await confirm(t("admin.bets.void_confirm"), { variant: "destructive", confirmLabel: "Void Bet", cancelLabel: "Cancel" })) return;
    try {
      const res = await fetch(`/api/branch/bets/${betId}/void`, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Void failed");
      }
      toast({ title: t("admin.bets.void_success"), description: t("admin.bets.stake_refunded"), variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["branch-bets"] });
    } catch (err: any) {
      toast({ title: friendlyError("Error"), description: friendlyError(err), variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black tracking-tight mb-2">{t("admin.bets.title")}</h1>
        <p className="text-muted-foreground">{t("admin.bets.desc_branch")}</p>
      </div>

      <BetVerifier />

      <Card className="border-border bg-card">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-accent/10">
                <TableRow>
                  <TableHead>{t("admin.bets.col_code")}</TableHead>
                  <TableHead>{t("admin.bets.col_bet")}</TableHead>
                  <TableHead>{t("admin.bets.col_agent")}</TableHead>
                  <TableHead>{t("admin.bets.col_date")}</TableHead>
                  <TableHead className="text-right">{t("admin.bets.col_stake")}</TableHead>
                  <TableHead className="text-right">{t("admin.bets.col_odds")}</TableHead>
                  <TableHead className="text-right">{t("admin.bets.col_to_win")}</TableHead>
                  <TableHead>{t("admin.bets.col_status")}</TableHead>
                  <TableHead className="text-right">{t("admin.bets.col_actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8">{t("admin.bets.loading")}</TableCell>
                  </TableRow>
                ) : bets.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      {t("admin.bets.no_branch_bets")}
                    </TableCell>
                  </TableRow>
                ) : bets.map((bet: any) => (
                  <TableRow key={bet.id}>
                    <TableCell>
                      {bet.code
                        ? <span className="font-mono text-xs font-bold tracking-widest bg-primary/10 text-primary border border-primary/20 rounded px-2 py-0.5">{bet.code}</span>
                        : <span className="text-muted-foreground/40 text-xs">—</span>
                      }
                    </TableCell>
                    <TableCell className="font-medium">#{bet.id}</TableCell>
                    <TableCell className="text-sm">
                      {[bet.agentFirstName, bet.agentLastName].filter(Boolean).join(" ") || bet.agentUsername || <span className="text-muted-foreground/40">—</span>}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {format(new Date(bet.createdAt), "MMM d, HH:mm")}
                    </TableCell>
                    <TableCell className="text-right font-medium">{formatMoney(bet.stake, bet.currency || "USD")}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{bet.totalOdds.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-bold text-primary">{formatMoney(bet.potentialWin, bet.currency || "USD")}</TableCell>
                    <TableCell>
                      <Badge
                        variant={STATUS_VARIANT[bet.status] ?? "outline"}
                        className={`uppercase ${bet.status === "won" ? "bg-primary text-primary-foreground" : ""}`}
                      >
                        {bet.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline" size="sm"
                        onClick={() => handleVoid(bet.id)}
                        disabled={bet.status !== "pending"}
                        className="hover:bg-destructive hover:text-destructive-foreground hover:border-destructive"
                      >
                        {t("admin.bets.void")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label={t("admin.bets.title")}>
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t("lottery.previous")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t("lottery.page_x_of_y").replace("{page}", String(page)).replace("{total}", String(totalPages))}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            {t("lottery.next_btn")}
          </Button>
        </nav>
      )}
    </div>
  );
}
