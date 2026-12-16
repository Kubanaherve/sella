/**
 * Cart and checkout. Every figure comes from the shared engine (`computeBill`)
 * through PosContext; Charge records the sale through `createSaleOrder`
 * (idempotent, works offline for every method because none of them calls a
 * payment network from here — see the Mobile Money / Card notes below).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { notify } from "@/lib/notify";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Bookmark, CreditCard, HandCoins, Loader2, Minus, Plus, ScanLine, Smartphone, Trash2, Wallet, WifiOff } from "lucide-react";
import QRCode from "qrcode";
import { usePos } from "@/contexts/PosContext";
import { Thumb } from "@/components/pos/ProductPickerSheet";
import { CustomerSelector } from "@/components/pos/CustomerSelector";
import { AmountSheet } from "@/components/pos/AmountSheet";
import { PosSheet } from "@/components/pos/PosSheet";
import { centsToText, settle, type PayMethod } from "@/lib/pos/pricing";
import { BillValidationError } from "@/services/pos/billingService";
import { posFeedback } from "@/lib/pos/feedback";
import { parseMoneyText } from "@/lib/money";
import { calendarDateKeyInKigali } from "@/lib/dates";
import { formatCurrency } from "@/lib/kinyarwanda";
import { userErrorMessage } from "@/lib/userError";
import { useAuth } from "@/contexts/AuthContext";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

const METHODS: Array<{ id: "cash" | "mobile" | "card" | "credit"; label: string; icon: typeof Wallet }> = [
  { id: "cash", label: "Cash", icon: Wallet },
  { id: "mobile", label: "Mobile Money", icon: Smartphone },
  { id: "card", label: ui("Ikarita", "Card"), icon: CreditCard },
  { id: "credit", label: ui("Ideni", "Credit"), icon: HandCoins },
];

function inDays(n: number): string {
  return calendarDateKeyInKigali(new Date(Date.now() + n * 86_400_000));
}

export default function CartScreen() {
  const navigate = useNavigate();
  const pos = usePos();
  const { canWrite } = useAuth();
  const { bill, totals, settings, isCashier } = pos;
  const [charging, setCharging] = useState(false);
  const [invalid, setInvalid] = useState<"customer" | "phone" | null>(null);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [holdOpen, setHoldOpen] = useState(false);
  const [holdLabel, setHoldLabel] = useState("");
  const [cashText, setCashText] = useState("");
  const [upfrontText, setUpfrontText] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const lock = useRef(false);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  const payment = bill?.payment ?? null;
  const method: PayMethod = payment?.method ?? "cash";
  const pill: (typeof METHODS)[number]["id"] = method === "momo" || method === "airtel" ? "mobile" : (method as "cash" | "card" | "credit");

  // Default payment: cash, paid in full.
  useEffect(() => {
    if (bill && bill.status === "active" && !bill.payment) {
      pos.setPayment({ method: "cash", amount: null, reference: null, dueDate: null });
    }
  }, [bill, pos]);

  useEffect(() => {
    setCashText(payment?.method === "cash" && payment.amount ? String(payment.amount) : "");
    setUpfrontText(payment?.method === "credit" && payment.amount ? String(payment.amount) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill?.id]);

  useEffect(() => {
    setDiscountText(bill?.discount ? String(bill.discount) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill?.id]);

  const showPayQr = (pill === "mobile" || method === "credit") && Boolean(settings.paymentQrPayload);
  useEffect(() => {
    if (!showPayQr) return setQrSvg(null);
    let alive = true;
    void QRCode.toString(settings.paymentQrPayload, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => alive && setQrSvg(s));
    return () => {
      alive = false;
    };
  }, [showPayQr, settings.paymentQrPayload]);

  const s = useMemo(() => settle(totals.total, method, payment?.amount ?? null), [totals.total, method, payment?.amount]);
  const creditNeedsCustomer = s.remaining > 0;

  const choose = (id: (typeof METHODS)[number]["id"]) => {
    posFeedback("scan");
    setInvalid(null);
    if (id === "cash") pos.setPayment({ method: "cash", amount: parseMoneyText(cashText), reference: null, dueDate: null });
    else if (id === "mobile") pos.setPayment({ method: payment?.method === "airtel" ? "airtel" : "momo", amount: null, reference: payment?.reference ?? null, dueDate: null });
    else if (id === "card") pos.setPayment({ method: "card", amount: null, reference: null, dueDate: null });
    else pos.setPayment({ method: "credit", amount: parseMoneyText(upfrontText) ?? 0, reference: null, dueDate: payment?.dueDate || inDays(7) });
  };

  const doCharge = async () => {
    if (lock.current || charging) return;
    if (!canWrite) {
      toast.error(ui("Ifatabuguzi ryarangiye — vugurura kugira ngo ugurishe", "Subscription expired: renew to record sales"));
      return;
    }
    lock.current = true;
    setCharging(true);
    try {
      const done = await pos.charge();
      posFeedback("success");
      navigate(`/pos/receipt/${done.id}`, { replace: true, state: { fresh: true } });
    } catch (e) {
      posFeedback("error");
      if (e instanceof BillValidationError) {
        if (e.field === "customer" || e.field === "phone") {
          setInvalid(e.field);
          document.getElementById("pos-customer")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        toast.error(e.message);
      } else {
        toast.error(userErrorMessage(e, ui("Igurisha ntiryabitswe. Ongera ugerageze: ntirizandikwa kabiri.", "The sale was not saved. Try again: it will not be recorded twice.")));
      }
    } finally {
      lock.current = false;
      setCharging(false);
    }
  };

  if (!bill) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center">
        <Loader2 className="animate-spin text-[#1A6FFF]" />
      </div>
    );
  }

  const editing = editKey ? bill.lines.find((l) => l.key === editKey) : null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-100 dark:bg-slate-950">
      <header className="flex items-center gap-2 bg-white px-3 pb-3 pt-[max(env(safe-area-inset-top),10px)] shadow-[0_1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <button type="button" onClick={() => navigate("/pos/bill")} aria-label={ui("Subira gusikana", "Back to scanner")} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-slate-100 dark:active:bg-white/10">
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[17px] font-semibold tracking-tight">{ui("Igaseke", "Cart")}</h1>
          <p className="text-xs text-slate-500">
            {totals.units} {ui("ibintu", totals.units === 1 ? "item" : "items")} · {totals.lineCount} {ui("imirongo", "lines")}
          </p>
        </div>
        {!online ? (
          <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
            <WifiOff size={12} /> {ui("Nta interineti", "Offline")}
          </span>
        ) : null}
        <button type="button" onClick={() => navigate("/pos/bill")} className="flex min-h-10 items-center gap-1.5 rounded-full bg-[#1A6FFF]/10 px-3 text-sm font-semibold text-[#1A6FFF]">
          <ScanLine size={16} /> {ui("Ongeraho", "Add")}
        </button>
      </header>

      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-6 pt-3">
        {/* line items */}
        <section aria-label={ui("Ibicuruzwa", "Items")} className="overflow-hidden rounded-[22px] bg-white ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
          {totals.lines.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="font-semibold">{ui("Igaseke kirimo ubusa", "The cart is empty")}</p>
              <button type="button" onClick={() => navigate("/pos/bill")} className="mt-3 min-h-11 rounded-full bg-[#1A6FFF] px-5 text-sm font-semibold text-white">
                {ui("Tangira gusikana", "Start scanning")}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/5">
              {totals.lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 px-3.5 py-3">
                  <Thumb item={{ name: l.name, imageUrl: l.imageUrl }} size={48} />
                  <div className="min-w-0 flex-1">
                    <button type="button" disabled={l.kind !== "custom"} onClick={() => setEditKey(l.key)} className="block w-full truncate text-left text-[15px] font-semibold disabled:cursor-default">
                      {l.name}
                    </button>
                    <p className="truncate text-xs text-slate-500 tabular-nums">
                      {formatCurrency(l.unitPrice)}
                      {l.kind === "custom" ? ` · ${l.note || ui("amafaranga yihariye", "custom amount")}` : ""}
                      {totals.vatShown ? ` · ${l.taxType}` : ""}
                    </p>
                    <p className="mt-0.5 text-[15px] font-semibold tabular-nums">{formatCurrency(l.gross)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={`${ui("Gabanya", "Decrease")} ${l.name}`} onClick={() => pos.setQuantity(l.key, l.quantity - 1)} className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 active:scale-95 dark:bg-white/10">
                        <Minus size={16} />
                      </button>
                      <span className="w-8 text-center font-semibold tabular-nums" aria-label={ui("Umubare", "Quantity")}>
                        {l.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`${ui("Ongera", "Increase")} ${l.name}`}
                        onClick={() => {
                          const r = pos.setQuantity(l.key, l.quantity + 1);
                          if (!r.ok && r.stock != null) toast.error(`${ui("Hasigaye", "Only")} ${r.stock} ${ui("", "in stock")}`.trim());
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 active:scale-95 dark:bg-white/10"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                    <button type="button" onClick={() => pos.removeLine(l.key)} aria-label={`${ui("Kuramo", "Remove")} ${l.name}`} className="flex min-h-8 items-center gap-1 px-1 text-xs font-medium text-rose-600">
                      <Trash2 size={13} /> {ui("Kuramo", "Remove")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <CustomerSelector
          value={bill.customer}
          onChange={(c) => {
            setInvalid(null);
            pos.setCustomer(c);
          }}
          required={creditNeedsCustomer}
          invalid={invalid}
        />

        {/* totals */}
        <section aria-label={ui("Igiteranyo", "Totals")} className="rounded-[22px] bg-white p-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">{ui("Igiteranyo gito", "Subtotal")}</dt>
              <dd className="tabular-nums">{formatCurrency(totals.subtotal)}</dd>
            </div>
            {!isCashier ? (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">{ui("Igabanyirizwa", "Discount")}</dt>
                <dd>
                  <input
                    inputMode="numeric"
                    value={discountText}
                    placeholder="0"
                    aria-label={ui("Igabanyirizwa", "Discount")}
                    onChange={(e) => {
                      setDiscountText(e.target.value);
                      pos.setDiscount(parseMoneyText(e.target.value) ?? 0);
                    }}
                    className="w-28 rounded-lg border border-slate-200 px-2 py-1.5 text-right tabular-nums dark:border-white/10 dark:bg-white/5"
                  />
                </dd>
              </div>
            ) : null}
            {totals.discount ? (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <dt>{ui("Byagabanyijwe", "Discount applied")}</dt>
                <dd className="tabular-nums">-{formatCurrency(totals.discount)}</dd>
              </div>
            ) : null}
            {totals.vatShown
              ? totals.taxes.map((t) => (
                  <div key={t.code} className="flex justify-between text-slate-500">
                    <dt>
                      {t.rate > 0 ? `VAT ${t.rate}% (${ui("iri mu giciro", "included")}) · ${t.code}` : `${t.label} · ${formatCurrency(t.taxable)}`}
                    </dt>
                    <dd className="tabular-nums">{t.rate > 0 ? centsToText(t.taxCents) : "0.00"}</dd>
                  </div>
                ))
              : null}
            <div className="flex items-baseline justify-between border-t border-dashed border-slate-200 pt-2.5 dark:border-white/10">
              <dt className="text-[15px] font-semibold">{ui("Yose hamwe", "Total")}</dt>
              <dd className="text-2xl font-bold tracking-tight tabular-nums">{formatCurrency(totals.total)}</dd>
            </div>
          </dl>
        </section>

        {/* payment */}
        <section aria-labelledby="pay-title" className="rounded-[22px] bg-white p-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
          <h2 id="pay-title" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            {ui("Uburyo bwo kwishyura", "Payment method")}
          </h2>
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label={ui("Uburyo bwo kwishyura", "Payment method")}>
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={pill === m.id}
                onClick={() => choose(m.id)}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors",
                  pill === m.id ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900" : "border-slate-200 text-slate-700 dark:border-white/10 dark:text-white/80"
                )}
              >
                <m.icon size={16} /> {m.label}
              </button>
            ))}
          </div>

          {pill === "cash" ? (
            <div className="mt-3 space-y-2">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-500">{ui("Amafaranga yatanzwe", "Cash given")}</span>
                <input
                  inputMode="numeric"
                  value={cashText}
                  placeholder={String(totals.total)}
                  aria-label={ui("Amafaranga yatanzwe", "Cash given")}
                  onChange={(e) => {
                    setCashText(e.target.value);
                    pos.setPayment({ method: "cash", amount: parseMoneyText(e.target.value), reference: null, dueDate: null });
                  }}
                  className="w-32 rounded-lg border border-slate-200 px-2 py-2 text-right text-base tabular-nums dark:border-white/10 dark:bg-white/5"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([totals.total, Math.ceil(totals.total / 1000) * 1000, Math.ceil(totals.total / 5000) * 5000, Math.ceil(totals.total / 10000) * 10000]))
                  .filter((v) => v > 0)
                  .slice(0, 4)
                  .map((v) => (
                    <button key={v} type="button" onClick={() => { setCashText(String(v)); pos.setPayment({ method: "cash", amount: v, reference: null, dueDate: null }); }} className="min-h-9 rounded-full bg-slate-100 px-3 text-xs font-semibold tabular-nums dark:bg-white/10">
                      {formatCurrency(v)}
                    </button>
                  ))}
              </div>
              {s.changeDue > 0 ? (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" role="status">
                  {ui("Garura", "Change")}: {formatCurrency(s.changeDue)}
                </p>
              ) : null}
              {(payment?.amount ?? 0) > 0 && (payment?.amount ?? 0) < totals.total ? (
                <p className="text-xs text-rose-600">{ui("Amafaranga ntahagije. Hitamo Ideni ku kwishyura igice.", "Less than the total. Choose Credit for a part payment.")}</p>
              ) : null}
            </div>
          ) : null}

          {pill === "mobile" ? (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={ui("Umuyoboro", "Network")}>
                {(["momo", "airtel"] as const).map((n) => (
                  <button key={n} type="button" aria-pressed={method === n} onClick={() => pos.setPayment({ method: n, amount: null, reference: payment?.reference ?? null, dueDate: null })} className={cn("min-h-11 rounded-xl border text-sm font-semibold", method === n ? "border-[#1A6FFF] bg-[#1A6FFF]/10 text-[#0B3FCC] dark:text-white" : "border-slate-200 dark:border-white/10")}>
                    {n === "momo" ? "MTN MoMo" : "Airtel Money"}
                  </button>
                ))}
              </div>
              {qrSvg ? (
                <figure className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
                  <span className="h-28 w-28 shrink-0 rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: qrSvg }} aria-label={ui("QR yo kwishyura", "Payment QR")} role="img" />
                  <figcaption className="text-xs text-slate-600 dark:text-white/70">
                    <span className="block text-lg font-bold tabular-nums text-slate-900 dark:text-white">{formatCurrency(totals.total)}</span>
                    {settings.paymentQrLabel || ui("Umukiriya asikana QR y'iduka.", "Customer scans your shop QR.")}
                  </figcaption>
                </figure>
              ) : null}
              <input
                value={payment?.reference ?? ""}
                onChange={(e) => pos.setPayment({ method, amount: null, reference: e.target.value, dueDate: null })}
                placeholder={ui("Nimero y'igikorwa (Transaction ID)", "Transaction ID from the SMS")}
                aria-label={ui("Nimero y'igikorwa", "Transaction ID")}
                className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-[15px] dark:border-white/10 dark:bg-white/5"
              />
              <p className="text-xs leading-relaxed text-slate-500">
                {ui(
                  "Emeza ko wakiriye SMS yemeza ubwishyu bwa MoMo mbere yo kwishyuza. Sella yandika ubwishyu; ntiyemeza amafaranga ku muyoboro.",
                  "Charge only after you see the Mobile Money confirmation SMS. Sella records this payment; it does not confirm it with the network."
                )}
              </p>
            </div>
          ) : null}

          {pill === "card" ? (
            <div className="mt-3 space-y-2">
              <input
                value={payment?.reference ?? ""}
                onChange={(e) => pos.setPayment({ method: "card", amount: null, reference: e.target.value, dueDate: null })}
                placeholder={ui("Kode y'uruhushya kuri resi ya POS", "Approval code from the card terminal slip")}
                aria-label={ui("Kode y'uruhushya", "Approval code")}
                className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-[15px] dark:border-white/10 dark:bg-white/5"
              />
              <p className="text-xs text-slate-500">{ui("Kwishyura ku mashini ya banki yawe, hanyuma wandike hano.", "Take the payment on your bank's card terminal, then record it here.")}</p>
            </div>
          ) : null}

          {pill === "credit" ? (
            <div className="mt-3 space-y-2">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-500">{ui("Yishyuye ubu (cash)", "Paid now (cash)")}</span>
                <input
                  inputMode="numeric"
                  value={upfrontText}
                  placeholder="0"
                  aria-label={ui("Yishyuye ubu", "Paid now")}
                  onChange={(e) => {
                    setUpfrontText(e.target.value);
                    pos.setPayment({ method: "credit", amount: parseMoneyText(e.target.value) ?? 0, reference: null, dueDate: payment?.dueDate || inDays(7) });
                  }}
                  className="w-32 rounded-lg border border-slate-200 px-2 py-2 text-right tabular-nums dark:border-white/10 dark:bg-white/5"
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-500">{ui("Azishyura bitarenze", "Due date")}</span>
                <input
                  type="date"
                  min={calendarDateKeyInKigali()}
                  value={payment?.dueDate ?? inDays(7)}
                  onChange={(e) => pos.setPayment({ method: "credit", amount: payment?.amount ?? 0, reference: null, dueDate: e.target.value })}
                  className="rounded-lg border border-slate-200 px-2 py-2 dark:border-white/10 dark:bg-white/5"
                />
              </label>
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" role="status">
                {ui("Ideni", "On credit")}: {formatCurrency(s.remaining)}
              </p>
              {qrSvg ? (
                <p className="text-xs text-slate-500">{ui("QR yawe yo kwishyura izacapwa kuri resi.", "Your payment QR will be printed on the receipt.")}</p>
              ) : null}
            </div>
          ) : null}
        </section>
      </main>

      {/* checkout footer */}
      <footer className="flex gap-2 bg-white px-3 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] shadow-[0_-1px_0_rgba(15,23,42,0.06)] dark:bg-slate-900">
        <button
          type="button"
          disabled={!totals.lineCount || charging}
          onClick={() => {
            setHoldLabel(bill.customer?.name ?? "");
            setHoldOpen(true);
          }}
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-slate-200 px-5 text-[15px] font-semibold disabled:opacity-40 dark:border-white/10"
        >
          <Bookmark size={18} /> {ui("Bika", "Save")}
        </button>
        <button type="button" disabled={!totals.lineCount || charging} onClick={() => void doCharge()} className="sella-btn-confirm flex-1 !min-h-[56px] text-[16px]" aria-busy={charging}>
          {charging ? <Loader2 className="animate-spin" size={20} /> : null}
          {ui("Ishyuza", "Charge")} {formatCurrency(totals.total)}
        </button>
      </footer>

      <AmountSheet
        open={Boolean(editing)}
        onClose={() => setEditKey(null)}
        initial={editing ? { name: editing.name, note: editing.note ?? "", unitPrice: editing.unitPrice, quantity: editing.quantity, taxType: editing.taxType } : null}
        defaultTax={settings.defaultTaxType}
        showTax={settings.vatRegistered}
        onConfirm={(d) => {
          if (editKey) pos.updateCustom(editKey, d);
          setEditKey(null);
        }}
      />

      <PosSheet
        open={holdOpen}
        onClose={() => setHoldOpen(false)}
        title={ui("Bika fagitire", "Save bill for later")}
        footer={
          <button
            type="button"
            className="sella-btn-confirm"
            onClick={() =>
              void pos
                .hold(holdLabel)
                .then(() => {
                  setHoldOpen(false);
                  toast.success(ui("Fagitire yabitswe. Ntiyishyuwe.", "Bill saved. Not paid yet."));
                  navigate("/pos/bill");
                })
                .catch((e) => notify.fromError(e, ui("Ntibyakunze", "That did not work")))
            }
          >
            {ui("Bika", "Save")} · {formatCurrency(totals.total)}
          </button>
        }
      >
        <p className="text-sm text-slate-500">
          {ui("Fagitire ibikwa kuri iki gikoresho, ntiyishyurwa, ntigabanya sitoki. Uzayisubukura nyuma.", "The bill is kept on this device. It is not paid and does not take stock. Resume it later from Saved bills.")}
        </p>
        <input
          data-autofocus
          value={holdLabel}
          onChange={(e) => setHoldLabel(e.target.value)}
          placeholder={ui("Izina (urugero: Umukiriya wa table 3)", "Label (e.g. customer name, table 3)")}
          aria-label={ui("Izina rya fagitire", "Bill label")}
          maxLength={40}
          className="mt-3 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-[15px] dark:border-white/10 dark:bg-white/5"
        />
      </PosSheet>
    </div>
  );
}
