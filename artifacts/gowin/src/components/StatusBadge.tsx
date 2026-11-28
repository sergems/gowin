import { Banknote, CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import type { TranslationKey } from "@/lib/i18n";

const STATUS: Record<string, { color: string; Icon: any; key: TranslationKey }> = {
  pending:    { color: "bg-amber-500/15 text-amber-500 border-amber-500/30",        Icon: Clock,         key: "status.pending" },
  approved:   { color: "bg-blue-500/15 text-blue-500 border-blue-500/30",           Icon: CheckCircle2,  key: "status.approved" },
  rejected:   { color: "bg-destructive/15 text-destructive border-destructive/30",  Icon: XCircle,       key: "status.rejected" },
  paid:       { color: "bg-primary/15 text-primary border-primary/30",              Icon: Banknote,      key: "status.paid" },
  processing: { color: "bg-sky-400/15 text-sky-400 border-sky-400/30",              Icon: Loader2,       key: "status.processing" },
  completed:  { color: "bg-primary/15 text-primary border-primary/30",              Icon: CheckCircle2,  key: "status.completed" },
  failed:     { color: "bg-destructive/15 text-destructive border-destructive/30",  Icon: XCircle,       key: "status.failed" },
};

/** Shared wallet / withdrawal status pill so staff and user pages stay in sync. */
export function StatusBadge({ status, className = "" }: { status: string; className?: string }) {
  const { t } = useSiteSettings();
  const cfg = STATUS[status] ?? STATUS.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color} ${className}`}>
      <Icon className={`w-3 h-3 ${status === "processing" ? "animate-spin" : ""}`} /> {t(cfg.key)}
    </span>
  );
}
