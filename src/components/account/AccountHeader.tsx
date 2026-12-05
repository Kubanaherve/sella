import type { ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";

/**
 * Header for the account pages (Settings, Billing). Same header as every other
 * app screen: clears the notch, and back returns to where the owner came from
 * (usually More) instead of always jumping to the dashboard.
 */
export function AccountHeader({ title, right }: { title: string; right?: ReactNode }) {
  return <PageHeader title={title} right={right} />;
}
