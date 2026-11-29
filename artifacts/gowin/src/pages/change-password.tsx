import { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import { Seo } from "@/components/Seo";
import { friendlyError } from "@/lib/friendlyError";

export default function ChangePassword() {
  const { token, refreshUser, setAuthToken } = useAuth();
  const { t } = useSiteSettings();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: t("reset.mismatch_title"), description: t("reset.mismatch_desc"), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t("reset.failed"));

      if (data.token) {
        // Update React state too — writing only to localStorage leaves the rest of
        // the app holding the old token until a full reload.
        setAuthToken(data.token);
      }
      await refreshUser();
      toast({ title: t("reset.done_title"), description: t("reset.done_desc"), variant: "success" });
      setLocation("/");
    } catch (err: any) {
      toast({ title: t("forgot.error_title"), description: friendlyError(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Seo title="Changer le mot de passe | GoWin RDC" description="Mettez à jour votre mot de passe GoWin RDC." noIndex />
      <Card className="w-full max-w-md border-border bg-card">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-2">
            <div className="rounded-full bg-primary/10 p-3">
              <ShieldCheck className="w-6 h-6 text-primary" />
            </div>
          </div>
          <CardTitle as="h1" className="text-2xl font-bold">{t("reset.set_password_title")}</CardTitle>
          <CardDescription>
            {t("password.change_required")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="newPassword">{t("reset.new_password")}</Label>
              <PasswordInput
                id="newPassword"
                placeholder={t("reset.new_password_ph")}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{t("reset.confirm_password")}</Label>
              <PasswordInput
                id="confirmPassword"
                placeholder={t("reset.confirm_password_ph")}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t("reset.saving") : t("password.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
