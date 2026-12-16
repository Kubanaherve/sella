import { useState, useEffect, useCallback } from "react";
import { listClients } from "@/db/api";
import { isWalkInClient } from "@/lib/kinyarwanda";
import {
  findExactCustomer,
  normalizeCustomerName,
  searchCustomers,
} from "@/lib/customerSearch";

export interface CustomerSuggestion {
  name: string;
  phone: string | null;
}

export function useCustomerSuggestions() {
  const [customers, setCustomers] = useState<CustomerSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const fetchCustomers = async () => {
      try {
        const data = await listClients();
        // One entry per name (the store keys customers by name); keep a phone
        // if any copy has one, so the suggestion can show it.
        const byName = new Map<string, CustomerSuggestion>();
        for (const customer of data) {
          const name = String(customer?.name || "").trim();
          if (!name || isWalkInClient(name)) continue;
          const key = normalizeCustomerName(name);
          const existing = byName.get(key);
          if (!existing) byName.set(key, { name, phone: customer.phone ?? null });
          else if (!existing.phone && customer.phone) existing.phone = customer.phone;
        }
        if (!cancelled) setCustomers(Array.from(byName.values()));
      } catch (error) {
        console.error("Customer suggestions error:", error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void fetchCustomers();
    return () => {
      cancelled = true;
    };
  }, []);

  const getSuggestions = useCallback(
    (query: string, limit = 6) => searchCustomers(customers, query, limit),
    [customers]
  );

  const getCustomerByName = useCallback(
    (name: string) => findExactCustomer(customers, name),
    [customers]
  );

  return { customers, getSuggestions, getCustomerByName, isLoading };
}
