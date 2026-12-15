import { useNavigate } from "react-router-dom";
import {
  Users,
  Bell,
  CreditCard,
  UserCircle,
  AlertTriangle,
  Download,
  Shield,
  LogOut,
  ChevronRight,
  FileText,
  MessageCircle,
  ShoppingBag,
  Store,
  ExternalLink,
  BellRing,
  ChefHat,
  Languages,
  UserCog,
  ShieldCheck,
  LifeBuoy,
  Lock,
  ScanLine,
} from "lucide-react";
import { version as appVersion } from "../../package.json";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { isNativeApp, showWebOnlyTools } from "@/lib/platform";
import { useAccountStatus } from "@/contexts/AccountStatusContext";
import { hapticLight } from "@/lib/haptics";
import { accessLabel } from "@/lib/entitlements";
import { BrandMark } from "@/components/BrandMark";
import { ui } from "@/lib/uiLang";
import { labels } from "@/lib/kinyarwanda";
import { t, APP_LANGUAGES } from "@/i18n";
import { setAppLanguage, type AppLanguage } from "@/lib/appLanguage";
import { useAppLanguage } from "@/i18n/useAppLanguage";

/** One row, native picker: ten languages no longer fill half the screen. */
function LanguageRow() {
  const lang = useAppLanguage();
  const current = APP_LANGUAGES.find((l) => l.id === lang)?.label ?? lang;
  return (
    <label className="sella-row relative cursor-pointer">
      <span className="sella-row-icon">
        <Languages size={17} />
      </span>
      <span className="flex-1 min-w-0 text-sm font-medium text-foreground">{t("SETT-006")}</span>
      <span className="truncate text-sm text-muted-foreground">{current}</span>
      <ChevronRight size={16} className="text-muted-foreground/70 shrink-0" />
      <select
        aria-label={t("SETT-006")}
        value={lang}
        onChange={(e) => setAppLanguage(e.target.value as AppLanguage)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {APP_LANGUAGES.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const MorePage = () => {
  useAppLanguage();
  const navigate = useNavigate();
  const { openAccountStatusModal } = useAccountStatus();
  const native = isNativeApp();
  const { profile, logout, subscription, mode, isSuperAdmin, canWrite } = useAuth();

  const shopName =
    (profile && "business_name" in profile && profile.business_name) ||
    (profile && "display_name" in profile && profile.display_name) ||
    "Sella";
  const shopCode =
    profile && "shop_code" in profile && profile.shop_code
      ? String(profile.shop_code)
      : null;

  const rows: Array<{
    icon: typeof Users;
    label: string;
    hint?: string;
    path?: string;
    onClick?: () => void;
    danger?: boolean;
    hide?: boolean;
    badge?: string;
    group?: "shop" | "account" | "help" | "admin" | "exit";
  }> = [
    {
      icon: ScanLine,
      label: ui("Isanduku: sikana ugurishe", "Till: scan and sell"),
      hint: ui("Barcode, fagitire zabitswe, printer ya resi", "Barcodes, saved bills, receipt printer"),
      path: "/pos/bill",
      group: "shop",
    },
    {
      icon: MessageCircle,
      label: labels.assistantRow,
      path: "/assistant",
      group: "shop",
    },
    {
      icon: Users,
      label: labels.clientsRow,
      path: "/clients",
      group: "shop",
    },
    {
      icon: ChefHat,
      label: ui("Igikoni n'ibisobanuro", "Kitchen & recipes"),
      badge: "Pro",
      path: "/kitchen",
      group: "shop",
    },
    {
      icon: UserCog,
      label: t("STAF-001"),
      path: "/staff",
      group: "shop",
    },
    {
      icon: AlertTriangle,
      label: ui("Igurisha ritegereje", "Pending sales"),
      path: "/sync-conflicts",
      group: "shop",
    },
    {
      icon: Bell,
      label: labels.inboxRow,
      path: "/inbox",
      group: "account",
    },
    {
      icon: CreditCard,
      label: labels.billingRow,
      hint: accessLabel(subscription),
      path: native ? undefined : "/subscribe",
      group: "account",
      onClick: native ? () => openAccountStatusModal("Billing") : undefined,
    },
    {
      icon: UserCircle,
      label: labels.accountRow,
      path: "/account",
      group: "account",
    },
    {
      icon: ShieldCheck,
      label: ui("RRA EBM: resi na raporo", "RRA EBM: receipts and reports"),
      path: "/ebm",
      group: "account",
    },
    {
      icon: FileText,
      label: labels.receiptRow,
      path: "/receipt-settings",
      group: "account",
    },
    {
      icon: Download,
      label: labels.installRow,
      hint: labels.installHint,
      path: "/install",
      group: "account",
      hide: !showWebOnlyTools(),
    },
    {
      icon: FileText,
      label: labels.importRow,
      hint: labels.importHint,
      path: "/import-customers",
      group: "shop",
      hide: !showWebOnlyTools() || !canWrite,
    },
    {
      icon: Download,
      label: labels.importInventoryRow,
      path: "/import-inventory",
      group: "shop",
      hide: !canWrite,
    },
    {
      icon: Shield,
      label: ui("Ikibaho cy'ubuyobozi", "Admin dashboard"),
      path: "/admin",
      group: "admin",
      hide: !isSuperAdmin,
    },
    {
      icon: Shield,
      label: ui("Ubwishyu bw'ubuyobozi", "Admin payments"),
      path: "/admin/payments",
      group: "admin",
      hide: !isSuperAdmin,
    },
    {
      icon: BellRing,
      label: ui("Amatangazo ya konti", "Account notifications"),
      path: "/notifications",
      group: "account",
      // Billing notifications come from the cloud account only.
      hide: mode !== "cloud",
    },
    {
      icon: LifeBuoy,
      label: ui("Ubufasha", "Help & support"),
      path: "/support",
      group: "help",
    },
    {
      icon: Lock,
      label: ui("Ibanga n'amategeko", "Privacy & terms"),
      path: "/privacy",
      group: "help",
    },
    {
      icon: LogOut,
      label: labels.signOut,
      danger: true,
      group: "exit",
      onClick: async () => {
        await logout();
        navigate("/");
      },
    },
  ];

  const visible = rows.filter((r) => !r.hide);
  const sections: Array<{ key: string; title?: string }> = [
    { key: "shop", title: ui("Iduka", "Shop") },
    { key: "account", title: ui("Konti", "Account") },
    { key: "help" },
    { key: "admin", title: "Admin" },
    { key: "exit" },
  ];

  const renderRow = (row: (typeof rows)[number]) => {
    const Icon = row.icon;
    return (
      <button
        key={row.label}
        type="button"
        className="sella-row"
        onClick={() => {
          void hapticLight();
          if (row.onClick) void row.onClick();
          else if (row.path) navigate(row.path);
        }}
      >
        <span className={row.danger ? "sella-row-icon !bg-destructive/10 !text-destructive" : "sella-row-icon"}>
          <Icon size={17} />
        </span>
        <span className="flex-1 min-w-0">
          <span
            className={`block truncate text-sm font-medium leading-snug ${
              row.danger ? "text-rose-600 dark:text-rose-400" : "text-foreground"
            }`}
          >
            {row.label}
          </span>
          {row.hint && <span className="sella-caption block truncate">{row.hint}</span>}
        </span>
        {row.badge && (
          <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
            {row.badge}
          </span>
        )}
        {!row.danger && <ChevronRight size={16} className="text-muted-foreground/70 shrink-0" />}
      </button>
    );
  };

  return (
    <div className="sella-page">
      <PageHeader title={labels.moreTitle} hideBack />

      <div className="sella-page-body space-y-5">
        <div className="sella-group">
          <div className="sella-row">
            <BrandMark variant="icon" size="sm" />
            <div className="min-w-0 flex-1">
              <p className="sella-card-title truncate">{shopName}</p>
              {shopCode && (
                <p className="sella-caption truncate font-mono font-medium !text-primary">{shopCode}</p>
              )}
            </div>
          </div>
          <LanguageRow />
        </div>

        {sections.map((section) => {
          const items = visible.filter((r) => r.group === section.key);
          if (items.length === 0) return null;
          return (
            <section key={section.key}>
              {section.title && (
                <div className="sella-section-head">
                  <h2 className="sella-overline">{section.title}</h2>
                </div>
              )}
              <div className="sella-group sella-settings-list">{items.map(renderRow)}</div>
            </section>
          );
        })}

        <p className="text-center text-[11px] text-muted-foreground pb-2">
          {labels.madeForRwanda} · v{appVersion}
        </p>
      </div>
    </div>
  );
};

export default MorePage;
