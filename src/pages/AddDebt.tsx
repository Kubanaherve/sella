import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { visibleEmail } from "@/lib/shopIdentity";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";
import { createSaleOrder, listInventory } from "@/db/api";
import { useAuth } from "@/contexts/AuthContext";
import { isCashierModeActive } from "@/lib/cashierMode";
import { getPreferredAccount } from "@/lib/rememberedAccounts";
import { WriteGate } from "@/components/WriteGate";
import type { InventoryItem, PaymentMethod, SalePaymentSlice } from "@/db/types";
import { formatCurrency, labels } from "@/lib/kinyarwanda";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { lineTotal, sumRwf, toRwf } from "@/lib/money";
import { choosePaymentMethod } from "@/lib/paySlices";
import { calendarDateKeyInKigali } from "@/lib/dates";
import {
  ArrowLeft,
  Check,
  Minus,
  Package,
  Plus,
  ScanLine,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { CustomerAutocomplete } from "@/components/CustomerAutocomplete";
import { useCustomerSuggestions } from "@/hooks/useCustomerSuggestions";
import { SaleComplete } from "@/components/sale/SaleComplete";
import { CameraScanner, cameraScanSupported } from "@/components/sale/CameraScanner";
import type { ReceiptData } from "@/lib/receipt";
import { getReceiptPrefs } from "@/lib/receiptPrefs";
import { cn } from "@/lib/utils";
import { hapticLight } from "@/lib/haptics";
import { ui } from "@/lib/uiLang";
import { useProAccess } from "@/hooks/useProAccess";
import { applyKitchenSale } from "@/lib/kitchenRuntime";
import { pastelForName, paymentMethodStyle, stockTone, UI } from "@/lib/uiTheme";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { playPosSound } from "@/lib/posSound";
import { findByBarcode } from "@/lib/barcode";

type CartLine = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  stock: number;
  category: string;
};

type Step = "cart" | "checkout";

const METHODS: { value: PaymentMethod; label: string; short: string }[] = [
  { value: "cash", label: "Cash", short: "Cash" },
  { value: "momo", label: "MTN MoMo", short: "MoMo" },
  { value: "airtel", label: "Airtel Money", short: "Airtel" },
  { value: "bank", label: "Banki", short: "Banki" },
];

const NewSalePage: React.FC = () => {
  useAppLanguage();
  const pro = useProAccess();
  const navigate = useNavigate();
  const { canWrite, profile, user } = useAuth();
  const { customers } = useCustomerSuggestions();

  const [step, setStep] = useState<Step>("cart");
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loadingInv, setLoadingInv] = useState(true);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [qtyItem, setQtyItem] = useState<InventoryItem | null>(null);
  const [qtyDraft, setQtyDraft] = useState(1);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const canCameraScan = useMemo(() => cameraScanSupported(), []);
  const closeCamera = useCallback(() => setCameraOpen(false), []);
  const [category, setCategory] = useState<string>("all");
  const [catalogLimit, setCatalogLimit] = useState(60);

  useEffect(() => {
    setCatalogLimit(60);
  }, [query, category, catalogOpen]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [dueDate, setDueDate] = useState(calendarDateKeyInKigali());
  const [discount, setDiscount] = useState("0");
  const [paySlices, setPaySlices] = useState<SalePaymentSlice[]>([
    { method: "cash", amount: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState<ReceiptData | null>(null);

  // Typing a saved customer's number fills in their name.
  useEffect(() => {
    const digits = customerPhone.replace(/\D/g, "").slice(-9);
    if (digits.length < 9 || customerName.trim()) return;
    const match = customers.find((c) => (c.phone || "").replace(/\D/g, "").slice(-9) === digits);
    if (match) setCustomerName(match.name);
  }, [customerPhone, customers, customerName]);

  const loadInventory = async () => {
    setLoadingInv(true);
    try {
      setInventory(await listInventory());
    } catch (e) {
      console.error(e);
      toast.error(ui("Ntibashoboye kubona ibicuruzwa", "Could not load items"));
    } finally {
      setLoadingInv(false);
    }
  };

  useEffect(() => {
    void loadInventory();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const i of inventory) {
      const c = (i as InventoryItem & { category?: string }).category?.trim();
      if (c) set.add(c);
    }
    return ["all", ...Array.from(set).sort()];
  }, [inventory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory.filter((i) => {
      const cat =
        (i as InventoryItem & { category?: string }).category || "Uncategorized";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      const hay = [
        i.item_name,
        (i as InventoryItem & { sku?: string | null }).sku || "",
        (i as InventoryItem & { barcode?: string | null }).barcode || "",
        cat,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [inventory, query, category]);

  const handleBarcodeScanned = useCallback(
    (code: string) => {
      const match = findByBarcode(
        inventory as Array<InventoryItem & { barcode?: string | null; sku?: string | null }>,
        code
      );

      if (!match) {
        playPosSound("error");
        toast.error(ui(`Nta kicuruzwa gifite barcode/SKU: ${code}`, `No item with barcode/SKU: ${code}`));
        return;
      }

      if (match.quantity <= 0) {
        playPosSound("error");
        toast.error(`${match.item_name} ${labels.outOfStock}`);
        return;
      }

      playPosSound("scan");
      void hapticLight();
      setCart((prev) => {
        const existing = prev.find((c) => c.id === match.id);
        if (existing) {
          if (existing.quantity >= match.quantity) {
            toast.error(labels.notEnoughStock);
            return prev;
          }
          toast.success(`+1 ${match.item_name} (${existing.quantity + 1})`);
          return prev.map((c) =>
            c.id === match.id ? { ...c, quantity: c.quantity + 1 } : c
          );
        }
        toast.success(ui(`Yongewe: ${match.item_name} (1)`, `Added: ${match.item_name} (1)`));
        return [
          ...prev,
          {
            id: match.id,
            name: match.item_name,
            quantity: 1,
            unitPrice: toRwf(match.selling_price),
            stock: match.quantity,
            category:
              (match as InventoryItem & { category?: string }).category ||
              "Uncategorized",
          },
        ];
      });
    },
    [inventory]
  );

  useBarcodeScanner({
    onScan: handleBarcodeScanned,
    // Off while the receipt is open: its phone field must get every key.
    enabled: step === "cart" && !complete,
  });

  const merchandise = useMemo(
    () => sumRwf(cart.map((c) => lineTotal(c.unitPrice, c.quantity))),
    [cart]
  );
  const discountRwf = Math.min(toRwf(discount), merchandise);
  const orderTotal = Math.max(0, merchandise - discountRwf);
  const paidNow = sumRwf(paySlices.map((p) => toRwf(p.amount)));
  const remaining = Math.max(0, orderTotal - paidNow);
  const changeDue = Math.max(0, paidNow - orderTotal);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const openQtyPicker = (item: InventoryItem) => {
    if (item.quantity <= 0) {
      toast.error(labels.outOfStock);
      return;
    }
    void hapticLight();
    const existing = cart.find((c) => c.id === item.id);
    setQtyItem(item);
    setQtyDraft(existing?.quantity || 1);
  };

  const confirmQty = () => {
    if (!qtyItem) return;
    const stock = qtyItem.quantity;
    const qty = Math.max(1, Math.min(stock, Math.floor(qtyDraft) || 1));
    if (qty > stock) {
      toast.error(labels.notEnoughStock);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.id === qtyItem.id);
      if (existing) {
        return prev.map((c) =>
          c.id === qtyItem.id ? { ...c, quantity: qty } : c
        );
      }
      return [
        ...prev,
        {
          id: qtyItem.id,
          name: qtyItem.item_name,
          quantity: qty,
          unitPrice: toRwf(qtyItem.selling_price),
          stock,
          category:
            (qtyItem as InventoryItem & { category?: string }).category ||
            "Uncategorized",
        },
      ];
    });
    playPosSound("added");
    setQtyItem(null);
    // The row turns green with "In cart N": no toast needed.
  };

  const setQty = (id: string, qty: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.id !== id) return c;
          const next = Math.max(0, Math.min(c.stock, Math.floor(qty)));
          return { ...c, quantity: next };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  // Checkout starts as "paid in full"; typing a smaller amount turns the rest into credit.
  const payAutoFilled = useRef(false);
  useEffect(() => {
    if (!payAutoFilled.current || step !== "checkout") return;
    setPaySlices((prev) => (prev.length === 1 ? [{ ...prev[0], amount: orderTotal }] : prev));
  }, [orderTotal, step]);

  const startCheckout = () => {
    setPaySlices((prev) => {
      if (prev.length === 1 && toRwf(prev[0].amount) === 0) {
        payAutoFilled.current = true;
        return [{ ...prev[0], amount: orderTotal }];
      }
      return prev;
    });
    setStep("checkout");
  };

  const syncPayAmount = (idx: number, amount: string) => {
    payAutoFilled.current = false;
    setPaySlices((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, amount: toRwf(amount) } : p))
    );
  };

  const addPaySlice = () => {
    payAutoFilled.current = false;
    setPaySlices((prev) => [...prev, { method: "momo", amount: 0 }]);
  };

  const removePaySlice = (idx: number) => {
    setPaySlices((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)
    );
  };

  const fillRemainingOnSlice = (idx: number) => {
    const others = paySlices.reduce(
      (s, p, i) => (i === idx ? s : s + toRwf(p.amount)),
      0
    );
    const need = Math.max(0, orderTotal - others);
    setPaySlices((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, amount: need } : p))
    );
  };

  const choosePayMethod = (idx: number, method: PaymentMethod) => {
    setPaySlices((prev) => choosePaymentMethod(prev, idx, method, orderTotal));
  };

  // The customer card sits at the top of checkout; on a phone it has usually
  // scrolled away by the time Confirm is tapped. A toast alone left the owner
  // hunting for the field, so the missing one is also marked, scrolled to and focused.
  const [missingField, setMissingField] = useState<"name" | "phone" | null>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const focusMissing = (field: "name" | "phone") => {
    setMissingField(field);
    const el =
      field === "phone"
        ? phoneInputRef.current
        : (document.getElementById("checkout-customer-name") as HTMLInputElement | null);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => el?.focus({ preventScroll: true }), 260);
  };

  useEffect(() => {
    if (!missingField) return;
    const filled = missingField === "phone" ? customerPhone.trim() : customerName.trim();
    if (filled) setMissingField(null);
  }, [missingField, customerPhone, customerName]);

  const requestConfirm = () => {
    if (!canWrite) {
      toast.error(labels.subscriptionExpired);
      return;
    }
    if (!cart.length) {
      toast.error(ui("Banza wongereho ibicuruzwa", "Add items to the cart first"));
      return;
    }
    if (remaining > 0 && !customerPhone.trim()) {
      toast.error(ui("Andika numero ya telefone y'umukiriya ku ideni", "Enter the customer's phone number for credit"));
      focusMissing("phone");
      return;
    }
    if (remaining > 0 && !customerName.trim()) {
      toast.error(labels.customerRequired);
      focusMissing("name");
      return;
    }
    setMissingField(null);
    setConfirmOpen(true);
  };

  const submitLock = useRef(false);
  const saleKey = useRef<string | null>(null);

  const handleSubmit = async () => {
    if (submitLock.current || saving) return;
    const oversold = cart.find((line) => {
      const shelf = inventory.find((item) => item.id === line.id);
      const available = shelf?.quantity ?? line.stock;
      return line.quantity > available;
    });
    if (oversold) {
      toast.error(ui(`Stock ya ${oversold.name} ntihagije`, `Not enough stock for ${oversold.name}`));
      return;
    }
    submitLock.current = true;
    if (!saleKey.current) saleKey.current = crypto.randomUUID();
    setConfirmOpen(false);
    const slices = paySlices
      .map((p) => ({
        method: p.method,
        amount: toRwf(p.amount),
        referenceNumber: p.referenceNumber || null,
      }))
      .filter((p) => p.amount > 0);

    setSaving(true);
    try {
      const activeAcct = getPreferredAccount();
      const isCashier = isCashierModeActive() || activeAcct?.isStaff || activeAcct?.role === "cashier";

      const result = await createSaleOrder({
        idempotencyKey: saleKey.current,
        clientName: customerName.trim() || undefined,
        phone: customerPhone.trim() || undefined,
        dueDate: remaining > 0 ? dueDate : undefined,
        amount: orderTotal,
        discountAmount: discountRwf,
        payments: slices,
        changeGiven: changeDue,
        cashierUserId: isCashier ? user?.id || activeAcct?.phone || null : null,
        cashierName: isCashier ? activeAcct?.displayName || "Cashier" : null,
        shopId: (profile && "shop_code" in profile && profile.shop_code) || activeAcct?.shopCode || undefined,
        items: cart.map((c) => ({
          inventory_item_id: c.id,
          item_name: c.name,
          quantity: c.quantity,
          unit_price: c.unitPrice,
        })),
      });

      if (result.queuedOffline) {
        toast.message(
          ui(
            "Nta interineti — sale yabitswe offline. Izohereza iyo wahuye (idempotent).",
            "No internet. The sale is saved offline and will sync when you reconnect."
          )
        );
      }

      window.dispatchEvent(
        new CustomEvent("newDebtAdded", {
          detail: {
            amount: orderTotal,
            isPaid: remaining <= 0,
            queuedOffline: !!result.queuedOffline,
          },
        })
      );

      const prefs = getReceiptPrefs();
      const receipt: ReceiptData = {
        shopName:
          (profile && "business_name" in profile && profile.business_name) ||
          "Sella Shop",
        shopPhone: profile && "phone" in profile ? profile.phone : null,
        shopEmail:
          profile && "email" in profile
            ? visibleEmail(profile.email as string | null)
            : null,
        shopAddress: profile && "store_address" in profile ? (profile.store_address as string | null) : null,
        servedBy: isCashier
          ? activeAcct?.displayName || null
          : (profile && "owner_name" in profile && (profile.owner_name as string | null)) || activeAcct?.displayName || null,
        receiptNumber: result.receiptNumber,
        saleId: result.queuedOffline ? null : result.debt?.id ?? null,
        shopTin: profile && "store_tin" in profile ? (profile.store_tin as string | null) : null,
        createdAt: new Date().toISOString(),
        customerName: customerName.trim() || ui("Umukiriya wanyuze", "Walk-in customer"),
        customerPhone: customerPhone.trim() || null,
        lines: cart.map((c) => ({
          name: c.name,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
        })),
        discountAmount: discountRwf || undefined,
        total: orderTotal,
        paid: result.paid,
        remaining: result.remaining,
        changeDue,
        cashTendered: result.cashTendered,
        payments: result.payments.map((p) => ({
          method: p.payment_method,
          amount: p.amount,
          referenceNumber: p.reference_number,
        })),
        thankYouMessage: prefs.thankYouMessage,
        paymentStatus:
          result.remaining <= 0
            ? "paid"
            : result.paid > 0
              ? "partial"
              : "credit",
        queuedOffline: Boolean(result.queuedOffline),
      };

      saleKey.current = null;
      playPosSound("success");
      setComplete(receipt);
      setCart([]);
      setPaySlices([{ method: "cash", amount: 0 }]);
      setDiscount("0");
      setCustomerName("");
      setCustomerPhone("");
      setStep("cart");
      if (pro) {
        // Pro kitchen: take the recipe ingredients off stock. Never blocks a finished sale.
        const kitchen = await applyKitchenSale(
          cart.map((line) => ({ itemId: line.id, quantity: line.quantity }))
        );
        if (kitchen.failed > 0) {
          toast.message(
            ui(
              "Igurisha ryabitswe. Ibikoresho by'igikoni bizakurwaho nuhura na interineti.",
              "Sale saved. Kitchen ingredients will come off stock when you are back online."
            )
          );
        }
      }
      if (result.queuedOffline) {
        // Keep the cart's stock reduction visible while the server sale is still queued.
        setInventory((prev) =>
          prev.map((item) => {
            const sold = cart
              .filter((line) => line.id === item.id)
              .reduce((sum, line) => sum + line.quantity, 0);
            if (!sold || item.quantity < sold) return item;
            return { ...item, quantity: item.quantity - sold };
          })
        );
      } else {
        void loadInventory();
      }
      // No toast: the receipt printing on screen is the confirmation.
    } catch (err) {
      console.error(err);
      playPosSound("error");
      toast.error(
        userErrorMessage(err, labels.saleFailed)
      );
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  };

  const sheetOpen = catalogOpen || !!qtyItem || confirmOpen;

  return (
    <div className="sella-sale-screen min-h-[100dvh] max-h-[100dvh] flex flex-col overflow-hidden bg-transparent">
      <header className="sella-app-header shrink-0">
        <button
          type="button"
          onClick={() =>
            step === "checkout" ? setStep("cart") : navigate("/dashboard")
          }
          className="-ml-1 w-10 h-10 rounded-xl text-foreground flex items-center justify-center shrink-0 transition-transform active:scale-95 active:bg-muted"
          aria-label={ui("Subira inyuma", "Back")}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="sella-title truncate">
            {step === "cart" ? labels.newSale : labels.checkout}
          </h1>
          {step !== "cart" && (
            <p className="sella-caption truncate">
              {labels.checkoutStepHint}
            </p>
          )}
        </div>
        {cartCount > 0 && (
          <div className="h-8 min-w-8 px-2.5 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center gap-1 shrink-0">
            <ShoppingCart size={14} />
            {cartCount}
          </div>
        )}
      </header>

      {!canWrite && (
        <div className="px-3 pt-3">
          <WriteGate actionLabel={ui("Kugurisha", "Selling")} />
        </div>
      )}

      {step === "cart" ? (
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-3 pb-4">
          <button
            type="button"
            onClick={() => {
              void hapticLight();
              setCatalogOpen(true);
            }}
            className="w-full rounded-2xl border-2 border-dashed border-primary/35 bg-primary/5 px-4 py-5 flex items-center gap-3 text-left sella-press"
          >
            <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center">
              <Package size={22} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="sella-card-title">{labels.chooseProducts}</p>
            </div>
            <Plus className="text-primary shrink-0" size={22} />
          </button>

          {cart.length === 0 ? (
            <div className="sella-list-card p-8 text-center">
              <ShoppingCart className="mx-auto text-primary/40 mb-3" size={36} />
              <p className="font-semibold text-foreground">{labels.emptyCart}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {labels.emptyCartHint}
              </p>
            </div>
          ) : (
            <section className="sella-list-card overflow-hidden divide-y divide-border/60">
              {cart.map((c) => (
                // Two rows so the product name gets the full width at 360px:
                // name + line total on top, unit price + controls below.
                <div key={c.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold leading-snug min-w-0 break-words">{c.name}</p>
                    <p className="text-sm font-bold tabular-nums shrink-0">
                      {formatCurrency(lineTotal(c.unitPrice, c.quantity))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs text-muted-foreground tabular-nums min-w-0 flex-1 truncate">
                      {formatCurrency(c.unitPrice)} × {c.quantity}
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="w-11 h-11 rounded-xl bg-muted flex items-center justify-center"
                        onClick={() => setQty(c.id, c.quantity - 1)}
                        aria-label={ui(`Gabanya ${c.name}`, `Decrease ${c.name}`)}
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <input
                        className="w-11 h-11 text-center text-base font-bold bg-transparent tabular-nums"
                        value={c.quantity}
                        inputMode="numeric"
                        aria-label={ui(`Umubare wa ${c.name}`, `Quantity of ${c.name}`)}
                        onChange={(e) =>
                          setQty(c.id, Number(e.target.value.replace(/\D/g, "")) || 0)
                        }
                      />
                      <button
                        type="button"
                        className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center"
                        onClick={() => setQty(c.id, c.quantity + 1)}
                        aria-label={ui(`Ongera ${c.name}`, `Increase ${c.name}`)}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="w-11 h-11 rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                        onClick={() => setQty(c.id, 0)}
                        aria-label={ui(`Siba ${c.name} mu gatebo`, `Remove ${c.name} from cart`)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </main>
      ) : (
        <main className="sella-checkout flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-4 pb-4">
          {/* overflow-visible + z-index: the customer suggestions drop over the cards below. */}
          <section className="sella-list-card relative z-20 !overflow-visible p-3 space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {ui("Umukiriya", "Customer")}
            </h2>
            <label htmlFor="checkout-customer-name" className="block text-sm font-medium text-foreground">
              {ui("Izina ry'umukiriya", "Customer name")}
              {remaining > 0 && <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>}
            </label>
            <CustomerAutocomplete
              id="checkout-customer-name"
              value={customerName}
              onChange={setCustomerName}
              onSelect={(c) => {
                setCustomerName(c.name);
                setCustomerPhone(c.phone || "");
              }}
              suggestions={customers}
              placeholder={labels.customerName}
              aria-label={labels.customerName}
              invalid={missingField === "name"}
            />
            {missingField === "name" && (
              <p className="text-[11px] font-medium leading-snug text-destructive">{labels.customerRequired}</p>
            )}
            <label htmlFor="checkout-customer-phone" className="block pt-1 text-sm font-medium text-foreground">
              {ui("Telefone", "Phone")}
              {remaining > 0 && <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>}
            </label>
            <Input
              ref={phoneInputRef}
              id="checkout-customer-phone"
              type="tel"
              placeholder={ui("Nimero ya WhatsApp 07X…", "WhatsApp number 07X…")}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              aria-label={ui("Nimero y'umukiriya", "Customer phone")}
              aria-invalid={missingField === "phone" || undefined}
            />
            <p
              className={cn(
                "text-[11px] leading-snug",
                missingField === "phone" ? "font-medium text-destructive" : "text-muted-foreground"
              )}
            >
              {remaining > 0
                ? ui("Ngombwa ku ideni. Resi ijya kuri iyi nimero.", "Required for credit. The receipt goes to this number.")
                : ui("Si ngombwa. Shyiramo nimero niba ashaka resi.", "Optional. Add a number if they want a receipt.")}
            </p>
            {remaining > 0 && (
              <div>
                <label htmlFor="checkout-due-date" className="text-xs text-muted-foreground">
                  {labels.dueDate}
                </label>
                <Input
                  id="checkout-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            )}
          </section>

          <section className="sella-list-card p-3 space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {ui("Agatebo", "Cart")}
            </h2>
            {cart.map((c) => (
              <div
                key={c.id}
                className="flex justify-between text-sm py-1.5 border-b border-border/60 last:border-0"
              >
                <span className="truncate mr-2">
                  {c.name} × {c.quantity}
                </span>
                <span className="font-semibold tabular-nums shrink-0">
                  {formatCurrency(lineTotal(c.unitPrice, c.quantity))}
                </span>
              </div>
            ))}
            <div className="flex justify-between text-sm pt-1">
              <span className="text-muted-foreground">{labels.subtotal}</span>
              <span className="font-semibold">{formatCurrency(merchandise)}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm">
              <label htmlFor="checkout-discount" className="text-muted-foreground">{labels.discount}</label>
              <Input
                id="checkout-discount"
                className="h-9 w-28 text-right"
                placeholder="0"
                value={discount}
                inputMode="numeric"
                onChange={(e) => setDiscount(e.target.value.replace(/[^\d]/g, ""))}
              />
            </div>
            <div className="flex justify-between text-base font-bold pt-1 border-t border-border">
              <span>{labels.total}</span>
              <span className="text-primary">{formatCurrency(orderTotal)}</span>
            </div>
          </section>


          <section className="sella-list-card p-3 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {ui("Ubwishyu", "Payment")}
              </h2>
              <button
                type="button"
                onClick={addPaySlice}
                className="-my-3 -mr-1 px-1 text-xs font-semibold text-primary"
              >
                {ui("+ Gabanya", "+ Split payment")}
              </button>
            </div>
            {paySlices.map((p, idx) => (
              <div key={idx} className="space-y-2 rounded-xl bg-muted/50 p-2.5">
                <div className="flex gap-1.5 flex-wrap items-center">
                  {METHODS.map((m) => {
                    const style = paymentMethodStyle(m.value);
                    const active = p.method === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => choosePayMethod(idx, m.value)}
                        aria-pressed={active}
                        className={cn(
                          "h-11 px-2.5 sm:px-3 rounded-xl text-xs sm:text-xs font-bold border-2 transition-transform active:scale-95 shrink-0 inline-flex items-center gap-1.5",
                          active
                            ? "scale-[1.02] shadow-sm"
                            : "bg-background text-foreground/80 border-border"
                        )}
                        style={
                          active
                            ? { background: style.bg, color: style.text, borderColor: style.border }
                            : undefined
                        }
                      >
                        {!active && (
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ background: style.bg, boxShadow: `0 0 0 1px ${style.border}` }}
                          />
                        )}
                        <span className="sm:hidden">{m.value === "bank" ? ui("Banki", "Bank") : m.short}</span>
                        <span className="hidden sm:inline">{m.value === "bank" ? ui("Banki", "Bank") : m.label}</span>
                      </button>
                    );
                  })}
                  {paySlices.length > 1 && (
                    <button
                      type="button"
                      className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center ml-auto"
                      onClick={() => removePaySlice(idx)}
                      aria-label={ui("Kuraho ubu buryo bwo kwishyura", "Remove this payment")}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <label htmlFor={`checkout-pay-amount-${idx}`} className="block text-xs font-medium text-muted-foreground">
                  {labels.amount}
                </label>
                <div className="flex gap-2">
                  <Input
                    id={`checkout-pay-amount-${idx}`}
                    className="flex-1"
                    inputMode="numeric"
                    placeholder={ui("Andika amafaranga yishyuwe", "Enter amount paid")}
                    value={p.amount || ""}
                    onChange={(e) => syncPayAmount(idx, e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => fillRemainingOnSlice(idx)}
                  >
                    {ui("Asigaye", "Remaining")}
                  </Button>
                </div>
                {(p.method === "momo" || p.method === "airtel") && (
                  <Field label={ui("Referansi ya Tx (si ngombwa)", "Transaction reference (optional)")}>
                  <Input
                    placeholder={ui("Andika referansi ya Mobile Money", "Enter the Mobile Money reference")}
                    value={p.referenceNumber || ""}
                    onChange={(e) =>
                      setPaySlices((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, referenceNumber: e.target.value }
                            : x
                        )
                      )
                    }
                  />
                  </Field>
                )}
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2 text-sm pt-1">
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 dark:bg-emerald-500/10 dark:border-emerald-500/25 p-2.5">
                <p className="text-xs text-emerald-700 dark:text-emerald-300">{labels.payingNow}</p>
                <p className="font-bold text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {formatCurrency(Math.min(paidNow, orderTotal))}
                </p>
              </div>
              <div
                className={cn(
                  "rounded-xl border p-2.5",
                  remaining > 0 ? "border-amber-300" : "border-green-300"
                )}
                style={{
                  background: remaining > 0 ? UI.creditBg : UI.cashBg,
                }}
              >
                <p
                  className="text-xs font-semibold"
                  style={{ color: remaining > 0 ? UI.credit : UI.cash }}
                >
                  {remaining > 0 ? ui("Ideni / Credit", "Ideni / Credit") : labels.changeDue}
                </p>
                <p
                  className="font-bold tabular-nums"
                  style={{ color: remaining > 0 ? UI.credit : UI.cash }}
                >
                  {formatCurrency(remaining > 0 ? remaining : changeDue)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {ui(
                "Ibitishyuwe byandikwa ku ideni ry'umukiriya.",
                "Any unpaid amount is saved as Ideni (customer credit)."
              )}
            </p>
          </section>
        </main>
      )}

      {/* Bottom bar — sticky in flex column so it stays in the viewport */}
      {!sheetOpen && (
        <div className="sella-fixed-bottom-bar">
          {step === "cart" ? (
            <button
              type="button"
              className="sella-btn-confirm text-base px-3"
              disabled={!cart.length}
              onClick={() => {
                void hapticLight();
                startCheckout();
              }}
            >
              <ShoppingCart size={18} className="shrink-0" />
              <span className="truncate">
                {ui("Komeza", "Continue")} · {formatCurrency(merchandise)}
              </span>
            </button>
          ) : (
            <div className="flex gap-2 min-w-0">
              <Button
                variant="outline"
                className="h-[52px] flex-[0.7] rounded-2xl shrink-0 px-3"
                onClick={() => setStep("cart")}
              >
                {labels.back}
              </Button>
              <button
                type="button"
                className="sella-btn-confirm flex-[1.6] whitespace-nowrap text-[13px] sm:text-base px-2 min-w-0"
                disabled={saving || !cart.length}
                onClick={requestConfirm}
              >
                <Check size={18} className="shrink-0" />
                <span className="truncate">
                  {saving
                    ? labels.saving
                    : `${ui("Emeza", "Confirm")} · ${formatCurrency(orderTotal)}`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Catalog popup */}
      {catalogOpen && (
        <div className="fixed inset-0 z-[70] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sella-catalog-sheet sella-sheet-glass w-full sm:max-w-lg h-[min(92dvh,100%)] rounded-t-3xl sm:rounded-3xl">
            <div className="sella-sheet-top px-4 pb-3 border-b border-primary/10 flex items-center justify-between gap-2">
              <div>
                <h2 className="sella-section-title">{labels.productsTitle}</h2>
              </div>
              <button
                type="button"
                className="sella-modal-close sella-btn-glass"
                aria-label={ui("Funga", "Close")}
                onClick={() => setCatalogOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="px-4 py-3 space-y-2 border-b border-primary/10">
              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-primary/55"
                  />
                  <Input
                    className="sella-input-glass pl-9 h-11"
                    aria-label={labels.searchProducts}
                    placeholder={labels.searchProducts}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    type="search"
                    enterKeyHint="search"
                  />
                </div>
                {canCameraScan ? (
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    aria-label={ui("Sikana barcode na kamera", "Scan a barcode with the camera")}
                    className="sella-btn-glass flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-primary"
                  >
                    <ScanLine size={20} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {categories.length > 1 && (
                <div className="-mx-1 -my-1.5 flex gap-2 overflow-x-auto px-1 py-1.5">
                  {categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      className={cn(
                        "sella-chip-glass shrink-0",
                        category === c && "sella-chip-glass-active"
                      )}
                    >
                      {c === "all" ? labels.allCategories : c}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
              {loadingInv ? (
                <p className="text-sm text-muted-foreground p-4 text-center">
                  {ui("Birimo gufata ibicuruzwa…", "Loading items…")}
                </p>
              ) : filtered.length === 0 ? (
                <div className="text-center p-6">
                  <p className="text-sm font-medium">{labels.noProducts}</p>
                  <Button
                    className="mt-3"
                    variant="outline"
                    onClick={() => {
                      setCatalogOpen(false);
                      navigate("/inventory");
                    }}
                  >
                    {labels.addStock}
                  </Button>
                </div>
              ) : (
                <>
                {filtered.slice(0, catalogLimit).map((item) => {
                  const inCart =
                    cart.find((c) => c.id === item.id)?.quantity || 0;
                  const out = item.quantity <= 0;
                  const pastel = pastelForName(item.item_name);
                  const stock = stockTone(item.quantity, item.min_quantity);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={out}
                      onClick={() => openQtyPicker(item)}
                      className={cn(
                        "w-full text-left rounded-2xl border p-3 flex items-center gap-3 transition-all active:scale-[0.99]",
                        out
                          ? "opacity-45 border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5"
                          : inCart
                            ? "border-emerald-300 bg-emerald-50 dark:border-emerald-400/40 dark:bg-emerald-500/10"
                            : "border-slate-200/80 bg-white dark:border-white/10 dark:bg-white/5"
                      )}
                    >
                      <div
                        className="w-10 h-10 rounded-xl font-semibold text-sm flex items-center justify-center shrink-0"
                        style={{ background: pastel.bg, color: pastel.fg }}
                      >
                        {item.item_name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm truncate text-foreground">
                          {item.item_name}
                        </p>
                        <span
                          className="inline-flex mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: stock.bg, color: stock.color }}
                        >
                          {stock.label} · {item.quantity}
                          {inCart ? ` · ${ui("Agatebo", "In cart")} ${inCart}` : ""}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-foreground tabular-nums shrink-0">
                        {formatCurrency(item.selling_price)}
                      </p>
                    </button>
                  );
                })}
                {filtered.length > catalogLimit && (
                  <button
                    type="button"
                    onClick={() => setCatalogLimit((n) => n + 60)}
                    className="w-full min-h-11 rounded-2xl border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted/50"
                  >
                    {ui(
                      `Erekana ibindi bicuruzwa (${filtered.length - catalogLimit} bisigaye)`,
                      `Load more products (${filtered.length - catalogLimit} remaining)`
                    )}
                  </button>
                )}
                </>
              )}
            </div>
            <div className="p-3 border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                className="sella-btn-confirm"
                onClick={() => setCatalogOpen(false)}
              >
                {cartCount
                  ? ui(`Komeza · ${cartCount} mu gatebo`, `Done · ${cartCount} in cart`)
                  : labels.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quantity popup */}
      {qtyItem && (
        <div className="fixed inset-0 z-[80] sella-overlay flex items-center justify-center p-4">
          <div className="sella-popup-glass w-full max-w-sm rounded-3xl p-5 space-y-4">
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-muted-foreground">{ui("Umubare", "Quantity")}</p>
                <h3 className="sella-section-title leading-tight">
                  {qtyItem.item_name}
                </h3>
                <p className="text-sm text-primary font-semibold mt-0.5">
                  {formatCurrency(qtyItem.selling_price)} {ui("/ kimwe", "/ each")}
                </p>
              </div>
              <button
                type="button"
                className="sella-modal-close sella-btn-glass"
                aria-label={ui("Funga", "Close")}
                onClick={() => setQtyItem(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="relative z-10 flex items-center justify-center gap-4 py-2">
              <button
                type="button"
                className="w-12 h-12 rounded-2xl sella-btn-glass"
                onClick={() => setQtyDraft((q) => Math.max(1, q - 1))}
                aria-label={ui("Gabanya umubare", "Decrease quantity")}
              >
                <Minus size={20} />
              </button>
              <input
                className="w-20 text-center text-3xl font-bold tabular-nums bg-transparent"
                aria-label={ui("Umubare", "Quantity")}
                value={qtyDraft}
                inputMode="numeric"
                onChange={(e) =>
                  setQtyDraft(
                    Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)
                  )
                }
              />
              <button
                type="button"
                className="w-12 h-12 rounded-2xl sella-btn-glass-solid"
                onClick={() =>
                  setQtyDraft((q) => Math.min(qtyItem.quantity, q + 1))
                }
                aria-label={ui("Ongera umubare", "Increase quantity")}
              >
                <Plus size={20} />
              </button>
            </div>
            <p className="relative z-10 text-center text-xs text-muted-foreground">
              {ui("Byinshi", "Max")} {qtyItem.quantity} · {ui("Igiteranyo", "Total")}{" "}
              <span className="font-bold text-foreground">
                {formatCurrency(
                  lineTotal(toRwf(qtyItem.selling_price), qtyDraft)
                )}
              </span>
            </p>
            <div className="relative z-10 grid grid-cols-3 gap-2">
              {[1, 2, 3, 5, 10].filter((n) => n <= qtyItem.quantity).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQtyDraft(n)}
                  className={cn(
                    "sella-chip-glass h-10 justify-center",
                    qtyDraft === n && "sella-chip-glass-active"
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="relative z-10 sella-btn-confirm"
              onClick={confirmQty}
            >
              <Plus size={18} /> {ui("Ongeraho mu gatebo", "Add to cart")}
            </button>
          </div>
        </div>
      )}

      {/* Perfect confirmation */}
      {confirmOpen && (
        <div className="fixed inset-0 z-[85] sella-overlay flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="sella-sheet-glass w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl">
            <div className="sella-popup-header-glass px-5 pt-5 pb-4">
              <p className="relative z-10 text-xs text-white/75 font-medium">
                {ui("Emeza igurisha", "Confirm sale")}
              </p>
              <p className="relative z-10 text-[1.375rem] font-semibold tabular-nums mt-1 leading-tight">
                {formatCurrency(orderTotal)}
              </p>
              <p className="relative z-10 text-xs text-white/80 mt-1">
                {customerName.trim() || ui("Umukiriya wanyuze", "Walk-in customer")} · {cartCount}{" "}
                {cartCount === 1 ? ui("ikintu", "item") : ui("ibintu", "items")}
              </p>
            </div>
            <div className="relative z-10 px-5 py-4 space-y-3 max-h-[40vh] overflow-y-auto">
              {cart.map((c) => (
                <div key={c.id} className="flex justify-between text-sm gap-2">
                  <span className="text-muted-foreground truncate">
                    {c.name} × {c.quantity}
                  </span>
                  <span className="font-semibold tabular-nums shrink-0">
                    {formatCurrency(lineTotal(c.unitPrice, c.quantity))}
                  </span>
                </div>
              ))}
              {discountRwf > 0 && (
                <div className="flex justify-between text-sm text-amber-700 dark:text-amber-300">
                  <span>{ui("Kugabanya", "Discount")}</span>
                  <span>-{formatCurrency(discountRwf)}</span>
                </div>
              )}
              <div
                className={cn(
                  "border-t border-border pt-3 grid gap-2 text-sm",
                  remaining > 0 || changeDue > 0 ? "grid-cols-2" : "grid-cols-1"
                )}
              >
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 p-2.5">
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">{ui("Yishyuye nonaha", "Paid now")}</p>
                  <p className="font-bold text-emerald-800 dark:text-emerald-200">
                    {formatCurrency(Math.min(paidNow, orderTotal))}
                  </p>
                </div>
                {(remaining > 0 || changeDue > 0) && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 p-2.5">
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      {remaining > 0 ? ui("Ideni", "On credit") : ui("Gusubiza", "Change")}
                    </p>
                    <p className="font-bold text-amber-800 dark:text-amber-200">
                      {formatCurrency(remaining > 0 ? remaining : changeDue)}
                    </p>
                  </div>
                )}
              </div>
            </div>
            <div className="relative z-10 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2">
              <Button
                variant="outline"
                className="min-w-0 h-12 rounded-xl border border-border bg-background font-semibold"
                onClick={() => setConfirmOpen(false)}
                disabled={saving}
              >
                {ui("Hindura", "Edit")}
              </Button>
              <button
                type="button"
                className="sella-btn-confirm min-w-0 px-3"
                onClick={() => void handleSubmit()}
                disabled={saving}
              >
                <Check size={18} />
                {saving ? labels.saving : ui("Emeza Kwishyura", "Confirm payment")}
              </button>
            </div>
          </div>
        </div>
      )}

      <CameraScanner open={cameraOpen} onClose={closeCamera} onScan={handleBarcodeScanned} />

      {complete && (
        <SaleComplete
          data={complete}
          onClose={() => {
            const goDebts = complete.remaining > 0;
            setComplete(null);
            navigate(goDebts ? "/debts" : "/sales");
          }}
        />
      )}
    </div>
  );
};

export default NewSalePage;
