import { COMPANY } from "@/lib/company";
import type { InvoiceData } from "@/lib/pdfTypes";
import type { AppLanguage } from "@/lib/appLanguage";
import type { BillingHistoryRow } from "@/services/billing";

export type SubscriptionReceiptCustomer = {
  shopName: string;
  ownerName?: string | null;
  phone?: string | null;
};

/**
 * Receipt for a Sella subscription payment, issued by the company to the shop.
 * Shared by Billing and the account billing history so both print the same
 * line item, contact details and wording.
 */
export function buildSubscriptionReceipt(
  row: BillingHistoryRow,
  customer: SubscriptionReceiptCustomer,
  language: AppLanguage = "en"
): InvoiceData {
  const amount = Number(row.amount) || 0;
  const annual = row.plan_tier === "annual";
  const owner = customer.ownerName?.trim();
  return {
    kind: "receipt",
    shopName: `${COMPANY.legalName} (Sella)`,
    // No company phone is configured; leave it blank rather than print a placeholder.
    shopPhone: "",
    payPhone: "",
    shopEmail: COMPANY.businessEmail,
    shopLocation: "Kigali, Rwanda",
    invoiceNumber: row.reference_id || `REC-${row.id.slice(0, 8).toUpperCase()}`,
    createdAt: row.created_at,
    customerName: owner ? `${customer.shopName} (${owner})` : customer.shopName,
    customerPhone: customer.phone || null,
    customerLocation: "Rwanda",
    paymentMethodLabel: row.payment_method.replace(/_/g, " ").toUpperCase(),
    paymentReference: row.reference_id || row.id,
    lines: [
      {
        name: `Sella subscription — ${annual ? "annual plan" : "monthly plan"}`,
        quantity: 1,
        unitPrice: amount,
      },
    ],
    total: amount,
    paid: amount,
    remaining: 0,
    note:
      language === "rw"
        ? `Murakoze gukoresha Sella. Inyemezabwishyu yatanzwe na ${COMPANY.legalName}.`
        : `Payment receipt issued by ${COMPANY.legalName}. Keep it for your records.`,
    language,
  };
}
