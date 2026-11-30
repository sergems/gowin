import { createContext, useContext, useEffect, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { translate, formatCurrencyValue, parseCurrencyInput, type Language, type TranslationKey } from "@/lib/i18n";

interface SiteSettings {
  currency: string;
  language: Language;
  exchangeRate: number;
  maxWin: number;
}

interface SiteSettingsContextValue {
  currency: string;
  language: Language;
  exchangeRate: number;
  maxWin: number;
  t: (key: TranslationKey) => string;
  formatCurrency: (amount: number | string) => string;
  // Format an amount in its native wallet/bet currency (no conversion).
  formatMoney: (amount: number | string, moneyCurrency?: "USD" | "CDF" | string) => string;
  // Use for amounts tied to a historical record (a placed bet, a past transaction) that
  // stored its own exchangeRate snapshot — pass that snapshot so the displayed CDF value
  // never drifts if the site-wide rate changes later. Falls back to the live rate when
  // `rateOverride` is null/undefined (e.g. legacy records with no stored snapshot).
  formatCurrencyAt: (amount: number | string, rateOverride?: number | string | null) => string;
  parseAmount: (amount: number | string) => number;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue>({
  currency: "USD",
  language: "en",
  exchangeRate: 2800,
  maxWin: 1_000_000,
  t: (key) => key,
  formatCurrency: (amount) => `${Number(amount).toFixed(2)}`,
  formatMoney: (amount, moneyCurrency = "USD") => moneyCurrency === "CDF" ? `${Number(amount).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CDF` : `$${Number(amount).toFixed(2)}`,
  formatCurrencyAt: (amount) => `${Number(amount).toFixed(2)}`,
  parseAmount: (amount) => Number(amount),
});

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery<SiteSettings>({
    queryKey: ["/api/site-settings"],
    queryFn: async () => {
      const res = await fetch("/api/site-settings");
      if (!res.ok) return { currency: "USD", language: "en" as Language, exchangeRate: 2800, maxWin: 1_000_000 };
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const currency = data?.currency ?? "USD";
  const language: Language = data?.language ?? "en";
  const exchangeRate = data?.exchangeRate ?? 2800;
  const maxWin = data?.maxWin ?? 1_000_000;

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = (key: TranslationKey) => translate(key, language);
  const formatCurrency = (amount: number | string) =>
    formatCurrencyValue(Number(amount), currency, language, exchangeRate);
  const formatMoney = (amount: number | string, moneyCurrency: "USD" | "CDF" | string = "USD") => {
    const n = Number(amount);
    const safe = Number.isFinite(n) ? n : 0;
    if (moneyCurrency === "CDF") return `${safe.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CDF`;
    return `$${safe.toFixed(2)}`;
  };
  const formatCurrencyAt = (amount: number | string, rateOverride?: number | string | null) => {
    const rate = rateOverride !== undefined && rateOverride !== null && Number(rateOverride) > 0
      ? Number(rateOverride)
      : exchangeRate;
    return formatCurrencyValue(Number(amount), currency, language, rate);
  };
  // Converts a value the user typed while viewing the site in the active currency
  // back into the USD figure the backend expects (legacy USD-only flows).
  const parseAmount = (amount: number | string) =>
    parseCurrencyInput(Number(amount), currency, exchangeRate);

  return (
    <SiteSettingsContext.Provider value={{ currency, language, exchangeRate, maxWin, t, formatCurrency, formatMoney, formatCurrencyAt, parseAmount }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}
