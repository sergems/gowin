import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useGetAdminStats } from "@workspace/api-client-react";
import { Users, Activity, DollarSign, Building2, Target, ShieldCheck, TrendingUp, Clock, Trophy, ArrowDownUp } from "lucide-react";
import { format } from "date-fns";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import api from "@/lib/api";

const STATUS_STYLE: Record<string, string> = {
  pending:    "bg-amber-500/15 text-amber-400 border-amber-500/25",
  won:        "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
  lost:       "bg-red-500/15 text-red-400 border-red-500/25",
  cashed_out: "bg-blue-500/15 text-blue-400 border-blue-500/25",
  cancelled:  "bg-zinc-500/15 text-zinc-400 border-zinc-500/25",
};

type Tab = "bets" | "wins" | "deposits";
type Sort = "date_desc" | "amount_desc" | "amount_asc";

function SortSelect({ value, onChange, t }: { value: Sort; onChange: (v: Sort) => void; t: (k: string) => string }) {
  return (
    <div className="flex items-center gap-2">
      <ArrowDownUp className="w-3.5 h-3.5 text-zinc-500" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Sort)}
        className="bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-primary/50"
      >
        <option value="date_desc">{t("dashboard.sort_newest")}</option>
        <option value="amount_desc">{t("dashboard.sort_amount_desc")}</option>
        <option value="amount_asc">{t("dashboard.sort_amount_asc")}</option>
      </select>
    </div>
  );
}

export default function AdminDashboard() {
  const { formatMoney, t } = useSiteSettings();
  const { data: stats, isLoading: isStatsLoading } = useGetAdminStats();
  const [tab, setTab] = useState<Tab>("bets");
  const [sort, setSort] = useState<Sort>("date_desc");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const dateParams = `${fromDate ? `&from=${fromDate}` : ""}${toDate ? `&to=${toDate}` : ""}`;

  const { data: recentBets, isLoading: betsLoading } = useQuery({
    queryKey: ["admin-recent-bets", sort, fromDate, toDate],
    queryFn: () => api.get<any[]>(`/api/admin/recent-bets?sort=${sort}${dateParams}`).then(r => r.data),
    enabled: tab === "bets",
  });

  const { data: recentWins, isLoading: winsLoading } = useQuery({
    queryKey: ["admin-recent-wins", sort, fromDate, toDate],
    queryFn: () => api.get<any[]>(`/api/admin/recent-wins?sort=${sort}${dateParams}`).then(r => r.data),
    enabled: tab === "wins",
  });

  const { data: recentDeposits, isLoading: depositsLoading } = useQuery({
    queryKey: ["admin-recent-deposits", sort, fromDate, toDate],
    queryFn: () => api.get<any[]>(`/api/admin/recent-deposits?sort=${sort}${dateParams}`).then(r => r.data),
    enabled: tab === "deposits",
  });

  const statCards = stats ? [
    {
      label: t("dashboard.total_users"),
      value: (stats as any).totalUsers,
      icon: Users,
      accent: "text-primary",
      bg: "bg-primary/10",
      border: "border-primary/20",
    },
    {
      label: t("dashboard.branches"),
      value: (stats as any).totalBranches,
      icon: Building2,
      accent: "text-emerald-400",
      bg: "bg-emerald-500/10",
      border: "border-emerald-500/20",
    },
    {
      label: t("dashboard.branch_admins"),
      value: (stats as any).totalBranchAdmins,
      icon: ShieldCheck,
      accent: "text-blue-400",
      bg: "bg-blue-500/10",
      border: "border-blue-500/20",
    },
    {
      label: t("dashboard.agents"),
      value: (stats as any).totalAgents,
      icon: Target,
      accent: "text-sky-400",
      bg: "bg-sky-400/10",
      border: "border-sky-400/20",
    },
    {
      label: t("dashboard.active_fixtures"),
      value: (stats as any).totalActiveFixtures,
      icon: Activity,
      accent: "text-orange-400",
      bg: "bg-orange-500/10",
      border: "border-orange-500/20",
    },
    {
      label: t("dashboard.usd_deposits"),
      value: formatMoney((stats as any).depositsSinceYesterdayUSD ?? 0, "USD"),
      icon: TrendingUp,
      accent: "text-emerald-400",
      bg: "bg-emerald-500/10",
      border: "border-emerald-500/20",
    },
    {
      label: t("dashboard.cdf_deposits"),
      value: formatMoney((stats as any).depositsSinceYesterdayCDF ?? 0, "CDF"),
      icon: TrendingUp,
      accent: "text-amber-400",
      bg: "bg-amber-500/10",
      border: "border-amber-500/20",
    },
  ] : [];

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: "bets", label: t("dashboard.recent_bets"), icon: Clock },
    { key: "wins", label: t("dashboard.recent_wins"), icon: Trophy },
    { key: "deposits", label: t("dashboard.recent_deposits"), icon: DollarSign },
  ];

  const activeLoading = tab === "bets" ? betsLoading : tab === "wins" ? winsLoading : depositsLoading;
  const activeRows = tab === "bets" ? recentBets : tab === "wins" ? recentWins : recentDeposits;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{t("admin.dashboard.title")}</h1>
        <p className="text-sm text-zinc-500 mt-0.5">{t("admin.dashboard.desc")}</p>
      </div>

      {isStatsLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {[1,2,3,4,5,6,7].map(i => <div key={i} className="h-24 bg-zinc-800/60 rounded-2xl animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
          {statCards.map(({ label, value, icon: Icon, accent, bg, border }) => (
            <div key={label} className={`bg-zinc-900 border ${border} rounded-2xl p-4 flex flex-col gap-3`}>
              <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center`}>
                <Icon className={`w-4 h-4 ${accent}`} />
              </div>
              <div>
                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-0.5 truncate" title={label}>{label}</p>
                <p className={`text-xl font-black leading-none ${accent}`}>{value}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
            <div className="flex items-center gap-1 bg-zinc-800/60 rounded-lg p-1 w-fit">
              {tabs.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    tab === key ? "bg-zinc-700 text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <SortSelect value={sort} onChange={setSort} t={t} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.from")}</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-primary/50"
            />
            <label className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.to")}</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-primary/50"
            />
            {(fromDate || toDate) && (
              <button
                onClick={() => { setFromDate(""); setToDate(""); }}
                className="text-xs text-zinc-400 hover:text-white px-2 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 transition-colors"
              >
                {t("dashboard.clear")}
              </button>
            )}
          </div>
        </div>

        {activeLoading ? (
          <div className="p-5 space-y-2">
            {[1,2,3,4,5].map(i => <div key={i} className="h-8 bg-zinc-800/60 rounded-lg animate-pulse" />)}
          </div>
        ) : !activeRows?.length ? (
          <div className="py-12 text-center text-sm text-zinc-500">
            {tab === "deposits" ? t("dashboard.no_recent_deposits") : tab === "wins" ? t("dashboard.no_recent_wins") : t("dashboard.no_recent_bets")}
          </div>
        ) : tab === "deposits" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800/60">
                  <th className="text-left px-5 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.user")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden md:table-cell">{t("dashboard.email")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden sm:table-cell">{t("dashboard.phone")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden sm:table-cell">{t("dashboard.date")}</th>
                  <th className="text-right px-5 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.amount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/40">
                {(activeRows as any[]).map((d: any) => (
                  <tr key={d.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="px-5 py-2.5"><span className="font-semibold text-white text-xs">{d.user?.username || `#${d.userId}`}</span></td>
                    <td className="px-3 py-2.5 hidden md:table-cell"><span className="text-xs text-zinc-500 truncate max-w-[160px] block">{d.user?.email || "—"}</span></td>
                    <td className="px-3 py-2.5 hidden sm:table-cell"><span className="text-xs text-zinc-400">{d.phoneNumber || "—"}</span></td>
                    <td className="px-3 py-2.5 hidden sm:table-cell"><span className="text-xs text-zinc-500">{format(new Date(d.createdAt), "MMM d, HH:mm")}</span></td>
                    <td className="px-5 py-2.5 text-right">
                      <span className={`text-xs font-bold ${d.currency === "CDF" ? "text-amber-400" : "text-emerald-400"}`}>
                        {formatMoney(d.amount, d.currency)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800/60">
                  <th className="text-left px-5 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.user")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden md:table-cell">{t("dashboard.email")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden sm:table-cell">{t("dashboard.slip_code")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{t("dashboard.status")}</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden sm:table-cell">{t("dashboard.date")}</th>
                  <th className="text-right px-5 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">{tab === "wins" ? t("dashboard.won") : t("dashboard.stake")}</th>
                  <th className="text-right px-5 py-2.5 text-[10px] font-semibold text-zinc-500 uppercase tracking-widest hidden lg:table-cell">{tab === "wins" ? t("dashboard.stake") : t("dashboard.to_win")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/40">
                {(activeRows as any[]).map((bet: any) => {
                  const ccy = bet.currency || "USD";
                  return (
                    <tr key={bet.id} className="hover:bg-zinc-800/30 transition-colors">
                      <td className="px-5 py-2.5"><span className="font-semibold text-white text-xs">{bet.user?.username || `#${bet.userId}`}</span></td>
                      <td className="px-3 py-2.5 hidden md:table-cell"><span className="text-xs text-zinc-500 truncate max-w-[160px] block">{bet.user?.email || "—"}</span></td>
                      <td className="px-3 py-2.5 hidden sm:table-cell">
                        {bet.code ? <span className="font-mono text-[11px] bg-zinc-800 text-primary px-2 py-0.5 rounded tracking-wider">{bet.code}</span> : <span className="text-xs text-zinc-600">—</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex text-[10px] font-semibold px-2 py-0.5 rounded-full border tracking-wide uppercase ${STATUS_STYLE[bet.status] ?? STATUS_STYLE.cancelled}`}>
                          {t(`status.${bet.status}`)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 hidden sm:table-cell"><span className="text-xs text-zinc-500">{format(new Date(bet.createdAt), "MMM d, HH:mm")}</span></td>
                      <td className="px-5 py-2.5 text-right">
                        <span className={`text-xs font-bold ${ccy === "CDF" ? "text-amber-400" : "text-emerald-400"}`}>
                          {formatMoney(tab === "wins" ? bet.potentialWin : bet.stake, ccy)}
                        </span>
                      </td>
                      <td className="px-5 py-2.5 text-right hidden lg:table-cell">
                        <span className="text-xs text-zinc-400">{formatMoney(tab === "wins" ? bet.stake : bet.potentialWin, ccy)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
