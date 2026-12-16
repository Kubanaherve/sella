/**
 * Till state shared by the scanner, cart and checkout screens.
 *
 * The active bill lives in IndexedDB (posStore) and every change is written
 * through at once, so closing the app, reloading or losing signal never loses
 * the cart. The catalogue comes from the existing `listInventory` (local
 * Dexie, or the cloud read cache when offline) and is indexed by barcode,
 * SKU and id for constant-time scan lookup.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listInventory } from "@/db/api";
import type { InventoryItem } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { isCashierModeActive } from "@/lib/cashierMode";
import { getPreferredAccount } from "@/lib/rememberedAccounts";
import { barcodeVariants } from "@/lib/barcode";
import { computeBill, type BillLine, type BillTotals, type LineSource, type TaxCode } from "@/lib/pos/pricing";
import { readPosSettings, subscribePosSettings, type PosSettings } from "@/lib/pos/posSettings";
import { loadActiveBill, saveBill, type BillCustomer, type BillPayment, type PosBill } from "@/services/pos/posStore";
import {
  chargeBill,
  holdBill,
  posOwnerKey,
  resumeBill,
  startBillReconciler,
  startNextBill,
  type ChargeContext,
} from "@/services/pos/billingService";

export type AddOutcome =
  | { ok: true; line: BillLine; quantity: number; ms: number }
  | { ok: false; reason: "unknown" | "out_of_stock" | "stock_limit" | "unavailable"; item?: InventoryItem; code?: string; stock?: number };

type PosValue = {
  ready: boolean;
  error: string | null;
  ownerKey: string | null;
  bill: PosBill | null;
  totals: BillTotals;
  settings: PosSettings;
  isCashier: boolean;
  inventory: InventoryItem[];
  inventoryLoading: boolean;
  reloadInventory: () => Promise<void>;
  lookupCode: (code: string) => InventoryItem | undefined;
  addProduct: (item: InventoryItem, source: LineSource, qty?: number) => AddOutcome;
  addByCode: (code: string, source: LineSource) => AddOutcome;
  addCustom: (input: { name: string; note?: string | null; unitPrice: number; quantity: number; taxType: TaxCode }) => void;
  updateCustom: (key: string, patch: Partial<Pick<BillLine, "name" | "note" | "unitPrice" | "quantity" | "taxType">>) => void;
  setQuantity: (key: string, qty: number) => { ok: boolean; stock?: number };
  removeLine: (key: string) => void;
  clearBill: () => void;
  setCustomer: (c: BillCustomer | null) => void;
  setPayment: (p: BillPayment | null) => void;
  setDiscount: (n: number) => void;
  lastAdded: { key: string; at: number } | null;
  hold: (label?: string | null) => Promise<void>;
  resume: (id: string) => Promise<void>;
  charge: () => Promise<PosBill>;
  stockLeft: (item: InventoryItem) => number;
};

const Ctx = createContext<PosValue | null>(null);

export function usePos(): PosValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePos must be used inside <PosProvider>");
  return v;
}

function taxOf(item: InventoryItem, settings: PosSettings): TaxCode {
  return item.rra_tax_type ?? settings.defaultTaxType;
}

export function PosProvider({ children }: { children: ReactNode }) {
  const { profile, user } = useAuth();
  const [settings, setSettings] = useState<PosSettings>(() => readPosSettings());
  const [ownerKey, setOwnerKey] = useState<string | null>(null);
  const [bill, setBill] = useState<PosBill | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [lastAdded, setLastAdded] = useState<PosValue["lastAdded"]>(null);
  const billRef = useRef<PosBill | null>(null);
  billRef.current = bill;

  const account = getPreferredAccount();
  const isCashier = isCashierModeActive() || Boolean(account?.isStaff) || account?.role === "cashier";

  useEffect(() => subscribePosSettings(setSettings), []);

  useEffect(() => {
    let alive = true;
    startBillReconciler();
    void (async () => {
      try {
        const key = await posOwnerKey();
        if (!alive) return;
        if (!key) {
          setError("Sign in to use the till");
          return;
        }
        setOwnerKey(key);
        const b = await loadActiveBill(key, readPosSettings().vatRegistered);
        if (alive) setBill(b);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not open the till");
      }
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  const reloadInventory = useCallback(async () => {
    setInventoryLoading(true);
    try {
      setInventory(await listInventory());
    } catch (e) {
      console.warn("POS inventory load failed", e);
    } finally {
      setInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadInventory();
    const onChange = () => void reloadInventory();
    window.addEventListener("inventoryUpdated", onChange);
    window.addEventListener("sella:inventory-updated", onChange);
    return () => {
      window.removeEventListener("inventoryUpdated", onChange);
      window.removeEventListener("sella:inventory-updated", onChange);
    };
  }, [reloadInventory]);

  /** barcode variants / sku / id → item: O(1) scan lookup on large catalogues. */
  const index = useMemo(() => {
    const m = new Map<string, InventoryItem>();
    for (const item of inventory) {
      m.set(item.id.toLowerCase(), item);
      const sku = item.sku?.trim().toLowerCase();
      if (sku && !m.has(sku)) m.set(sku, item);
      const bc = item.barcode?.trim();
      if (bc) for (const v of barcodeVariants(bc)) m.set(v, item);
    }
    return m;
  }, [inventory]);

  const lookupCode = useCallback(
    (code: string) => {
      for (const v of barcodeVariants(code)) {
        const hit = index.get(v);
        if (hit) return hit;
      }
      return index.get(code.trim().toLowerCase());
    },
    [index]
  );

  /** Write-through: state first (instant UI), IndexedDB right after. */
  const mutate = useCallback((fn: (b: PosBill) => PosBill) => {
    const cur = billRef.current;
    if (!cur || cur.status !== "active") return;
    const next = { ...fn(cur), updated_at: new Date().toISOString() };
    billRef.current = next;
    setBill(next);
    void saveBill(next).catch((e) => console.warn("POS cart save failed", e));
  }, []);

  const inCart = useCallback(
    (productId: string) =>
      (billRef.current?.lines ?? []).filter((l) => l.productId === productId).reduce((s, l) => s + l.quantity, 0),
    []
  );

  const stockLeft = useCallback((item: InventoryItem) => Math.max(0, item.quantity - inCart(item.id)), [inCart]);

  const addProduct = useCallback(
    (item: InventoryItem, source: LineSource, qty = 1): AddOutcome => {
      const t0 = performance.now();
      if (item.is_available === false) return { ok: false, reason: "unavailable", item };
      if (item.quantity <= 0) return { ok: false, reason: "out_of_stock", item, stock: 0 };
      const want = Math.max(1, Math.floor(qty));
      if (inCart(item.id) + want > item.quantity) return { ok: false, reason: "stock_limit", item, stock: item.quantity };
      let added: BillLine | null = null;
      let newQty = want;
      mutate((b) => {
        const existing = b.lines.find((l) => l.productId === item.id);
        if (existing) {
          newQty = existing.quantity + want;
          added = { ...existing, quantity: newQty, stock: item.quantity, unitPrice: existing.unitPrice };
          // Most recent scan moves to the top of the list.
          return { ...b, lines: [added, ...b.lines.filter((l) => l.key !== existing.key)] };
        }
        added = {
          key: item.id,
          kind: "product",
          productId: item.id,
          name: item.variant_label ? `${item.item_name} (${item.variant_label})` : item.item_name,
          unitPrice: Math.max(0, Math.round(Number(item.selling_price) || 0)),
          quantity: want,
          taxType: taxOf(item, settings),
          sku: item.sku ?? null,
          barcode: item.barcode ?? null,
          imageUrl: item.image_url ?? null,
          stock: item.quantity,
          unit: item.unit ?? null,
          note: null,
          source,
          addedAt: new Date().toISOString(),
        };
        return { ...b, lines: [added, ...b.lines] };
      });
      if (!added) return { ok: false, reason: "unavailable", item };
      const line = added as BillLine;
      setLastAdded({ key: line.key, at: Date.now() });
      return { ok: true, line, quantity: newQty, ms: performance.now() - t0 };
    },
    [inCart, mutate, settings]
  );

  const addByCode = useCallback(
    (code: string, source: LineSource): AddOutcome => {
      const t0 = performance.now();
      const item = lookupCode(code);
      if (!item) return { ok: false, reason: "unknown", code };
      const r = addProduct(item, source, 1);
      return r.ok ? { ...r, ms: performance.now() - t0 } : r;
    },
    [addProduct, lookupCode]
  );

  const addCustom: PosValue["addCustom"] = useCallback(
    ({ name, note, unitPrice, quantity, taxType }) => {
      const line: BillLine = {
        key: `custom:${crypto.randomUUID()}`,
        kind: "custom",
        productId: null,
        name: name.trim().slice(0, 120) || "Custom amount",
        note: note?.trim() || null,
        unitPrice: Math.max(0, Math.round(unitPrice)),
        quantity: Math.max(1, Math.floor(quantity)),
        taxType,
        source: "custom",
        addedAt: new Date().toISOString(),
      };
      mutate((b) => ({ ...b, lines: [line, ...b.lines] }));
      setLastAdded({ key: line.key, at: Date.now() });
    },
    [mutate]
  );

  const updateCustom: PosValue["updateCustom"] = useCallback(
    (key, patch) => {
      mutate((b) => ({
        ...b,
        lines: b.lines.map((l) =>
          l.key === key && l.kind === "custom"
            ? {
                ...l,
                ...patch,
                unitPrice: patch.unitPrice != null ? Math.max(0, Math.round(patch.unitPrice)) : l.unitPrice,
                quantity: patch.quantity != null ? Math.max(1, Math.floor(patch.quantity)) : l.quantity,
              }
            : l
        ),
      }));
    },
    [mutate]
  );

  const setQuantity: PosValue["setQuantity"] = useCallback(
    (key, qty) => {
      const line = billRef.current?.lines.find((l) => l.key === key);
      if (!line) return { ok: false };
      const q = Math.max(0, Math.floor(qty));
      if (line.kind === "product" && line.productId) {
        const item = inventory.find((i) => i.id === line.productId);
        const max = item?.quantity ?? line.stock ?? Infinity;
        if (q > max) return { ok: false, stock: max };
      }
      mutate((b) => ({
        ...b,
        lines: q === 0 ? b.lines.filter((l) => l.key !== key) : b.lines.map((l) => (l.key === key ? { ...l, quantity: q } : l)),
      }));
      return { ok: true };
    },
    [inventory, mutate]
  );

  const removeLine = useCallback((key: string) => mutate((b) => ({ ...b, lines: b.lines.filter((l) => l.key !== key) })), [mutate]);
  const clearBill = useCallback(
    () => mutate((b) => ({ ...b, lines: [], discount: 0, customer: null, payment: null, idempotency_key: null, invoice_no: null })),
    [mutate]
  );
  const setCustomer = useCallback((c: BillCustomer | null) => mutate((b) => ({ ...b, customer: c })), [mutate]);
  const setPayment = useCallback((p: BillPayment | null) => mutate((b) => ({ ...b, payment: p })), [mutate]);
  const setDiscount = useCallback(
    (n: number) => mutate((b) => ({ ...b, discount: isCashier ? 0 : Math.max(0, Math.round(n) || 0) })),
    [isCashier, mutate]
  );

  // VAT display follows the setting while the bill is open.
  useEffect(() => {
    if (bill && bill.status === "active" && bill.vat_registered !== settings.vatRegistered) {
      mutate((b) => ({ ...b, vat_registered: settings.vatRegistered }));
    }
  }, [bill, settings.vatRegistered, mutate]);

  const totals = useMemo(
    () =>
      computeBill(bill?.lines ?? [], {
        discount: isCashier ? 0 : bill?.discount ?? 0,
        vatRegistered: bill?.vat_registered ?? settings.vatRegistered,
      }),
    [bill?.lines, bill?.discount, bill?.vat_registered, isCashier, settings.vatRegistered]
  );

  const shopName =
    (profile && "business_name" in profile && (profile.business_name as string | null)) || account?.shopName || "Sella Shop";

  const chargeCtx = useCallback((): ChargeContext => {
    const p = profile as Record<string, unknown> | null;
    return {
      ownerKey: ownerKey!,
      shopName,
      isCashier,
      cashierName: isCashier
        ? account?.displayName || "Cashier"
        : (p?.owner_name as string | null) || account?.displayName || null,
      cashierUserId: isCashier ? user?.id || account?.phone || null : null,
      shopId: (p?.shop_code as string | null) || account?.shopCode || null,
    };
  }, [account?.displayName, account?.phone, account?.shopCode, isCashier, ownerKey, profile, shopName, user?.id]);

  const charge = useCallback(async () => {
    const cur = billRef.current;
    if (!cur || !ownerKey) throw new Error("The till is not ready");
    // Flush the latest cart before charging.
    await saveBill(cur);
    const done = await chargeBill(cur.id, chargeCtx());
    if (done.status === "completed") {
      const next = await startNextBill(ownerKey, settings.vatRegistered);
      billRef.current = next;
      setBill(next);
      setLastAdded(null);
      void reloadInventory();
    }
    return done;
  }, [chargeCtx, ownerKey, reloadInventory, settings.vatRegistered]);

  const hold = useCallback(
    async (label?: string | null) => {
      const cur = billRef.current;
      if (!cur || !ownerKey) return;
      await saveBill(cur);
      await holdBill(ownerKey, cur.id, label ?? null);
      const next = await loadActiveBill(ownerKey, settings.vatRegistered);
      billRef.current = next;
      setBill(next);
      setLastAdded(null);
    },
    [ownerKey, settings.vatRegistered]
  );

  const resume = useCallback(
    async (id: string) => {
      if (!ownerKey) return;
      const cur = billRef.current;
      if (cur) await saveBill(cur);
      const b = await resumeBill(ownerKey, id);
      billRef.current = b;
      setBill(b);
    },
    [ownerKey]
  );

  const value: PosValue = {
    ready: Boolean(bill && ownerKey),
    error,
    ownerKey,
    bill,
    totals,
    settings,
    isCashier,
    inventory,
    inventoryLoading,
    reloadInventory,
    lookupCode,
    addProduct,
    addByCode,
    addCustom,
    updateCustom,
    setQuantity,
    removeLine,
    clearBill,
    setCustomer,
    setPayment,
    setDiscount,
    lastAdded,
    hold,
    resume,
    charge,
    stockLeft,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
