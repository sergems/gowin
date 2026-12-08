import { useState, useEffect, Suspense, lazy } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { SUPPORTED_CURRENCIES, SUPPORTED_LANGUAGES } from "@/lib/i18n";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  RefreshCw, CheckCircle2, AlertTriangle,
  Eye, EyeOff, FlaskConical, Mail, Send, Shield, ShieldCheck, ShieldOff,
  Globe, Lock, Smartphone, Copy, ChevronDown, ChevronRight,
  Clock, BarChart3, TrendingUp, Wallet, Share2, Sparkles,
} from "lucide-react";
import { format } from "date-fns";
import { friendlyError } from "@/lib/friendlyError";

interface AdminSettings {
  hasApiKey: boolean;
  lastSync: string;
  syncStatus: string;
  syncSummary: string;
}

interface EmailSettings {
  host: string;
  port: string;
  user: string;
  hasPass: boolean;
  secure: boolean;
  from: string;
  appUrl: string;
  configured: boolean;
}

// One card family. In compact mode only the card name (and a short status)
// is shown until the user expands the card it needs.
function SettingCard({
  id,
  label,
  icon,
  summary,
  compact,
  children,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  summary?: React.ReactNode;
  compact: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!compact) return <Card data-settings-section={id}>{children}</Card>;

  return (
    <Card data-settings-section={id}>
      <CardHeader className="py-3">
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <button
            type="button"
            className="flex items-center gap-2 text-left hover:text-primary transition-colors"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
          >
            {icon}
            <span>{label}</span>
            {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          </button>
          {summary && <span className="text-xs font-normal text-muted-foreground shrink-0">{summary}</span>}
        </CardTitle>
      </CardHeader>
      {open && <div className="settings-compact-body">{children}</div>}
    </Card>
  );
}


// Admin sections that used to be standalone pages, now embedded under Settings.
const FixtureUpdateSection = lazy(() => import("@/pages/admin/fixture-update"));
const ApiMonitorSection = lazy(() => import("@/pages/admin/ApiMonitorPage"));
const UpMarketsSection = lazy(() => import("@/pages/admin/up-markets"));
const CashOutSection = lazy(() => import("@/pages/admin/cash-out"));
const ReferralSection = lazy(() => import("@/pages/admin/referral"));
const WinBonusSection = lazy(() => import("@/pages/admin/win-bonus"));

export default function AdminSettings() {
  const { token } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { currency: activeCurrency, language: activeLanguage } = useSiteSettings();
  const [compactView, setCompactView] = useState(true);

  // â”€â”€ Site Settings state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const { exchangeRate: activeExchangeRate, maxWin: activeMaxWin } = useSiteSettings();
  const [siteCurrency, setSiteCurrency] = useState(activeCurrency);
  const [siteLanguage, setSiteLanguage] = useState(activeLanguage);
  const [exchangeRate, setExchangeRate] = useState(String(activeExchangeRate));
  const [maxWin, setMaxWin] = useState(String(activeMaxWin));
  const [isFetchingRate, setIsFetchingRate] = useState(false);

  // â”€â”€ JWT Secret state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [jwtSecretInput, setJwtSecretInput] = useState("");
  const [showJwtSecret, setShowJwtSecret] = useState(false);

  // â”€â”€ API Key state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [newKey, setNewKey] = useState("");

  // â”€â”€ SMTP / Email state â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpFrom, setSmtpFrom] = useState("");
  const [appUrl, setAppUrl] = useState("");
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState("");
  const [smtpLoaded, setSmtpLoaded] = useState(false);

  // â”€â”€ Queries â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const { data: settings } = useQuery<AdminSettings>({
    queryKey: ["/api/admin/settings"],
    queryFn: async () => {
      const res = await fetch("/api/admin/settings", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    refetchInterval: 60_000,
  });

  const { data: jwtStatus } = useQuery<{ isSet: boolean }>({
    queryKey: ["/api/admin/jwt-secret"],
    queryFn: async () => {
      const res = await fetch("/api/admin/jwt-secret", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
  });

  const { data: emailSettings } = useQuery<EmailSettings>({
    queryKey: ["/api/admin/email-settings"],
    queryFn: async () => {
      const res = await fetch("/api/admin/email-settings", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
  });

  useEffect(() => {
    if (emailSettings && !smtpLoaded) {
      setSmtpHost(emailSettings.host);
      setSmtpPort(emailSettings.port || "587");
      setSmtpUser(emailSettings.user);
      setSmtpPass(emailSettings.hasPass ? "â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢" : "");
      setSmtpSecure(emailSettings.secure);
      setSmtpFrom(emailSettings.from);
      setAppUrl(emailSettings.appUrl);
      setSmtpLoaded(true);
    }
  }, [emailSettings, smtpLoaded]);

  // â”€â”€ Mutations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const saveJwtSecretMutation = useMutation({
    mutationFn: async (secret: string) => {
      const res = await fetch("/api/admin/jwt-secret", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ secret }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "Secret JWT enregistrÃ©", description: "Le secret a Ã©tÃ© mis Ã  jour en mÃ©moire et en base de donnÃ©es.", variant: "success" });
      setJwtSecretInput("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/jwt-secret"] });
    },
    onError: (e: any) => toast({ title: "Erreur", description: friendlyError(e), variant: "destructive" }),
  });

  const saveKeyMutation = useMutation({
    mutationFn: async (apiKey: string) => {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ apiKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "API key saved", variant: "success" });
      setNewKey("");
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings"] });
    },
    onError: (e: any) => toast({ title: friendlyError("Save failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const saveEmailMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/email-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          host: smtpHost, port: smtpPort, user: smtpUser, pass: smtpPass,
          secure: smtpSecure, from: smtpFrom, appUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "Email settings saved", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/email-settings"] });
    },
    onError: (e: any) => toast({ title: friendlyError("Save failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const testEmailMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/email-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to: testEmailTo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    onSuccess: () => toast({ title: "Test email sent", description: `Check inbox at ${testEmailTo}` }),
    onError: (e: any) => toast({ title: friendlyError("Test failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const [syncingSport, setSyncingSport] = useState<string | null>(null);

  const syncMutation = useMutation({
    mutationFn: async (sport?: string) => {
      setSyncingSport(sport ?? "all");
      const res = await fetch("/api/admin/sync-fixtures", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: sport ? JSON.stringify({ sport }) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? data.detail ?? "Sync failed");
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "Sync complete", description: `${data.imported} new, ${data.updated} updated.` });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/fixtures"] });
    },
    onError: (e: any) => toast({ title: friendlyError("Sync failed"), description: friendlyError(e), variant: "destructive" }),
    onSettled: () => setSyncingSport(null),
  });

  // â”€â”€ Site Settings mutation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const saveSiteSettingsMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/site-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currency: siteCurrency, language: siteLanguage, exchangeRate: parseFloat(exchangeRate) || 2800, maxWin: parseFloat(maxWin) || 1000000 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "Site settings saved", description: "Currency and language updated site-wide.", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["/api/site-settings"] });
    },
    onError: (e: any) => toast({ title: friendlyError("Save failed"), description: friendlyError(e), variant: "destructive" }),
  });

  // â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const isSyncing = syncMutation.isPending || settings?.syncStatus === "syncing";

  const SPORTS = [
    { key: "football",   label: "Football",   icon: "" },
    { key: "basketball", label: "Basketball", icon: "ðŸ€" },
    { key: "tennis",     label: "Tennis",     icon: "ðŸŽ¾" },
    { key: "cricket",    label: "Cricket",    icon: "ðŸ" },
  ];
  return (
    <div className="space-y-4 sm:space-y-6 max-w-2xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight mb-2">Settings</h1>
          <p className="text-muted-foreground">Manage site configuration, API integrations and payment settings</p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">Compact view</span>
          <Switch checked={compactView} onCheckedChange={setCompactView} aria-label="Toggle compact settings view" />
        </div>
      </div>

      {/* â”€â”€ Site Settings â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <SettingCard id="site" label="Site Settings" icon={<Globe className="w-4 h-4" />} summary={`${activeCurrency} Â· ${activeLanguage}`} compact={compactView}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="w-4 h-4" /> Site Settings
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Currency</Label>
              <select
                value={siteCurrency}
                onChange={(e) => setSiteCurrency(e.target.value)}
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Language</Label>
              <div className="flex gap-2 pt-1">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => setSiteLanguage(lang.code as "en" | "fr")}
                    className={`flex-1 py-2 rounded-md text-sm font-semibold border transition-colors ${
                      siteLanguage === lang.code
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-accent/50 text-muted-foreground border-border hover:bg-accent"
                    }`}
                  >
                    {lang.flag} {lang.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Exchange rate â€” shown when CDF is selected or when rate is non-default */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                Exchange Rate (1 USD = ? CDF)
              </Label>
              <button
                onClick={async () => {
                  setIsFetchingRate(true);
                  try {
                    const res = await fetch("/api/kelpay/exchange-rate");
                    if (!res.ok) throw new Error("Failed to fetch rate");
                    const data = await res.json();
                    setExchangeRate(String(Math.round(data.rate)));
                    toast({ title: "Live rate fetched", description: `1 USD = ${Math.round(data.rate).toLocaleString()} CDF` });
                  } catch {
                    toast({ title: "Could not fetch live rate", description: "Check your internet connection.", variant: "destructive" });
                  } finally {
                    setIsFetchingRate(false);
                  }
                }}
                disabled={isFetchingRate}
                className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isFetchingRate ? "animate-spin" : ""}`} />
                {isFetchingRate ? "Fetchingâ€¦" : "Fetch live rate"}
              </button>
            </div>
            <Input
              type="number"
              min="1"
              step="1"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(e.target.value)}
              placeholder="e.g. 2800"
            />
            <p className="text-xs text-muted-foreground">
              All balances are stored in USD. This rate is used to display amounts in CDF across the site.
            </p>
          </div>

          {/* Max Win */}
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground uppercase tracking-wider">
              Max Win (per bet slip)
            </Label>
            <Input
              type="number"
              min="1"
              step="1"
              value={maxWin}
              onChange={(e) => setMaxWin(e.target.value)}
              placeholder="e.g. 1000000"
            />
            <p className="text-xs text-muted-foreground">
              Maximum payout a player can win from a single bet slip, in USD. Bets that would exceed this are capped at this amount.
            </p>
          </div>

          <Button
            onClick={() => saveSiteSettingsMutation.mutate()}
            disabled={saveSiteSettingsMutation.isPending}
            className="w-full gap-2"
          >
            {saveSiteSettingsMutation.isPending ? <><RefreshCw className="w-4 h-4 animate-spin" /> Savingâ€¦</> : "Save Site Settings"}
          </Button>
        </CardContent>
      </SettingCard>

      {/* â”€â”€ JWT Secret â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <SettingCard id="jwt" label="JWT Secret" icon={<Lock className="w-4 h-4" />} summary={jwtStatus?.isSet ? "Configured" : "Missing"} compact={compactView}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="w-4 h-4" /> Secret JWT (Authentification)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-lg bg-accent/30 border border-border">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Statut</p>
              <p className="text-sm font-medium">
                {jwtStatus?.isSet ? "Secret configurÃ©" : "Non configurÃ©"}
              </p>
            </div>
            {jwtStatus?.isSet ? (
              <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3" /> Actif
              </Badge>
            ) : (
              <Badge variant="outline" className="text-amber-500 border-amber-500/40 flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3" /> Requis
              </Badge>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="jwtSecret" className="text-xs text-muted-foreground uppercase tracking-wider">
              {jwtStatus?.isSet ? "Mettre Ã  jour le secret" : "DÃ©finir le secret JWT"}
            </Label>
            <div className="flex gap-3">
              <div className="relative flex-1">
                <Input
                  id="jwtSecret"
                  type={showJwtSecret ? "text" : "password"}
                  placeholder="Minimum 16 caractÃ¨res"
                  value={jwtSecretInput}
                  onChange={(e) => setJwtSecretInput(e.target.value)}
                  className="font-mono pr-10"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  onClick={() => setShowJwtSecret(!showJwtSecret)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                >
                  {showJwtSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
              <Button
                onClick={() => saveJwtSecretMutation.mutate(jwtSecretInput)}
                disabled={jwtSecretInput.trim().length < 16 || saveJwtSecretMutation.isPending}
                className="shrink-0"
              >
                {saveJwtSecretMutation.isPending ? "Enregistrementâ€¦" : "Enregistrer"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              ClÃ© secrÃ¨te utilisÃ©e pour signer et vÃ©rifier les tokens JWT. Modifiez-la uniquement si nÃ©cessaire â€” cela invalide toutes les sessions actives.
            </p>
          </div>
        </CardContent>
      </SettingCard>

      {/* â”€â”€ Email / SMTP â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <SettingCard id="email" label="Email / SMTP" icon={<Mail className="w-4 h-4" />} summary={emailSettings?.configured ? "Configured" : "Not set"} compact={compactView}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Mail className="w-4 h-4" /> Email Settings (SMTP)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Status banner */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-accent/30 border border-border">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Email Status</p>
              <p className="text-sm font-medium">
                {emailSettings?.configured ? "Email notifications active" : "Not configured"}
              </p>
            </div>
            {emailSettings?.configured ? (
              <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3" /> Active
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground flex items-center gap-1.5">
                <ShieldOff className="w-3 h-3" /> Inactive
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-2">
              <Label htmlFor="smtpHost" className="text-xs text-muted-foreground">
                SMTP Host <span className="text-destructive">*</span>
              </Label>
              <Input id="smtpHost" placeholder="smtp.gmail.com" value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="smtpPort" className="text-xs text-muted-foreground">Port</Label>
              <Input id="smtpPort" placeholder="587" value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)} className="font-mono" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpUser" className="text-xs text-muted-foreground">
              Username / Email <span className="text-destructive">*</span>
            </Label>
            <Input id="smtpUser" placeholder="noreply@yourdomain.com" value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)} autoComplete="off" />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpPass" className="text-xs text-muted-foreground">
              Password <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <Input id="smtpPass" type={showSmtpPass ? "text" : "password"}
                placeholder={emailSettings?.hasPass ? "Leave unchanged" : "App password or SMTP password"}
                value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)}
                autoComplete="new-password" className="pr-9" />
              <button type="button" onClick={() => setShowSmtpPass(!showSmtpPass)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                {showSmtpPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-accent/10">
            <div>
              <p className="text-sm font-medium">Use SSL/TLS</p>
              <p className="text-xs text-muted-foreground">Enable for port 465. Leave off for 587 (STARTTLS).</p>
            </div>
            <Switch checked={smtpSecure} onCheckedChange={setSmtpSecure} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpFrom" className="text-xs text-muted-foreground">From Address</Label>
            <Input id="smtpFrom" placeholder='GoWin <noreply@yourdomain.com>' value={smtpFrom}
              onChange={(e) => setSmtpFrom(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="appUrl" className="text-xs text-muted-foreground">App URL</Label>
            <Input id="appUrl" placeholder="https://yourdomain.com" value={appUrl}
              onChange={(e) => setAppUrl(e.target.value)} className="font-mono text-sm" />
            <p className="text-xs text-muted-foreground">
              Used in password reset links sent to users.
            </p>
          </div>

          <Button
            className="w-full gap-2"
            onClick={() => saveEmailMutation.mutate()}
            disabled={!smtpHost.trim() || !smtpUser.trim() || saveEmailMutation.isPending}
          >
            {saveEmailMutation.isPending ? <><RefreshCw className="w-4 h-4 animate-spin" /> Savingâ€¦</> : "Save Email Settings"}
          </Button>

          {/* Test email */}
          <div className="border-t pt-4 space-y-3">
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Send Test Email</p>
            <div className="flex gap-2">
              <Input
                placeholder="recipient@example.com"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                className="flex-1"
              />
              <Button
                variant="outline"
                className="gap-2 shrink-0"
                onClick={() => testEmailMutation.mutate()}
                disabled={!testEmailTo.trim() || !emailSettings?.configured || testEmailMutation.isPending}
              >
                <Send className="w-4 h-4" />
                {testEmailMutation.isPending ? "Sendingâ€¦" : "Send Test"}
              </Button>
            </div>
            {!emailSettings?.configured && (
              <p className="text-xs text-amber-500 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Save SMTP settings first before sending a test
              </p>
            )}
          </div>
        </CardContent>
      </SettingCard>

      {/* â”€â”€ Fixture Sync + AllSportsAPI Key â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <SettingCard
        id="fixture-sync"
        label="Fixture Sync & AllSportsAPI Key"
        icon={<RefreshCw className="w-4 h-4" />}
        summary={settings?.hasApiKey ? "API key set" : "API key missing"}
        compact={compactView}
      >
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="allsports-key" className="text-xs text-muted-foreground uppercase tracking-wider">
              {settings?.hasApiKey ? "Update AllSportsAPI Key" : "Enter AllSportsAPI Key"}
            </Label>
            <div className="flex gap-3">
              <Input
                id="allsports-key"
                type="password"
                placeholder="Paste your AllSportsAPI key here"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                className="font-mono"
              />
              <Button
                onClick={() => saveKeyMutation.mutate(newKey)}
                disabled={!newKey.trim() || saveKeyMutation.isPending}
                className="shrink-0"
              >
                {saveKeyMutation.isPending ? "Savingâ€¦" : "Save key"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {settings?.hasApiKey
                ? "A key is saved. Fixture Sync uses it automatically â€” no need to paste it again."
                : "Save a key first; Fixture Sync reads it from settings."}{" "}
              Keys expire every 30 days. Get yours at{" "}
              <a href="https://allsportsapi.com" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">allsportsapi.com</a>
            </p>
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg bg-accent/30 border border-border">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Last Sync</p>
              <p className="font-medium">
                {!settings || settings.lastSync === "never"
                  ? "Never synced"
                  : (() => { try { return format(new Date(settings.lastSync), "PPP p"); } catch { return settings.lastSync; } })()}
              </p>
            </div>
            {isSyncing ? (
              <Badge className="bg-blue-500/15 text-blue-500 border-blue-500/30 flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {syncingSport && syncingSport !== "all" ? `Syncing ${syncingSport}â€¦` : "Syncing allâ€¦"}
              </Badge>
            ) : settings?.lastSync === "never" ? (
              <Badge variant="outline" className="text-muted-foreground">Never synced</Badge>
            ) : (
              <Badge className="bg-primary/15 text-primary border-primary/30 flex items-center gap-1.5">
                <CheckCircle2 className="w-3 h-3" /> Up to date
              </Badge>
            )}
          </div>

          {settings?.syncSummary && (
            <div className="px-3 py-2 rounded-lg bg-primary/5 border border-primary/20 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Last result: </span>{settings.syncSummary}
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            Pulls upcoming fixtures for the next <strong>14 days</strong> from AllSportsAPI using the saved key.
          </p>

          <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-2">
            {SPORTS.map((sport) => {
              const isThisSyncing = isSyncing && syncingSport === sport.key;
              return (
                <Button
                  key={sport.key}
                  variant="outline"
                  onClick={() => syncMutation.mutate(sport.key)}
                  disabled={isSyncing || !settings?.hasApiKey}
                  className="gap-2 justify-start"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isThisSyncing ? "animate-spin" : ""}`} />
                  {sport.icon && <span className="text-base leading-none">{sport.icon}</span>}
                  <span>{isThisSyncing ? "Syncingâ€¦" : sport.label}</span>
                </Button>
              );
            })}
          </div>

          <Button
            onClick={() => syncMutation.mutate(undefined)}
            disabled={isSyncing || !settings?.hasApiKey}
            className="w-full gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing && syncingSport === "all" ? "animate-spin" : ""}`} />
            {isSyncing && syncingSport === "all" ? "Syncing all sportsâ€¦" : "Sync All Sports"}
          </Button>

          {!settings?.hasApiKey && (
            <p className="text-xs text-amber-500 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Save an API key above before syncing
            </p>
          )}
        </CardContent>
      </SettingCard>

      {/* ── Kelpay Settings ───────────────────────────────────────────────────── */}
      <KelpaySettingsCard token={token} compact={compactView} />
      <ReconciliationAuditCard token={token} compact={compactView} />

      {/* â”€â”€ Sections moved under Settings â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <SettingCard id="fixture-update" label="Fixture Update" icon={<Clock className="w-4 h-4" />} summary="Manual match corrections" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <FixtureUpdateSection />
        </Suspense>
      </SettingCard>

      <SettingCard id="api-monitor" label="API Monitor" icon={<BarChart3 className="w-4 h-4" />} summary="Provider sync health" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <ApiMonitorSection />
        </Suspense>
      </SettingCard>

      <SettingCard id="up-markets" label="1UP / 2UP Markets" icon={<TrendingUp className="w-4 h-4" />} summary="Live market config" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <UpMarketsSection />
        </Suspense>
      </SettingCard>

      <SettingCard id="cash-out" label="Cash Out" icon={<Wallet className="w-4 h-4" />} summary="Cash-out rules & reports" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <CashOutSection />
        </Suspense>
      </SettingCard>

      <SettingCard id="referral" label="Referral Program" icon={<Share2 className="w-4 h-4" />} summary="Rewards config" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <ReferralSection />
        </Suspense>
      </SettingCard>

      <SettingCard id="win-bonus" label="Win Bonus" icon={<Sparkles className="w-4 h-4" />} summary="Multi-bet bonus" compact={compactView}>
        <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Loadingâ€¦</div>}>
          <WinBonusSection />
        </Suspense>
      </SettingCard>


    </div>
  );
}

// â”€â”€ Kelpay Settings Card â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function KelpaySettingsCard({ token, compact }: { token: string | null; compact: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [merchantCode, setMerchantCode] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [depositsEnabled, setDepositsEnabled] = useState(true);
  const [withdrawalsEnabled, setWithdrawalsEnabled] = useState(true);
  const [withdrawalFeeEnabled, setWithdrawalFeeEnabled] = useState(true);
  const [minDeposit, setMinDeposit] = useState("1");
  const [maxDeposit, setMaxDeposit] = useState("10000");
  const [minWithdrawal, setMinWithdrawal] = useState("1");
  const [maxWithdrawal, setMaxWithdrawal] = useState("10000");
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  const [testPhone, setTestPhone] = useState("");
  const [testAmount, setTestAmount] = useState("1");
  const [testCurrency, setTestCurrency] = useState("USD");
  const [checkId, setCheckId] = useState("");
  const [result, setResult] = useState<any>(null);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const { data: kpSettings, isLoading } = useQuery<any>({
    queryKey: ["/api/admin/kelpay/settings"],
    queryFn: async () => {
      const res = await fetch("/api/admin/kelpay/settings", { headers: authHeaders });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      return d;
    },
  });

  useEffect(() => {
    if (kpSettings && !loaded) {
      setMerchantCode(kpSettings.merchantCode ?? "");
      setBaseUrl(kpSettings.baseUrl ?? "");
      setEnabled(kpSettings.enabled ?? true);
      setDepositsEnabled(kpSettings.depositsEnabled ?? true);
      setWithdrawalsEnabled(kpSettings.withdrawalsEnabled ?? true);
      setWithdrawalFeeEnabled(kpSettings.withdrawalFeeEnabled ?? true);
      setMinDeposit(kpSettings.minDeposit ?? "1");
      setMaxDeposit(kpSettings.maxDeposit ?? "10000");
      setMinWithdrawal(kpSettings.minWithdrawal ?? "1");
      setMaxWithdrawal(kpSettings.maxWithdrawal ?? "10000");
      setLoaded(true);
    }
  }, [kpSettings, loaded]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body: any = {
        merchantCode,
        baseUrl,
        enabled,
        depositsEnabled,
        withdrawalsEnabled,
        withdrawalFeeEnabled,
        minDeposit,
        maxDeposit,
        minWithdrawal,
        maxWithdrawal,
      };
      if (apiToken.trim()) body.apiToken = apiToken.trim();
      const res = await fetch("/api/admin/kelpay/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      return d;
    },
    onSuccess: () => {
      toast({ title: "Kelpay settings saved", variant: "success" });
      setApiToken("");
      setLoaded(false);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/kelpay/settings"] });
    },
    onError: (e: any) => toast({ title: friendlyError("Save failed"), description: friendlyError(e), variant: "destructive" }),
  });

  const runTest = useMutation({
    mutationFn: async (kind: "deposit" | "payout") => {
      const res = await fetch(`/api/admin/kelpay/test${kind === "payout" ? "-payout" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ phone: testPhone, amount: testAmount, currency: testCurrency }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      return d;
    },
    onSuccess: (d) => {
      setResult(d);
      if (d.response?.transactionid) setCheckId(d.response.transactionid);
      toast({
        title: d.ok ? "Kelpay request accepted" : "Kelpay request rejected",
        description: `HTTP ${d.httpStatus}`,
        variant: d.ok ? "default" : "destructive",
      });
    },
    onError: (e: any) => {
      setResult({ error: friendlyError(e) });
      toast({ title: friendlyError("Test failed"), description: friendlyError(e), variant: "destructive" });
    },
  });

  const checkMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/kelpay/check/${encodeURIComponent(checkId)}`, { headers: authHeaders });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      return d;
    },
    onSuccess: (d) => {
      setResult(d);
      toast({ title: "Status checked", description: String(d.response?.transactionstatus ?? d.response?.description ?? ""), variant: "default" });
    },
    onError: (e: any) => toast({ title: "Check failed", description: friendlyError(e), variant: "destructive" }),
  });

  // The backend includes the callback token; never rebuild it from app_url here.
  const callbackUrl = kpSettings?.callbackUrl || `${window.location.origin}/api/kelpay/callback`;

  return (
    <SettingCard
      id="kelpay"
      label="Kelpay Mobile Money"
      icon={<Smartphone className="w-4 h-4" />}
      summary={kpSettings?.enabled ? "Enabled" : "Disabled"}
      compact={compact}
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2"><Smartphone className="w-4 h-4" /> Kelpay Mobile Money</span>
          {kpSettings && (
            <span className={`text-xs px-2 py-1 rounded-full border font-semibold ${
              kpSettings.enabled
                ? "bg-primary/15 text-primary border-primary/30"
                : "bg-destructive/10 text-destructive border-destructive/30"
            }`}>
              {kpSettings.enabled ? "LIVE" : "DISABLED"}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {isLoading ? (
          <div className="h-8 bg-accent/50 rounded animate-pulse" />
        ) : (
          <>
            <div className={`flex items-center justify-between p-4 rounded-lg border-2 transition-colors ${
              enabled ? "border-primary/30 bg-primary/5" : "border-destructive/30 bg-destructive/5"
            }`}>
              <div>
                <p className="text-sm font-bold">{enabled ? "Kelpay is Enabled" : "Kelpay is Disabled"}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {enabled ? "Users can deposit and withdraw via mobile money" : "All mobile money payments are blocked"}
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
              <p className="text-sm font-semibold text-amber-400">Configure the callback URL in Kelpay</p>
              <p className="text-xs text-muted-foreground">
                Add this URL as the transaction callback in your KECcel merchant account. Kelpay will POST the final result here and expects a plain <code>OK</code> response.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-xs bg-accent/50 border border-border rounded px-2 py-1.5 font-mono truncate">{callbackUrl}</code>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 flex-shrink-0"
                  title="Copy callback URL"
                  onClick={() => {
                    navigator.clipboard.writeText(callbackUrl).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                >
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                </Button>
              </div>
              {!kpSettings?.appUrl && (
                <p className="text-xs text-amber-400/80">Set your App URL in Email/SMTP settings above so the full URL appears here.</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Merchant Code</Label>
                <Input
                  placeholder="e.g. MYSHOP"
                  value={merchantCode}
                  onChange={(e) => setMerchantCode(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">API Token</Label>
                <div className="flex gap-2">
                  <Input
                    type={showToken ? "text" : "password"}
                    placeholder={kpSettings?.hasToken ? "â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢ (saved)" : "Bearer token"}
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    className="font-mono"
                  />
                  <Button variant="ghost" size="icon" onClick={() => setShowToken((v) => !v)}>
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">API Base URL (optional)</Label>
              <Input
                placeholder="https://pay.keccel.com/kelpay/v1"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div><p className="text-xs font-semibold">Deposits</p><p className="text-xs text-muted-foreground">Allow mobile deposits</p></div>
                <Switch checked={depositsEnabled} onCheckedChange={setDepositsEnabled} />
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg border border-border">
                <div><p className="text-xs font-semibold">Withdrawals</p><p className="text-xs text-muted-foreground">Allow mobile payouts</p></div>
                <Switch checked={withdrawalsEnabled} onCheckedChange={setWithdrawalsEnabled} />
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-border">
              <div>
                <p className="text-xs font-semibold">Withdrawal admin fee (2.5%)</p>
                <p className="text-xs text-muted-foreground">Deduct 2.5% admin fee from withdrawal amount (user receives amount minus fee)</p>
              </div>
              <Switch checked={withdrawalFeeEnabled} onCheckedChange={setWithdrawalFeeEnabled} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Min Deposit</Label><Input type="number" value={minDeposit} onChange={(e) => setMinDeposit(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Max Deposit</Label><Input type="number" value={maxDeposit} onChange={(e) => setMaxDeposit(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Min Withdrawal</Label><Input type="number" value={minWithdrawal} onChange={(e) => setMinWithdrawal(e.target.value)} /></div>
              <div className="space-y-1"><Label className="text-xs text-muted-foreground">Max Withdrawal</Label><Input type="number" value={maxWithdrawal} onChange={(e) => setMaxWithdrawal(e.target.value)} /></div>
            </div>

            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="w-full">
              {saveMutation.isPending
                ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Savingâ€¦</>
                : "Save Kelpay Settings"}
            </Button>

            <div className="border-t pt-4 space-y-3">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-amber-400" />
                <p className="text-sm font-semibold text-amber-400">Connection Test</p>
              </div>
              <p className="text-xs text-muted-foreground">
                These calls go to the live Kelpay API configured above. Use a small amount and a number you control.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wider">Phone number</Label>
                  <Input
                    type="tel"
                    placeholder="243810000001"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value.replace(/\D/g, ""))}
                    className="font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground uppercase tracking-wider">Amount</Label>
                    <Input type="number" value={testAmount} onChange={(e) => setTestAmount(e.target.value)} min="1" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground uppercase tracking-wider">Currency</Label>
                    <select
                      value={testCurrency}
                      onChange={(e) => setTestCurrency(e.target.value)}
                      className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm focus:outline-none"
                    >
                      <option value="USD">USD</option>
                      <option value="CDF">CDF</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  disabled={runTest.isPending || !kpSettings?.hasToken || !testPhone}
                  onClick={() => runTest.mutate("deposit")}
                >
                  Test Deposit
                </Button>
                <Button
                  variant="outline"
                  disabled={runTest.isPending || !kpSettings?.hasToken || !testPhone}
                  onClick={() => runTest.mutate("payout")}
                >
                  Test Payout
                </Button>
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="Transaction ID to check"
                  value={checkId}
                  onChange={(e) => setCheckId(e.target.value)}
                  className="font-mono"
                />
                <Button variant="secondary" disabled={checkMutation.isPending || !checkId} onClick={() => checkMutation.mutate()}>
                  Check Status
                </Button>
              </div>

              {result && (
                <div className={`rounded-lg border p-3 text-xs space-y-1 ${
                  result.error
                    ? "border-destructive/30 bg-destructive/5 text-destructive"
                    : "border-primary/30 bg-primary/5"
                }`}>
                  <p className="font-semibold">
                    {result.error ?? `${result.ok ? "Accepted" : "Rejected"} â€” HTTP ${result.httpStatus}`}
                  </p>
                  {result.response && (
                    <details>
                      <summary className="cursor-pointer text-muted-foreground">Raw response</summary>
                      <pre className="mt-2 p-2 bg-background/60 rounded text-[10px] overflow-auto max-h-40 whitespace-pre-wrap">
                        {JSON.stringify(result.response, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </SettingCard>
  );
}

function ReconciliationAuditCard({ token, compact }: { token: string | null; compact: boolean }) {
  const authHeaders = { Authorization: `Bearer ${token}` };
  const { data: recon, isLoading: reconLoading, refetch, isFetching } = useQuery<any>({
    queryKey: ["/api/admin/kelpay/reconciliation"],
    queryFn: async () => {
      const res = await fetch("/api/admin/kelpay/reconciliation", { headers: authHeaders });
      const d = await res.json(); if (!res.ok) throw new Error(d.error); return d;
    },
  });
  const { data: audit } = useQuery<any>({
    queryKey: ["/api/admin/audit-logs"],
    queryFn: async () => {
      const res = await fetch("/api/admin/audit-logs?limit=25", { headers: authHeaders });
      const d = await res.json(); if (!res.ok) throw new Error(d.error); return d;
    },
  });
  const fmtDate = (v: any) => v ? new Date(v).toLocaleString() : "-";
  return (
    <SettingCard id="reconciliation-audit" label="Reconciliation & Audit" icon={<Shield className="w-4 h-4" />} summary="Stuck payments, webhooks, audit trail" compact={compact}>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base flex items-center gap-2"><Shield className="w-4 h-4" /> Reconciliation & Audit</CardTitle>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={`w-4 h-4 mr-1 ${isFetching ? "animate-spin" : ""}`} />Refresh</Button>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        {reconLoading ? <div className="h-8 bg-accent/50 rounded animate-pulse" /> : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Stuck deposits</div><div className="text-lg font-bold">{recon?.stuckDeposits?.length ?? 0}</div></div>
              <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Stuck withdrawals</div><div className="text-lg font-bold">{recon?.stuckWithdrawals?.length ?? 0}</div></div>
              <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Failed deposits</div><div className="text-lg font-bold">{recon?.failedDeposits?.length ?? 0}</div></div>
              <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">Recent webhooks</div><div className="text-lg font-bold">{recon?.recentWebhooks?.length ?? 0}</div></div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold">Stuck deposits (&gt;10 min, PENDING/ACCEPTED, uncredited)</p>
              <div className="overflow-auto border rounded-lg">
                <table className="w-full text-xs"><thead className="bg-muted/40"><tr><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Amount</th><th className="p-2 text-left">Phone</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Checks</th><th className="p-2 text-left">Created</th></tr></thead>
                <tbody>{(recon?.stuckDeposits ?? []).map((d: any) => <tr key={d.id} className="border-t"><td className="p-2 font-mono">{d.depositId}</td><td className="p-2">{d.amount} {d.currency}</td><td className="p-2">{d.phoneNumber}</td><td className="p-2">{d.status}</td><td className="p-2">{d.statusCheckCount}/{3}</td><td className="p-2">{fmtDate(d.createdAt)}</td></tr>)}{!(recon?.stuckDeposits?.length) && <tr><td className="p-2 text-muted-foreground" colSpan={6}>No stuck deposits</td></tr>}</tbody></table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold">Stuck withdrawals (&gt;10 min)</p>
              <div className="overflow-auto border rounded-lg">
                <table className="w-full text-xs"><thead className="bg-muted/40"><tr><th className="p-2 text-left">ID</th><th className="p-2 text-left">Amount</th><th className="p-2 text-left">Status</th><th className="p-2 text-left">Kelpay</th><th className="p-2 text-left">Created</th></tr></thead>
                <tbody>{(recon?.stuckWithdrawals ?? []).map((w: any) => <tr key={w.id} className="border-t"><td className="p-2 font-mono">#{w.id}</td><td className="p-2">{w.amount} {w.currency}</td><td className="p-2">{w.status}</td><td className="p-2">{w.kelpayStatus ?? "-"}</td><td className="p-2">{fmtDate(w.createdAt)}</td></tr>)}{!(recon?.stuckWithdrawals?.length) && <tr><td className="p-2 text-muted-foreground" colSpan={5}>No stuck withdrawals</td></tr>}</tbody></table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold">Recent webhook logs</p>
              <div className="overflow-auto border rounded-lg max-h-56">
                <table className="w-full text-xs"><thead className="bg-muted/40 sticky top-0"><tr><th className="p-2 text-left">Time</th><th className="p-2 text-left">Event</th><th className="p-2 text-left">Processed</th><th className="p-2 text-left">Payload</th></tr></thead>
                <tbody>{(recon?.recentWebhooks ?? []).map((l: any) => <tr key={l.id} className="border-t align-top"><td className="p-2 whitespace-nowrap">{fmtDate(l.createdAt)}</td><td className="p-2">{l.eventType}</td><td className="p-2">{l.processed ? "yes" : "no"}</td><td className="p-2 font-mono max-w-[320px] truncate" title={JSON.stringify(l.payload)}>{JSON.stringify(l.payload)}</td></tr>)}{!(recon?.recentWebhooks?.length) && <tr><td className="p-2 text-muted-foreground" colSpan={4}>No webhook logs</td></tr>}</tbody></table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="font-semibold">Recent audit logs</p>
              <div className="overflow-auto border rounded-lg max-h-72">
                <table className="w-full text-xs"><thead className="bg-muted/40 sticky top-0"><tr><th className="p-2 text-left">Time</th><th className="p-2 text-left">Actor</th><th className="p-2 text-left">Action</th><th className="p-2 text-left">Entity</th><th className="p-2 text-left">Details</th></tr></thead>
                <tbody>{(audit?.items ?? []).map((a: any) => <tr key={a.id} className="border-t align-top"><td className="p-2 whitespace-nowrap">{fmtDate(a.createdAt)}</td><td className="p-2">{a.actorUsername ?? a.actorRole ?? "-"}{a.actorId ? ` (#${a.actorId})` : ""}</td><td className="p-2 font-mono">{a.action}</td><td className="p-2 font-mono">{a.entityType}:{a.entityId}</td><td className="p-2 font-mono max-w-[280px] truncate" title={JSON.stringify(a.details)}>{a.details ? JSON.stringify(a.details) : "-"}</td></tr>)}{!(audit?.items?.length) && <tr><td className="p-2 text-muted-foreground" colSpan={5}>No audit logs yet</td></tr>}</tbody></table>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </SettingCard>
  );
}
