import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import { Seo } from "@/components/Seo";

export default function NotFound() {
  const { t } = useSiteSettings();
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50">
      <Seo title="Page introuvable | GoWin RDC" description="La page demandée est introuvable." noIndex />
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-2xl font-bold text-gray-900">{t("notfound.title")}</h1>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            {t("notfound.desc")}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
