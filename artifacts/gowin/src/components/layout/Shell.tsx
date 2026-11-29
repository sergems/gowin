import { ReactNode, useState, useEffect, useRef } from "react";
import gowinLogo from "../../assets/logo.png";
import { format, formatDistanceToNow } from "date-fns";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useBetSlip } from "@/contexts/BetSlipContext";
import { useGetMyWallet, getGetMyWalletQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent,
} from "@/components/ui/sheet";
import {
  Activity, LayoutDashboard, History, Wallet, Trophy, LogOut, Users, Settings, X,
  ArrowLeftRight, Ticket, UserCircle, AlertTriangle, Banknote, SlidersHorizontal,
  PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, ChevronDown, ChevronRight, Globe, Shield, CheckCircle2,
  Home, Menu, Images, Printer, Clock, Building2, Target, BarChart3, FileText, DollarSign, Bell, Sparkles, Share2, TrendingUp, CalendarDays, CircleDot,
} from "lucide-react";
import type { PlacedBetDetails } from "@/contexts/BetSlipContext";
import { printBetSlip } from "@/lib/printBetSlip";
import { BetSlipBody } from "./BetSlipBody";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { useIsMobile } from "@/hooks/use-mobile";

interface LeagueEntry { id: number; name: string; logo: string | null; fixtureCount: number; }
interface CountryEntry { name: string; logo: string | null; leagues: LeagueEntry[]; }
interface FootballData { featured: LeagueEntry[]; international: LeagueEntry[]; countries: CountryEntry[]; }

function LeagueLogo({ src, alt }: { src: string | null | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <Shield className="w-4 h-4 text-muted-foreground shrink-0" />;
  return <img src={src} alt={alt} width={20} height={20} className="object-contain shrink-0 w-5 h-5" onError={() => setFailed(true)} />;
}

function FlagImg({ src, alt }: { src: string | null | undefined; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="text-xs shrink-0">🏳️</span>;
  return <img src={src} alt={alt} width={16} height={11} className="object-cover rounded-sm shrink-0 w-4" style={{ height: 11 }} onError={() => setFailed(true)} />;
}

const NOTIF_ICONS: Record<string, string> = {
  payout_completed: "✅",
  payout_failed: "❌",
  withdrawal_approved: "🕐",
  withdrawal_rejected: "⛔",
  deposit_completed: "💰",
  bet_won: "🎉",
  bet_lost: "📉",
  wallet_credit: "➕",
  wallet_debit: "➖",
  account_blocked: "🚫",
  account_unblocked: "🔓",
};

function NotificationBell() {
  const { token } = useAuth();
  const { t } = useSiteSettings();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data } = useQuery<{ notifications: any[]; unreadCount: number }>({
    queryKey: ["/api/notifications"],
    queryFn: async () => {
      const res = await fetch("/api/notifications", {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    refetchInterval: 30_000,
    enabled: !!token,
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      await fetch("/api/notifications/mark-read", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/notifications"] }),
  });

  // Opening the panel must NOT clear unread state — the user has not read the
  // notifications yet. Mark read only on an explicit action or on close.
  function closePanel() {
    setOpen(false);
    if ((data?.unreadCount ?? 0) > 0 && !markAllRead.isPending) markAllRead.mutate();
  }

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closePanel();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closePanel(); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data?.unreadCount, markAllRead.isPending]);

  const unreadCount = data?.unreadCount ?? 0;
  const notifications = data?.notifications ?? [];

  const [toast, setToast] = useState<{ title: string; message: string; icon: string } | null>(null);
  const hasInitialized = useRef(false);
  const prevUnreadRef = useRef(0);

  useEffect(() => {
    if (!data) return;
    const count = data.unreadCount;
    if (!hasInitialized.current) {
      hasInitialized.current = true;
      prevUnreadRef.current = count;
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (count > prevUnreadRef.current) {
      const latest = data.notifications[0];
      if (latest) {
        setToast({ title: latest.title, message: latest.message, icon: NOTIF_ICONS[latest.type] ?? "🔔" });
        timer = setTimeout(() => setToast(null), 5000);
      }
    }
    prevUnreadRef.current = count;
    return () => { if (timer !== undefined) clearTimeout(timer); };
  }, [data?.unreadCount]);

  function relTime(d: string) {
    try { return formatDistanceToNow(new Date(d), { addSuffix: true }); } catch { return ""; }
  }

  return (
    <>
    <div className="relative" ref={ref}>
      <button
        onClick={() => (open ? closePanel() : setOpen(true))}
        className="relative p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        title={t("shell.notifications")}
        aria-label={t("shell.notifications")}
        aria-expanded={open}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center leading-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h3 className="font-semibold text-sm">{t("shell.notifications")}</h3>
            {notifications.length > 0 && (
              <button onClick={() => markAllRead.mutate()} className="text-xs text-primary hover:underline">
                {t("shell.mark_all_read")}
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-border/40">
            {notifications.length === 0 ? (
              <div className="py-10 text-center">
                <Bell className="w-8 h-8 text-muted-foreground/20 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{t("shell.no_notifications")}</p>
              </div>
            ) : (
              notifications.map((n: any) => (
                <div key={n.id} className={`flex items-start gap-3 px-4 py-3 hover:bg-accent/30 transition-colors ${!n.read ? "bg-primary/5" : ""}`}>
                  <span className="text-base mt-0.5 shrink-0">{NOTIF_ICONS[n.type] ?? "🔔"}</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold leading-tight ${!n.read ? "text-foreground" : "text-muted-foreground"}`}>
                      {n.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-snug line-clamp-2">{n.message}</p>
                    <p className="text-[10px] text-muted-foreground mt-1">{relTime(n.createdAt)}</p>
                  </div>
                  {!n.read && <span className="w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0 animate-pulse" />}
                </div>
              ))
            )}
          </div>
          {notifications.length > 0 && (
            <div className="px-4 py-2.5 border-t border-border bg-accent/20 flex items-center justify-between">
              <Link href="/wallet" onClick={() => setOpen(false)} className="text-xs text-primary hover:underline">
                {t("shell.view_wallet")}
              </Link>
              <span className="text-xs text-muted-foreground">{notifications.length} total</span>
            </div>
          )}
        </div>
      )}
    </div>

    {toast && (
      <div
        className="fixed bottom-6 right-6 z-[100] bg-card border border-border rounded-xl shadow-2xl p-4 max-w-xs cursor-pointer"
        onClick={() => setToast(null)}
      >
        <div className="flex items-start gap-3">
          <span className="text-xl shrink-0 mt-0.5">{toast.icon}</span>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm leading-tight">{toast.title}</p>
            <p className="text-xs text-muted-foreground mt-1 leading-snug line-clamp-3">{toast.message}</p>
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); setToast(null); }}
            aria-label={t("common.close")}
            className="text-muted-foreground hover:text-foreground p-0.5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { formatCurrency, formatMoney, currency, exchangeRate, t } = useSiteSettings();
  const { data: wallet } = useGetMyWallet({ query: { enabled: !!user, queryKey: getGetMyWalletQueryKey() } }) as any;
  const [location, navigate] = useLocation();
  const currentSearchStr = useSearch();
  const { selections, stake, lastPlacedBet, clearLastPlacedBet } = useBetSlip();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [betSlipOpen, setBetSlipOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1280);
  const [sportsOpen, setSportsOpen] = useState(false);
  const [openCountries, setOpenCountries] = useState<Set<string>>(new Set());
  const [intlOpen, setIntlOpen] = useState(false);
  const [popularOpen, setPopularOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const prevSelectionsLen = useRef(0);
  useEffect(() => {
    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 768;
    if (prevSelectionsLen.current === 0 && selections.length > 0 && isDesktop) {
      setBetSlipOpen(true);
    }
    if (prevSelectionsLen.current > 0 && selections.length === 0) {
      setBetSlipOpen(false);
    }
    prevSelectionsLen.current = selections.length;
  }, [selections.length]);

  const isAdmin = user?.role === "admin";
  const isManager = user?.role === "manager";
  const isBranchAdmin = user?.role === "branch_admin";
  const isAgent = user?.role === "agent";
  const isPayout = user?.role === "payout";
  const isPaymentClerk = user?.role === "payment_clerk";

  useEffect(() => {
    if (isAdmin || isManager || isBranchAdmin || isAgent || isPayout || isPaymentClerk) {
      setBetSlipOpen(false);
    }
  }, [isAdmin, isManager, isBranchAdmin, isAgent, isPayout, isPaymentClerk]);
  const isStaffRole = isManager || isBranchAdmin || isAgent || isPayout || isPaymentClerk;

  const { data: footballData } = useQuery<FootballData>({
    queryKey: ["football-countries"],
    queryFn: () => fetch("/api/football/countries").then((r) => r.json()),
    enabled: sportsOpen && !isStaffRole,
    staleTime: 5 * 60 * 1000,
  });

  const { data: sportsData } = useQuery<Array<{ id: number; name: string; icon: string }>>({
    queryKey: ["sports-list"],
    queryFn: () => fetch("/api/sports").then((r) => r.json()),
    enabled: !isStaffRole,
    staleTime: 10 * 60 * 1000,
  });

  const activeSportId = location.startsWith("/sports") && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("sportId")
    : null;

  const isTodayNav = location === "/sports" && typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("src") === "today";

  const toggleCountry = (name: string) => {
    setOpenCountries((prev) => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  };

  const selectLeague = (id: number, name: string) => {
    const fromUrl = location + (currentSearchStr ? `?${currentSearchStr}` : "");
    navigate(`/sports?leagueId=${id}&leagueName=${encodeURIComponent(name)}&from=${encodeURIComponent(fromUrl)}`);
    setMobileSidebarOpen(false);
  };

  const POPULAR_COUNTRY_NAMES = new Set(["England", "France", "Germany", "Italy", "Spain"]);
  const SECONDARY_PRIORITY = ["Netherlands", "Portugal", "Turkey", "Congo DR"];

  const sortedCountries = (countries: CountryEntry[]) => {
    const secondaryMap = new Map(SECONDARY_PRIORITY.map((n, i) => [n, i]));
    return [...countries].sort((a, b) => {
      const ai = secondaryMap.has(a.name) ? secondaryMap.get(a.name)! : SECONDARY_PRIORITY.length;
      const bi = secondaryMap.has(b.name) ? secondaryMap.get(b.name)! : SECONDARY_PRIORITY.length;
      if (ai !== bi) return ai - bi;
      return a.name.localeCompare(b.name);
    });
  };

  const handleLogout = () => {
    logout();
    setMobileSidebarOpen(false);
    setLogoutConfirmOpen(false);
    setTimeout(() => navigate("/"), 0);
  };

  const branchAdminLinks = isBranchAdmin ? [
    { href: "/branch",          icon: LayoutDashboard, label: t("nav.dashboard"), match: (l: string) => l === "/branch" },
    { href: "/branch/agents",   icon: Users,           label: t("nav.agents"),    match: (l: string) => l === "/branch/agents" },
    { href: "/branch/bets",     icon: History,         label: t("nav.bets"),      match: (l: string) => l === "/branch/bets" },
    { href: "/branch/cashup",   icon: DollarSign,      label: t("nav.cashup"),    match: (l: string) => l === "/branch/cashup" },
    { href: "/branch/vouchers", icon: Ticket,          label: t("nav.vouchers"),  match: (l: string) => l === "/branch/vouchers" },
    { href: "/branch/reports",  icon: BarChart3,       label: t("nav.reports"),   match: (l: string) => l === "/branch/reports" },
  ] : [];

  const agentLinks = isAgent ? [
    { href: "/agent",          icon: LayoutDashboard, label: t("nav.dashboard"),    match: (l: string) => l === "/agent" },
    { href: "/agent/bets",     icon: History,         label: t("nav.my_bets_short"), match: (l: string) => l === "/agent/bets" },
    { href: "/agent/vouchers", icon: Ticket,          label: t("nav.vouchers"),     match: (l: string) => l === "/agent/vouchers" },
    { href: "/agent/reports",  icon: BarChart3,       label: t("nav.reports"),      match: (l: string) => l === "/agent/reports" },
  ] : [];

  const payoutLinks = isPayout ? [
    { href: "/payout",      icon: LayoutDashboard, label: t("nav.dashboard"),  match: (l: string) => l === "/payout" },
    { href: "/payout/desk", icon: Banknote,        label: t("nav.payout_desk"), match: (l: string) => l === "/payout/desk" },
  ] : [];

  const clerkLinks = isPaymentClerk ? [
    { href: "/clerk",             icon: LayoutDashboard, label: t("nav.dashboard"),   match: (l: string) => l === "/clerk" },
    { href: "/clerk/withdrawals", icon: Banknote,        label: t("nav.withdrawals"), match: (l: string) => l === "/clerk/withdrawals" },
  ] : [];

  const adminLinks = user?.role === "admin" ? [
    { href: "/admin",                    icon: LayoutDashboard,   label: t("nav.dashboard"),            match: (l: string) => l === "/admin" },
    { href: "/admin/users",              icon: Users,             label: t("nav.users"),                match: (l: string) => l === "/admin/users" },
    { href: "/admin/branches",           icon: Building2,         label: t("nav.branches"),             match: (l: string) => l.startsWith("/admin/branches") },
    { href: "/admin/branch-performance", icon: BarChart3,         label: t("nav.branch_performance"),   match: (l: string) => l === "/admin/branch-performance" },
    { href: "/admin/fixtures",           icon: Activity,          label: t("nav.fixtures"),             match: (l: string) => l === "/admin/fixtures" },
    { href: "/admin/bets",               icon: Settings,          label: t("nav.bet_management"),       match: (l: string) => l === "/admin/bets" },
    { href: "/admin/transactions",       icon: ArrowLeftRight,    label: t("nav.transactions"),         match: (l: string) => l === "/admin/transactions" },
    { href: "/admin/vouchers",           icon: Ticket,            label: t("nav.vouchers"),             match: (l: string) => l === "/admin/vouchers" },
    { href: "/admin/withdrawals",        icon: Banknote,          label: t("nav.withdrawals"),          match: (l: string) => l === "/admin/withdrawals" },
    { href: "/admin/slides",             icon: Images,            label: t("nav.slides"),               match: (l: string) => l === "/admin/slides" },
    { href: "/admin/lottery",            icon: Trophy,            label: t("nav.lottery"),               match: (l: string) => l.startsWith("/admin/lottery") },
    { href: "/admin/settings",           icon: SlidersHorizontal, label: t("nav.settings"),             match: (l: string) => l === "/admin/settings" },
  ] : [];

  const managerLinks = user?.role === "manager" ? [
    { href: "/admin",                 icon: LayoutDashboard, label: t("nav.dashboard"),      match: (l: string) => l === "/admin" },
    { href: "/admin/users",           icon: Users,           label: t("nav.users"),          match: (l: string) => l === "/admin/users" },
    { href: "/admin/branches",        icon: Building2,       label: t("nav.branches"),       match: (l: string) => l.startsWith("/admin/branches") },
    { href: "/admin/fixtures",        icon: Activity,        label: t("nav.fixtures"),       match: (l: string) => l === "/admin/fixtures" },
    { href: "/admin/bets",            icon: Settings,        label: t("nav.bet_management"), match: (l: string) => l === "/admin/bets" },
    { href: "/admin/transactions",    icon: ArrowLeftRight,  label: t("nav.transactions"),   match: (l: string) => l === "/admin/transactions" },
    { href: "/admin/vouchers",        icon: Ticket,          label: t("nav.vouchers"),       match: (l: string) => l === "/admin/vouchers" },
    { href: "/admin/withdrawals",     icon: Banknote,        label: t("nav.withdrawals"),    match: (l: string) => l === "/admin/withdrawals" },
  ] : [];

  // ── Sidebar nav content (shared desktop + mobile) ────────────────────────
  function SidebarNav({ open, onNav }: { open: boolean; onNav?: () => void }) {
    return (
      <>
        <ScrollArea className="flex-1 py-3">
          <nav className={`space-y-1 ${open ? "px-2" : "px-1"}`}>

            {!isPayout && (
              <Link href="/" title={!open ? t("nav.home") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location === "/" ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <Activity className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("nav.home")}</span>}
              </Link>
            )}


            <Link href="/sports?src=today" title={!open ? t("nav.today") : undefined} onClick={onNav}
              className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                ${isTodayNav ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
              <CalendarDays className="w-4 h-4 shrink-0" />
              {open && <span className="flex-1">{t("nav.today")}</span>}
            </Link>

            {!isStaffRole ? (
              <> 
                <button title={!open ? t("nav.football") : undefined}
                  onClick={() => {
                    if (!open) setSidebarOpen(true);
                    setSportsOpen((v) => !v);
                  }}
                  className={`w-full flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                    ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                    ${location.startsWith("/sports") && !activeSportId && !isTodayNav ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                  <span className="w-4 h-4 shrink-0 text-base leading-none flex items-center justify-center">⚽</span>
                  {open && <span className="flex-1 text-left">{t("nav.football")}</span>}
                  {open && (sportsOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />)}
                </button>

                {open && sportsOpen && (
                  <div className="ml-1 border-l border-border/50 pl-1 max-h-[50vh] overflow-y-auto space-y-0.5 pb-1">
                    <button onClick={() => { navigate("/sports"); onNav?.(); }}
                      className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs transition-colors
                        ${location === "/sports" && !location.includes("leagueId") ? "text-primary font-medium" : "text-muted-foreground hover:bg-accent/30 hover:text-foreground"}`}>
                      <Globe className="w-3 h-3 shrink-0" />
                      <span className="flex-1 text-left">{t("nav.all_fixtures")}</span>
                    </button>

                    {!footballData ? (
                      <div className="px-3 py-2 text-xs text-muted-foreground">{t("common.loading")}</div>
                    ) : (
                      <>
                        {footballData.featured.length > 0 && (
                          <div>
                            <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              🏅 {t("shell.uefa_competitions")}
                            </div>
                            {footballData.featured.map((lg) => (
                              <button key={lg.id} onClick={() => selectLeague(lg.id, lg.name)}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent/30 hover:text-foreground transition-colors">
                                <LeagueLogo src={lg.logo} alt={lg.name} />
                                <span className="flex-1 text-left truncate">{lg.name}</span>
                                {lg.fixtureCount > 0 && <span className="text-[10px] text-muted-foreground shrink-0">{lg.fixtureCount}</span>}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* ── Popular Countries section ── */}
                        {(() => {
                          const popularCountries = footballData.countries
                            .filter((c) => POPULAR_COUNTRY_NAMES.has(c.name))
                            .sort((a, b) => a.name.localeCompare(b.name));
                          const hasIntl = footballData.international.length > 0;
                          if (popularCountries.length === 0 && !hasIntl) return null;

                          // Build interleaved list: popular countries + International, sorted A-Z
                          type PopularItem =
                            | { kind: "country"; country: CountryEntry }
                            | { kind: "international" };
                          const items: (PopularItem & { sortKey: string })[] = [
                            ...popularCountries.map((c) => ({ kind: "country" as const, country: c, sortKey: c.name })),
                            ...(hasIntl ? [{ kind: "international" as const, sortKey: "International" }] : []),
                          ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

                          return (
                            <div>
                              <button onClick={() => setPopularOpen((v) => !v)}
                                className="w-full flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-muted-foreground transition-colors">
                                <span className="text-[10px] shrink-0">⭐</span>
                                <span className="flex-1 text-left">{t("shell.popular_countries")}</span>
                                {popularOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              </button>
                              {popularOpen && items.map((item) =>
                                item.kind === "international" ? (
                                  <div key="international">
                                    <button onClick={() => setIntlOpen((v) => !v)}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-muted-foreground transition-colors pl-5">
                                      <Globe className="w-3 h-3 shrink-0" />
                                      <span className="flex-1 text-left normal-case text-xs font-medium">{t("shell.international")}</span>
                                      <span className="mr-1 text-[10px]">{footballData.international.reduce((s, l) => s + l.fixtureCount, 0)}</span>
                                      {intlOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                    </button>
                                    {intlOpen && footballData.international.map((lg) => (
                                      <button key={lg.id} onClick={() => selectLeague(lg.id, lg.name)}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent/30 hover:text-foreground transition-colors pl-7">
                                        <LeagueLogo src={lg.logo} alt={lg.name} />
                                        <span className="flex-1 text-left truncate">{lg.name}</span>
                                        <span className="text-[10px] text-muted-foreground shrink-0">{lg.fixtureCount}</span>
                                      </button>
                                    ))}
                                  </div>
                                ) : (
                                  <div key={item.country.name}>
                                    <button onClick={() => toggleCountry(item.country.name)}
                                      className="w-full flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-muted-foreground transition-colors pl-5">
                                      <FlagImg src={item.country.logo} alt={item.country.name} />
                                      <span className="flex-1 text-left truncate normal-case text-xs font-medium">{item.country.name}</span>
                                      <span className="mr-1 text-[10px]">{item.country.leagues.reduce((s, l) => s + l.fixtureCount, 0)}</span>
                                      {openCountries.has(item.country.name) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                    </button>
                                    {openCountries.has(item.country.name) && item.country.leagues.map((lg) => (
                                      <button key={lg.id} onClick={() => selectLeague(lg.id, lg.name)}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent/30 hover:text-foreground transition-colors pl-7">
                                        <LeagueLogo src={lg.logo} alt={lg.name} />
                                        <span className="flex-1 text-left truncate">{lg.name}</span>
                                        <span className="text-[10px] text-muted-foreground shrink-0">{lg.fixtureCount}</span>
                                      </button>
                                    ))}
                                  </div>
                                )
                              )}
                            </div>
                          );
                        })()}

                        {/* ── Other Countries ── */}
                        {sortedCountries(footballData.countries.filter((c) => !POPULAR_COUNTRY_NAMES.has(c.name))).map((country) => (
                          <div key={country.name}>
                            <button onClick={() => toggleCountry(country.name)}
                              className="w-full flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-muted-foreground transition-colors">
                              <FlagImg src={country.logo} alt={country.name} />
                              <span className="flex-1 text-left truncate normal-case text-xs font-medium">{country.name}</span>
                              <span className="mr-1 text-[10px]">{country.leagues.reduce((s, l) => s + l.fixtureCount, 0)}</span>
                              {openCountries.has(country.name) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            </button>
                            {openCountries.has(country.name) && country.leagues.map((lg) => (
                              <button key={lg.id} onClick={() => selectLeague(lg.id, lg.name)}
                                className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent/30 hover:text-foreground transition-colors">
                                <LeagueLogo src={lg.logo} alt={lg.name} />
                                <span className="flex-1 text-left truncate">{lg.name}</span>
                                <span className="text-[10px] text-muted-foreground shrink-0">{lg.fixtureCount}</span>
                              </button>
                            ))}
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </>
            ) : null}


            {!isStaffRole && sportsData?.filter((s) => s.name !== "Football").map((sport) => (
              <Link
                key={sport.id}
                href={`/sports?sportId=${sport.id}&sportName=${encodeURIComponent(sport.name)}`}
                title={!open ? sport.name : undefined}
                onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${activeSportId === String(sport.id)
                    ? "bg-primary/10 text-primary"
                    : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}
              >
                <span className="w-4 h-4 shrink-0 text-base leading-none flex items-center justify-center">{sport.icon}</span>
                {open && <span className="flex-1">{sport.name}</span>}
              </Link>
            ))}

            {!isStaffRole && (
              <Link href="/lottery" title={!open ? t("nav.lottery") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location.startsWith("/lottery") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <img src="/assets/lotto-ball.png" alt="" width={16} height={16} className="w-4 h-4 object-contain shrink-0" />
                {open && <span className="flex-1">{t("nav.lottery")}</span>}
              </Link>
            )}

            <Link href="/results" title={!open ? t("nav.results") : undefined} onClick={onNav}
              className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                ${location.startsWith("/results") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {open && <span className="flex-1">{t("nav.results")}</span>}
            </Link>

            {!isStaffRole && (
              <a
                href="/api/fixtures-pdf/download"
                title={!open ? t("shell.download_fixtures") : undefined}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  hover:bg-accent hover:text-accent-foreground text-muted-foreground`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("nav.fixtures")}</span>}
              </a>
            )}

            {!user && !isStaffRole && (
              <a
                href="/gowin.apk"
                download="GoWin.apk"
                title={t("footer.download_title")}
                className={`flex flex-col items-center gap-1 rounded-md transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  hover:bg-accent opacity-90 hover:opacity-100`}
              >
                {open && <span className="text-[11px] font-semibold text-center leading-tight text-foreground">{t("shell.get_app")}</span>}
                <img src="/store-badges/google-play.png" alt="Get it on Google Play" width={135} height={48} className="h-12 w-auto object-contain" />
              </a>
            )}

            {user && !isStaffRole && (
              <Link href="/history" title={!open ? t("nav.my_bets") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location.startsWith("/history") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <History className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("nav.my_bets")}</span>}
              </Link>
            )}

            {user && !isStaffRole && (
              <Link href="/wallet" title={!open ? t("nav.wallet") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location.startsWith("/wallet") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <Wallet className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("nav.wallet")}</span>}
              </Link>
            )}

            {user && (user.role === "user" || user.role === "admin") && (
              <Link href="/referral" title={!open ? t("shell.referral_program") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location.startsWith("/referral") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <Share2 className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("shell.referral_program")}</span>}
              </Link>
            )}

            {user && !isStaffRole && (
              <a
                href="/gowin.apk"
                download="GoWin.apk"
                title={t("footer.download_title")}
                className={`flex flex-col items-center gap-1 rounded-md transition-colors
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  hover:bg-accent opacity-90 hover:opacity-100`}
              >
                {open && <span className="text-[11px] font-semibold text-center leading-tight text-foreground">{t("shell.get_app")}</span>}
                <img src="/store-badges/google-play.png" alt="Get it on Google Play" width={135} height={48} className="h-12 w-auto object-contain" />
              </a>
            )}

            {adminLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("nav.admin")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {adminLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {managerLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("nav.admin")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {managerLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {branchAdminLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("nav.branch")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {branchAdminLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {agentLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("nav.agent")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {agentLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {payoutLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("nav.payout")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {payoutLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {clerkLinks.length > 0 && (
              <>
                {open && (
                  <div className="pt-4 pb-2 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("shell.payment_clerk")}
                  </div>
                )}
                {!open && <div className="my-2 mx-1 border-t border-border" />}
                {clerkLinks.map(({ href, icon: Icon, label, match }) => (
                  <Link key={href} href={href} title={!open ? label : undefined} onClick={onNav}
                    className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors
                      ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                      ${match(location) ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                    <Icon className="w-4 h-4 shrink-0" />
                    {open && label}
                  </Link>
                ))}
              </>
            )}

            {/* Legal pages — reachable on mobile via this nav (the desktop footer is hidden there) */}
            {open && (
              <div className="pt-3 pb-1 px-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <Link href="/privacy" onClick={onNav} className="hover:text-foreground">{t("footer.privacy")}</Link>
                <span aria-hidden="true">·</span>
                <Link href="/terms" onClick={onNav} className="hover:text-foreground">{t("footer.terms")}</Link>
                <span aria-hidden="true">·</span>
                <Link href="/betting-rules" onClick={onNav} className="hover:text-foreground">{t("footer.betting_rules")}</Link>
                <span aria-hidden="true">·</span>
                <Link href="/responsible-gambling" onClick={onNav} className="hover:text-foreground">{t("footer.responsible_gambling")}</Link>
              </div>
            )}

            {user && (
              <Link href="/profile" title={!open ? t("nav.profile") : undefined} onClick={onNav}
                className={`flex items-center gap-3 rounded-md text-sm font-medium transition-colors relative
                  ${open ? "px-3 py-2" : "px-0 py-2 justify-center"}
                  ${location.startsWith("/profile") ? "bg-primary/10 text-primary" : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"}`}>
                <UserCircle className="w-4 h-4 shrink-0" />
                {open && <span className="flex-1">{t("nav.profile")}</span>}
                {open && !(user as any).phoneNumber && !isStaffRole && <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />}
                {!open && !(user as any).phoneNumber && !isStaffRole && <span className="absolute w-1.5 h-1.5 rounded-full bg-amber-500 top-1 right-1" />}
              </Link>
            )}
          </nav>
        </ScrollArea>

        {/* User footer */}
        {user ? (
          <div className={`border-t border-border ${open ? "p-4" : "p-2"}`}>
            {open ? (
              <>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold shrink-0">
                    {((user as any).firstName || user.username).charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <p className="text-sm font-semibold truncate">
                      {(user as any).firstName && (user as any).lastName
                        ? `${(user as any).firstName} ${(user as any).lastName}`
                        : user.username}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono">ID: {(user as any).publicId ?? "—"}</p>
                  </div>
                </div>
                <Button variant="outline" className="w-full justify-start text-muted-foreground" onClick={() => setLogoutConfirmOpen(true)}>
                  <LogOut className="w-4 h-4 mr-2" /> {t("nav.logout")}
                </Button>
              </>
            ) : (
              <button onClick={() => setLogoutConfirmOpen(true)} title={t("nav.logout")} aria-label={t("nav.logout")}
                className="w-full flex justify-center text-muted-foreground hover:text-destructive transition-colors p-2 rounded-md hover:bg-accent">
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <div className={`border-t border-border ${open ? "p-4 space-y-2" : "p-2 space-y-2"}`}>
            {open ? (
              <>
                <Link href="/login" className="flex" onClick={onNav}>
                  <Button variant="outline" className="w-full">{t("auth.login")}</Button>
                </Link>
                <Link href="/register" className="flex" onClick={onNav}>
                  <Button className="w-full bg-primary text-primary-foreground hover:bg-primary/90">{t("auth.register")}</Button>
                </Link>
              </>
            ) : (
              <Link href="/login" title={t("auth.login")} onClick={onNav}
                className="flex justify-center text-muted-foreground hover:text-foreground p-2 rounded-md hover:bg-accent transition-colors">
                <UserCircle className="w-4 h-4" />
              </Link>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground dark">

      {/* ── Desktop Sidebar ─────────────────────────────────────────────────── */}
      <aside className={`${sidebarOpen ? "w-64" : "w-14"} border-r border-border bg-card hidden md:flex flex-col shrink-0 transition-all duration-200`}>
        <div className={`h-14 flex items-center border-b border-border shrink-0 ${sidebarOpen ? "px-4 gap-2" : "justify-center"}`}>
          {sidebarOpen && (
            <img src={gowinLogo} alt="GoWin" className="h-8 w-auto object-contain flex-1" />
          )}
          <button onClick={() => setSidebarOpen((v) => !v)}
            className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded-md hover:bg-accent"
            title={sidebarOpen ? t("shell.collapse_sidebar") : t("shell.expand_sidebar")}
            aria-label={sidebarOpen ? t("shell.collapse_sidebar") : t("shell.expand_sidebar")}>
            {sidebarOpen ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
          </button>
        </div>
        {SidebarNav({ open: sidebarOpen })}
      </aside>

      {/* ── Mobile Sidebar — Radix Sheet gives focus trap + Escape handling ─── */}
      <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] p-0 bg-card border-r border-border flex flex-col overflow-hidden md:hidden">
          <div className="h-14 flex items-center px-4 gap-2 border-b border-border shrink-0">
            <img src={gowinLogo} alt="GoWin" width={120} height={32} className="h-8 w-auto object-contain flex-1" />
          </div>
          {SidebarNav({ open: true, onNav: () => setMobileSidebarOpen(false) })}
        </SheetContent>
      </Sheet>

      {/* ── Main Content ─────────────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        {/* Normal sticky header — no zero-height overlay colliding with page content */}
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 px-4 md:px-6 bg-background/90 backdrop-blur-md border-b border-border/30">
          {/* Mobile: hamburger (left) */}
          <button className="md:hidden text-muted-foreground hover:text-foreground p-1.5 rounded-md hover:bg-accent shrink-0"
            onClick={() => setMobileSidebarOpen(true)}
            aria-label={t("shell.open_menu")} title={t("shell.open_menu")}>
            <Menu className="w-5 h-5" />
          </button>

          {/* Mobile: logo */}
          <div className="md:hidden flex items-center justify-center flex-1">
            <img src={gowinLogo} alt="GoWin" width={112} height={28} className="h-7 w-auto object-contain" />
          </div>

          <div className="flex items-center gap-3 md:flex-1 justify-end">
            {user && wallet && (
              <Link href="/wallet">
                <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-sm px-2.5 py-1 md:px-3 md:py-1.5 rounded-full border border-white/20 hover:bg-black/60 transition-colors cursor-pointer">
                  <Wallet className="w-4 h-4 text-primary" />
                  <span className="font-semibold text-sm flex items-center gap-1.5">
                    {Array.isArray((wallet as any).wallets) ? (
                      (wallet as any).wallets.map((w: any, i: number) => (
                        <span key={w.currency} className="flex items-center gap-1.5">
                          {i > 0 && <span className="text-white/40">·</span>}
                          <span className={w.currency === "CDF" ? "text-amber-400" : "text-emerald-400"}>
                            {formatMoney(w.balance, w.currency)}
                          </span>
                        </span>
                      ))
                    ) : (
                      <span className="text-emerald-400">{formatMoney((wallet as any).balance, (wallet as any).currency ?? "USD")}</span>
                    )}
                  </span>
                </div>
              </Link>
            )}
            {user && !isStaffRole && <NotificationBell />}
            {!betSlipOpen && !location.startsWith("/lottery") && (
              <button
                onClick={() => setBetSlipOpen(true)}
                className="hidden md:flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded-md hover:bg-accent relative"
                title={t("betslip.title")}
                aria-label={t("betslip.title")}
              >
                <PanelRightOpen className="w-5 h-5" />
                {selections.length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center leading-none">
                    {selections.length > 9 ? "9+" : selections.length}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overflow-x-hidden
          [&::-webkit-scrollbar]:w-1.5
          [&::-webkit-scrollbar-track]:bg-transparent
          [&::-webkit-scrollbar-thumb]:rounded-full
          [&::-webkit-scrollbar-thumb]:bg-yellow-400/70
          [&::-webkit-scrollbar-thumb:hover]:bg-yellow-400">
          <div className="px-4 pb-24 md:px-5 md:pb-6 lg:px-6 max-w-7xl mx-auto">
            {children}
          </div>
        </div>

        <footer className="shrink-0 border-t border-border bg-card/50 px-4 py-2 hidden md:block">
          <div className="flex items-center justify-center gap-3 text-[10px] text-muted-foreground">
            <span>© {new Date().getFullYear()} GoWin Sportsbook. {t("footer.rights")}</span>
            <span>·</span>
            <a href="/privacy" className="hover:text-muted-foreground transition-colors">{t("footer.privacy")}</a>
            <span>·</span>
            <a href="/terms" className="hover:text-muted-foreground transition-colors">{t("footer.terms")}</a>
            <span>·</span>
            <a href="/betting-rules" className="hover:text-muted-foreground transition-colors">{t("footer.betting_rules")}</a>
            <span>·</span>
            <a href="/responsible-gambling" className="hover:text-muted-foreground transition-colors">{t("footer.responsible_gambling")}</a>
          </div>
        </footer>
      </main>

      {/* ── Desktop Bet Slip (hidden on lottery pages) ───────────────────────── */}
      {betSlipOpen && !location.startsWith("/lottery") && (
        <aside className="w-80 border-l border-border bg-card hidden md:flex flex-col shrink-0">
          <BetSlipBody onToggle={() => setBetSlipOpen(false)} />
        </aside>
      )}

      {/* ── Mobile Bet Slip ─────────────────────────────────────────────────── */}
      <Sheet open={isMobile && betSlipOpen && !location.startsWith("/lottery")} onOpenChange={setBetSlipOpen}>
        <SheetContent side="right" className="w-full max-w-sm p-0 bg-card border-l border-border flex flex-col overflow-hidden md:hidden">
          <BetSlipBody onToggle={() => setBetSlipOpen(false)} />
        </SheetContent>
      </Sheet>

      {/* ── Mobile Floating Bet Slip Button ─────────────────────────────────── */}
      {isMobile && !betSlipOpen && !location.startsWith("/lottery") && selections.length > 0 && (
        <button
          onClick={() => setBetSlipOpen(true)}
          className="md:hidden fixed right-4 z-50 flex items-center gap-2 rounded-full bg-primary text-primary-foreground shadow-lg px-4 py-3 font-semibold active:scale-[0.98] transition-transform"
          style={{ bottom: "calc(3.5rem + env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
          aria-label={t("betslip.title")}
          title={t("betslip.title")}
        >
          <Ticket className="w-5 h-5" />
          <span className="text-sm">{t("betslip.title")}</span>
          <span className="min-w-5 h-5 px-1 rounded-full bg-primary-foreground text-primary text-[11px] font-bold flex items-center justify-center leading-none">
            {selections.length > 99 ? "99+" : selections.length}
          </span>
        </button>
      )}

      {/* ── Mobile Bottom Nav ────────────────────────────────────────────────── */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card md:hidden flex items-center h-14 px-1 safe-area-inset-bottom">
        <Link href="/"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
            ${location === "/" ? "text-primary" : "text-muted-foreground"}`}>
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t("nav.home")}</span>
        </Link>


        {user ? (
          <>
            <Link href="/history"
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
                ${location.startsWith("/history") ? "text-primary" : "text-muted-foreground"}`}>
              <History className="w-5 h-5" />
              <span className="text-[10px] font-medium">{t("nav.my_bets_short")}</span>
            </Link>
            <Link href="/wallet"
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
                ${location.startsWith("/wallet") ? "text-primary" : "text-muted-foreground"}`}>
              <Wallet className="w-5 h-5" />
              <span className="text-[10px] font-medium">{t("nav.wallet")}</span>
            </Link>
          </>
        ) : (
          <>
            <Link href="/results"
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
                ${location.startsWith("/results") ? "text-primary" : "text-muted-foreground"}`}>
              <CheckCircle2 className="w-5 h-5" />
              <span className="text-[10px] font-medium">{t("nav.results")}</span>
            </Link>
            <Link href="/login"
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
                ${location.startsWith("/login") ? "text-primary" : "text-muted-foreground"}`}>
              <UserCircle className="w-5 h-5" />
              <span className="text-[10px] font-medium">{t("auth.login")}</span>
            </Link>
          </>
        )}

        <Link
          href="/lottery"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors
            ${location.startsWith("/lottery") ? "text-primary" : "text-muted-foreground"}`}
        >
          <img src="/assets/lotto-ball.png" alt="Lotto" width={24} height={24} className="w-6 h-6 object-contain" />
          <span className="text-[10px] font-medium">{t("nav.lotto")}</span>
        </Link>

        {/* Logout (logged-in only) */}
        {user && (
          <button onClick={() => setLogoutConfirmOpen(true)}
            aria-label={t("nav.logout")}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-md transition-colors text-muted-foreground hover:text-destructive">
            <LogOut className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t("nav.logout")}</span>
          </button>
        )}
      </nav>

      {/* ── Logout Confirmation Dialog ───────────────────────────────────────── */}
      <AlertDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("auth.logout")}?</AlertDialogTitle>
            <AlertDialogDescription>{t("auth.logout_confirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("auth.logout_cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleLogout}
            >
              {t("auth.logout_yes")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Print / Save Bet Slip dialog ─────────────────────────────────────── */}
      <Dialog open={!!lastPlacedBet} onOpenChange={(o) => { if (!o) clearLastPlacedBet(); }}>
        {lastPlacedBet && (
          <DialogContent className="w-full max-w-sm space-y-5">
            <DialogTitle className="sr-only">{t("betslip.placed")}</DialogTitle>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="font-bold text-base">{t("betslip.placed")}</p>
                <p className="text-xs text-muted-foreground">
                  {t("admin.bets.code")}: <span className="font-mono font-bold">{lastPlacedBet.code || "—"}</span>
                </p>
              </div>
            </div>

            <div className="bg-accent/30 rounded-lg p-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("betslip.selections")}</span>
                <span className="font-medium">{lastPlacedBet.selections.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("betslip.total_odds")}</span>
                <span className="font-medium">{lastPlacedBet.totalOdds.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("betslip.stake")}</span>
                <span className="font-medium">{formatCurrency(lastPlacedBet.stake)}</span>
              </div>
              <Separator className="my-1" />
              <div className="flex justify-between font-bold">
                <span>{t("betslip.potential_win")}</span>
                <span className="text-primary">{formatCurrency(lastPlacedBet.potentialWin)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                className="h-11 gap-1.5 text-xs whitespace-nowrap px-3"
                onClick={() => { printBetSlip(lastPlacedBet, currency, exchangeRate); }}
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                {t("betslip.print")}
              </Button>
              <Button className="h-11" onClick={clearLastPlacedBet}>
                {t("common.done")}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

    </div>
  );
}
