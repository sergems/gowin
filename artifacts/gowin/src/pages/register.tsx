import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Gift } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import gowinLogo from "@/assets/logo.png";
import { Seo } from "@/components/Seo";
import { friendlyError } from "@/lib/friendlyError";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";

export default function Register() {
  const [username, setUsername] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const { register, isLoading } = useAuth();
  const { t, language } = useSiteSettings();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const search = useSearch();

  useEffect(() => {
    const params = new URLSearchParams(search);
    const ref = params.get("ref");
    if (ref) setReferralCode(ref.toUpperCase());
  }, [search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted || !ageConfirmed) {
      toast({ title: t("auth.confirmation_required"), description: t("auth.accept_terms_confirm_desc"), variant: "destructive" });
      return;
    }
    try {
      await register({
        username,
        firstName,
        lastName,
        email,
        phoneNumber,
        password,
        referralCode: referralCode.trim() || undefined,
        termsAccepted,
        ageConfirmed,
      } as any);
      setLocation("/");
    } catch (err: any) {
      toast({
        title: t("auth.registration_failed"),
        description: friendlyError(err, t("auth.registration_failed_desc")),
        variant: "destructive",
      });
    }
  };

  const isReferred = referralCode.trim().length > 0;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Seo
        title={language === "fr" ? "Créer un compte | GoWin RDC" : "Create Account | GoWin RDC"}
        description={language === "fr" ? "Inscrivez-vous sur GoWin RDC pour parier sur le football, le live et les loteries. Dépôts Mobile Money sécurisés en RDC." : "Sign up on GoWin RDC to bet on football, live sports, and lotteries. Secure Mobile Money deposits in DRC."}
        canonical="https://gowinrdc.com/register"
      />
      <Card className="w-full max-w-md border-border bg-card">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center">
            <img src={gowinLogo} alt="GoWin" className="h-10 w-auto" />
          </div>
          <CardDescription>{t("auth.register_desc")}</CardDescription>
          {isReferred && (
            <div className="flex items-center justify-center gap-2 pt-1">
              <Badge variant="secondary" className="gap-1 text-green-600 bg-green-500/10 border-green-500/20">
                <Gift className="h-3 w-3" />
                {t("auth.referral_welcome_badge")}
              </Badge>
            </div>
          )}
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="firstName">{t("auth.first_name")}</Label>
                <Input
                  id="firstName"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  autoComplete="given-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">{t("auth.last_name")}</Label>
                <Input
                  id="lastName"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                  autoComplete="family-name"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="username">{t("auth.username")}</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                autoComplete="username"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">{t("auth.phone_number")}</Label>
              <Input
                id="phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                required
                autoComplete="tel"
              />
              <p className="text-xs text-muted-foreground">
                {t("auth.phone_hint_drc")}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{t("auth.password")}</Label>
              <PasswordInput
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="referralCode">
                {t("auth.referral_code")} <span className="text-muted-foreground font-normal">{t("auth.optional")}</span>
              </Label>
              <Input
                id="referralCode"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                maxLength={10}
              />
              {isReferred && (
                <p className="text-xs text-green-600 flex items-center gap-1">
                  <Gift className="h-3 w-3" /> {t("auth.referral_bonus_msg")}
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-md border border-border/60 p-3 bg-muted/20">
              <label className="flex items-start gap-2 text-xs leading-5">
                <Checkbox checked={ageConfirmed} onCheckedChange={(v) => setAgeConfirmed(v === true)} className="mt-0.5" />
                <span>{t("auth.age_confirm")}</span>
              </label>
              <label className="flex items-start gap-2 text-xs leading-5">
                <Checkbox checked={termsAccepted} onCheckedChange={(v) => setTermsAccepted(v === true)} className="mt-0.5" />
                <span>
                  {t("auth.accept_terms_prefix")} <Link href="/terms" className="text-primary hover:underline">{t("auth.terms_of_service")}</Link> {t("auth.and")} <Link href="/responsible-gambling" className="text-primary hover:underline">{t("auth.responsible_gambling_policy")}</Link>{t("auth.policy_suffix")}
                </span>
              </label>
            </div>

            <Button type="submit" className="w-full bg-primary hover:bg-primary/90 text-primary-foreground" disabled={isLoading || !termsAccepted || !ageConfirmed}>
              {isLoading ? t("auth.creating_account") : t("auth.sign_up")}
            </Button>
            <div className="text-center text-sm">
              {t("auth.have_account")}{" "}
              <Link href="/login" className="text-primary hover:underline">
                {t("auth.login")}
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
