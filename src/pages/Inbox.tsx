import { useCallback, useEffect, useState } from "react";
import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { DebtWhatsAppButton } from "@/components/debts/DebtWhatsAppButton";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { useAuth } from "@/contexts/AuthContext";
import { listActiveDebts } from "@/db/api";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import {
  buildDebtAlerts,
  notifyIfInactiveForTenHours,
  notifyDebtAlerts,
  recordAppActivity,
  type DebtAlert,
  type DebtAlertCustomer,
} from "@/lib/debtAlerts";
import { formatCurrency, formatDate } from "@/lib/kinyarwanda";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";

interface InboxCustomer {
  id: string;
  name: string | null;
  phone: string | null;
  amount: number | null;
  created_at: string;
  due_date: string | null;
  items?: string | null;
  is_paid: boolean;
}

const InboxPage = () => {
  useAppLanguage();
  const { profile } = useAuth();
  const [alerts, setAlerts] = useState<DebtAlert[]>([]);
  const [customersById, setCustomersById] = useState<Record<string, InboxCustomer>>({});
  const [selectedCustomer, setSelectedCustomer] = useState<InboxCustomer | null>(null);
  const [loading, setLoading] = useState(true);

  const shopName =
    (profile && "business_name" in profile && profile.business_name) ||
    (profile && "display_name" in profile && profile.display_name) ||
    "Sella";
  const shopPhone =
    (profile && "phone" in profile && profile.phone) ||
    (profile && "phone_normalized" in profile && profile.phone_normalized) ||
    "";

  const fetchAlerts = useCallback(async () => {
    try {
      const debts = await listActiveDebts();
      const customerRows: InboxCustomer[] = debts.map((d) => ({
        id: d.id,
        name: d.client_name,
        phone: d.client_phone,
        amount: d.remaining_balance,
        created_at: d.created_at,
        due_date: d.due_date,
        items: (d.items_label || "").replace(/\s+,/g, ","),
        is_paid: false,
      }));
      const builtAlerts = buildDebtAlerts(customerRows as DebtAlertCustomer[]);
      setCustomersById(
        customerRows.reduce<Record<string, InboxCustomer>>((acc, customer) => {
          acc[customer.id] = customer;
          return acc;
        }, {})
      );
      setAlerts(builtAlerts);
      await notifyDebtAlerts(builtAlerts);
    } catch (error) {
      console.error("Inbox alerts error:", error);
      notify.fromError(error, ui("Habaye ikosa mu gufata inbox", "Could not load your inbox"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    void notifyIfInactiveForTenHours();
    recordAppActivity();
    const refreshAlerts = () => {
      recordAppActivity();
      void fetchAlerts();
    };
    window.addEventListener("newDebtAdded", refreshAlerts);
    window.addEventListener("paymentMade", refreshAlerts);
    window.addEventListener("focus", refreshAlerts);
    return () => {
      window.removeEventListener("newDebtAdded", refreshAlerts);
      window.removeEventListener("paymentMade", refreshAlerts);
      window.removeEventListener("focus", refreshAlerts);
    };
  }, [fetchAlerts]);

  const openCustomerCard = (alert: DebtAlert) => {
    const customer = customersById[alert.customerId];
    if (!customer) {
      notify.error(ui("Uyu mukiriya ntiyabonetse neza.", "This customer could not be found."));
      return;
    }
    setSelectedCustomer(customer);
  };

  const reminderFor = (customer: InboxCustomer) => (
    <DebtWhatsAppButton
      customerName={customer.name}
      phone={customer.phone}
      amount={Number(customer.amount || 0)}
      dueDate={customer.due_date}
      createdAt={customer.created_at}
      shopName={String(shopName)}
      payPhone={String(shopPhone || "—")}
    />
  );

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Ubutumwa", "Inbox")}
        subtitle={ui("Amadeni ashaje n'amadeni manini ukwiye gukurikirana.", "Old and large debts worth following up.")}
        backTo="/dashboard"
      />

      <main className="sella-page-body space-y-4">
        <div className="sella-list-card flex items-center justify-between gap-3 p-3.5 sm:p-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Bell size={18} />
            </span>
            <span className="text-sm font-semibold text-foreground">
              {ui("Ubutumwa bw'ingenzi", "Important alerts")}
            </span>
          </div>
          <p className="text-lg font-semibold tabular-nums text-foreground sm:text-xl">{alerts.length}</p>
        </div>

        {loading ? (
          <ListPageSkeleton rows={3} />
        ) : alerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={ui("Nta butumwa bushya buhari.", "No new messages.")}
            description={ui(
              "Iyo hari umukiriya ufite ideni ritarishyurwa, rizagaragara hano.",
              "Customers with unpaid debts will show up here."
            )}
          />
        ) : (
          <div className="sella-card-grid space-y-3">
            {alerts.map((alert) => (
              <article key={alert.id} className="sella-list-card space-y-3 p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-foreground">{alert.title}</h2>
                    <p className="mt-1 text-xs leading-snug text-muted-foreground">{alert.message}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold tabular-nums text-destructive">{formatCurrency(alert.amount)}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(alert.createdAt)}</p>
                  </div>
                </div>

                <div className="space-y-0.5 text-xs text-muted-foreground">
                  <p>
                    {ui("Umukiriya", "Customer")}: <span className="font-medium text-foreground">{alert.customerName}</span>
                  </p>
                  {alert.phone && (
                    <p>
                      {ui("Telefone", "Phone")}: <span className="font-medium tabular-nums text-foreground">{alert.phone}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Button size="sm" variant="outline" className="w-full" onClick={() => openCustomerCard(alert)}>
                    <Check size={14} />
                    {ui("Reba ikarita", "View card")}
                  </Button>
                  {customersById[alert.customerId] ? reminderFor(customersById[alert.customerId]) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {selectedCustomer && (
        <div
          className="fixed inset-0 z-[90] sella-overlay flex items-end justify-center p-0 sm:items-center sm:p-4"
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            className="sella-sheet-glass sella-safe-pad-bottom w-full space-y-4 rounded-t-3xl p-5 sm:max-w-md sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="min-w-0 sella-section-title truncate">{selectedCustomer.name}</h2>
              <button
                type="button"
                className="sella-modal-close sella-btn-glass shrink-0"
                aria-label={ui("Funga", "Close")}
                onClick={() => setSelectedCustomer(null)}
              >
                ✕
              </button>
            </div>
            <div className="space-y-1 text-center">
              {selectedCustomer.items && (
                <p className="text-sm text-muted-foreground">
                  {ui("Ibyo yafashe", "Items taken")}: {selectedCustomer.items}
                </p>
              )}
              <p className="text-2xl font-bold tabular-nums text-primary">{formatCurrency(selectedCustomer.amount || 0)}</p>
            </div>
            {reminderFor(selectedCustomer)}
          </div>
        </div>
      )}
    </div>
  );
};

export default InboxPage;
