import { useEffect, useRef, useState } from "react";
import { visibleEmail } from "@/lib/shopIdentity";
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
import { AccountHeader } from "@/components/account/AccountHeader";
import { AppearanceCard } from "@/components/account/AppearanceCard";
import { ReceiptBrandingEditor } from "@/components/receipt/ReceiptBrandingEditor";
import { EbmSettingsEditor } from "@/components/receipt/EbmSettingsEditor";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function SettingsPage() {
  useAppLanguage();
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
    visibleEmail(user?.email || (profile && "email" in profile ? (profile.email as string | null) : null)) || "";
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
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-primary selection:text-primary-foreground">
      {/* Header */}
      <AccountHeader
        title={ui("Igenamiterere", "Account settings")}
        right={
          <Link
              to="/billing"
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-card"
            >
              <CreditCard size={14} />
              {ui("Kwishyura", "Billing")}
            </Link>
        }
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-3 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">{ui("Konti n'Igenamiterere", "Account & Settings")}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {ui("Hindura umwirondoro w'iduka, amakuru yawe, n'ubuzima bw'amakuru.", "Manage your shop identity, profile credentials, and data privacy options.")}
          </p>
        </div>

        {!user && !profile && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-950 dark:text-blue-200">
            <div>
              <strong className="font-bold">{ui("Ntiwinjiye:", "Signed out:")}</strong>{" "}
              {ui("Injira ukoresheje telefone cyangwa email kugira ngo uhindure umwirondoro.", "Please sign in with your phone or email to edit your shop profile and settings.")}
            </div>
            <Link
              to="/login"
              className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-lg shrink-0 shadow-xs"
            >
              {ui("Injira", "Sign in")}
            </Link>
          </div>
        )}

        <AppearanceCard />

        {(user || profile) && (
          <>
        {/* Profile Card */}
        <div className="sella-list-card p-3.5 sm:p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
            <div>
              <h2 className="text-sm font-semibold text-foreground">{ui("Amakuru y'iduka", "Shop information")}</h2>
              <p className="text-sm text-muted-foreground">
                {ui("Izina n'amakuru abakiriya n'abakozi babona.", "The name and details customers and staff see.")}
              </p>
            </div>

            {shopCode && (
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <div className="text-[11px] font-semibold uppercase text-muted-foreground">{ui("Kode y'iduka", "Shop code")}</div>
                  <div className="text-sm font-mono font-bold text-foreground whitespace-nowrap">{shopCode}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-border hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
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
                <label className="block text-sm font-medium text-foreground">
                  {ui("Izina ry'iduka", "Shop / Business Name")}
                </label>
                <div className="relative">
                  <Store className="absolute left-3.5 top-3 text-muted-foreground" size={16} />
                  <Input
                    type="text"
                    value={businessName}
                    onChange={(e) => {
                      editedRef.current = true;
                      setBusinessName(e.target.value);
                    }}
                    className="pl-10 h-11 text-sm bg-card border-border rounded-xl focus-visible:ring-1 focus-visible:ring-primary"
                    disabled={saving}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">
                  {ui("Amazina ya nyir'iduka", "Owner / Manager Name")}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3 text-muted-foreground" size={16} />
                  <Input
                    type="text"
                    value={ownerName}
                    onChange={(e) => {
                      editedRef.current = true;
                      setOwnerName(e.target.value);
                    }}
                    className="pl-10 h-11 text-sm bg-card border-border rounded-xl focus-visible:ring-1 focus-visible:ring-primary"
                    disabled={saving}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">
                  {ui("Telefoni yanditse", "Registered Phone Number")}
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-3 text-muted-foreground" size={16} />
                  <Input
                    type="text"
                    value={phone}
                    disabled
                    className="pl-10 h-11 text-sm bg-background border-border rounded-xl text-muted-foreground"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">
                  {ui("Imeyili yanditse", "Registered Email Address")}
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 text-muted-foreground" size={16} />
                  <Input
                    type="text"
                    value={email}
                    disabled
                    className="pl-10 h-11 text-sm bg-background border-border rounded-xl text-muted-foreground"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">
                {ui("Icyiciro cy'ubucuruzi", "Commercial Sector / Category")}
              </label>
              <div className="p-3 rounded-xl bg-background border border-border text-xs font-medium text-foreground">
                {businessCategoryLabel(category, getAppLanguage() === "en" ? "en" : "rw")}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                type="submit"
                disabled={saving}
                className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold h-10 px-5 rounded-xl shadow-xs"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            to="/receipt-settings"
            className="sella-list-card p-3.5 sm:p-4 hover:bg-muted/40 transition-colors space-y-1 block min-h-11"
          >
            <div className="font-semibold text-sm text-foreground">{ui("Resi n'icapiro", "Receipts and printing")}</div>
            <p className="text-sm text-muted-foreground leading-snug">
              {ui("Ikirango, ubutumwa bwo hasi n'amabwiriza yo gusubiza ibicuruzwa kuri resi.", "Logo, footer note and return policy on printed and digital receipts.")}
            </p>
          </Link>

          <Link
            to="/staff"
            className="sella-list-card p-3.5 sm:p-4 hover:bg-muted/40 transition-colors space-y-1 block min-h-11"
          >
            <div className="font-semibold text-sm text-foreground">{ui("Abakozi na PIN zabo", "Staff and cashier PINs")}</div>
            <p className="text-sm text-muted-foreground leading-snug">
              {ui("Ongeraho abakozi kandi ubahe PIN y'imibare 4.", "Add staff and give each cashier a 4-digit PIN.")}
            </p>
          </Link>
        </div>

        <ReceiptBrandingEditor />

        <EbmSettingsEditor />

        {/* Mandatory Self-Service Account Deletion Section (Apple & Google Compliant) */}
        <section className="rounded-2xl border border-red-200 bg-red-50/60 dark:border-red-500/30 dark:bg-red-500/10 p-3.5 sm:p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 dark:bg-red-500/10 dark:border-red-500/30 flex items-center justify-center text-red-600 shrink-0">
              <ShieldAlert size={20} />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-foreground">{ui("Siba konti n'amakuru yose", "Delete Account & Erase All Data")}</h2>
              <p className="text-sm text-muted-foreground leading-snug">
                {ui(
                  "Siba konti y'iduka n'amakuru yose: abakiriya, ideni, ububiko n'amateka y'igurisha.",
                  "Delete your shop account and everything in it: customers, credit records, stock and sales history."
                )}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-red-50 border border-red-200 dark:bg-red-500/10 dark:border-red-500/30 text-sm text-red-800 dark:text-red-200 leading-snug">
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
          </>
        )}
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
            <DialogTitle className="text-sm font-semibold text-red-600 flex items-center gap-2">
              <Trash2 size={18} aria-hidden="true" />
              <span>{ui("Emeza gusiba burundu", "Confirm permanent deletion")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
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
              <label htmlFor="delete-confirm" className="block text-sm font-medium text-foreground">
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
                className="h-11 text-sm bg-card border-border rounded-xl focus-visible:ring-1 focus-visible:ring-destructive font-mono"
                required
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleting}
                className="h-11 text-sm border-border bg-card"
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
