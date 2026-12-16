import React, { useState, useEffect, useCallback } from "react";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { useNavigate } from "react-router-dom";
import {
  Users,
  UserPlus,
  KeyRound,
  ShieldAlert,
  UserX,
  UserCheck,
  Clock,
  TrendingUp,
  Receipt,
  Store,
  RefreshCw,
  AlertCircle,
  Copy,
  Check,
  Shield,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import { formatCurrency } from "@/lib/kinyarwanda";
import { cashierLimit, hasWriteAccess } from "@/lib/entitlements";
import { ui } from "@/lib/uiLang";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  listShopStaff,
  addShopStaff,
  toggleStaffStatus,
  resetStaffPin,
  revokeStaffSession,
} from "@/lib/staff";
import type { ShopStaff, StaffRole } from "@/db/types";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";

export const StaffManagementPage: React.FC = () => {
  useAppLanguage();
  const navigate = useNavigate();
  const { profile, subscription } = useAuth();
  const { isCashierMode } = useCashierMode();
  const { askOwnerPin, ownerPinDialog } = useOwnerPin();

  const [staffList, setStaffList] = useState<ShopStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Modal States
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<StaffRole>("cashier");
  const [submitting, setSubmitting] = useState(false);

  // PIN Reset Modal State
  const [resetModalStaff, setResetModalStaff] = useState<ShopStaff | null>(null);
  const [resetPinValue, setResetPinValue] = useState("");

  const shopCode =
    profile && "shop_code" in profile && profile.shop_code
      ? String(profile.shop_code)
      : "";
  const shopName =
    profile && "business_name" in profile && profile.business_name
      ? String(profile.business_name)
      : "Iduka";
  const ownerId =
    profile && "user_id" in profile && profile.user_id
      ? String(profile.user_id)
      : profile
      ? String(profile.id)
      : "";

  const loadStaff = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const data = await listShopStaff(ownerId, shopCode);
      setStaffList(data);
    } catch (e) {
      console.error("Error loading staff:", e);
      toast.error(ui("Ntibyashobotse kubona urutonde rw'abakozi", "Could not load the staff list"));
    } finally {
      setLoading(false);
    }
  }, [ownerId, shopCode]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const copyShopCode = () => {
    if (!shopCode) return;
    navigator.clipboard.writeText(shopCode);
    setCopiedCode(true);
    toast.success(ui("Shop Code yakopiwemo neza!", "Shop Code copied!"));
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) {
      toast.error(ui("Uzuza izina na telefone by'umukozi", "Enter the cashier name and phone"));
      return;
    }
    const onTrial = subscription?.status === "trialing" && hasWriteAccess(subscription);
    const product = subscription?.productPlan === "pro" ? "pro" : "normal";
    const maxCashiers = cashierLimit(product, onTrial);
    const activeCashiers = staffList.filter((s) => s.status === "active").length;
    if (activeCashiers >= maxCashiers) {
      toast.error(
        ui(
          `Iyi gahunda yemera abakozi ${maxCashiers} gusa.`,
          `This plan allows ${maxCashiers} cashier${maxCashiers === 1 ? "" : "s"}.`
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      await addShopStaff(ownerId, shopCode, {
        name: newName.trim(),
        phone: newPhone.trim(),
        role: newRole,
      });
      toast.success(
        ui(
          `Umukozi ${newName.trim()} yongewemo! Azashyiraho PIN ye ubwo azaba yinjira.`,
          `${newName.trim()} was added! They will set their PIN when they sign in.`
        )
      );
      setNewName("");
      setNewPhone("");
      setAddModalOpen(false);
      await loadStaff();
    } catch (err) {
      toast.error(userErrorMessage(err, ui("Ntibyashobotse kongera umukozi", "Could not add the cashier")));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (staff: ShopStaff) => {
    const nextActive = staff.status !== "active";
    if (
      !(await confirmAction({
        tone: nextActive ? "default" : "warning",
        title: nextActive
          ? ui(`Gufungura ${staff.name}?`, `Reactivate ${staff.name}?`)
          : ui(`Guhagarika ${staff.name}?`, `Deactivate ${staff.name}?`),
        description: nextActive
          ? ui("Azongera kwinjira akoresheje PIN ye.", "They can sign in again with their PIN.")
          : ui("Ntazongera kwinjira kugeza umufunguye.", "They cannot sign in until you reactivate them."),
        confirmLabel: nextActive ? ui("Fungura", "Reactivate") : ui("Hagarika", "Deactivate"),
      }))
    ) {
      return;
    }
    try {
      await toggleStaffStatus(staff.id, nextActive);
      toast.success(
        nextActive
          ? ui(`Konti ya ${staff.name} yongeye gukora!`, `${staff.name}'s account is active again!`)
          : ui(`Konti ya ${staff.name} yahagaritswe!`, `${staff.name}'s account was deactivated!`)
      );
      await loadStaff();
    } catch (e) {
      toast.error(userErrorMessage(e, ui("Habaye ikosa mu guhindura status", "Could not change the status")));
    }
  };

  const handleResetPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalStaff) return;
    if (!/^\d{4}$/.test(resetPinValue.trim())) {
      toast.error(ui("PIN igomba kuba imibare 4", "The PIN must be 4 digits"));
      return;
    }
    setSubmitting(true);
    try {
      await resetStaffPin(resetModalStaff.id, resetPinValue.trim());
      toast.success(ui(`PIN ya ${resetModalStaff.name} yahinduwe neza!`, `${resetModalStaff.name}'s PIN was changed!`));
      setResetModalStaff(null);
      setResetPinValue("");
      await loadStaff();
    } catch (err) {
      toast.error(userErrorMessage(err, ui("Habaye ikosa mu guhindura PIN", "Could not change the PIN")));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeSession = async (staff: ShopStaff) => {
    if (
      !(await confirmAction({
        tone: "warning",
        title: ui(`Gusohora ${staff.name} ako kanya?`, `Sign ${staff.name} out now?`),
        description: ui(
          "Azasohorwa kuri telefone ye ako kanya, asabwe kongera kwinjira.",
          "They will be signed out of their phone right away and must sign in again."
        ),
        confirmLabel: ui("Sohora", "Sign out"),
      }))
    ) {
      return;
    }
    try {
      await revokeStaffSession(staff.id);
      toast.success(ui(`Session ya ${staff.name} yasheshwe ako kanya!`, `${staff.name} was signed out!`));
      await loadStaff();
    } catch (e) {
      toast.error(userErrorMessage(e, ui("Habaye ikosa mu gusesa session", "Could not end the session")));
    }
  };

  const formatLastActive = (iso: string | null) => {
    if (!iso) return ui("Ntarinjira", "Never signed in");
    try {
      const date = new Date(iso);
      const diffMs = Date.now() - date.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffMins < 2) return ui("Arakora ubu", "Active now");
      if (diffMins < 60) return ui(`Iminota ${diffMins} ishize`, `${diffMins} min ago`);
      if (diffHours < 24) return ui(`Amasaha ${diffHours} ashize`, `${diffHours} h ago`);
      if (diffDays === 1) return ui("Ejo hashize", "Yesterday");
      return ui(`${diffDays} iminsi ishize`, `${diffDays} days ago`);
    } catch {
      return "—";
    }
  };

  // If viewing in Cashier Mode, protect with Owner PIN
  if (isCashierMode) {
    return (
      <div className="sella-page flex flex-col items-center justify-center p-6 text-center space-y-4">
        {ownerPinDialog}
        <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
          <Shield size={32} />
        </div>
        <h2 className="text-lg sm:text-xl font-bold">{ui("Urupapuro rw'Umuyobozi", "Owner page")}</h2>
        <p className="text-sm text-muted-foreground max-w-sm">
          {ui(
            "Cashier Mode irakora. Ugomba gushyiramo PIN y'umuyobozi kugira ngo ufungure urupapuro rw'abakozi.",
            "Cashier Mode is on. Enter the owner PIN to open the staff page."
          )}
        </p>
        <Button
          onClick={async () => {
            const pin = await askOwnerPin(
              ui("PIN y'umuyobozi kugira ngo urebe abakozi", "Owner PIN to view staff")
            );
            if (!pin) return;
            navigate("/staff");
          }}
          className="btn-navy"
        >
          {ui("Injiza PIN y'Umuyobozi", "Enter owner PIN")}
        </Button>
      </div>
    );
  }

  const activeStaffCount = staffList.filter((s) => s.status === "active").length;
  const totalSalesRecorded = staffList.reduce(
    (sum, s) => sum + (s.total_sales_volume || 0),
    0
  );

  return (
    <div className="sella-page">
      {ownerPinDialog}
      <PageHeader
        title={ui("Abakozi bo mu Iduka", "Shop staff")}
        subtitle={ui(
          `${staffList.length} abakozi bose · ${activeStaffCount} bari ku kazi`,
          `${staffList.length} staff · ${activeStaffCount} active`
        )}
        right={
          <Button
            size="sm"
            onClick={() => setAddModalOpen(true)}
            className="btn-navy gap-1.5 h-11 min-w-11"
            aria-label={ui("Ongeraho umukozi", "Add cashier")}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{ui("Ongeraho umukozi", "Add cashier")}</span>
          </Button>
        }
      />

      <div className="sella-page-body space-y-3 max-w-4xl mx-auto pb-12">
        {/* Shop code for cashier onboarding + what a staff PIN can do */}
        <div className="sella-group">
          <div className="flex items-center gap-3 px-3.5 py-3">
            <span className="sella-row-icon">
              <Store size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="sella-caption">{ui("Kode y'iduka yo guha abakozi", "Shop code for staff")}</p>
              <code className="text-[15px] font-semibold tracking-wider text-primary">
                {shopCode || "SEL-••••"}
              </code>
            </div>
            <button
              type="button"
              onClick={copyShopCode}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors hover:text-primary"
              title={ui("Kopi Shop Code", "Copy Shop Code")}
              aria-label={ui("Kopi Shop Code", "Copy Shop Code")}
            >
              {copiedCode ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
            </button>
          </div>
          <p className="px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
            {ui(
              "Umukozi ashyira iyi code muri Sella kuri telefoni ye, agashyiraho PIN ye. PIN y'umukozi ikora kugurisha, resi no kwakira ubwishyu gusa; ibiciro, ububiko n'igenamiterere bisaba PIN ya nyir'iduka.",
              "Staff enter this code in Sella on their phone and set a PIN. A staff PIN only opens selling, receipts and debt payments; prices, stock and settings need the owner PIN."
            )}
          </p>
        </div>

        {/* Overview: one strip, three figures */}
        <div className="sella-group grid grid-cols-3 !divide-x divide-border [&>*+*]:!border-t-0">
          <div className="min-w-0 px-3 py-2.5">
            <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
              <Users size={12} /> {ui("Bose", "Staff")}
            </p>
            <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{staffList.length}</p>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
              <Clock size={12} /> {ui("Ku kazi", "Active")}
            </p>
            <p className="mt-0.5 text-[17px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {activeStaffCount}
            </p>
          </div>
          <div className="min-w-0 px-3 py-2.5">
            <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
              <TrendingUp size={12} /> {ui("Baciye", "Sold")}
            </p>
            <p className="mt-0.5 truncate text-[15px] font-semibold text-primary tabular-nums">
              {formatCurrency(totalSalesRecorded)}
            </p>
          </div>
        </div>

        {/* Staff List */}
        {loading ? (
          <div className="py-12 text-center text-muted-foreground text-sm flex items-center justify-center gap-2">
            <RefreshCw size={16} className="animate-spin" />
            <span>{ui("Turi gushaka urutonde rw'abakozi…", "Loading staff…")}</span>
          </div>
        ) : staffList.length === 0 ? (
          <div className="glass-card rounded-2xl !py-8 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Users size={24} />
            </div>
            <h3 className="sella-card-title">{ui("Nta bakozi barongerwamo", "No staff added yet")}</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {ui(
                "Kanda « Ongeraho umukozi » wandike umukozi wemerewe kugurisha mu iduka ryawe.",
                "Tap “Add cashier” to register a staff member who can sell in your shop."
              )}
            </p>
            <Button
              onClick={() => setAddModalOpen(true)}
              size="sm"
              className="btn-navy gap-1.5"
            >
              <UserPlus size={15} /> {ui("Ongeraho umukozi wa mbere", "Add your first cashier")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {staffList.map((staff) => {
              const isActive = staff.status === "active";
              return (
                <div
                  key={staff.id}
                  className={`glass-card rounded-2xl border transition-all ${
                    isActive
                      ? "border-border/60 hover:border-primary/40"
                      : "border-rose-300/40 bg-rose-50/20 opacity-80"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Left: Avatar + Details */}
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm shrink-0 ${
                          isActive
                            ? "bg-primary/10 text-primary"
                            : "bg-rose-100 text-rose-600"
                        }`}
                      >
                        {staff.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="sella-card-title">{staff.name}</p>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wide ${
                              isActive
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/20"
                            }`}
                          >
                            {isActive ? ui("Ku kazi", "Active") : ui("Yahagaritswe", "Deactivated")}
                          </span>
                          <span className="text-xs bg-muted px-2 py-0.5 rounded-md text-muted-foreground capitalize">
                            {staff.role}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{staff.phone}</p>
                        <p className="text-xs text-muted-foreground/80 flex items-center gap-1 pt-1">
                          <Clock size={12} />
                          <span>{ui("Aheruka gukora", "Last active")}: {formatLastActive(staff.last_active_at)}</span>
                        </p>
                      </div>
                    </div>

                    {/* Middle: Sales Performance */}
                    <div className="sm:text-right bg-background/50 sm:bg-transparent p-2.5 sm:p-0 rounded-xl">
                      <p className="text-xs text-muted-foreground flex items-center sm:justify-end gap-1">
                        <Receipt size={12} />
                        <span>{ui("Igurisha bakoze", "Sales made")}</span>
                      </p>
                      <p className="text-sm font-bold text-foreground tabular-nums">
                        {formatCurrency(staff.total_sales_volume || 0)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ui(`${staff.total_sales_count || 0} igurisha ryose`, `${staff.total_sales_count || 0} sales in total`)}
                      </p>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="mt-3 pt-3 border-t border-border/40 flex items-center justify-end gap-2 flex-wrap">
                    {/* Reset PIN */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!isActive}
                      onClick={() => {
                        if (!isActive) return;
                        setResetModalStaff(staff);
                        setResetPinValue("");
                      }}
                      className="h-11 text-sm gap-1 disabled:opacity-50"
                      title={!isActive ? ui("Banza ufungure umukozi mbere yo guhindura PIN", "Reactivate the cashier before changing the PIN") : ui("Hindura PIN", "Change PIN")}
                    >
                      <KeyRound size={13} />
                      <span>{ui("Hindura PIN", "Change PIN")}</span>
                    </Button>

                    {/* Revoke Session Immediately */}
                    {isActive && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRevokeSession(staff)}
                        className="h-11 text-sm gap-1 border-amber-300 text-amber-700 hover:bg-amber-50 dark:text-amber-300"
                        title={ui("Sohora umukozi kuri telephone ye ako kanya", "Sign the cashier out of their phone now")}
                      >
                        <ShieldAlert size={13} />
                        <span>{ui("Sohora ako kanya", "Sign out now")}</span>
                      </Button>
                    )}

                    {/* Deactivate / Reactivate */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleToggleStatus(staff)}
                      className={`h-8 text-xs gap-1 ${
                        isActive
                          ? "border-rose-200 text-rose-700 hover:bg-rose-50 dark:text-rose-400"
                          : "border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                      }`}
                    >
                      {isActive ? <UserX size={13} /> : <UserCheck size={13} />}
                      <span>{isActive ? ui("Hagarika", "Deactivate") : ui("Subizaho", "Reactivate")}</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Add New Staff Member */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 sella-overlay flex items-center justify-center p-4">
          <div className="sella-modal-panel glass-card rounded-3xl w-full max-w-md p-5 bg-card border border-border shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <UserPlus size={18} />
                </div>
                <div>
                  <h3 className="font-semibold text-base">{ui("Ongeraho umukozi", "Add cashier")}</h3>
                  <p className="text-xs text-muted-foreground">{shopName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="sella-modal-close text-muted-foreground hover:text-foreground"
                aria-label={ui("Funga", "Close")}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAddStaff} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="staff-management-new-name" className="text-xs font-semibold">{ui("Izina ry'Umukozi *", "Cashier name *")}</label>
                <Input id="staff-management-new-name"
                  required
                  placeholder={ui("urugero: Aline Mutesi", "e.g. Aline Mutesi")}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="staff-management-new-phone" className="text-xs font-semibold">{ui("Telefone y'Umukozi *", "Cashier phone *")}</label>
                <Input id="staff-management-new-phone"
                  required
                  type="tel"
                  placeholder="0788..."
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="h-10"
                />
                <p className="text-xs text-muted-foreground">
                  {ui("Iyi nimero azayikoresha yinjira muri Sella na Shop Code yawe.", "They use this number with your Shop Code to sign in to Sella.")}
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="staff-management-new-role" className="text-xs font-semibold">{ui("Inshingano (Role)", "Role")}</label>
                <select id="staff-management-new-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as StaffRole)}
                  className="w-full h-10 px-3 rounded-xl border border-input bg-background text-sm"
                >
                  <option value="cashier">{ui("Umucuruzi (Cashier — POS, resi n'amadeni)", "Cashier (POS, receipts & debt payments)")}</option>
                  <option value="manager">{ui("Umukuru w'Abacuruzi (Supervisor — ububiko & igenamigambi birarindirwa nyir'iduka)", "Supervisor / Lead Cashier (POS & debt payments; stock & settings remain owner-only)")}</option>
                </select>
              </div>

              <div className="bg-primary/5 border border-primary/20 rounded-xl p-3 text-xs text-muted-foreground space-y-1">
                <p className="font-semibold text-foreground">{ui("💡 Uko bishyiraho PIN:", "💡 How the PIN is set:")}</p>
                <p>
                  {ui("Umukozi azashyiraho PIN ye y'akazi kuri telephone ye ubwo azaba yinjira akoresheje Shop Code", "The cashier sets their own work PIN on their phone when signing in with Shop Code")} <strong>{shopCode}</strong>.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddModalOpen(false)}
                  className="w-1/2 h-10"
                >
                  {ui("Reka", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-1/2 h-10 btn-navy"
                >
                  {submitting ? ui("Tegereza…", "Please wait…") : ui("Emeza Umukozi", "Add cashier")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Staff PIN */}
      {resetModalStaff && (
        <div className="fixed inset-0 z-50 sella-overlay flex items-center justify-center p-4">
          <div className="sella-modal-panel glass-card rounded-3xl w-full max-w-sm p-5 bg-card border border-border shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                  <KeyRound size={18} />
                </div>
                <div>
                  <h3 className="font-semibold text-base">{ui("Hindura PIN y'Umukozi", "Change cashier PIN")}</h3>
                  <p className="text-xs text-muted-foreground">{resetModalStaff.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetModalStaff(null)}
                className="sella-modal-close text-muted-foreground hover:text-foreground"
                aria-label={ui("Funga", "Close")}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleResetPinSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="staff-management-reset-pin-value" className="text-xs font-semibold">{ui("PIN Nshya (Imibare 4) *", "New PIN (4 digits) *")}</label>
                <Input id="staff-management-reset-pin-value"
                  required
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  value={resetPinValue}
                  onChange={(e) => setResetPinValue(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="h-11 text-center text-xl tracking-widest font-mono"
                />
                <p className="text-xs text-muted-foreground text-center">
                  {ui("Umukozi azakoresha iyi PIN nshya ubutaha yinjira.", "The cashier will use this new PIN next time they sign in.")}
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setResetModalStaff(null)}
                  className="w-1/2 h-10"
                >
                  {ui("Reka", "Cancel")}
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || resetPinValue.length !== 4}
                  className="w-1/2 h-10 btn-navy"
                >
                  {submitting ? ui("Tegereza…", "Please wait…") : ui("Hindura PIN", "Change PIN")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffManagementPage;
