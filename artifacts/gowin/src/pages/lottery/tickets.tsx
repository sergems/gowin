import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Ticket, Trophy, XCircle, Clock, ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { printLotteryTicket } from "@/lib/printBetSlip";
import api from "@/lib/api";
import { format } from "date-fns";

interface LotteryTicket {
  id: number;
  userId: number;
  gameId: number;
  drawId: number | null;
  numbers: number[];
  bonusNumbers: number[];
  stake: number;
  status: "pending" | "won" | "lost";
  prizeAmount: number | null;
  createdAt: string;
  game: {
    id: number;
    name: string;
    slug: string;
    emoji: string;
    color: string;
    mainNumbersCount: number;
    bonusNumbersCount: number;
  } | null;
  draw: {
    id: number;
    drawDate: string;
    winningNumbers: number[];
    bonusNumbers: number[];
    jackpot: number;
    status: string;
  } | null;
  branchName?: string | null;
}

interface TicketsResponse {
  tickets: LotteryTicket[];
  total: number;
  page: number;
  limit: number;
}

const STATUS_STYLES: Record<string, { cls: string; icon: typeof Ticket; labelKey: string }> = {
  pending: { cls: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30", icon: Clock,   labelKey: "lottery.status_pending" },
  won:     { cls: "bg-primary/15 text-primary border-primary/30",          icon: Trophy,  labelKey: "lottery.status_won" },
  lost:    { cls: "bg-destructive/15 text-destructive border-destructive/30", icon: XCircle, labelKey: "lottery.status_lost" },
};

function TicketCard({ ticket }: { ticket: LotteryTicket }) {
  const { formatCurrency, formatMoney, currency, exchangeRate, t } = useSiteSettings();
  const status = STATUS_STYLES[ticket.status] ?? STATUS_STYLES.pending!;
  const StatusIcon = status.icon;
  const statusLabel = t(status.labelKey as any);
  const game = ticket.game;
  const draw = ticket.draw;

  const winningSet = new Set(draw?.winningNumbers ?? []);
  const bonusWinSet = new Set(draw?.bonusNumbers ?? []);

  return (
    <div className={`rounded-xl border bg-card overflow-hidden transition-all ${
      ticket.status === "won"  ? "border-primary/30 shadow-md shadow-primary/5" :
      ticket.status === "lost" ? "border-border/30 opacity-75" :
      "border-border/50"
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/30 bg-muted/20">
        <div className="flex items-center gap-2">
          {game && <span className="text-lg">{game.emoji}</span>}
          <div>
            <div className="font-semibold text-sm text-foreground">{game?.name ?? t("lottery.lucky_ticket_default")}</div>
            <div className="text-xs text-muted-foreground">#{ticket.id} · {format(new Date(ticket.createdAt), "PP")}</div>
          </div>
        </div>
        <Badge
          variant="outline"
          className={`text-xs flex items-center gap-1 ${status.cls}`}
        >
          <StatusIcon className="w-3 h-3" />
          {statusLabel}
        </Badge>
      </div>

      {/* Body */}
      <div className="px-4 py-4 space-y-3">
        {/* Numbers */}
        <div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">{t("lottery.your_numbers")}</div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {ticket.numbers.map((n) => {
              const isWin = winningSet.has(n);
              return (
                <span
                  key={n}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                    isWin ? "text-white scale-110" : draw ? "text-muted-foreground bg-muted/30" : "text-foreground bg-muted/30"
                  }`}
                  style={isWin && game ? { background: game.color, boxShadow: `0 0 8px ${game.color}60` } : {}}
                >
                  {n}
                </span>
              );
            })}
            {ticket.bonusNumbers.length > 0 && (
              <>
                <span className="text-muted-foreground/60 text-xs font-bold px-0.5 select-none">✦</span>
                {ticket.bonusNumbers.map((n) => {
                  const isWin = bonusWinSet.has(n);
                  return (
                    <span
                      key={`b${n}`}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                        isWin ? "text-white scale-110" : ""
                      }`}
                      style={isWin
                        ? { background: "#f59e0b", boxShadow: "0 0 10px #f59e0b80", border: "2px solid #f59e0b" }
                        : { background: "rgba(245,158,11,0.18)", border: "2px solid rgba(245,158,11,0.55)", color: "#f59e0b" }}
                    >
                      {n}
                    </span>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Winning numbers if draw settled */}
        {draw && draw.status === "settled" && draw.winningNumbers.length > 0 && (
          <div>
            <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2">{t("lottery.winning_numbers")}</div>
            <div className="flex flex-wrap gap-1.5 items-center">
              {draw.winningNumbers.map((n) => (
                <span key={n} className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ background: game?.color ?? "#4ade80" }}>
                  {n}
                </span>
              ))}
              {draw.bonusNumbers.length > 0 && (
                <>
                  <span className="text-amber-400/70 text-xs font-bold px-0.5 select-none">✦</span>
                  {draw.bonusNumbers.map((n) => (
                    <span key={`b${n}`} className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ background: "#f59e0b", border: "2px solid #f59e0b" }}>
                      {n}
                    </span>
                  ))}
                </>
              )}
            </div>
          </div>
        )}

        {/* Footer info */}
        <div className="pt-2 border-t border-border/30 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted-foreground">
              Stake: <span className="text-foreground font-medium">{formatMoney(ticket.stake, (ticket as any).currency || "USD")}</span>
              {draw && <span className="ml-2">· {t("lottery.draw_date_label")} {format(new Date(draw.drawDate), "PP")}</span>}
            </div>
            {ticket.status === "won" && ticket.prizeAmount && (
              <span className="text-sm font-black text-primary">
                +{formatMoney(ticket.prizeAmount, (ticket as any).currency || "USD")}
              </span>
            )}
          </div>
          <button
            onClick={() => {
              printLotteryTicket({
                id: ticket.id,
                placedAt: ticket.createdAt,
                status: ticket.status,
                gameName: game?.name ?? "Lottery",
                gameEmoji: game?.emoji,
                gameColor: game?.color,
                numbers: ticket.numbers,
                bonusNumbers: ticket.bonusNumbers,
                drawDate: draw?.drawDate ?? null,
                stake: ticket.stake,
                potentialWin: null,
                prizeAmount: ticket.prizeAmount ?? null,
                branchName: ticket.branchName ?? null,
              }, ((ticket as any).currency || currency) as any, exchangeRate);
            }}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground border border-border/50 rounded-md px-3 py-1.5 hover:bg-accent transition-colors w-full justify-center"
          >
            <Printer className="w-3.5 h-3.5" />
            {t("bets.print")}
          </button>
        </div>
      </div>
    </div>
  );
}

function TicketSkeleton() {
  return (
    <div className="rounded-xl border border-border/50 bg-card p-4 space-y-3 animate-pulse">
      <div className="flex justify-between">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="flex gap-2">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="w-8 h-8 rounded-full" />)}
      </div>
      <Skeleton className="h-4 w-48" />
    </div>
  );
}

export default function LotteryTickets() {
  const { t } = useSiteSettings();
  const [tab, setTab] = useState<"all" | "pending" | "won" | "lost">("all");
  const [page, setPage] = useState(1);
  const limit = 20;

  const { data, isLoading } = useQuery<TicketsResponse>({
    queryKey: ["/api/lottery/tickets/my", tab, page],
    queryFn: async () => {
      const token = localStorage.getItem("gowin_token");
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      const res = await fetch(`/api/lottery/tickets/my?${params}`, {
        headers: { Authorization: `Bearer ${token ?? ""}` },
      });
      if (!res.ok) throw new Error("Failed to load tickets");
      return res.json();
    },
  });

  const filteredTickets = tab === "all"
    ? (data?.tickets ?? [])
    : (data?.tickets ?? []).filter((t) => t.status === tab);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/lottery">
          <button className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
        </Link>
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Ticket className="w-6 h-6 text-primary" />
            {t("lottery.my_lucky_tickets")}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{data?.total ?? 0} {t("lottery.total_tickets")}</p>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => { setTab(v as any); setPage(1); }}>
        <TabsList className="grid grid-cols-4 w-full">
          <TabsTrigger value="all">{t("lottery.tab_all")}</TabsTrigger>
          <TabsTrigger value="pending">{t("lottery.tab_pending")}</TabsTrigger>
          <TabsTrigger value="won">{t("lottery.tab_won")}</TabsTrigger>
          <TabsTrigger value="lost">{t("lottery.tab_lost")}</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* List */}
      {isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => <TicketSkeleton key={i} />)}
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Ticket className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">{t("lottery.no_tickets_yet")}</p>
          <Link href="/lottery">
            <Button variant="outline" className="mt-4">{t("lottery.browse_lotteries")}</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {data && data.total > limit && (
        <div className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("lottery.previous")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t("lottery.page_x_of_y")
              .replace("{page}", String(page))
              .replace("{total}", String(Math.ceil(data.total / limit)))}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= Math.ceil(data.total / limit)}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("lottery.next_btn")}
          </Button>
        </div>
      )}
    </div>
  );
}
