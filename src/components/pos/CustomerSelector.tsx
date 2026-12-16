import { useMemo, useState } from "react";
import { ChevronRight, UserPlus, UserRound, X } from "lucide-react";
import { PosSheet } from "@/components/pos/PosSheet";
import { useCustomerSuggestions } from "@/hooks/useCustomerSuggestions";
import { searchCustomers } from "@/lib/customerSearch";
import type { BillCustomer } from "@/services/pos/posStore";
import { ui } from "@/lib/uiLang";

/**
 * Existing customers come from the shop's client list (same one the debt book
 * uses). A new customer is created by the sale itself (create_sale_order
 * finds-or-creates the client by name), so credit lands on the right ledger.
 */
export function CustomerSelector({
  value,
  onChange,
  required,
  invalid,
}: {
  value: BillCustomer | null;
  onChange: (c: BillCustomer | null) => void;
  required: boolean;
  invalid: "customer" | "phone" | null;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const { customers, isLoading } = useCustomerSuggestions();
  const results = useMemo(() => (q.trim() ? searchCustomers(customers, q, 30) : customers.slice(0, 30)), [customers, q]);

  return (
    <>
      <div
        className={`flex min-h-[60px] items-center gap-3 rounded-2xl bg-white px-3.5 ring-1 dark:bg-slate-900 ${invalid ? "ring-2 ring-rose-500" : "ring-slate-200/80 dark:ring-white/10"}`}
      >
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1A6FFF]/10 text-[#1A6FFF]">
          <UserRound size={19} />
        </span>
        <button type="button" onClick={() => setOpen(true)} className="min-w-0 flex-1 py-2 text-left" id="pos-customer">
          {value ? (
            <>
              <span className="block truncate text-[15px] font-semibold">{value.name}</span>
              <span className={`block text-xs ${invalid === "phone" ? "text-rose-600" : "text-slate-500"}`}>
                {value.phone || (required ? ui("Andika telefone (birakenewe ku ideni)", "Add phone (needed for credit)") : ui("Nta telefone", "No phone"))}
              </span>
            </>
          ) : (
            <>
              <span className="block text-[15px] font-semibold">{ui("Ongeraho umukiriya", "Add customer")}</span>
              <span className={`block text-xs ${invalid ? "text-rose-600" : "text-slate-500"}`}>
                {required ? ui("Birakenewe ku ideni", "Required for credit") : ui("Si ngombwa ku kwishyura ako kanya", "Optional for paid sales")}
              </span>
            </>
          )}
        </button>
        {value ? (
          <button type="button" onClick={() => onChange(null)} aria-label={ui("Kuraho umukiriya", "Remove customer")} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400">
            <X size={17} />
          </button>
        ) : (
          <ChevronRight size={18} className="text-slate-400" aria-hidden />
        )}
      </div>

      <PosSheet open={open} onClose={() => setOpen(false)} title={ui("Umukiriya", "Customer")} tall>
        <input
          data-autofocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={ui("Shakisha izina cyangwa telefone", "Search name or phone")}
          aria-label={ui("Shakisha umukiriya", "Search customers")}
          className="min-h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-[15px] outline-none focus:border-[#1A6FFF] dark:border-white/10 dark:bg-white/5"
        />
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/5">
          {isLoading && !customers.length ? <li className="py-4 text-center text-sm text-slate-500">{ui("Birimo gufunguka…", "Loading…")}</li> : null}
          {results.map((c) => (
            <li key={`${c.name}|${c.phone ?? ""}`}>
              <button
                type="button"
                onClick={() => {
                  onChange({ name: c.name, phone: c.phone ?? null });
                  setOpen(false);
                }}
                className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left"
              >
                <span className="truncate text-[15px] font-medium">{c.name}</span>
                <span className="shrink-0 text-xs text-slate-500 tabular-nums">{c.phone || ""}</span>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-3 dark:bg-white/5"
          onSubmit={(e) => {
            e.preventDefault();
            const name = (newName || q).trim();
            if (!name) return;
            onChange({ name, phone: newPhone.trim() || null });
            setOpen(false);
            setNewName("");
            setNewPhone("");
          }}
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus size={16} /> {ui("Umukiriya mushya", "New customer")}
          </p>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={q || ui("Izina", "Name")} aria-label={ui("Izina", "Name")} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] dark:border-white/10 dark:bg-slate-900" />
          <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} type="tel" inputMode="tel" placeholder="07X XXX XXXX" aria-label={ui("Telefone", "Phone")} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] dark:border-white/10 dark:bg-slate-900" />
          <button type="submit" disabled={!(newName || q).trim()} className="min-h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-slate-900">
            {ui("Koresha uyu mukiriya", "Use this customer")}
          </button>
        </form>
        {value ? (
          <div className="mt-3 space-y-2">
            <label className="block text-xs font-medium text-slate-500">
              {ui("Telefone ya", "Phone for")} {value.name}
              <input
                type="tel"
                inputMode="tel"
                value={value.phone ?? ""}
                onChange={(e) => onChange({ ...value, phone: e.target.value || null })}
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-[15px] text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </label>
          </div>
        ) : null}
      </PosSheet>
    </>
  );
}
