import { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePlaceBet, getGetMyWalletQueryKey, getGetMyBetsQueryKey } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import type { BetSelectionInput } from "@workspace/api-client-react";
import { useAuth } from "./AuthContext";
import { useSiteSettings } from "./SiteSettingsContext";
import { useLiveSocketContext } from "./LiveSocketContext";
import { friendlyError } from "@/lib/friendlyError";

// ── Win Bonus types ────────────────────────────────────────────────────────────

export interface WinBonusTier {
  selections: number;
  bonusPercent: number;
}

export interface WinBonusConfig {
  enabled: boolean;
  title: string;
  description: string;
  minQualifyingSelections: number;
  maxSelections: number;
  minQualifyingOdds: number;
  maxPayout: number;
  bonusTable: WinBonusTier[];
}

// ── Client-side bonus calculation (mirrors server logic) ───────────────────────

function getBonusPercentage(qualifyingSelections: number, config: WinBonusConfig): number {
  if (qualifyingSelections < config.minQualifyingSelections) return 0;
  const sorted = [...config.bonusTable].sort((a, b) => a.selections - b.selections);
  let bonusPercent = 0;
  for (const entry of sorted) {
    if (qualifyingSelections >= entry.selections) bonusPercent = entry.bonusPercent;
  }
  return bonusPercent;
}

interface BetSlipItem extends BetSelectionInput {
  fixtureName: string;
  marketName: string;
  competitionName?: string;
  startTime?: string;
  fixtureStatus?: string;
  scoreHome?: number | null;
  scoreAway?: number | null;
}

export interface PlacedBetDetails {
  code: string;
  stake: number;
  totalOdds: number;
  potentialWin: number;
  currency: "USD" | "CDF";
  bonusPercentage: number;
  bonusAmount: number;
  baseWin: number;
  qualifyingSelections: number;
  selections: BetSlipItem[];
  placedAt: Date;
}

interface BetSlipContextType {
  selections: BetSlipItem[];
  addSelection: (item: BetSlipItem) => void;
  removeSelection: (oddsId: number) => void;
  clearSlip: () => void;
  stake: number;
  setStake: (amount: number) => void;
  betCurrency: "USD" | "CDF";
  setBetCurrency: (currency: "USD" | "CDF") => void;
  totalOdds: number;
  potentialWin: number;
  isMaxWinCapped: boolean;
  // Win Bonus
  winBonusConfig: WinBonusConfig | null;
  qualifyingSelections: number;
  bonusPercentage: number;
  baseWin: number;
  bonusAmount: number;
  isWinBonusActive: boolean;
  // Actions
  placeBet: () => Promise<void>;
  isPlacing: boolean;
  bookBet: () => Promise<string | null>;
  isBooking: boolean;
  loadBooking: (code: string) => Promise<{ loaded: number; skipped: number }>;
  // Share / Replay a placed bet from history
  shareBet: (betId: number) => Promise<string | null>;
  isSharing: boolean;
  replayBet: (betId: number) => Promise<{ loaded: number; skipped: number }>;
  lastPlacedBet: PlacedBetDetails | null;
  clearLastPlacedBet: () => void;
}

const BetSlipContext = createContext<BetSlipContextType | undefined>(undefined);

const DEFAULT_MAX_SELECTIONS = 50;
const STORAGE_PREFIX = "gowin.betslip.v1";

interface PersistedBetSlip {
  selections: BetSlipItem[];
  stake: number;
  betCurrency?: "USD" | "CDF";
}

function isValidBetSlipItem(s: any): s is BetSlipItem {
  return (
    s && typeof s === "object" &&
    Number.isFinite(s.oddsId) &&
    Number.isFinite(s.fixtureId) &&
    typeof s.market === "string" &&
    typeof s.selection === "string" &&
    Number.isFinite(s.odds) && s.odds > 0 &&
    typeof s.fixtureName === "string"
  );
}

function loadPersistedSlip(storageKey: string): PersistedBetSlip {
  if (typeof window === "undefined") return { selections: [], stake: 0 };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { selections: [], stake: 0 };
    const parsed = JSON.parse(raw);
    return {
      selections: Array.isArray(parsed.selections) ? parsed.selections.filter(isValidBetSlipItem) : [],
      stake: Number.isFinite(parsed.stake) && parsed.stake >= 0 ? parsed.stake : 0,
      betCurrency: parsed.betCurrency === "CDF" ? "CDF" : "USD",
    };
  } catch {
    return { selections: [], stake: 0, betCurrency: "USD" };
  }
}

export function BetSlipProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // Scope persistence per-user (falls back to a shared "guest" slip) so switching
  // accounts on the same device never leaks another user's selections/stake.
  const storageKey = `${STORAGE_PREFIX}.${(user as any)?.id ?? "guest"}`;
  const persisted = loadPersistedSlip(storageKey);
  const [selections, setSelections] = useState<BetSlipItem[]>(persisted.selections);
  const [stake, setStake] = useState<number>(persisted.stake);
  const [betCurrency, setBetCurrency] = useState<"USD" | "CDF">(persisted.betCurrency ?? "USD");
  const [isBooking, setIsBooking] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [lastPlacedBet, setLastPlacedBet] = useState<PlacedBetDetails | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { formatCurrency, formatMoney, maxWin: siteMaxWin, exchangeRate, t } = useSiteSettings();

  // ── Live bet slip synchronization ─────────────────────────────────────────────
  // Keep a ref so we can read current selections inside the effect without
  // making it a dependency (which would cause infinite re-runs).
  const selectionsRef = useRef<BetSlipItem[]>([]);
  useEffect(() => { selectionsRef.current = selections; }, [selections]);

  // Auto-remove events that have started from unplaced coupons.
  useEffect(() => {
    const prune = () => {
      const now = Date.now();
      setSelections((prev) => {
        const next = prev.filter((s) => {
          if (s.fixtureStatus === "live" || s.fixtureStatus === "finished" || s.fixtureStatus === "cancelled") return false;
          if (s.startTime && new Date(s.startTime).getTime() <= now) return false;
          return true;
        });
        return next.length === prev.length ? prev : next;
      });
    };
    prune();
    const t = setInterval(prune, 15000);
    return () => clearInterval(t);
  }, []);

  const { latestOddsUpdate } = useLiveSocketContext();

  useEffect(() => {
    if (!latestOddsUpdate || selectionsRef.current.length === 0) return;

    // Build a flat oddsId → { value, suspended } map from this update
    const updatedOdds = new Map<number, { value: number; suspended: boolean }>();
    for (const { markets } of latestOddsUpdate.updates) {
      for (const market of markets) {
        for (const odd of market.odds) {
          updatedOdds.set(odd.id, { value: odd.oddsValue, suspended: market.suspended });
        }
      }
    }

    const messages: string[] = [];
    const suspendedLabels: string[] = [];

    const next = selectionsRef.current.map((sel) => {
      const updated = updatedOdds.get(sel.oddsId);
      if (!updated) return sel;
      if (updated.suspended) {
        suspendedLabels.push(sel.selection);
        return sel; // keep in slip but bet placement will be blocked server-side
      }
      if (Math.abs(updated.value - sel.odds) > 0.001) {
        const dir = updated.value > sel.odds ? "▲" : "▼";
        messages.push(`${sel.selection}: ${sel.odds.toFixed(2)} ${dir} ${updated.value.toFixed(2)}`);
        return { ...sel, odds: updated.value };
      }
      return sel;
    });

    const hasOddsChanges = messages.length > 0;
    const hasSuspensions = suspendedLabels.length > 0;

    if (hasOddsChanges) {
      setSelections(next);
      toast({
        title: "Bet slip odds updated",
        description: messages.slice(0, 3).join(" · "),
      });
    }
    if (hasSuspensions) {
      toast({
        title: "Market temporarily suspended",
        description: `${suspendedLabels.slice(0, 3).join(", ")} — betting paused`,
        variant: "destructive",
      });
    }
  }, [latestOddsUpdate?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load the persisted slip for this user once we know who they are (or that they're a guest).
  const loadedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (loadedKeyRef.current === storageKey) return;
    loadedKeyRef.current = storageKey;
    const initial = loadPersistedSlip(storageKey);
    setSelections(initial.selections);
    setStake(initial.stake);
  }, [storageKey]);

  // Persist selections & stake so they survive navigation and page refreshes.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ selections, stake, betCurrency }));
    } catch {
      // localStorage unavailable (private mode / quota) — betslip just won't persist
    }
  }, [storageKey, selections, stake, betCurrency]);

  const placeBetMutation = usePlaceBet();

  // ── Win Bonus config ──────────────────────────────────────────────────────────
  const { data: winBonusConfig } = useQuery<WinBonusConfig>({
    queryKey: ["win-bonus-config"],
    queryFn: () => fetch("/api/win-bonus").then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });

  const maxSelections = winBonusConfig?.maxSelections ?? DEFAULT_MAX_SELECTIONS;

  const addSelection = (item: BetSlipItem) => {
    if (item.fixtureStatus === "live" || item.fixtureStatus === "finished" || item.fixtureStatus === "cancelled") {
      toast({
        title: t("betslip.unavailable"),
        description: t("betslip.events_started"),
        variant: "destructive",
      });
      return;
    }
    if (item.startTime && new Date(item.startTime).getTime() <= Date.now()) {
      toast({
        title: t("betslip.unavailable"),
        description: t("betslip.events_started"),
        variant: "destructive",
      });
      return;
    }
    // Check against the current value outside the updater — side effects such as
    // toasts must never run inside a React state updater (they can run twice in StrictMode).
    const filtered = selections.filter((s) => s.fixtureId !== item.fixtureId);
    if (filtered.length >= maxSelections) {
      toast({
        title: "Maximum selections reached",
        description: `Maximum of ${maxSelections} selections allowed.`,
        variant: "destructive",
      });
      return;
    }
    setSelections([...filtered, item]);
  };

  const removeSelection = useCallback((oddsId: number) => {
    setSelections((prev) => prev.filter((s) => s.oddsId !== oddsId));
  }, []);

  const clearSlip = useCallback(() => {
    setSelections([]);
    setStake(0);
  }, []);

  // ── Odds & bonus calculations ─────────────────────────────────────────────────
  const totalOdds = selections.reduce((acc, curr) => acc * curr.odds, 1);
  const baseWin = stake * totalOdds;

  const minQualifyingOdds = winBonusConfig?.minQualifyingOdds ?? 1.4;
  const qualifyingSelections =
    selections.length >= 2
      ? selections.filter((s) => s.odds > minQualifyingOdds).length
      : 0;

  const bonusPercentage =
    winBonusConfig?.enabled && selections.length >= 2
      ? getBonusPercentage(qualifyingSelections, winBonusConfig ?? { minQualifyingSelections: 10, bonusTable: [], enabled: false, title: "", description: "", maxSelections: 50, minQualifyingOdds: 1.4, maxPayout: 1_000_000 })
      : 0;

  const rawBonusAmount = baseWin * (bonusPercentage / 100);
  const baseMaxPayoutUsd = winBonusConfig?.maxPayout ?? siteMaxWin;
  const effectiveMaxPayout = betCurrency === "CDF" ? baseMaxPayoutUsd * exchangeRate : baseMaxPayoutUsd;
  const rawPotentialWin = baseWin + rawBonusAmount;
  const potentialWin = Math.min(rawPotentialWin, effectiveMaxPayout);
  const isMaxWinCapped = rawPotentialWin > effectiveMaxPayout;

  // Clamp bonus amount if payout is capped
  const bonusAmount = isMaxWinCapped ? Math.max(0, potentialWin - baseWin) : rawBonusAmount;
  const isWinBonusActive = bonusPercentage > 0;

  // ── Place bet ─────────────────────────────────────────────────────────────────
  const placeBet = async () => {
    if (!user) {
      toast({ title: friendlyError("Authentication Required"), description: friendlyError("Please login to place a bet."), variant: "destructive" });
      return;
    }
    if (!(user as any).phoneNumber) {
      toast({ title: friendlyError("Phone number required"), description: friendlyError("Go to your Profile and add a mobile number before placing bets."), variant: "destructive" });
      return;
    }
    if (selections.length === 0 || stake <= 0) return;

    try {
      const result = await placeBetMutation.mutateAsync({
        data: {
          stake,
          currency: betCurrency,
          selections: selections.map(({ oddsId, fixtureId, market, selection, odds }) => ({
            oddsId, fixtureId, market, selection, odds,
          })),
        } as any,
      });

      const placedCurrency = ((result as any).currency === "CDF" ? "CDF" : betCurrency) as "USD" | "CDF";
      const placed: PlacedBetDetails = {
        code: (result as any).code || "",
        stake: Number((result as any).stake ?? stake),
        totalOdds: Number((result as any).totalOdds ?? (selections.length > 0 ? totalOdds : 0)),
        potentialWin: Number((result as any).potentialWin ?? potentialWin),
        currency: placedCurrency,
        bonusPercentage: Number((result as any).bonusPercentage ?? bonusPercentage),
        bonusAmount: Number((result as any).bonusAmount ?? bonusAmount),
        baseWin: Number((result as any).baseWin ?? baseWin),
        qualifyingSelections: Number((result as any).qualifyingSelections ?? qualifyingSelections),
        selections: [...selections],
        placedAt: new Date(),
      };
      setLastPlacedBet(placed);

      const winMsg = isWinBonusActive
        ? `Potential win: ${formatMoney(placed.potentialWin, placedCurrency)} (incl. ${bonusPercentage}% bonus!)`
        : `Potential win: ${formatMoney(placed.potentialWin, placedCurrency)}`;

      toast({ title: friendlyError("Bet Placed Successfully"), description: winMsg, variant: "success" });
      // A bet debits the wallet and adds a row to "My Bets" — refresh both caches
      // immediately so the balance shown in the shell is never stale.
      queryClient.invalidateQueries({ queryKey: getGetMyWalletQueryKey() });
      queryClient.invalidateQueries({ queryKey: ["/api/wallet"] });
      queryClient.invalidateQueries({ queryKey: getGetMyBetsQueryKey() });
      queryClient.invalidateQueries({ queryKey: ["myBets"] });
      clearSlip();
    } catch (err: any) {
      toast({ title: friendlyError("Failed to place bet"), description: friendlyError(err, "An error occurred."), variant: "destructive" });
    }
  };

  // ── Book bet ──────────────────────────────────────────────────────────────────
  const bookBet = async (): Promise<string | null> => {
    if (selections.length === 0) return null;
    setIsBooking(true);
    try {
      const res = await fetch("/api/bet-bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selections }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to book bet");
      }
      const data = await res.json();
      return data.code as string;
    } catch (err: any) {
      toast({ title: friendlyError("Booking failed"), description: friendlyError(err), variant: "destructive" });
      return null;
    } finally {
      setIsBooking(false);
    }
  };

  // ── Load booking ──────────────────────────────────────────────────────────────
  // Finished/cancelled fixtures are silently skipped — only upcoming + live are loaded.
  const loadBooking = async (code: string): Promise<{ loaded: number; skipped: number }> => {
    const res = await fetch(`/api/bet-bookings/${encodeURIComponent(code.trim().toUpperCase())}`);
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Booking not found");
    }
    const data = await res.json();
    const all: any[] = data.selections ?? [];

    // Filter out events that have already started or finished.
    const now = Date.now();
    const loadable = all.filter((s: any) => {
      const status = s.fixture?.status ?? s.fixtureStatus;
      const startTime = s.fixture?.startTime ?? s.startTime;
      if (status !== "upcoming") return false;
      if (startTime && new Date(startTime).getTime() <= now) return false;
      return true;
    });
    const skipped = all.length - loadable.length;

    const items: BetSlipItem[] = loadable.map((s: any) => ({
      oddsId: s.oddsId,
      fixtureId: s.fixtureId,
      market: s.market,
      selection: s.selection,
      odds: s.odds,
      fixtureName: s.fixtureName || "Unknown Fixture",
      marketName: s.market,
      competitionName: s.competitionName,
      startTime: s.startTime,
    }));
    setSelections(items);

    if (skipped > 0) {
      toast({
        title: skipped === all.length ? "All events have already played" : `${skipped} event${skipped !== 1 ? "s" : ""} skipped`,
        description: skipped === all.length
          ? "No selections were loaded — all events on this ticket have already played."
          : `${skipped} event${skipped !== 1 ? "s" : ""} already played and skipped. ${items.length} selection${items.length !== 1 ? "s" : ""} loaded.`,
        variant: skipped === all.length ? "destructive" : undefined,
      });
    }

    return { loaded: items.length, skipped };
  };

  // ── Share a placed bet ────────────────────────────────────────────────────────
  // Creates a booking code from a placed bet's selections (upcoming/live only).
  const shareBet = async (betId: number): Promise<string | null> => {
    setIsSharing(true);
    try {
      const token = localStorage.getItem("gowin_token");
      const res = await fetch(`/api/bets/${betId}/share`, {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to share bet");
      }
      const data = await res.json();
      return data.code as string;
    } catch (err: any) {
      toast({ title: friendlyError("Share failed"), description: friendlyError(err), variant: "destructive" });
      return null;
    } finally {
      setIsSharing(false);
    }
  };

  // ── Replay a placed bet ───────────────────────────────────────────────────────
  // Loads only selections whose fixture has NOT yet started (upcoming) into the
  // current bet slip so the user can place a fresh bet without re-selecting manually.
  const replayBet = async (betId: number): Promise<{ loaded: number; skipped: number }> => {
    try {
      const token = localStorage.getItem("gowin_token");
      const res = await fetch(`/api/bets/${betId}/share`, {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to load bet");
      }
      const data = await res.json();

      // Replay = upcoming only (not live — you can't place a pre-match bet on a live fixture)
      const all: any[] = data.selections ?? [];
      const upcoming = all.filter((s: any) => s.fixtureStatus === "upcoming");
      const skipped = all.length - upcoming.length;

      if (upcoming.length === 0) {
        toast({
          title: friendlyError("Nothing to replay"),
          description: "All available events are already live or have finished — there are no upcoming fixtures to load.",
          variant: "destructive",
        });
        return { loaded: 0, skipped: all.length };
      }

      const items: BetSlipItem[] = upcoming.map((s: any) => ({
        oddsId: s.oddsId,
        fixtureId: s.fixtureId,
        market: s.market,
        selection: s.selection,
        odds: s.odds,
        fixtureName: s.fixtureName || "Unknown Fixture",
        marketName: s.market,
        competitionName: s.competitionName,
        startTime: s.startTime,
      }));
      setSelections(items);

      const liveLabel = skipped > 0 ? ` · ${skipped} live/played event${skipped !== 1 ? "s" : ""} skipped` : "";
      toast({
        title: friendlyError("Bet slip reloaded"),
        description: `${items.length} selection${items.length !== 1 ? "s" : ""} loaded${liveLabel}`,
      });
      return { loaded: items.length, skipped };
    } catch (err: any) {
      toast({ title: friendlyError("Replay failed"), description: friendlyError(err), variant: "destructive" });
      return { loaded: 0, skipped: 0 };
    }
  };

  const clearLastPlacedBet = () => setLastPlacedBet(null);

  return (
    <BetSlipContext.Provider
      value={{
        selections,
        addSelection,
        removeSelection,
        clearSlip,
        stake,
        setStake,
        betCurrency,
        setBetCurrency,
        totalOdds: selections.length > 0 ? totalOdds : 0,
        potentialWin: selections.length > 0 ? potentialWin : 0,
        isMaxWinCapped: selections.length > 0 ? isMaxWinCapped : false,
        winBonusConfig: winBonusConfig ?? null,
        qualifyingSelections,
        bonusPercentage,
        baseWin: selections.length > 0 ? baseWin : 0,
        bonusAmount: selections.length > 0 ? bonusAmount : 0,
        isWinBonusActive: selections.length > 0 ? isWinBonusActive : false,
        placeBet,
        isPlacing: placeBetMutation.isPending,
        bookBet,
        isBooking,
        loadBooking,
        shareBet,
        isSharing,
        replayBet,
        lastPlacedBet,
        clearLastPlacedBet,
      }}
    >
      {children}
    </BetSlipContext.Provider>
  );
}

export function useBetSlip() {
  const context = useContext(BetSlipContext);
  if (context === undefined) {
    throw new Error("useBetSlip must be used within a BetSlipProvider");
  }
  return context;
}
