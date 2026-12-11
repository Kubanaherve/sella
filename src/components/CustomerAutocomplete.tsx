import { useState, useRef, useEffect, useMemo, useId, forwardRef, type KeyboardEvent } from "react";
import { UserPlus, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ui } from "@/lib/uiLang";
import { findExactCustomer, searchCustomers, tidyCustomerName } from "@/lib/customerSearch";

interface CustomerSuggestion {
  name: string;
  phone: string | null;
}

interface CustomerAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (customer: CustomerSuggestion) => void;
  suggestions: CustomerSuggestion[];
  placeholder?: string;
  className?: string;
  id?: string;
  /** Marks the field after a failed submit so the shopkeeper sees what to fix. */
  invalid?: boolean;
  "aria-label"?: string;
  /** Shows "New customer: <name>" under the matches when the name is not saved yet. */
  showNewHint?: boolean;
}

/**
 * Name field that searches saved customers as you type (name or phone),
 * ranked best match first. Arrow keys + Return pick a match; Escape closes.
 */
export const CustomerAutocomplete = forwardRef<HTMLInputElement, CustomerAutocompleteProps>(
  function CustomerAutocomplete(
    {
      value,
      onChange,
      onSelect,
      suggestions = [],
      placeholder,
      className,
      id,
      invalid = false,
      "aria-label": ariaLabel,
      showNewHint = true,
    },
    ref
  ) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const listId = useId();

    const matches = useMemo(
      () => (value.trim() ? searchCustomers(Array.isArray(suggestions) ? suggestions : [], value, 6) : []),
      [value, suggestions]
    );
    const exact = useMemo(() => findExactCustomer(suggestions, value), [suggestions, value]);
    const isNewName = showNewHint && value.trim().length >= 2 && !exact && !/^\+?[\d\s()-]+$/.test(value);
    const hasPanel = open && (matches.length > 0 || isNewName);

    useEffect(() => {
      setActive(-1);
    }, [value]);

    useEffect(() => {
      function handleClickOutside(event: PointerEvent) {
        if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
          setOpen(false);
        }
      }
      document.addEventListener("pointerdown", handleClickOutside);
      return () => document.removeEventListener("pointerdown", handleClickOutside);
    }, []);

    const handleSelect = (customer: CustomerSuggestion) => {
      onSelect(customer);
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      if (!matches.length) {
        if (e.key === "Escape") setOpen(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setOpen(true);
        setActive((i) => (i + 1) % matches.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => (i <= 0 ? matches.length - 1 : i - 1));
      } else if (e.key === "Enter" && open && active >= 0) {
        e.preventDefault();
        e.stopPropagation();
        handleSelect(matches[active]);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };

    return (
      <div ref={wrapperRef} className="relative min-w-0">
        <Input
          ref={ref}
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            const tidy = tidyCustomerName(value);
            if (tidy !== value) onChange(tidy);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hasPanel}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          className={cn("min-w-0", invalid && "sella-input-invalid", className)}
          onFocus={() => setOpen(true)}
        />
        {hasPanel && (
          <div
            id={listId}
            role="listbox"
            aria-label={ui("Abakiriya bahari", "Saved customers")}
            className="sella-popup-glass absolute z-50 left-0 right-0 mt-1.5 max-h-64 overflow-y-auto overscroll-contain rounded-xl p-1"
          >
            {matches.map((customer, index) => (
              <button
                key={`${customer.name}-${customer.phone ?? ""}-${index}`}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={index === active}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(customer)}
                className={cn(
                  "flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted",
                  index === active && "bg-muted"
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserRound size={15} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{customer.name}</span>
                  <span className="block truncate text-xs tabular-nums text-muted-foreground">
                    {customer.phone || ui("Nta telefone", "No phone")}
                  </span>
                </span>
              </button>
            ))}
            {isNewName && (
              <div
                className={cn(
                  "flex min-h-11 items-center gap-3 px-2.5 py-2 text-xs text-muted-foreground",
                  matches.length > 0 && "mt-1 border-t border-border/70"
                )}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                  <UserPlus size={15} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  {ui("Umukiriya mushya:", "New customer:")}{" "}
                  <span className="font-semibold text-foreground">{tidyCustomerName(value)}</span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);
