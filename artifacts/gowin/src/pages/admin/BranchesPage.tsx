import { useState } from "react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../../lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import {
  Building2, Plus, Pencil, Trash2, Users, UserPlus, ChevronDown, ChevronRight,
  ShieldCheck, Target, DollarSign, BarChart3, MapPin, Phone, Mail, ArrowUpCircle, ArrowDownCircle,
} from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { friendlyError } from "@/lib/friendlyError";

interface Branch {
  id: number;
  name: string;
  code: string;
  country: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  status: "active" | "suspended";
  balance: number | string;
  balanceCdf?: number | string;
  createdAt: string;
  agentCount: number;
}

interface BranchMember {
  id: number;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  commissionRate: number;
  disabled: boolean;
  createdAt: string;
  betsPlaced: number;
  turnover: number;
}

const emptyForm = { name: "", code: "", country: "", city: "", address: "", phone: "", email: "" };

const ROLE_META: Record<string, { label: string; color: string; icon: typeof ShieldCheck }> = {
  branch_admin: { label: "Branch Admin", color: "bg-blue-600 text-foreground", icon: ShieldCheck },
  agent:        { label: "Agent",        color: "bg-sky-600 text-foreground", icon: Target },
};

function MembersList({ branchId, token }: { branchId: number; token: string | null }) {
  const { formatCurrency, formatMoney, t } = useSiteSettings();
  const { data, isLoading } = useQuery<{ members: BranchMember[] }>({
    queryKey: ["branch-members", branchId],
    queryFn: () => fetch(`/api/admin/branches/${branchId}/members`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then(r => r.json()),
  });

  const members = data?.members ?? [];

  if (isLoading) {
    return <div className="px-5 py-4 text-sm text-muted-foreground">{t("branches.loading_members")}</div>;
  }

  if (members.length === 0) {
    return (
      <div className="px-5 py-4 text-sm text-muted-foreground text-center">
        {t("branches.no_members")}
        <br />
        <span className="text-xs">{t("branches.members_assign_hint")}</span>
      </div>
    );
  }

  const branchAdmins = members.filter(m => m.role === "branch_admin");
  const agents = members.filter(m => m.role === "agent");
  const totalTurnover = members.reduce((s, m) => s + m.turnover, 0);
  const totalBets = members.reduce((s, m) => s + m.betsPlaced, 0);

  return (
    <div className="border-t border-border">
      <div className="grid grid-cols-4 gap-px bg-border">
        {[
          { label: t("branches.branch_admins"), value: branchAdmins.length, icon: ShieldCheck, color: "text-blue-400" },
          { label: t("branches.agents"),        value: agents.length,        icon: Target,      color: "text-sky-400" },
          { label: t("branches.bets_placed"),   value: totalBets,            icon: BarChart3,   color: "text-yellow-400" },
          { label: t("branches.total_turnover"), value: formatCurrency(totalTurnover), icon: DollarSign, color: "text-primary" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card/80 px-4 py-3 flex items-center gap-3">
            <Icon className={`w-4 h-4 ${color} shrink-0`} />
            <div>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className={`text-sm font-bold ${color}`}>{value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="divide-y divide-border/50">
        {members.map((m) => {
          const meta = ROLE_META[m.role] ?? { label: m.role, color: "bg-muted text-foreground", icon: Users };
          const displayName = [m.firstName, m.lastName].filter(Boolean).join(" ") || m.username;
          return (
            <div key={m.id} className={`flex items-center gap-4 px-5 py-3 hover:bg-accent/30 transition-colors ${m.disabled ? "opacity-50" : ""}`}>
              <div className="w-8 h-8 rounded-full bg-border flex items-center justify-center text-sm font-bold text-foreground shrink-0">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">{displayName}</span>
                  <Badge className={`text-[10px] px-1.5 py-0.5 ${meta.color}`}>{meta.label}</Badge>
                  {m.disabled && <Badge variant="destructive" className="text-[10px] px-1.5 py-0.5">{t("branches.blocked")}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground truncate">{m.email}</p>
              </div>
              <div className="hidden md:flex items-center gap-6 text-right shrink-0">
                {m.role === "agent" && (
                  <div>
                    <p className="text-xs text-muted-foreground">{t("branches.commission")}</p>
                    <p className="text-sm font-semibold text-foreground">{m.commissionRate}%</p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-muted-foreground">{t("branches.bets")}</p>
                  <p className="text-sm font-semibold text-foreground">{m.betsPlaced}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("branches.turnover")}</p>
                  <p className="text-sm font-semibold text-primary">{formatCurrency(m.turnover)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("branches.since")}</p>
                  <p className="text-xs text-muted-foreground">{format(new Date(m.createdAt), "MMM d, yyyy")}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-5 py-2.5 bg-card/30 border-t border-border/50">
        <p className="text-xs text-muted-foreground">{t("branches.members_footer")}</p>
      </div>
    </div>
  );
}

export default function BranchesPage() {
  const qc = useQueryClient();
  const { token } = useAuth();
  const { formatCurrency, formatMoney, t } = useSiteSettings();
  const confirm = useConfirm();
  const [showCreate, setShowCreate] = useState(false);
  const [editBranch, setEditBranch] = useState<Branch | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [adminForm, setAdminForm] = useState({ username: "", email: "", firstName: "", lastName: "" });
  const [showAddAdmin, setShowAddAdmin] = useState<number | null>(null);
  const [tempCred, setTempCred] = useState<{ username: string; email: string; tempPassword: string } | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [creditBranch, setCreditBranch] = useState<Branch | null>(null);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditNotes, setCreditNotes] = useState("");
  const [creditCurrency, setCreditCurrency] = useState<"USD" | "CDF">("USD");
  const [creditLoading, setCreditLoading] = useState(false);
  const [debitBranch, setDebitBranch] = useState<Branch | null>(null);
  const [debitAmount, setDebitAmount] = useState("");
  const [debitNotes, setDebitNotes] = useState("");
  const [debitCurrency, setDebitCurrency] = useState<"USD" | "CDF">("USD");
  const [debitLoading, setDebitLoading] = useState(false);
  const [error, setError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-branches"],
    queryFn: () => api.get<{ branches: Branch[] }>("/api/admin/branches").then((r) => r.data),
  });

  const createMut = useMutation({
    mutationFn: (body: typeof emptyForm) => api.post<Branch>("/api/admin/branches", body).then((r) => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-branches"] }); setShowCreate(false); setForm(emptyForm); setError(""); },
    onError: (e: any) => setError(friendlyError(e) ?? "Failed to create branch"),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Partial<typeof emptyForm & { status: string }> }) =>
      api.patch<Branch>(`/api/admin/branches/${id}`, body).then((r) => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-branches"] }); setEditBranch(null); setError(""); },
    onError: (e: any) => setError(friendlyError(e) ?? "Failed to update branch"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<{ ok: boolean }>(`/api/admin/branches/${id}`).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-branches"] }),
  });

  const addAdminMut = useMutation({
    mutationFn: ({ branchId, body }: { branchId: number; body: typeof adminForm }) =>
      api.post<{ user: { username: string; email: string }; tempPassword: string }>(`/api/admin/branches/${branchId}/admins`, body).then((r) => r.data),
    onSuccess: (data) => {
      setTempCred({ username: data.user.username, email: data.user.email, tempPassword: data.tempPassword });
      setShowAddAdmin(null);
      setAdminForm({ username: "", email: "", firstName: "", lastName: "" });
      qc.invalidateQueries({ queryKey: ["branch-members"] });
      qc.invalidateQueries({ queryKey: ["admin-branches"] });
    },
    onError: (e: any) => setError(friendlyError(e) ?? "Failed to create branch admin"),
  });

  const branches: Branch[] = data?.branches ?? [];

  function openEdit(b: Branch) {
    setEditBranch(b);
    setForm({ name: b.name, code: b.code, country: b.country, city: b.city, address: b.address, phone: b.phone, email: b.email });
    setError("");
  }

  const toggleExpand = (id: number) => setExpandedId(prev => prev === id ? null : id);

  const formFields = [
    { key: "name",    label: t("branches.branch_name"), placeholder: "Lagos Central" },
    { key: "code",    label: t("branches.branch_code"), placeholder: "LGS001", disabled: !!editBranch },
    { key: "country", label: t("branches.country"),     placeholder: "Nigeria" },
    { key: "city",    label: t("branches.city"),        placeholder: "Lagos" },
    { key: "address", label: t("branches.address"),     placeholder: "123 Main Street" },
    { key: "phone",   label: t("branches.phone"),       placeholder: "+234 800 000 0000" },
    { key: "email",   label: t("common.email"),         placeholder: "lagos@gowin.com" },
  ];

  const adminFormFields = [
    { key: "username",  label: t("register.username"),   placeholder: "lagos_admin" },
    { key: "email",     label: t("common.email"),        placeholder: "admin@branch.com" },
    { key: "firstName", label: t("profile.first_name"),  placeholder: "John" },
    { key: "lastName",  label: t("profile.last_name"),   placeholder: "Doe" },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-start gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
            <Building2 className="w-6 h-6 sm:w-7 sm:h-7 text-primary shrink-0" />
            {t("branches.title")}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">{t("branches.desc")}</p>
        </div>
        <button
          onClick={() => { setShowCreate(true); setForm(emptyForm); setError(""); }}
          className="flex items-center gap-1.5 bg-primary hover:bg-primary text-foreground px-3 py-2 rounded-lg text-sm font-medium transition-colors shrink-0">
          <Plus className="w-4 h-4" />
          <span className="hidden xs:inline">{t("branches.new")}</span>
          <span className="xs:hidden">New</span>
        </button>
      </div>

      {tempCred && (
        <div className="bg-primary/10 border border-primary/40 rounded-xl p-4 mb-6">
          <div className="flex justify-between items-start">
            <div>
              <p className="font-semibold text-primary mb-2">{t("branches.admin_created")}</p>
              <p className="text-sm text-foreground">Username: <span className="font-mono text-foreground">{tempCred.username}</span></p>
              <p className="text-sm text-foreground">Email: <span className="font-mono text-foreground">{tempCred.email}</span></p>
              <p className="text-sm text-foreground">Temp Password: <span className="font-mono text-yellow-300 text-base">{tempCred.tempPassword}</span></p>
              <p className="text-xs text-muted-foreground mt-1">{t("branches.share_hint")}</p>
            </div>
            <button onClick={() => setTempCred(null)} className="text-muted-foreground hover:text-foreground">✕</button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-muted-foreground text-center py-16">{t("branches.loading")}</div>
      ) : branches.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Building2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>{t("branches.none")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {branches.map((b) => (
            <div key={b.id} className="group bg-accent/30 border border-card rounded-2xl overflow-hidden hover:border-border transition-all duration-200 shadow-lg shadow-black/20">

              {/* ── Header ── */}
              <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-foreground text-base whitespace-nowrap">{b.name}</h3>
                      <span className="font-mono text-[10px] bg-card text-muted-foreground border border-border px-1.5 py-0.5 rounded-md tracking-wider">{b.code}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold tracking-wide ${b.status === "active" ? "bg-primary/15 text-primary border border-primary/25" : "bg-red-500/15 text-red-400 border border-red-500/25"}`}>
                        {b.status.toUpperCase()}
                      </span>
                    </div>
                    {/* Contact line */}
                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {b.city}, {b.country}{b.address ? ` · ${b.address}` : ""}
                      </span>
                      {b.phone && (
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Phone className="w-3 h-3 shrink-0" />{b.phone}
                        </span>
                      )}
                      {b.email && (
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Mail className="w-3 h-3 shrink-0" />{b.email}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => openEdit(b)}
                    className="p-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-foreground transition-colors" title="Edit">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={async () => { if (await confirm(`Delete branch "${b.name}"?`, { variant: "destructive", confirmLabel: "Delete", cancelLabel: "Cancel" })) deleteMut.mutate(b.id); }}
                    className="p-1.5 rounded-lg hover:bg-card text-muted-foreground hover:text-red-400 transition-colors" title="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* ── Stats bar ── */}
              <div className="mx-5 mb-4 grid grid-cols-2 divide-x divide-card bg-card/40 border border-card rounded-xl overflow-hidden">
                <div className="px-4 py-3">
                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest mb-0.5">Balance</p>
                  <p className="text-sm font-black text-emerald-400 leading-none">{formatMoney(parseFloat(String(b.balance ?? "0")), "USD")}</p>
                  <p className="text-xs font-bold text-amber-400 leading-none mt-1">{formatMoney(parseFloat(String(b.balanceCdf ?? "0")), "CDF")}</p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest mb-0.5">Members</p>
                  <p className="text-lg font-black text-foreground leading-none">{b.agentCount}</p>
                </div>
              </div>

              {/* ── Action row ── */}
              <div className="px-5 pb-5 grid grid-cols-4 gap-2">
                <button
                  onClick={() => { setCreditBranch(b); setCreditAmount(""); setCreditNotes(""); setCreditCurrency("USD"); setError(""); }}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition-all border border-primary/20 hover:border-primary/40"
                >
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  {t("branches.credit")}
                </button>
                <button
                  onClick={() => { setDebitBranch(b); setDebitAmount(""); setDebitNotes(""); setDebitCurrency("USD"); setError(""); }}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition-all border border-red-500/20 hover:border-red-500/40"
                >
                  <ArrowDownCircle className="w-3.5 h-3.5" />
                  Debit
                </button>
                <button
                  onClick={() => setShowAddAdmin(b.id)}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-card hover:bg-accent/80 text-muted-foreground hover:text-foreground text-xs font-semibold transition-all border border-border/60"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Admin
                </button>
                <button
                  onClick={() => toggleExpand(b.id)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold transition-all border ${expandedId === b.id ? "bg-border border-muted text-foreground" : "bg-card border-border/60 text-muted-foreground hover:text-foreground hover:bg-accent/80"}`}
                >
                  <Users className="w-3.5 h-3.5" />
                  {expandedId === b.id ? "Hide" : t("branches.members")}
                </button>
              </div>

              {expandedId === b.id && <MembersList branchId={b.id} token={token} />}
            </div>
          ))}
        </div>
      )}

      {/* Create/Edit modal */}
      {(showCreate || editBranch) && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-accent/30 border border-border rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-foreground mb-4">
              {editBranch ? t("branches.edit_title") : t("branches.new_title")}
            </h2>
            {error && <p className="text-red-400 text-sm mb-3 bg-red-900/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="space-y-3">
              {formFields.map(({ key, label, placeholder, disabled }) => (
                <div key={key}>
                  <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
                  <input
                    className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary disabled:opacity-50"
                    placeholder={placeholder}
                    disabled={disabled}
                    value={(form as any)[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </div>
              ))}
              {editBranch && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">{t("branches.status")}</label>
                  <select
                    className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground"
                    value={editBranch.status}
                    onChange={(e) => setEditBranch((b) => b ? { ...b, status: e.target.value as any } : b)}
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              )}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => { setShowCreate(false); setEditBranch(null); setError(""); }}
                className="flex-1 px-4 py-2 rounded-lg border border-muted text-foreground hover:bg-card text-sm">
                {t("common.cancel")}
              </button>
              <button
                onClick={() => {
                  if (editBranch) updateMut.mutate({ id: editBranch.id, body: { ...form, status: editBranch.status } });
                  else createMut.mutate(form);
                }}
                disabled={createMut.isPending || updateMut.isPending}
                className="flex-1 bg-primary hover:bg-primary text-foreground px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {editBranch ? t("branches.save") : t("branches.create")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credit Branch modal */}
      {creditBranch && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-accent/30 border border-border rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-foreground mb-1">{t("branches.credit_title")}</h2>
            <p className="text-sm text-muted-foreground mb-1">{t("branches.branch_label")}: <span className="text-foreground font-medium">{creditBranch.name}</span></p>
            <p className="text-sm text-muted-foreground mb-1">{t("branches.current_balance")}: <span className="text-emerald-400 font-bold">{formatMoney(parseFloat(String(creditBranch.balance ?? "0")), "USD")}</span> · <span className="text-amber-400 font-bold">{formatMoney(parseFloat(String((creditBranch as any).balanceCdf ?? "0")), "CDF")}</span></p>
            {error && <p className="text-red-400 text-sm mb-3 bg-red-900/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Currency</label>
                <select value={creditCurrency} onChange={e => setCreditCurrency(e.target.value as "USD" | "CDF")} className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary">
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("branches.amount")}</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="e.g. 5000.00"
                  value={creditAmount}
                  onChange={e => setCreditAmount(e.target.value)}
                  className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("branches.notes")}</label>
                <input
                  type="text"
                  placeholder="e.g. Weekly float allocation"
                  value={creditNotes}
                  onChange={e => setCreditNotes(e.target.value)}
                  className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => { setCreditBranch(null); setError(""); }}
                className="flex-1 px-4 py-2 rounded-lg border border-muted text-foreground hover:bg-card text-sm">
                {t("common.cancel")}
              </button>
              <button
                disabled={creditLoading || !creditAmount || parseFloat(creditAmount) <= 0}
                onClick={async () => {
                  if (!creditBranch || !creditAmount) return;
                  setCreditLoading(true);
                  setError("");
                  try {
                    await api.post(`/api/admin/branches/${creditBranch.id}/credit`, {
                      amount: parseFloat(creditAmount),
                      currency: creditCurrency,
                      notes: creditNotes || undefined,
                    });
                    qc.invalidateQueries({ queryKey: ["admin-branches"] });
                    setCreditBranch(null);
                    setCreditAmount("");
                    setCreditNotes("");
                  } catch (e: any) {
                    setError(e.response?.data?.error ?? friendlyError(e) ?? "Failed to credit branch");
                  } finally {
                    setCreditLoading(false);
                  }
                }}
                className="flex-1 bg-primary hover:bg-primary text-foreground px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {creditLoading ? t("branches.crediting") : t("branches.credit_balance")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Debit Branch modal */}
      {debitBranch && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-accent/30 border border-border rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-foreground mb-1">{t("branches.debit_title")}</h2>
            <p className="text-sm text-muted-foreground mb-1">{t("branches.branch_label")}: <span className="text-foreground font-medium">{debitBranch.name}</span></p>
            <p className="text-sm text-muted-foreground mb-1">{t("branches.current_balance")}: <span className="text-emerald-400 font-bold">{formatMoney(parseFloat(String(debitBranch.balance ?? "0")), "USD")}</span> · <span className="text-amber-400 font-bold">{formatMoney(parseFloat(String((debitBranch as any).balanceCdf ?? "0")), "CDF")}</span></p>
            {error && <p className="text-red-400 text-sm mb-3 bg-red-900/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Currency</label>
                <select value={debitCurrency} onChange={e => setDebitCurrency(e.target.value as "USD" | "CDF")} className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-red-500">
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("branches.amount")}</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="e.g. 500.00"
                  value={debitAmount}
                  onChange={e => setDebitAmount(e.target.value)}
                  className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">{t("branches.notes")}</label>
                <input
                  type="text"
                  placeholder="e.g. Funds recovery"
                  value={debitNotes}
                  onChange={e => setDebitNotes(e.target.value)}
                  className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-red-500"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button
                onClick={() => { setDebitBranch(null); setError(""); }}
                className="flex-1 px-4 py-2 rounded-lg border border-muted text-foreground hover:bg-card text-sm">
                {t("common.cancel")}
              </button>
              <button
                disabled={debitLoading || !debitAmount || parseFloat(debitAmount) <= 0}
                onClick={async () => {
                  if (!debitBranch || !debitAmount) return;
                  setDebitLoading(true);
                  setError("");
                  try {
                    await api.post(`/api/admin/branches/${debitBranch.id}/debit`, {
                      amount: parseFloat(debitAmount),
                      currency: debitCurrency,
                      notes: debitNotes || undefined,
                    });
                    qc.invalidateQueries({ queryKey: ["admin-branches"] });
                    setDebitBranch(null);
                    setDebitAmount("");
                    setDebitNotes("");
                  } catch (e: any) {
                    setError(e.response?.data?.error ?? friendlyError(e) ?? "Failed to debit branch");
                  } finally {
                    setDebitLoading(false);
                  }
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-foreground px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {debitLoading ? t("branches.debiting") : t("branches.debit_balance")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Admin modal */}
      {showAddAdmin !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-accent/30 border border-border rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-foreground mb-1">{t("branches.create_admin")}</h2>
            <p className="text-sm text-muted-foreground mb-4">
              {t("branches.for_branch")}: <span className="text-foreground">{branches.find((b) => b.id === showAddAdmin)?.name}</span>
            </p>
            <p className="text-xs text-muted-foreground mb-4 bg-card rounded-lg p-3">
              {t("branches.create_admin_hint")}
            </p>
            {error && <p className="text-red-400 text-sm mb-3 bg-red-900/20 rounded-lg px-3 py-2">{error}</p>}
            <div className="space-y-3">
              {adminFormFields.map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
                  <input
                    className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    placeholder={placeholder}
                    value={(adminForm as any)[key]}
                    onChange={(e) => setAdminForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => { setShowAddAdmin(null); setError(""); }}
                className="flex-1 px-4 py-2 rounded-lg border border-muted text-foreground hover:bg-card text-sm">
                {t("common.cancel")}
              </button>
              <button
                onClick={() => addAdminMut.mutate({ branchId: showAddAdmin!, body: adminForm })}
                disabled={addAdminMut.isPending}
                className="flex-1 bg-primary hover:bg-primary text-foreground px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {t("branches.create_admin")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
