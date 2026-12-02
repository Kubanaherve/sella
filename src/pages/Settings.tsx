import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Store,
  User,
  Phone,
  Mail,
  Copy,
  Check,
  ShieldAlert,
  Trash2,
  Loader2,
  Save,
  CreditCard,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { deleteAccountRemote } from "@/services/billing";
import { clearAppUnlock } from "@/lib/appUnlock";
import { removeRememberedAccount } from "@/lib/rememberedAccounts";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";
import { getAppLanguage } from "@/lib/appLanguage";
import { businessCategoryLabel } from "@/lib/businessCategories";
import { useOwnerPin } from "@/hooks/useOwnerPin";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function SettingsPage() {
  const navigate = useNavigate();
  const { profile, user, logout, refreshProfile, mode } = useAuth();
  const { askOwnerPin, ownerPinDialog } = useOwnerPin();


  // The profile often arrives after first render (refresh, deep link, slow
  // network). Fill the form when it does, unless the owner already typed.
  const editedRef = useRef(false);
  const profileOwnerName =
    (profile && "owner_name" in profile && profile.owner_name) ||
    // Local shops created before owner_name was stored keep it in display_name.
    (profile && "display_name" in profile && profile.display_name) ||
    "";
  const profileBusinessName = (profile && "business_name" in profile && profile.business_name) || "";
  const [ownerName, setOwnerName] = useState(profileOwnerName);
  const [businessName, setBusinessName] = useState(profileBusinessName);
  useEffect(() => {
    if (editedRef.current) return;
    setOwnerName(profileOwnerName);
    setBusinessName(profileBusinessName);
  }, [profileOwnerName, profileBusinessName]);

  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Self-Service Deletion Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const shopCode =
    profile && "shop_code" in profile && profile.shop_code
      ? String(profile.shop_code)
      : null;
  const phone =
    profile && "phone" in profile && profile.phone
      ? String(profile.phone)
      : profile && "phone_normalized" in profile && profile.phone_normalized
      ? String(profile.phone_normalized)
      : "";
  const email =
    user?.email || (profile && "email" in profile && profile.email) || "";
  const category =
    profile && "business_category" in profile && profile.business_category
      ? String(profile.business_category)
      : "general_merchandise";

  const handleCopyCode = () => {
    if (!shopCode) return;
    navigator.clipboard.writeText(shopCode);
    setCopiedCode(true);
    notify.success(ui("Kode y'iduka yakoporowe", "Shop code copied"));
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim() || !businessName.trim()) {
      notify.error(ui("Uzuza izina ry'nyir'ubwite n'izina ry'ubucuruzi", "Please fill in both owner name and business name"));
      return;
    }

    setSaving(true);
    try {
      // Data layer picks cloud or local; the raw Supabase call failed in local mode.
      const { updateStoreProfile } = await import("@/db/api");
      await updateStoreProfile({
        owner_name: ownerName.trim(),
        business_name: businessName.trim(),
      });
      editedRef.current = false;
      await refreshProfile();
      notify.success(ui("Umwirondoro w'iduka wahinduwe", "Shop profile updated"));
    } catch (err: unknown) {
      notify.error(err instanceof Error ? err.message : ui("Guhindura umwirondoro byanze", "Failed to update profile"));
    } finally {
      setSaving(false);
    }
  };

  const handlePermanentAccountDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError("");

    if (deleteConfirmationText.trim().toUpperCase() !== "DELETE") {
      setDeleteError(ui("Andika DELETE kugira ngo wemeze gusiba burundu.", "Please type DELETE to confirm permanent erasure."));
      return;
    }

    setDeleting(true);
    try {
      if (mode === "cloud") {
        await deleteAccountRemote();
      } else {
        const { wipeAllBusinessData, logoutLocal } = await import("@/db/api");
        const { db } = await import("@/db/localDb");
        // The local wipe is PIN-gated in the data layer; ask for it here
        // instead of calling without one (which always failed).
        const ownerPin = await askOwnerPin(
          ui("Andika PIN y'umuyobozi kugira ngo usibe konti", "Enter the owner PIN to delete this account")
        );
        if (!ownerPin) {
          setDeleting(false);
          return;
        }
        await wipeAllBusinessData(ownerPin);
        if (profile?.id) await db.profiles.delete(profile.id);
        await logoutLocal();
      }

      if (phone) removeRememberedAccount(String(phone));
      clearAppUnlock();
      await logout();

      notify.success(ui("Konti n'amakuru yose yasibwe burundu.", "Account and all business data permanently erased."));
      navigate("/");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Account deletion failed";
      setDeleteError(msg);
      notify.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] font-sans selection:bg-[#0F172A] selection:text-white">
      {/* Header */}
      <header className="border-b border-[#E5E7EB] bg-white sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              to="/dashboard"
              className="inline-flex items-center justify-center gap-1.5 min-h-11 min-w-11 -ml-2 px-2 rounded-lg text-xs font-semibold text-[#6B7280] hover:text-[#111827] transition-colors"
              aria-label={ui("Subira ku Dashboard", "Back to Dashboard")}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">{ui("Subira ku Dashboard", "Back to Dashboard")}</span>
            </Link>
            <span className="hidden sm:inline text-[#E5E7EB]" aria-hidden="true">/</span>
            <span className="text-sm font-bold text-[#0F172A]">{ui("Igenamiterere", "Account settings")}</span>
          </div>

          <Link
            to="/billing"
            className="text-xs font-semibold text-[#0F172A] bg-[#FAFAFA] hover:bg-white px-3 py-1.5 rounded-lg border border-[#E5E7EB] transition-colors flex items-center gap-1.5"
          >
            <CreditCard size={14} />
            {ui("Kwishyura", "Billing")}
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">{ui("Konti n'Igenamiterere", "Account & Settings")}</h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {ui("Hindura umwirondoro w'iduka, amakuru yawe, n'ubuzima bw'amakuru.", "Manage your shop identity, profile credentials, and data privacy options.")}
          </p>
        </div>

        {!user && !profile && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-950">
            <div>
              <strong className="font-bold">{ui("Ntiwinjiye:", "Signed out:")}</strong>{" "}
              {ui("Injira ukoresheje telefone cyangwa email kugira ngo uhindure umwirondoro.", "Please sign in with your phone or email to edit your shop profile and settings.")}
            </div>
            <Link
              to="/login"
              className="px-4 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold rounded-lg shrink-0 shadow-xs"
            >
              {ui("Injira", "Sign in")}
            </Link>
          </div>
        )}

        {/* Profile Card */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">{ui("Amakuru y'iduka", "Shop information")}</h2>
              <p className="text-xs text-[#6B7280]">
                {ui("Izina n'amakuru abakiriya n'abakozi babona.", "The name and details customers and staff see.")}
              </p>
            </div>

            {shopCode && (
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <div className="text-[11px] font-semibold uppercase text-[#6B7280]">{ui("Kode y'iduka", "Shop code")}</div>
                  <div className="text-sm font-mono font-bold text-[#0F172A] whitespace-nowrap">{shopCode}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] hover:bg-[#FAFAFA] text-[#6B7280] hover:text-[#111827] transition-colors"
                  aria-label={ui("Koporora kode y'iduka", "Copy shop code")}
                >
                  {copiedCode ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  {ui("Izina ry'iduka", "Shop / Business Name")}
                </label>
                <div className="relative">
                  <Store className="absolute left-3.5 top-3 text-[#6B7280]" size={16} />
                  <Input
                    type="text"
                    value={businessName}
                    onChange={(e) => {
                      editedRef.current = true;
                      setBusinessName(e.target.value);
                    }}
                    className="pl-10 h-11 text-sm bg-white border-[#E5E7EB] rounded-xl focus-visible:ring-1 focus-visible:ring-[#0F172A]"
                    disabled={saving}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  {ui("Amazina ya nyir'iduka", "Owner / Manager Name")}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 text-[#6B7280]" size={16} />
                  <Input
                    type="text"
                    value={ownerName}
                    onChange={(e) => {
                      editedRef.current = true;
                      setOwnerName(e.target.value);
                    }}
                    className="pl-10 h-11 text-sm bg-white border-[#E5E7EB] rounded-xl focus-visible:ring-1 focus-visible:ring-[#0F172A]"
                    disabled={saving}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  {ui("Telefoni yanditse", "Registered Phone Number")}
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-3 text-[#6B7280]" size={16} />
                  <Input
                    type="text"
                    value={phone}
                    disabled
                    className="pl-10 h-11 text-sm bg-[#FAFAFA] border-[#E5E7EB] rounded-xl text-[#6B7280]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#111827]">
                  {ui("Imeyili yanditse", "Registered Email Address")}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 text-[#6B7280]" size={16} />
                  <Input
                    type="text"
                    value={email}
                    disabled
                    className="pl-10 h-11 text-sm bg-[#FAFAFA] border-[#E5E7EB] rounded-xl text-[#6B7280]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#111827]">
                {ui("Icyiciro cy'ubucuruzi", "Commercial Sector / Category")}
              </label>
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] text-xs font-medium text-[#111827]">
                {businessCategoryLabel(category, getAppLanguage() === "en" ? "en" : "rw")}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold h-10 px-5 rounded-xl shadow-xs"
              >
                {saving ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" />
                    <span>{ui("Birabikwa…", "Saving…")}</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <Save size={14} />
                    <span>{ui("Bika impinduka", "Save changes")}</span>
                  </span>
                )}
              </Button>
            </div>
          </form>
        </div>

        {/* Security & Access Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            to="/receipt-settings"
            className="p-5 rounded-2xl border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] transition-colors space-y-1.5 block shadow-xs"
          >
            <div className="font-semibold text-sm text-[#0F172A]">{ui("Resi n'icapiro", "Receipts and printing")}</div>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              {ui("Ikirango, ubutumwa bwo hasi n'amabwiriza yo gusubiza ibicuruzwa kuri resi.", "Logo, footer note and return policy on printed and digital receipts.")}
            </p>
          </Link>

          <Link
            to="/staff"
            className="p-5 rounded-2xl border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] transition-colors space-y-1.5 block shadow-xs"
          >
            <div className="font-semibold text-sm text-[#0F172A]">{ui("Abakozi na PIN zabo", "Staff and cashier PINs")}</div>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              {ui("Ongeraho abakozi kandi ubahe PIN y'imibare 4.", "Add staff and give each cashier a 4-digit PIN.")}
            </p>
          </Link>
        </div>

        {/* Mandatory Self-Service Account Deletion Section (Apple & Google Compliant) */}
        <section className="bg-white rounded-2xl border border-red-200 p-6 sm:p-8 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
              <ShieldAlert size={20} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#0F172A]">{ui("Siba konti n'amakuru yose", "Delete Account & Erase All Data")}</h2>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                {ui(
                  "Siba konti y'iduka n'amakuru yose: abakiriya, ideni, ububiko n'amateka y'igurisha.",
                  "Delete your shop account and everything in it: customers, credit records, stock and sales history."
                )}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
            {ui(
              "Ibi ntibisubizwa inyuma. Amakuru amaze gusibwa ntashobora kugarurwa.",
              "This cannot be undone. Deleted data cannot be recovered."
            )}
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setDeleteConfirmationText("");
                setDeleteError("");
                setDeleteModalOpen(true);
              }}
              className="text-xs font-semibold h-10 px-4 rounded-xl gap-2"
            >
              <Trash2 size={14} />
              <span>{ui("Siba konti burundu", "Permanently Delete Account")}</span>
            </Button>
          </div>
        </section>
      </main>

      {/* Confirmation dialog: Radix gives focus trap, Escape and screen-reader semantics. */}
      <Dialog
        open={deleteModalOpen}
        onOpenChange={(open) => {
          if (!deleting) setDeleteModalOpen(open);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-lg font-bold text-red-600 flex items-center gap-2">
              <Trash2 size={18} aria-hidden="true" />
              <span>{ui("Emeza gusiba burundu", "Confirm permanent deletion")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6B7280] leading-relaxed">
              {ui(
                `Ibi bisiba konti ya ${businessName || "iduka"}, abakiriya, ideni, ububiko n'amateka y'igurisha.`,
                `This deletes ${businessName || "your shop"}, its customers, credit records, stock and sales history.`
              )}
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {deleteError}
            </div>
          )}

          <form onSubmit={handlePermanentAccountDeletion} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="delete-confirm" className="block text-xs font-semibold text-[#111827]">
                {ui("Andika", "Type")} <span className="font-mono text-red-600 font-bold">DELETE</span>{" "}
                {ui("kugira ngo wemeze", "to confirm")}
              </label>
              <Input
                id="delete-confirm"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="DELETE"
                value={deleteConfirmationText}
                onChange={(e) => setDeleteConfirmationText(e.target.value)}
                disabled={deleting}
                className="h-11 text-sm bg-white border-[#E5E7EB] rounded-xl focus-visible:ring-1 focus-visible:ring-red-500 font-mono"
                required
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleting}
                className="h-11 text-sm border-[#E5E7EB] bg-white"
              >
                {ui("Reka", "Cancel")}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={deleting || deleteConfirmationText.trim().toUpperCase() !== "DELETE"}
                className="h-11 text-sm font-semibold"
              >
                {deleting ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    <span>{ui("Birasibwa…", "Deleting…")}</span>
                  </span>
                ) : (
                  <span>{ui("Siba burundu", "Delete permanently")}</span>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {ownerPinDialog}
    </div>
  );
}
