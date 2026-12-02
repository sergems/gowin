import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { History, ChevronDown, ChevronUp, Search, Filter } from "lucide-react";

interface BetSelection { id: number; market: string; selection: string; odds: number; }
interface Bet {
  id: number; code: string; stake: number; totalOdds: number; potentialWin: number;
  status: "pending" | "won" | "lost" | "void" | "cashed_out"; createdAt: string; selections: BetSelection[];
  exchangeRate?: number | null; cashOutAmount?: number | null; cashOutExchangeRate?: number | null;
  currency?: string;
}

const STATUS_STYLE: Record<string, string> = {
  pending: "text-amber-400  bg-amber-500/10  border-amber-500/30",
  won:     "text-primary bg-primary/10 border-primary/30",
  lost:    "text-red-400    bg-red-500/10    border-red-500/30",
  void:    "text-muted-foreground   bg-muted/10   border-muted/30",
};

export default function AgentBetsPage() {
  const { token } = useAuth();
  const { formatMoney, t } = useSiteSettings();
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const limit = 20;

  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

  const { data, isLoading } = useQuery({
    queryKey: ["agent-bets", page, limit],
    queryFn: () => fetch(`/api/agent/bets?page=${page}&limit=${limit}`, { headers }).then(r => r.json()),
  });

  const allBets: Bet[] = data?.bets ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? allBets.length) / limit));

  const filtered = useMemo(() => {
    return allBets.filter(b => {
      const matchStatus = statusFilter === "all" || b.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch = !q || b.code?.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [allBets, statusFilter, search]);

  const toggle = (id: number) => setExpanded(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const stakeTotals = allBets.reduce<Record<string, number>>((acc, b) => {
    const c = b.currency || "USD";
    acc[c] = (acc[c] || 0) + b.stake;
    return acc;
  }, {});
  const pending = allBets.filter(b => b.status === "pending").length;
  const won = allBets.filter(b => b.status === "won").length;

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
          <History className="w-5 h-5 text-primary" /> My Bets
        </h1>
        <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap justify-end">
          <span>{allBets.length} total</span>
          <span>·</span>
          <span className="text-amber-400">{pending} pending</span>
          <span>·</span>
          <span className="text-primary">{won} won</span>
          <span>·</span>
          <span>{Object.entries(stakeTotals).map(([c, amt]) => formatMoney(amt, c)).join(" / ")} staked</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder={t("common.search_ticket_code")}
            className="w-full bg-card border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
          />
        </div>
        <div className="relative">
          <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="bg-card border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-foreground focus:outline-none focus:border-primary appearance-none cursor-pointer">
            <option value="all">{t("common.all")}</option>
            <option value="pending">{t("status.pending")}</option>
            <option value="won">{t("status.won")}</option>
            <option value="lost">{t("status.lost")}</option>
            <option value="void">{t("status.void")}</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-center text-xs text-muted-foreground">{t("common.loading")}</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            {allBets.length === 0 ? t("common.no_bets_placed") : t("common.no_bets_match")}
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {/* Column header */}
            <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-2 px-4 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider bg-accent/30">
              <span>{t("common.ticket")}</span>
              <span className="text-right">{t("common.stake")}</span>
              <span className="text-right">{t("common.odds")}</span>
              <span className="text-right">{t("common.payout")}</span>
              <span className="text-right">{t("common.status")}</span>
            </div>
            {filtered.map(bet => {
              const isOpen = expanded.has(bet.id);
              return (
                <div key={bet.id}>
                  <button
                    className="w-full grid grid-cols-[1fr_auto_auto_auto_auto] gap-2 items-center px-4 py-2.5 hover:bg-accent/30 transition-colors text-left"
                    onClick={() => toggle(bet.id)}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      {isOpen ? <ChevronUp className="w-3 h-3 text-muted-foreground shrink-0" /> : <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />}
                      <div className="min-w-0">
                        <span className="font-mono text-xs text-foreground truncate block">{bet.code}</span>
                        <span className="text-[10px] text-muted-foreground">{new Date(bet.createdAt).toLocaleDateString()} · {bet.selections.length} sel</span>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-foreground text-right">{formatMoney(bet.stake, bet.currency || "USD")}</span>
                    <span className="text-xs text-muted-foreground text-right">×{bet.totalOdds.toFixed(2)}</span>
                    <span className="text-xs font-semibold text-primary text-right">{formatMoney(bet.potentialWin, bet.currency || "USD")}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border text-right ${STATUS_STYLE[bet.status]}`}>
                      {bet.status.charAt(0).toUpperCase() + bet.status.slice(1)}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3 pt-0 bg-accent/30 border-t border-border/30 overflow-x-auto">
                      <table className="w-full min-w-[420px] text-xs mt-2">
                        <thead>
                          <tr className="text-[10px] text-muted-foreground border-b border-border/50">
                            <th className="pb-1.5 text-left font-medium">Market</th>
                            <th className="pb-1.5 text-left font-medium">Selection</th>
                            <th className="pb-1.5 text-right font-medium">Odds</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {bet.selections.map(s => (
                            <tr key={s.id} className="text-foreground">
                              <td className="py-1 text-muted-foreground">{s.market}</td>
                              <td className="py-1 font-medium text-foreground">{s.selection}</td>
                              <td className="py-1 text-right text-primary">@{Number(s.odds).toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <p className="text-[10px] text-muted-foreground text-center">Showing {filtered.length} of {allBets.length} bets</p>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label={t("nav.my_bets")}>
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
