import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote,
  BookUser,
  Check,
  CheckCircle2,
  ClipboardCheck,
  HandCoins,
  ReceiptText,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Smartphone,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { createSaleOrder, listInventory } from "@/db/api";
import type { InventoryItem, PaymentMethod } from "@/db/types";
import { useAuth } from "@/contexts/AuthContext";
import { useCustomerSuggestions } from "@/hooks/useCustomerSuggestions";
import { useFiscalStatus } from "@/hooks/useFiscal";
import { useEbmPrefs } from "@/hooks/useEbmPrefs";
import { useProAccess } from "@/hooks/useProAccess";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { StepCard, StepField, MoneyInput } from "@/components/flow/StepCard";
import { CameraScanner, cameraScanSupported } from "@/components/sale/CameraScanner";
import { SaleComplete } from "@/components/sale/SaleComplete";
import { AddProductWizard } from "@/components/inventory/AddProductWizard";
import { findByBarcode } from "@/lib/barcode";
import { savedBuyerTin, saveBuyerTin, ebmBuyerKey } from "@/lib/ebm";
import { cleanTin, isValidTin } from "@/lib/receiptBranding";
import { isCashierModeActive } from "@/lib/cashierMode";
import { getPreferredAccount } from "@/lib/rememberedAccounts";
import { getReceiptPrefs } from "@/lib/receiptPrefs";
import { visibleEmail } from "@/lib/shopIdentity";
import { applyKitchenSale } from "@/lib/kitchenRuntime";
import { calendarDateKeyInKigali } from "@/lib/dates";
import { formatCurrency } from "@/lib/kinyarwanda";
import { userErrorMessage } from "@/lib/userError";
import { playPosSound } from "@/lib/posSound";
import { pastelForName } from "@/lib/uiTheme";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import type { ReceiptData } from "@/lib/receipt";
import { ideniMessage, smsLink, whatsAppLink } from "@/lib/ideniMessage";
import { getAppLanguage } from "@/lib/appLanguage";
import { WhatsAppIcon, SmsIcon } from "@/components/icons/MessagingIcons";

/**
 * Making a sale in small cards:
 *   1 Items  →  2 Payment (paid now / on Ideni)  →  3 Customer  →  [4 EBM]  →  Confirm
 *
 * - A rushed walk-in: pick items, "Paid", skip the customer, save.
 * - Ideni (debt): the customer's name and phone are required; nothing else.
 * - EBM shows only once someone has set the shop's RRA device up. Then the
 *   customer can ask for an EBM receipt (with their TIN), or every sale is
 *   signed if the owner chose that.
 */

type Line = { id: string; name: string; price: number; qty: number; stock: number };
type PayKind = "paid" | "credit";
type StepKey = "items" | "pay" | "customer" | "ebm" | "confirm";

const METHODS: { value: PaymentMethod; rw: string; en: string; dot: string }[] = [
  { value: "cash", rw: "Amafaranga", en: "Cash", dot: "bg-emerald-500" },
  { value: "momo", rw: "MoMo", en: "MoMo", dot: "bg-yellow-400" },
  { value: "airtel", rw: "Airtel", en: "Airtel", dot: "bg-red-500" },
  { value: "bank", rw: "Banki", en: "Bank", dot: "bg-blue-500" },
];

const phoneDigits = (p: string) => p.replace(/\D/g, "");
const phoneOk = (p: string) => {
  const d = phoneDigits(p);
  return /^(07\d{8}|2507\d{8}|7\d{8})$/.test(d);
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Start on "On Ideni" (opened from the Debts screen). */
  startAsCredit?: boolean;
  /** Called after a sale is saved and its receipt screen closed. */
  onFinished?: (kind: PayKind) => void;
};

export function SellWizard({ open, onClose, startAsCredit, onFinished }: Props) {
  const { canWrite, profile, user } = useAuth();
  const pro = useProAccess();
  const { customers } = useCustomerSuggestions();
  const { status: fiscal } = useFiscalStatus();
  const { prefs: ebmPrefs, save: saveEbmPrefs } = useEbmPrefs();
  const ebmActive = fiscal.active;
  const ebmEverySale = ebmActive && ebmPrefs.mode !== "ask";

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pay, setPay] = useState<PayKind>(startAsCredit ? "credit" : "paid");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cashGiven, setCashGiven] = useState("");
  const [partPaid, setPartPaid] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [wantsEbm, setWantsEbm] = useState(false);
  const [tin, setTin] = useState("");
  const [stepKey, setStepKey] = useState<StepKey>("items");
  const [saving, setSaving] = useState(false);
  const [shake, setShake] = useState(0);
  const [touched, setTouched] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  /** An unknown barcode the owner chose to add as a new product, mid-sale. */
  const [newCode, setNewCode] = useState<string | null>(null);
  const [done, setDone] = useState<{ receipt: ReceiptData; kind: PayKind; ebm: { wanted: boolean; tin: string | null } } | null>(null);
  const saleKey = useRef<string | null>(null);
  const canScan = useMemo(() => cameraScanSupported(), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInventory(await listInventory());
    } catch {
      toast.error(ui("Ntitwabashije kubona ibicuruzwa", "Could not load your products"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (open) setPay(startAsCredit ? "credit" : "paid");
  }, [open, startAsCredit]);

  const steps: StepKey[] = useMemo(
    () => ["items", "pay", "customer", ...(ebmActive ? (["ebm"] as const) : []), "confirm"],
    [ebmActive]
  );
  const stepIndex = Math.max(0, steps.indexOf(stepKey));

  // ── money ──
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const paidNow = pay === "paid" ? total : Math.min(total, Number(partPaid || 0));
  const owed = Math.max(0, total - paidNow);
  const change = pay === "paid" && method === "cash" && cashGiven ? Math.max(0, Number(cashGiven) - total) : 0;
  const cashShort = pay === "paid" && method === "cash" && cashGiven !== "" && Number(cashGiven) < total;

  // ── items ──
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? inventory.filter(
          (i) =>
            i.item_name.toLowerCase().includes(q) ||
            (i.barcode ?? "").includes(q) ||
            (i.sku ?? "").toLowerCase().includes(q)
        )
      : inventory;
    return [...list].sort((a, b) => Number(b.quantity > 0) - Number(a.quantity > 0) || a.item_name.localeCompare(b.item_name)).slice(0, 80);
  }, [inventory, query]);

  const qtyOf = (id: string) => lines.find((l) => l.id === id)?.qty ?? 0;

  const setQty = (item: InventoryItem, qty: number, silent = false) => {
    const stock = Math.max(0, Math.floor(item.quantity));
    if (qty > stock) {
      playPosSound("error");
      toast.error(ui(`Hasigaye ${stock} gusa`, `Only ${stock} left`), { id: "stock-limit" });
      return false;
    }
    setLines((prev) => {
      const rest = prev.filter((l) => l.id !== item.id);
      if (qty <= 0) return rest;
      const line: Line = { id: item.id, name: item.item_name, price: Number(item.selling_price) || 0, qty, stock };
      const at = prev.findIndex((l) => l.id === item.id);
      if (at === -1) return [...prev, line];
      const copy = [...prev];
      copy[at] = line;
      return copy;
    });
    if (!silent && qty > qtyOf(item.id)) playPosSound("added");
    return true;
  };

  const addByCode = (code: string) => {
    const hit = findByBarcode(inventory, code);
    if (!hit) {
      playPosSound("error");
      const canAdd = canWrite && !isCashierModeActive();
      toast.error(ui("Iyi barcode ntiri muri stock", "This barcode is not in your stock"), {
        id: "scan-unknown",
        description: code,
        duration: 6000,
        action: canAdd ? { label: ui("Ongeraho", "Add it"), onClick: () => setNewCode(code) } : undefined,
      });
      return;
    }
    const had = qtyOf(hit.id);
    if (!setQty(hit, had + 1, true)) return;
    // One bright beep: counted. Two beeps: the same item again, now ×N.
    playPosSound(had ? "scanAgain" : "scan");
    toast.success(had ? `${hit.item_name} ×${had + 1}` : hit.item_name, {
      id: "scan-added",
      description: had ? ui("Byongeweho. Ntukongere kubibara.", "Added again: no need to count it twice.") : ui("Byabaruwe.", "Counted."),
      duration: 1400,
    });
  };

  useBarcodeScanner({ enabled: open && !done && stepKey === "items" && !scanOpen && !newCode, onScan: (raw) => addByCode(raw.trim()) });

  // ── customer ──
  const nameMatches = useMemo(() => {
    const q = name.trim().toLowerCase();
    const d = phoneDigits(phone);
    if (!q && d.length < 3) return [];
    return customers
      .filter((c) => (q && c.name.toLowerCase().includes(q)) || (d.length >= 3 && phoneDigits(c.phone ?? "").includes(d)))
      .filter((c) => c.name.trim().toLowerCase() !== q)
      .slice(0, 3);
  }, [customers, name, phone]);

  // A saved buyer TIN comes back for a returning customer.
  useEffect(() => {
    if (!ebmActive || tin) return;
    const saved = savedBuyerTin(ebmPrefs, name, phone);
    if (saved) setTin(saved);
  }, [ebmActive, ebmPrefs, name, phone, tin]);

  const nameErr = touched && pay === "credit" && !name.trim() ? ui("Andika izina ry'umukiriya", "Type the customer's name") : null;
  const phoneErr =
    touched && ((pay === "credit" && !phoneOk(phone)) || (phone.trim() !== "" && !phoneOk(phone)))
      ? ui("Andika numero nka 078 123 4567", "Type a number like 078 123 4567")
      : null;
  const tinErr = touched && stepKey === "ebm" && tin.trim() !== "" && !isValidTin(tin) ? ui("TIN igira imibare 9", "A TIN has 9 digits") : null;

  // ── navigation ──
  const reset = () => {
    setLines([]);
    setQuery("");
    setPay(startAsCredit ? "credit" : "paid");
    setMethod("cash");
    setCashGiven("");
    setPartPaid("");
    setName("");
    setPhone("");
    setWantsEbm(false);
    setTin("");
    setStepKey("items");
    setTouched(false);
    saleKey.current = null;
  };

  const close = () => {
    if (lines.length && !done) {
      // Keep the basket if the card is closed by mistake; it clears after a sale.
      onClose();
      return;
    }
    reset();
    onClose();
  };

  const fail = () => {
    setTouched(true);
    setShake((n) => n + 1);
    playPosSound("error");
  };

  const goto = (k: StepKey) => {
    setTouched(false);
    setStepKey(k);
  };

  const next = () => {
    const at = steps.indexOf(stepKey);
    if (stepKey === "items" && !lines.length) return fail();
    if (stepKey === "pay" && cashShort) return fail();
    if (stepKey === "customer") {
      if (pay === "credit" && (!name.trim() || !phoneOk(phone))) return fail();
      if (phone.trim() && !phoneOk(phone)) return fail();
    }
    if (stepKey === "ebm" && tin.trim() && !isValidTin(tin)) return fail();
    if (stepKey === "confirm") return void save();
    goto(steps[at + 1]);
  };

  const back = stepIndex > 0 ? () => goto(steps[stepIndex - 1]) : undefined;

  // ── save ──
  const save = async () => {
    if (!canWrite) {
      toast.error(ui("Ifatabuguzi ryawe ryarangiye", "Your subscription has ended"));
      return;
    }
    if (saving) return;
    setSaving(true);
    if (!saleKey.current) saleKey.current = crypto.randomUUID();
    const ebmWanted = ebmActive && (ebmEverySale || wantsEbm);
    const buyerTin = ebmWanted && isValidTin(tin) ? cleanTin(tin) : null;
    try {
      const acct = getPreferredAccount();
      const isCashier = isCashierModeActive() || acct?.isStaff || acct?.role === "cashier";
      const result = await createSaleOrder({
        idempotencyKey: saleKey.current,
        clientName: name.trim() || undefined,
        phone: phone.trim() || undefined,
        dueDate: owed > 0 ? calendarDateKeyInKigali() : undefined,
        amount: total,
        discountAmount: 0,
        payments: paidNow > 0 ? [{ method: pay === "paid" ? method : "cash", amount: paidNow, referenceNumber: null }] : [],
        changeGiven: change,
        cashierUserId: isCashier ? user?.id || acct?.phone || null : null,
        cashierName: isCashier ? acct?.displayName || "Cashier" : null,
        shopId: (profile && "shop_code" in profile && profile.shop_code) || acct?.shopCode || undefined,
        items: lines.map((l) => ({ inventory_item_id: l.id, item_name: l.name, quantity: l.qty, unit_price: l.price })),
      });

      if (buyerTin && (name.trim() || phone.trim()) && ebmBuyerKey(name, phone)) {
        saveEbmPrefs(saveBuyerTin(ebmPrefs, ebmBuyerKey(name, phone), name.trim(), buyerTin));
      }
      if (result.queuedOffline) {
        toast.message(ui("Nta interineti: igurisha ryabitswe, rizoherezwa interineti igarutse.", "No internet: the sale is saved and will sync when you are back online."));
      }
      window.dispatchEvent(new CustomEvent("newDebtAdded", { detail: { amount: total, isPaid: owed <= 0, queuedOffline: !!result.queuedOffline } }));

      const prefs = getReceiptPrefs();
      const receipt: ReceiptData = {
        shopName: (profile && "business_name" in profile && profile.business_name) || "Sella Shop",
        shopPhone: profile && "phone" in profile ? profile.phone : null,
        shopEmail: profile && "email" in profile ? visibleEmail(profile.email as string | null) : null,
        shopAddress: profile && "store_address" in profile ? (profile.store_address as string | null) : null,
        servedBy: isCashier
          ? acct?.displayName || null
          : (profile && "owner_name" in profile && (profile.owner_name as string | null)) || acct?.displayName || null,
        receiptNumber: result.receiptNumber,
        saleId: result.queuedOffline ? null : result.debt?.id ?? null,
        shopTin: profile && "store_tin" in profile ? (profile.store_tin as string | null) : null,
        createdAt: new Date().toISOString(),
        customerName: name.trim() || ui("Umukiriya wanyuze", "Walk-in customer"),
        customerPhone: phone.trim() || null,
        lines: lines.map((l) => ({ name: l.name, quantity: l.qty, unitPrice: l.price })),
        total,
        paid: result.paid,
        remaining: result.remaining,
        changeDue: change,
        cashTendered: result.cashTendered,
        payments: result.payments.map((p) => ({ method: p.payment_method, amount: p.amount, referenceNumber: p.reference_number })),
        thankYouMessage: prefs.thankYouMessage,
        paymentStatus: result.remaining <= 0 ? "paid" : result.paid > 0 ? "partial" : "credit",
        queuedOffline: Boolean(result.queuedOffline),
      };
      playPosSound("success");
      setDone({ receipt, kind: pay, ebm: { wanted: ebmWanted, tin: buyerTin } });
      if (pro) void applyKitchenSale(lines.map((l) => ({ itemId: l.id, quantity: l.qty })));
      saleKey.current = null;
    } catch (e) {
      playPosSound("error");
      toast.error(userErrorMessage(e, ui("Igurisha ntiryabitswe. Ongera ugerageze.", "The sale was not saved. Try again.")));
    } finally {
      setSaving(false);
    }
  };

  const finish = () => {
    const kind = done?.kind ?? pay;
    setDone(null);
    reset();
    onClose();
    onFinished?.(kind);
  };

  // Ideni without EBM: no invoice. A small card, and a short message to the customer.
  if (done && done.kind === "credit" && !done.ebm.wanted) {
    const r = done.receipt;
    const text = ideniMessage({
      shopName: r.shopName,
      customerName: r.customerName,
      lines: r.lines.map((l) => ({ name: l.name, quantity: l.quantity })),
      total: r.total,
      paid: r.paid,
      owed: r.remaining,
      lang: getAppLanguage() === "rw" || getAppLanguage() === "rn" ? "rw" : "en",
    });
    const to = r.customerPhone ?? "";
    return (
      <StepCard
        open={open}
        onClose={finish}
        step={steps.length - 1}
        total={steps.length}
        title={ui("Ideni ryabitswe", "Ideni saved")}
        hint={`${r.customerName} · ${formatCurrency(r.remaining)}`}
        icon={<CheckCircle2 size={18} />}
        onNext={finish}
        nextLabel={ui("Ndangije", "Done")}
        tone="green"
      >
        <p className="mb-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-400">{ui("Ubutumwa azabona", "The message they will get")}</p>
        <div className="mb-3 whitespace-pre-line rounded-2xl rounded-tl-md bg-emerald-50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-slate-700 dark:bg-emerald-500/10 dark:text-slate-200">
          {text}
        </div>
        {to ? (
          <div className="mb-2 grid grid-cols-2 gap-2">
            <a
              href={whatsAppLink(to, text)}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#25D366] text-[13px] font-semibold text-white shadow-md shadow-emerald-600/20 active:scale-[0.98]"
            >
              <WhatsAppIcon className="h-4 w-4" /> WhatsApp
            </a>
            <a
              href={smsLink(to, text)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 text-[13px] font-semibold text-slate-700 active:scale-[0.98] dark:border-slate-700 dark:text-slate-200"
            >
              <SmsIcon className="h-4 w-4" /> SMS
            </a>
          </div>
        ) : null}
      </StepCard>
    );
  }

  if (done) {
    return (
      <SaleComplete
        data={done.receipt}
        ebm={done.ebm}
        onClose={finish}
      />
    );
  }

  // ── card content per step ──
  const header: Record<StepKey, { t: string; h: string; i: React.ReactNode }> = {
    items: { t: ui("Aragura iki?", "What are they buying?"), h: ui("Kanda igicuruzwa kugira ngo ucyongere.", "Tap a product to add it."), i: <ShoppingBasket size={18} /> },
    pay: { t: ui("Yishyura ate?", "How are they paying?"), h: formatCurrency(total) + " · " + ui(`ibintu ${count}`, `${count} item${count === 1 ? "" : "s"}`), i: <HandCoins size={18} /> },
    customer: {
      t: pay === "credit" ? ui("Ni nde ufashe ideni?", "Who is taking it on Ideni?") : ui("Umukiriya (si ngombwa)", "Customer (optional)"),
      h: pay === "credit" ? ui("Izina na telefone birakenewe ku ideni.", "A name and phone number are needed for Ideni.") : ui("Siga ubusa niba yihuta.", "Leave empty if they are in a hurry."),
      i: <UserRound size={18} />,
    },
    ebm: { t: ui("Fagitire ya EBM", "EBM receipt"), h: ebmEverySale ? ui("Iri duka risinyisha buri gurisha kuri RRA.", "This shop signs every sale with RRA.") : ui("Ni iyo umukiriya ayisabye gusa.", "Only if the customer asks for one."), i: <ShieldCheck size={18} /> },
    confirm: { t: ui("Reba neza, ubike", "Check and save"), h: ui("Nta kintu kibikwa utaremeza.", "Nothing is saved until you confirm."), i: <ClipboardCheck size={18} /> },
  };
  const hd = header[stepKey];

  const nextLabel =
    stepKey === "confirm"
      ? pay === "credit"
        ? ui("Bika ideni", "Save Ideni")
        : ui("Bika igurisha", "Save sale")
      : stepKey === "customer" && pay === "paid" && !name.trim() && !phone.trim()
        ? ui("Simbuka", "Skip")
        : undefined;

  const basketBar =
    stepKey === "items" ? (
      <div className="mb-2.5 flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
        <span className="flex items-center gap-1.5 text-[12.5px] text-slate-600 dark:text-slate-300">
          <ShoppingBasket size={14} />
          {count ? ui(`Ibintu ${count}`, `${count} item${count === 1 ? "" : "s"}`) : ui("Igitebo kirimo ubusa", "Basket is empty")}
        </span>
        <span className="text-[14px] font-semibold tabular-nums">{formatCurrency(total)}</span>
      </div>
    ) : null;

  return (
    <>
      <StepCard
        open={open && !scanOpen && !newCode}
        onClose={close}
        step={stepIndex}
        total={steps.length}
        title={hd.t}
        hint={hd.h}
        icon={hd.i}
        onBack={back}
        onNext={next}
        nextLabel={nextLabel}
        nextDisabled={stepKey === "items" && !lines.length}
        busy={saving}
        tone={stepKey === "confirm" ? (pay === "credit" ? "amber" : "green") : "blue"}
        wide={stepKey === "items"}
        shake={shake}
        footerExtra={basketBar}
      >
        {stepKey === "items" ? (
          <>
            <div className="relative mb-2.5">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className="sf-input sf-icon-l sf-icon-r"
                placeholder={ui("Shakisha igicuruzwa", "Search products")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // A wedge scanner types the code and presses Enter.
                  if (e.key === "Enter" && /^\d{6,}$/.test(query.trim())) {
                    e.preventDefault();
                    addByCode(query.trim());
                    setQuery("");
                  }
                }}
                autoComplete="off"
                enterKeyHint="search"
              />
              {canScan ? (
                <button
                  type="button"
                  onClick={() => setScanOpen(true)}
                  aria-label={ui("Soma barcode", "Scan barcode")}
                  className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-blue-600 hover:bg-blue-50"
                >
                  <ScanLine size={18} />
                </button>
              ) : null}
            </div>
            <div className="-mx-1 max-h-[min(46dvh,380px)] space-y-1.5 overflow-y-auto px-1 pb-1">
              {loading ? (
                <p className="py-8 text-center text-[12.5px] text-slate-400">{ui("Biraza…", "Loading…")}</p>
              ) : results.length === 0 ? (
                <p className="py-8 text-center text-[12.5px] text-slate-400">
                  {inventory.length ? ui("Nta gicuruzwa gihuye n'ibyo washatse", "No product matches") : ui("Nta bicuruzwa biri muri stock", "No products in stock yet")}
                </p>
              ) : (
                results.map((item) => {
                  const q = qtyOf(item.id);
                  const out = item.quantity <= 0;
                  const tone = pastelForName(item.item_name);
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex items-center gap-2.5 rounded-2xl border px-2.5 py-2 transition",
                        q ? "border-blue-200 bg-blue-50/60 dark:border-blue-500/30 dark:bg-blue-500/10" : "border-slate-100 dark:border-slate-800",
                        out && "opacity-50"
                      )}
                    >
                      <button
                        type="button"
                        disabled={out}
                        onClick={() => setQty(item, q + 1)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[13px] font-semibold" style={{ background: tone.bg, color: tone.fg }}>
                          {item.item_name.trim().charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium">{item.item_name}</span>
                          <span className="block text-[11.5px] text-slate-500">
                            {formatCurrency(item.selling_price)} · {out ? ui("Byashize", "Sold out") : ui(`hasigaye ${item.quantity}`, `${item.quantity} left`)}
                          </span>
                        </span>
                      </button>
                      {q ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => setQty(item, q - 1)} aria-label={ui("Gabanya", "Less")} className="grid h-8 w-8 place-items-center rounded-xl bg-white text-[16px] font-semibold text-slate-600 shadow-sm dark:bg-slate-800">
                            −
                          </button>
                          <span className="w-6 text-center text-[13.5px] font-semibold tabular-nums">{q}</span>
                          <button type="button" onClick={() => setQty(item, q + 1)} aria-label={ui("Ongeraho", "More")} className="grid h-8 w-8 place-items-center rounded-xl bg-blue-600 text-[16px] font-semibold text-white">
                            +
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={out}
                          onClick={() => setQty(item, 1)}
                          aria-label={ui(`Ongeraho ${item.item_name}`, `Add ${item.item_name}`)}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-slate-200 text-[16px] font-semibold text-blue-600 dark:border-slate-700"
                        >
                          +
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            {touched && !lines.length ? <p className="mt-1 text-center text-[11.5px] font-medium text-red-500">{ui("Banza uhitemo igicuruzwa", "Pick at least one product")}</p> : null}
          </>
        ) : null}

        {stepKey === "pay" ? (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2">
              <ChoiceTile
                active={pay === "paid"}
                onClick={() => setPay("paid")}
                icon={<CheckCircle2 size={18} />}
                title={ui("Yishyuye", "Paid now")}
                sub={ui("Byose ubu", "In full")}
                tone="emerald"
              />
              <ChoiceTile
                active={pay === "credit"}
                onClick={() => setPay("credit")}
                icon={<BookUser size={18} />}
                title={ui("Ideni", "On Ideni")}
                sub={ui("Azishyura nyuma", "Pays later")}
                tone="amber"
              />
            </div>
            {pay === "paid" ? (
              <>
                <p className="mb-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-400">{ui("Yishyuye na", "Paid with")}</p>
                <div className="mb-3 grid grid-cols-4 gap-1.5">
                  {METHODS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={method === m.value}
                      onClick={() => setMethod(m.value)}
                      className={cn(
                        "flex h-10 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-medium transition",
                        method === m.value ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                      )}
                    >
                      <span className={cn("h-2 w-2 rounded-full", m.dot)} />
                      {ui(m.rw, m.en)}
                    </button>
                  ))}
                </div>
                {method === "cash" ? (
                  <StepField
                    label={ui("Amafaranga yatanze (si ngombwa)", "Cash handed over (optional)")}
                    error={cashShort ? ui(`Haburaho ${formatCurrency(total - Number(cashGiven))}`, `Short by ${formatCurrency(total - Number(cashGiven))}`) : null}
                  >
                    <MoneyInput value={cashGiven} onChange={setCashGiven} placeholder={String(total)} invalid={cashShort} />
                  </StepField>
                ) : null}
                {change > 0 ? (
                  <div className="mb-2 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="flex items-center gap-1.5"><Banknote size={15} /> {ui("Musubize", "Give back")}</span>
                    <span className="tabular-nums">{formatCurrency(change)}</span>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <StepField label={ui("Yishyuye igice ubu? (si ngombwa)", "Paid part of it now? (optional)")} hint={ui("Ibisigaye bijya ku ideni.", "The rest goes on Ideni.")}>
                  <MoneyInput value={partPaid} onChange={(v) => setPartPaid(v === "" ? "" : String(Math.min(Number(v), total)))} />
                </StepField>
                <div className="mb-2 flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  <span>{ui("Ideni", "On Ideni")}</span>
                  <span className="tabular-nums">{formatCurrency(owed)}</span>
                </div>
              </>
            )}
          </>
        ) : null}

        {stepKey === "customer" ? (
          <>
            <StepField label={ui("Izina", "Name")} error={nameErr} htmlFor="sw-name">
              <input
                id="sw-name"
                className="sf-input"
                placeholder={ui("Urugero: Mukamana Aline", "e.g. Aline Mukamana")}
                value={name}
                maxLength={60}
                autoComplete="off"
                aria-invalid={Boolean(nameErr) || undefined}
                onChange={(e) => setName(e.target.value)}
              />
            </StepField>
            {nameMatches.length ? (
              <div className="-mt-1.5 mb-3 flex flex-wrap gap-1.5">
                {nameMatches.map((c) => (
                  <button
                    key={c.name + (c.phone ?? "")}
                    type="button"
                    onClick={() => {
                      setName(c.name);
                      if (c.phone) setPhone(c.phone);
                    }}
                    className="flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[12px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                  >
                    <UserRound size={12} /> {c.name}
                    {c.phone ? <span className="text-blue-400"> · {c.phone}</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
            <StepField
              label={pay === "credit" ? ui("Telefone", "Phone") : ui("Telefone (si ngombwa)", "Phone (optional)")}
              hint={pay === "credit" ? ui("Tuzayikoresha kumwibutsa ideni.", "Used to remind them about the Ideni.") : ui("Kugira ngo yakire fagitire kuri WhatsApp.", "To send the receipt on WhatsApp.")}
              error={phoneErr}
              htmlFor="sw-phone"
            >
              <div className="relative">
                <Smartphone size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="sw-phone"
                  className="sf-input sf-icon-l tabular-nums"
                  type="tel"
                  inputMode="tel"
                  placeholder="078 123 4567"
                  value={phone}
                  maxLength={16}
                  autoComplete="off"
                  aria-invalid={Boolean(phoneErr) || undefined}
                  onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ""))}
                />
              </div>
            </StepField>
          </>
        ) : null}

        {stepKey === "ebm" ? (
          <>
            {ebmEverySale ? (
              <div className="mb-3 flex items-center gap-2 rounded-xl bg-blue-50 px-3 py-2 text-[12.5px] text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                <ShieldCheck size={15} /> {ui("Iri gurisha rizasinywa na RRA.", "This sale will be signed by RRA.")}
              </div>
            ) : (
              <div className="mb-3 grid grid-cols-2 gap-2">
                <ChoiceTile active={!wantsEbm} onClick={() => setWantsEbm(false)} icon={<ReceiptText size={18} />} title={ui("Oya", "No")} sub={ui("Fagitire isanzwe", "Normal receipt")} tone="slate" />
                <ChoiceTile active={wantsEbm} onClick={() => setWantsEbm(true)} icon={<ShieldCheck size={18} />} title={ui("Yego, EBM", "Yes, EBM")} sub={ui("Isinywe na RRA", "Signed by RRA")} tone="blue" />
              </div>
            )}
            {ebmEverySale || wantsEbm ? (
              <StepField label={ui("TIN y'umukiriya (si ngombwa)", "Customer's TIN (optional)")} hint={ui("Niba ari ikigo gikeneye TIN kuri fagitire.", "For a business that needs its TIN on the receipt.")} error={tinErr} htmlFor="sw-tin">
                <input
                  id="sw-tin"
                  className="sf-input tabular-nums tracking-wider"
                  inputMode="numeric"
                  placeholder="123456789"
                  value={tin}
                  aria-invalid={Boolean(tinErr) || undefined}
                  onChange={(e) => setTin(e.target.value.replace(/\D/g, "").slice(0, 9))}
                />
              </StepField>
            ) : null}
          </>
        ) : null}

        {stepKey === "confirm" ? (
          <div className="mb-2 space-y-2">
            <div className="rounded-2xl border border-slate-100 p-3 dark:border-slate-800">
              <ul className="space-y-1 text-[12.5px]">
                {lines.map((l) => (
                  <li key={l.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {l.qty} × {l.name}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">{formatCurrency(l.qty * l.price)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex justify-between border-t border-dashed border-slate-200 pt-2 text-[14px] font-semibold dark:border-slate-700">
                <span>{ui("Igiteranyo", "Total")}</span>
                <span className="tabular-nums">{formatCurrency(total)}</span>
              </div>
            </div>
            <SummaryRow label={ui("Kwishyura", "Payment")} edit={() => goto("pay")}>
              {pay === "paid" ? (
                <span className="text-emerald-600">
                  {ui("Yishyuye", "Paid")} · {ui(METHODS.find((m) => m.value === method)!.rw, METHODS.find((m) => m.value === method)!.en)}
                  {change > 0 ? ` · ${ui("musubize", "change")} ${formatCurrency(change)}` : ""}
                </span>
              ) : (
                <span className="text-amber-600">
                  {ui("Ideni", "Ideni")} {formatCurrency(owed)}
                  {paidNow > 0 ? ` · ${ui("yishyuye", "paid")} ${formatCurrency(paidNow)}` : ""}
                </span>
              )}
            </SummaryRow>
            <SummaryRow label={ui("Umukiriya", "Customer")} edit={() => goto("customer")}>
              {name.trim() ? `${name.trim()}${phone.trim() ? ` · ${phone.trim()}` : ""}` : <span className="text-slate-400">{ui("Umukiriya wanyuze", "Walk-in")}</span>}
            </SummaryRow>
            {ebmActive ? (
              <SummaryRow label="EBM" edit={() => goto("ebm")}>
                {ebmEverySale || wantsEbm ? (
                  <span className="text-blue-600">{ui("Yego", "Yes")}{tin && isValidTin(tin) ? ` · TIN ${tin}` : ""}</span>
                ) : (
                  <span className="text-slate-400">{ui("Oya", "No")}</span>
                )}
              </SummaryRow>
            ) : null}
          </div>
        ) : null}
      </StepCard>

      {scanOpen ? (
        <CameraScanner open={scanOpen} onClose={() => setScanOpen(false)} onScan={(code) => addByCode(code)} />
      ) : null}

      {newCode ? (
        <AddProductWizard
          key={newCode}
          open
          inventory={inventory}
          initialBarcode={newCode}
          onClose={() => setNewCode(null)}
          onSaved={(item) => {
            // Straight into the basket, then back to the sale.
            setInventory((prev) => [item, ...prev]);
            if (item.quantity > 0) {
              setLines((prev) => [...prev, { id: item.id, name: item.item_name, price: Number(item.selling_price) || 0, qty: 1, stock: item.quantity }]);
            }
            setNewCode(null);
          }}
        />
      ) : null}
    </>
  );
}

function ChoiceTile({
  active,
  onClick,
  icon,
  title,
  sub,
  tone,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  sub: string;
  tone: "emerald" | "amber" | "blue" | "slate";
}) {
  const colors = {
    emerald: { c: "#059669", bg: "#ecfdf5" },
    amber: { c: "#d97706", bg: "#fffbeb" },
    blue: { c: "#2563eb", bg: "#eff6ff" },
    slate: { c: "#475569", bg: "#f8fafc" },
  }[tone];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="sf-choice flex-col !items-start !gap-1.5"
      style={{ ["--sf-tone" as string]: colors.c, ["--sf-tone-bg" as string]: colors.bg }}
    >
      <span className="flex w-full items-center justify-between" style={{ color: colors.c }}>
        {icon}
        <span
          className={cn("grid h-5 w-5 place-items-center rounded-full border-2 transition", active ? "border-transparent text-white" : "border-slate-200")}
          style={active ? { background: colors.c } : undefined}
        >
          {active ? <Check size={12} strokeWidth={3} /> : null}
        </span>
      </span>
      <span className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">{title}</span>
      <span className="-mt-1 text-[11.5px] text-slate-500">{sub}</span>
    </button>
  );
}

function SummaryRow({ label, edit, children }: { label: string; edit: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[12.5px] dark:bg-slate-800/60">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="min-w-0 flex-1 truncate text-right font-medium">{children}</span>
      <button type="button" onClick={edit} className="shrink-0 text-[11.5px] font-semibold text-blue-600">
        {ui("Hindura", "Edit")}
      </button>
    </div>
  );
}

export default SellWizard;
