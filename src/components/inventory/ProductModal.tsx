import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, ChevronLeft, Loader2, Minus, Pencil, Plus, ScanLine, Search, Sparkles, Trash2, X } from "lucide-react";
import type { BarcodeFormat, InventoryItem, InventoryMovement, InventoryUpdatePatch, InventoryWriteInput } from "@/db/types";
import { ScanSheet } from "@/components/scan/ScanSheet";
import { MovementHistory, StockActions, type AdjustFn } from "@/components/inventory/StockActions";
import { canLookUp, lookUpProduct, type ProductLookup } from "@/services/productLookup";
import { isDuplicateBarcodeError } from "@/lib/barcode";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency, formatDate } from "@/lib/kinyarwanda";
import { ui } from "@/lib/uiLang";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { notify } from "@/lib/notify";
import { hapticLight } from "@/lib/haptics";
import { DEFAULT_MIN_STOCK, pastelForName } from "@/lib/uiTheme";
import { INVENTORY_UNITS } from "@/lib/inventoryUnits";
import { parsePrice, parseWholeQuantity, stockStatus, type StockStatus } from "@/lib/inventoryView";
import {
  EMPTY_DRAFT,
  buildCreateInput,
  buildUpdatePatch,
  draftFromItem,
  isDraftDirty,
  validateDraft,
  type DraftErrors,
  type ProductDraft,
} from "@/lib/productDraft";
import { cn } from "@/lib/utils";

const fmtQty = (n: number) => Math.max(0, n).toLocaleString("en-US");
const unitShort = (u?: string | null) => (u && u !== "pcs" ? u : "");

export function stockStatusLabel(s: StockStatus): string {
  if (s === "out") return ui("Byashize", "Out of stock");
  if (s === "low") return ui("Bike", "Low stock");
  return ui("Hariho", "In stock");
}

// Quiet fields: soft fill, no heavy border; focus still gets the brand ring.
const fieldClass =
  "h-11 border-transparent bg-foreground/[0.045] text-[15px] shadow-none hover:border-transparent focus-visible:bg-background md:text-[15px]";
const selectClass =
  "h-11 w-full min-w-0 rounded-xl border border-transparent bg-foreground/[0.045] px-3 text-[15px] text-foreground transition-[border-color,box-shadow] focus-visible:outline-none focus-visible:border-primary focus-visible:bg-background focus-visible:ring-4 focus-visible:ring-primary/15";
const labelClass = "mb-1 block text-[13px] font-medium text-muted-foreground";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

export interface ProductModalProps {
  /** The product to show; null opens straight into the "new product" form. */
  item: InventoryItem | null;
  categories: string[];
  /** Cashier mode: cost and profit are hidden and never sent. */
  hideCost: boolean;
  canWrite: boolean;
  canDelete: boolean;
  onClose: () => void;
  /** Resolve when saved; throw to keep the form open. */
  onCreate: (input: InventoryWriteInput) => Promise<void>;
  onUpdate: (id: string, patch: InventoryUpdatePatch) => Promise<void>;
  onDelete: (item: InventoryItem) => void;
  /** New product opened from a scan: the barcode is already filled in. */
  prefill?: { barcode: string; barcodeFormat: string | null } | null;
  /** The other product in this shop that already has this barcode, if any. */
  findBarcodeOwner?: (code: string, exceptId?: string) => InventoryItem | undefined;
  /** Open another product (e.g. the one that already owns a barcode). */
  onOpenProduct?: (id: string) => void;
  /** Receive / count / damaged / returned. Not passed = no stock actions. */
  onAdjust?: AdjustFn;
  loadHistory?: (itemId: string) => Promise<InventoryMovement[]>;
  /** Open the view with this stock action already started (after a scan). */
  initialAction?: "receive" | null;
}

const KNOWN_FORMATS = new Set(["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code", "manual"]);
const asFormat = (f: string | null | undefined): BarcodeFormat | null =>
  f && KNOWN_FORMATS.has(f) ? (f === "upc_e" ? "upc_a" : (f as BarcodeFormat)) : null;

/**
 * Centered glass modal for one product. Opens on a read-only summary of real
 * fields; "Edit item" slides to a separate, grouped form. Saving returns to
 * the summary, which re-renders from the saved item.
 */
export function ProductModal({
  item,
  categories,
  hideCost,
  canWrite,
  canDelete,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  prefill,
  findBarcodeOwner,
  onOpenProduct,
  onAdjust,
  loadHistory,
  initialAction,
}: ProductModalProps) {
  const isNew = item == null;
  const [mode, setMode] = useState<"view" | "edit">(isNew ? "edit" : "view");
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [initial, setInitial] = useState<ProductDraft>(() =>
    item ? draftFromItem(item) : prefill?.barcode ? { ...EMPTY_DRAFT, barcode: prefill.barcode } : EMPTY_DRAFT
  );
  const [barcodeFormat, setBarcodeFormat] = useState<BarcodeFormat | null>(() =>
    item ? asFormat(item.barcode_format) : asFormat(prefill?.barcodeFormat ?? null)
  );
  const [scanning, setScanning] = useState(false);
  const [lookup, setLookup] = useState<{ state: "idle" | "busy" | "found" | "none"; data?: ProductLookup; filled?: (keyof ProductDraft)[] }>({ state: "idle" });
  const [imageUrl, setImageUrl] = useState<string | null>(item?.image_url ?? null);
  const [draft, setDraft] = useState<ProductDraft>(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const dirty = mode === "edit" && isDraftDirty(initial, draft);

  const confirmDiscard = useCallback(
    async () =>
      !dirty ||
      (await confirmAction({
        tone: "warning",
        title: ui("Guta ibyo wahinduye?", "Discard your changes?"),
        description: ui("Ibyo wanditse ntibizabikwa.", "What you typed will not be saved."),
        confirmLabel: ui("Bita", "Discard"),
        cancelLabel: ui("Komeza wandike", "Keep editing"),
      })),
    [dirty]
  );

  const requestClose = useCallback(async () => {
    if (saving) return;
    if (!(await confirmDiscard())) return;
    onClose();
  }, [saving, confirmDiscard, onClose]);

  // Lock page scroll, close on Escape, give focus back to the row on close.
  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void requestClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  // Move focus into the panel whenever the view changes (no keyboard pop-up on phones).
  useLayoutEffect(() => {
    if (isNew && mode === "edit") return; // the name field autofocuses
    panelRef.current?.focus({ preventScroll: true });
  }, [mode, isNew]);

  const trapTab = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (n) => n.offsetParent !== null
    );
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const startEdit = () => {
    if (!item) return;
    const fresh = draftFromItem(item);
    setInitial(fresh);
    setDraft(fresh);
    setErrors({});
    setMoreOpen(Boolean(fresh.sku || fresh.variant || fresh.brand || fresh.supplier || fresh.minOrder));
    setDirection("forward");
    setMode("edit");
  };

  const backToView = async () => {
    if (saving) return;
    if (isNew) {
      void requestClose();
      return;
    }
    if (!(await confirmDiscard())) return;
    setErrors({});
    setDirection("back");
    setMode("view");
  };

  const setField = (field: keyof ProductDraft, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    if (field in errors) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const barcodeOwner = draft.barcode.trim() ? findBarcodeOwner?.(draft.barcode.trim(), item?.id) : undefined;

  /** Fill only empty fields from the product database; remember which, so they can be undone. */
  const runLookup = useCallback(async (code: string) => {
    if (!canLookUp(code)) return;
    setLookup({ state: "busy" });
    const data = await lookUpProduct(code);
    if (!data) {
      setLookup({ state: "none" });
      return;
    }
    const filled: (keyof ProductDraft)[] = [];
    setDraft((d) => {
      const next = { ...d };
      if (!d.name.trim()) {
        next.name = data.name;
        filled.push("name");
      }
      if (!d.brand.trim() && data.brand) {
        next.brand = data.brand;
        filled.push("brand");
      }
      if (!d.variant.trim() && data.size) {
        next.variant = data.size;
        filled.push("variant");
      }
      return next;
    });
    setImageUrl((cur) => cur ?? data.imageUrl);
    setLookup({ state: "found", data, filled });
  }, []);

  // A new product from a scan: look the barcode up once, without blocking anything.
  const lookedUp = useRef(false);
  useEffect(() => {
    if (!isNew || lookedUp.current || !prefill?.barcode) return;
    lookedUp.current = true;
    void runLookup(prefill.barcode);
  }, [isNew, prefill?.barcode, runLookup]);

  const undoLookup = () => {
    const filled = lookup.filled ?? [];
    setDraft((d) => {
      const next = { ...d };
      for (const f of filled) next[f] = "";
      return next;
    });
    if (lookup.data?.imageUrl && imageUrl === lookup.data.imageUrl) setImageUrl(null);
    setLookup({ state: "idle" });
  };

  const stepQuantity = (delta: number) => {
    const current = parseWholeQuantity(draft.quantity) ?? 0;
    setField("quantity", String(Math.max(0, current + delta)));
  };

  const save = async () => {
    if (saving) return;
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."), {
        persistent: true,
      });
      return;
    }
    const costHidden = hideCost && !isNew;
    if (barcodeOwner) {
      document.getElementById("pm-barcode")?.focus();
      notify.error(ui("Iyi barikode isanzwe ifite igicuruzwa", "This barcode is already used"), {
        description: ui(`Ni iya "${barcodeOwner.item_name}". Fungura icyo gicuruzwa cyangwa uhindure barikode.`, `It belongs to "${barcodeOwner.item_name}". Open that product or change the barcode.`),
      });
      return;
    }
    const { errors: errs, values } = validateDraft(draft, !costHidden);
    if (!values) {
      setErrors(errs);
      notify.error(
        errs.quantity
          ? ui("Umubare ugomba kuba umubare wuzuye (0, 1, 2…)", "Quantity must be a whole number (0, 1, 2…)")
          : ui("Uzuza neza ahagaragara umutuku", "Fix the fields marked in red")
      );
      return;
    }

    if (isNew) {
      setSaving(true);
      try {
        await onCreate({
          ...buildCreateInput(draft, values),
          barcode_format: draft.barcode.trim() ? barcodeFormat ?? "manual" : null,
          image_url: imageUrl,
        });
        void hapticLight();
        notify.success(ui("Igicuruzwa cyongewe mu bubiko", "Product added to your stock"), {
          description: ui(`${draft.name.trim()} kiraboneka ubu ku isanduku.`, `${draft.name.trim()} is ready to sell at the till.`),
        });
        onClose();
      } catch (err) {
        if (isDuplicateBarcodeError(err)) {
          document.getElementById("pm-barcode")?.focus();
        }
        notify.fromError(err, ui("Igicuruzwa nticyabitswe", "Could not save the product"));
      } finally {
        setSaving(false);
      }
      return;
    }

    const patch = buildUpdatePatch(initial, draft, values, { hideCost: costHidden });
    if (patch.barcode !== undefined) patch.barcode_format = patch.barcode ? barcodeFormat ?? "manual" : null;
    if (Object.keys(patch).length === 0) {
      setDirection("back");
      setMode("view");
      return;
    }
    // Stock moved (a sale, an import) while the form was open: don't overwrite it blindly.
    const loadedQty = parseWholeQuantity(initial.quantity);
    if (patch.quantity !== undefined && item.quantity !== loadedQty) {
      // Re-base "Was X → +n" on the live count; a second Save then sets the typed number on purpose.
      setInitial((d) => ({ ...d, quantity: String(item.quantity) }));
      setErrors((e) => ({ ...e, quantity: undefined }));
      document.getElementById("pm-qty")?.focus();
      notify.error(
        ui(
          `Umubare wahindutse ubwo wandikaga: ubu ni ${fmtQty(item.quantity)}. Reba umubare hanyuma ubike.`,
          `Stock changed while you were editing: it is now ${fmtQty(item.quantity)}. Check the quantity, then save.`
        )
      );
      return;
    }

    setSaving(true);
    try {
      await onUpdate(item.id, patch);
      void hapticLight();
      notify.success(ui("Byahinduwe neza", "Changes saved"));
      setDirection("back");
      setMode("view");
    } catch (err) {
      notify.fromError(err, ui("Impinduka ntizabitswe", "Could not save the changes"));
    } finally {
      setSaving(false);
    }
  };

  const titleId = "product-modal-title";

  return (
    <div
      className="sella-center-overlay sella-overlay fixed"
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // Only a tap that starts and ends on the backdrop closes (not a text selection that drifts out).
        if (e.target === e.currentTarget && downOnBackdrop.current) void requestClose();
        downOnBackdrop.current = false;
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trapTab}
        className="sella-center-modal sella-glass-strong outline-none"
      >
        {mode === "view" && item ? (
          <ProductInfo
            key="view"
            item={item}
            titleId={titleId}
            back={direction === "back"}
            canWrite={canWrite}
            canDelete={canDelete}
            onClose={() => void requestClose()}
            onEdit={startEdit}
            onDelete={() => onDelete(item)}
            hideCost={hideCost}
            onAdjust={onAdjust}
            loadHistory={loadHistory}
            initialAction={initialAction ?? null}
          />
        ) : (
          <div key="edit" className={cn("sella-view-swap flex min-h-0 flex-1 flex-col", isNew && "!animate-none")}>
            <header className="flex items-center gap-1 border-b border-[var(--g-hairline)] px-2 py-1.5">
              {isNew ? (
                <span className="w-2" aria-hidden="true" />
              ) : (
                <button
                  type="button"
                  onClick={() => void backToView()}
                  className="sella-close-btn"
                  aria-label={ui("Subira ku makuru", "Back to details")}
                >
                  <ChevronLeft size={20} strokeWidth={2} />
                </button>
              )}
              <div className="min-w-0 flex-1 px-1">
                <h2 id={titleId} className="truncate text-[15px] font-semibold leading-5 text-foreground">
                  {isNew ? ui("Igicuruzwa gishya", "New product") : ui("Hindura igicuruzwa", "Edit item")}
                </h2>
                <p className="truncate text-xs text-muted-foreground">
                  {isNew ? ui("Izina, umubare n'igiciro birakenewe", "Name, quantity and price are required") : item?.item_name}
                </p>
              </div>
              <button type="button" onClick={() => void requestClose()} className="sella-close-btn" aria-label={ui("Funga", "Close")}>
                <span>
                  <X size={15} strokeWidth={2.2} />
                </span>
              </button>
            </header>

            <form
              id="product-edit-form"
              className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5 pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              noValidate
            >
              <fieldset className="space-y-3">
                <legend className="sella-inv-group">{ui("Ibyibanze", "Basics")}</legend>
                <div>
                  <label htmlFor="pm-name" className={labelClass}>
                    {ui("Izina", "Name")} <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="pm-name"
                    className={fieldClass}
                    placeholder={ui("Andika izina (urugero: Umuceri 10 kg)", "Enter product name (e.g. Rice 10 kg)")}
                    value={draft.name}
                    onChange={(e) => setField("name", e.target.value)}
                    aria-invalid={errors.name || undefined}
                    aria-describedby={errors.name ? "pm-name-err" : undefined}
                    autoFocus={isNew}
                    autoCapitalize="sentences"
                    enterKeyHint="next"
                    maxLength={120}
                  />
                  {errors.name && (
                    <p id="pm-name-err" className="mt-1 text-xs text-destructive">
                      {ui("Andika izina", "Enter a name")}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="pm-barcode" className={labelClass}>
                    {ui("Barikode", "Barcode")} <span className="font-normal text-muted-foreground/80">· {ui("si ngombwa", "optional")}</span>
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="pm-barcode"
                      className={cn(fieldClass, "font-mono", barcodeOwner && "border-destructive")}
                      placeholder={ui("Sikana cyangwa andika", "Scan or type")}
                      value={draft.barcode}
                      onChange={(e) => {
                        setField("barcode", e.target.value);
                        setBarcodeFormat("manual");
                        if (lookup.state !== "found") setLookup({ state: "idle" });
                      }}
                      aria-invalid={barcodeOwner ? true : undefined}
                      aria-describedby="pm-barcode-help"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={64}
                    />
                    <button
                      type="button"
                      onClick={() => setScanning(true)}
                      className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary/10 px-3 text-[13px] font-semibold text-primary active:opacity-80"
                    >
                      <ScanLine size={17} aria-hidden="true" />
                      {ui("Sikana", "Scan")}
                    </button>
                  </div>
                  <div id="pm-barcode-help" aria-live="polite">
                    {barcodeOwner ? (
                      <p className="mt-1 text-xs text-destructive">
                        {ui(`Isanzwe ari iya "${barcodeOwner.item_name}".`, `Already used by "${barcodeOwner.item_name}".`)}{" "}
                        {onOpenProduct ? (
                          <button type="button" className="font-semibold underline" onClick={() => onOpenProduct(barcodeOwner.id)}>
                            {ui("Fungura icyo gicuruzwa", "Open that product")}
                          </button>
                        ) : null}
                      </p>
                    ) : lookup.state === "busy" ? (
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                        {ui("Turashakisha amakuru y'iyi barikode…", "Looking up this barcode…")}
                      </p>
                    ) : lookup.state === "found" && lookup.data ? (
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                        <Sparkles size={12} aria-hidden="true" />
                        {ui("Amakuru avuye kuri Open Food Facts. Reba ko ari ukuri.", "Details filled from Open Food Facts. Check they are right.")}
                        {lookup.filled?.length ? (
                          <button type="button" className="font-semibold underline" onClick={undoLookup}>
                            {ui("Bisibe", "Clear them")}
                          </button>
                        ) : null}
                      </p>
                    ) : lookup.state === "none" ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ui("Iyi barikode ntiyabonetse kuri interineti. Andika amakuru, barikode irabikwa.", "No details found online for this barcode. Type them in; the barcode is kept.")}
                      </p>
                    ) : canLookUp(draft.barcode.trim()) && !draft.name.trim() ? (
                      <button type="button" onClick={() => void runLookup(draft.barcode.trim())} className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary">
                        <Search size={12} aria-hidden="true" />
                        {ui("Shakisha izina kuri interineti", "Look up the name online")}
                      </button>
                    ) : null}
                  </div>
                </div>
                <div>
                  <label htmlFor="pm-desc" className={labelClass}>
                    {ui("Ibisobanuro", "Description")}
                  </label>
                  <Textarea
                    id="pm-desc"
                    rows={2}
                    className={cn(fieldClass, "h-auto min-h-[4.25rem] resize-none py-2.5 leading-snug")}
                    placeholder={ui("Bitari ngombwa", "Optional")}
                    value={draft.description}
                    onChange={(e) => setField("description", e.target.value)}
                    maxLength={500}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pm-category" className={labelClass}>
                      {ui("Icyiciro", "Category")}
                    </label>
                    <Input
                      id="pm-category"
                      list="pm-category-options"
                      className={fieldClass}
                      placeholder={ui("Ibiribwa…", "Grocery…")}
                      value={draft.category}
                      onChange={(e) => setField("category", e.target.value)}
                      enterKeyHint="next"
                      maxLength={60}
                    />
                    <datalist id="pm-category-options">
                      {categories.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label htmlFor="pm-unit" className={labelClass}>
                      {ui("Igipimo", "Unit")}
                    </label>
                    <select id="pm-unit" className={selectClass} value={draft.unit} onChange={(e) => setField("unit", e.target.value)}>
                      {INVENTORY_UNITS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {ui(u.labelRw, u.labelEn)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pm-tax" className={labelClass}>
                      {ui("Umusoro (RRA)", "RRA tax type")}
                    </label>
                    <select id="pm-tax" className={selectClass} value={draft.taxType} onChange={(e) => setField("taxType", e.target.value)}>
                      <option value="B">{ui("B · TVA 18%", "B · VAT 18%")}</option>
                      <option value="A">{ui("A · Gisonewe (EX)", "A · Exempt (EX)")}</option>
                      <option value="C">C</option>
                      <option value="D">D</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pm-ptype" className={labelClass}>
                      {ui("Ubwoko (RRA)", "RRA product type")}
                    </label>
                    <select id="pm-ptype" className={selectClass} value={draft.productType} onChange={(e) => setField("productType", e.target.value)}>
                      <option value="2">{ui("Igicuruzwa cyarangiye", "Finished product")}</option>
                      <option value="1">{ui("Ibikoresho fatizo", "Raw material")}</option>
                      <option value="3">{ui("Serivisi (nta sitoki)", "Service (no stock)")}</option>
                    </select>
                  </div>
                </div>
              </fieldset>

              <PricingFields
                draft={draft}
                errors={errors}
                hideCost={hideCost && !isNew}
                setField={setField}
              />

              <fieldset className="space-y-3">
                <legend className="sella-inv-group">{ui("Ububiko", "Stock")}</legend>
                <div>
                  <label htmlFor="pm-qty" className={labelClass}>
                    {isNew ? ui("Umubare uhari", "Quantity") : ui("Umubare uhari ubu", "Quantity in stock")}{" "}
                    <span className="text-destructive">*</span>
                  </label>
                  <div className="flex items-stretch gap-2">
                    <button type="button" onClick={() => stepQuantity(-1)} className="sella-inv-step" aria-label={ui("Gabanya umwe", "Decrease by one")}>
                      <Minus size={17} />
                    </button>
                    <Input
                      id="pm-qty"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className={cn(fieldClass, "text-center text-base font-semibold tabular-nums")}
                      value={draft.quantity}
                      placeholder={ui("Andika umubare", "Enter quantity")}
                      onChange={(e) => setField("quantity", e.target.value)}
                      aria-invalid={errors.quantity || undefined}
                      aria-describedby="pm-qty-help"
                      enterKeyHint="next"
                    />
                    <button type="button" onClick={() => stepQuantity(1)} className="sella-inv-step" aria-label={ui("Ongeraho umwe", "Increase by one")}>
                      <Plus size={17} />
                    </button>
                  </div>
                  <QuantityHelp initial={isNew ? null : initial.quantity} value={draft.quantity} invalid={Boolean(errors.quantity)} />
                </div>
                <div>
                  <label htmlFor="pm-min" className={labelClass}>
                    {ui("Menyesha iyo bisigaye", "Low-stock alert at")}
                  </label>
                  <Input
                    id="pm-min"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={fieldClass}
                    placeholder={String(DEFAULT_MIN_STOCK)}
                    value={draft.minQuantity}
                    onChange={(e) => setField("minQuantity", e.target.value)}
                    aria-invalid={errors.minQuantity || undefined}
                    aria-describedby="pm-min-help"
                    enterKeyHint="next"
                  />
                  <p id="pm-min-help" className={cn("mt-1 text-xs", errors.minQuantity ? "text-destructive" : "text-muted-foreground")}>
                    {errors.minQuantity
                      ? ui("Andika umubare wuzuye", "Enter a whole number")
                      : ui(`Iyo ntacyo wanditse ni ${DEFAULT_MIN_STOCK}`, `Leave empty for ${DEFAULT_MIN_STOCK}`)}
                  </p>
                </div>
              </fieldset>

              <details
                className="group"
                open={moreOpen}
                onToggle={(e) => setMoreOpen((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl text-[13px] font-semibold uppercase tracking-[0.04em] text-muted-foreground/85 [&::-webkit-details-marker]:hidden">
                  {ui("Ibindi (si ngombwa)", "More details (optional)")}
                  <ChevronDown size={16} className="transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <div className="mt-1 grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label htmlFor="pm-itemclass" className={labelClass}>
                      {ui("Kode y'icyiciro cya RRA", "RRA item class code")}
                    </label>
                    <Input
                      id="pm-itemclass"
                      className={cn(fieldClass, "font-mono", errors.itemClass && "border-destructive")}
                      placeholder={ui("Imibare 10, urugero 5059690800", "10 digits, e.g. 5059690800")}
                      value={draft.itemClass}
                      onChange={(e) => setField("itemClass", e.target.value.replace(/\D/g, "").slice(0, 10))}
                      inputMode="numeric"
                      aria-invalid={errors.itemClass ? true : undefined}
                    />
                    {item?.rra_item_code ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ui("Kode ya RRA", "RRA item code")}: <span className="font-mono">{item.rra_item_code}</span>
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <label htmlFor="pm-sku" className={labelClass}>
                      SKU
                    </label>
                    <Input
                      id="pm-sku"
                      className={fieldClass}
                      placeholder="CEM-50"
                      value={draft.sku}
                      onChange={(e) => setField("sku", e.target.value)}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      maxLength={64}
                    />
                  </div>
                  <div>
                    <label htmlFor="pm-variant" className={labelClass}>
                      {ui("Ingano / ibara", "Size / colour")}
                    </label>
                    <Input
                      id="pm-variant"
                      className={fieldClass}
                      placeholder={ui("10 kg, XL", "50 kg, XL")}
                      value={draft.variant}
                      onChange={(e) => setField("variant", e.target.value)}
                      maxLength={60}
                    />
                  </div>
                  <div>
                    <label htmlFor="pm-brand" className={labelClass}>
                      {ui("Ikirango", "Brand")}
                    </label>
                    <Input id="pm-brand" className={fieldClass} value={draft.brand} onChange={(e) => setField("brand", e.target.value)} maxLength={60} />
                  </div>
                  <div>
                    <label htmlFor="pm-supplier" className={labelClass}>
                      {ui("Uwo urangurira", "Supplier")}
                    </label>
                    <Input
                      id="pm-supplier"
                      className={fieldClass}
                      value={draft.supplier}
                      onChange={(e) => setField("supplier", e.target.value)}
                      maxLength={80}
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="pm-minorder" className={labelClass}>
                      {ui("Umubare muto wo kuranguza", "Minimum wholesale order")}
                    </label>
                    <Input
                      id="pm-minorder"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className={fieldClass}
                      value={draft.minOrder}
                      onChange={(e) => setField("minOrder", e.target.value)}
                      aria-invalid={errors.minOrder || undefined}
                    />
                    {errors.minOrder && (
                      <p className="mt-1 text-xs text-destructive">{ui("Andika umubare uri hejuru ya 0", "Enter a number above 0")}</p>
                    )}
                  </div>
                </div>
              </details>
            </form>

            <footer className="flex gap-2 border-t border-[var(--g-hairline)] px-5 pb-[max(0.875rem,var(--sella-safe-bottom,0px))] pt-3">
              <button
                type="button"
                onClick={() => void backToView()}
                disabled={saving}
                className="h-11 flex-1 rounded-xl bg-foreground/[0.06] text-[15px] font-medium text-foreground active:opacity-80 disabled:opacity-50"
              >
                {ui("Bireke", "Cancel")}
              </button>
              <button
                type="submit"
                form="product-edit-form"
                disabled={saving || !canWrite}
                className="h-11 flex-[1.4] rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground active:opacity-80 disabled:opacity-50"
              >
                {saving ? ui("Birabikwa…", "Saving…") : isNew ? ui("Ongeraho", "Add product") : ui("Bika impinduka", "Save changes")}
              </button>
            </footer>
            {scanning ? (
              <ScanSheet
                title={ui("Sikana barikode y'igicuruzwa", "Scan the product barcode")}
                onClose={() => setScanning(false)}
                onScan={({ code, format }) => {
                  setField("barcode", code);
                  setBarcodeFormat(asFormat(format) ?? null);
                  setScanning(false);
                  if (!draft.name.trim()) void runLookup(code);
                  return { tone: "hit", label: code };
                }}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** Read-only summary: only fields that hold real values. */
function ProductInfo({
  item,
  titleId,
  back,
  canWrite,
  canDelete,
  onClose,
  onEdit,
  onDelete,
  hideCost,
  onAdjust,
  loadHistory,
  initialAction,
}: {
  item: InventoryItem;
  titleId: string;
  back: boolean;
  canWrite: boolean;
  canDelete: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  hideCost: boolean;
  onAdjust?: AdjustFn;
  loadHistory?: (itemId: string) => Promise<InventoryMovement[]>;
  initialAction: "receive" | null;
}) {
  const [imgOk, setImgOk] = useState(true);
  const s = stockStatus(item);
  const unit = unitShort(item.unit);
  const pastel = pastelForName(item.item_name);
  const category = item.category?.trim();
  const description = item.description?.trim();
  const barcode = item.barcode?.trim();
  const added = item.created_at ? formatDate(item.created_at) : "";

  return (
    <div className={cn("sella-view-swap flex min-h-0 flex-1 flex-col", back && "is-back")}>
      <header className="flex items-start gap-3 px-5 pb-3 pt-4">
        {item.image_url && imgOk ? (
          <img
            src={item.image_url}
            alt=""
            loading="lazy"
            onError={() => setImgOk(false)}
            className="mt-0.5 h-12 w-12 shrink-0 rounded-xl bg-white object-contain ring-1 ring-[var(--g-hairline)]"
          />
        ) : (
          <span
            className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold"
            style={{ background: pastel.bg, color: pastel.fg }}
            aria-hidden="true"
          >
            {item.item_name.trim().slice(0, 1).toUpperCase() || "?"}
          </span>
        )}
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id={titleId} title={item.item_name} className="line-clamp-4 break-words text-[17px] font-semibold leading-snug text-foreground">
            {item.item_name}
          </h2>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
            <span className={cn("sella-inv-badge", `is-${s}`)}>{stockStatusLabel(s)}</span>
            {category && <span className="truncate">{category}</span>}
          </p>
        </div>
        <button type="button" onClick={onClose} className="sella-close-btn -mr-3 -mt-1.5" aria-label={ui("Funga", "Close")}>
          <span>
            <X size={15} strokeWidth={2.2} />
          </span>
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-5">
        <div className="grid grid-cols-2 gap-2">
          <div className="sella-detail-figure">
            <span>{ui("Bisigaye", "Remaining")}</span>
            <strong className={cn(s === "out" && "is-out", s === "low" && "is-low")}>
              {fmtQty(item.quantity)}
              {unit && <small>{unit}</small>}
            </strong>
          </div>
          <div className="sella-detail-figure">
            <span>{ui("Igiciro cyo kugurisha", "Selling price")}</span>
            <strong title={formatCurrency(item.selling_price)}>
              {Math.round(item.selling_price).toLocaleString("en-US")}
              <small>FRW</small>
            </strong>
          </div>
        </div>

        {onAdjust ? (
          <StockActions item={item} canWrite={canWrite} hideCost={hideCost} onAdjust={onAdjust} initialAction={initialAction} />
        ) : null}

        {description && (
          <div className="sella-detail">
            <p className="text-[11px] leading-4 text-muted-foreground">{ui("Ibisobanuro", "Description")}</p>
            <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-snug text-foreground">{description}</p>
          </div>
        )}

        {(barcode || added) && (
          <dl className="sella-detail-grid">
            {barcode && (
              <div className={cn("sella-detail", !added && "span-2")}>
                <dt>{ui("Barikode", "Barcode")}</dt>
                <dd className="font-mono text-[13px]" title={barcode}>
                  {barcode}
                </dd>
              </div>
            )}
            {added && (
              <div className={cn("sella-detail", !barcode && "span-2")}>
                <dt>{ui("Cyongewemo", "Date added")}</dt>
                <dd>{added}</dd>
              </div>
            )}
          </dl>
        )}

        {(item.supplier?.trim() || item.brand?.trim()) && (
          <dl className="sella-detail-grid">
            {item.brand?.trim() ? (
              <div className={cn("sella-detail", !item.supplier?.trim() && "span-2")}>
                <dt>{ui("Ikirango", "Brand")}</dt>
                <dd>{item.brand.trim()}</dd>
              </div>
            ) : null}
            {item.supplier?.trim() ? (
              <div className={cn("sella-detail", !item.brand?.trim() && "span-2")}>
                <dt>{ui("Uwo urangurira", "Supplier")}</dt>
                <dd>{item.supplier.trim()}</dd>
              </div>
            ) : null}
          </dl>
        )}

        {loadHistory ? <MovementHistory itemId={item.id} load={loadHistory} refreshKey={item.quantity} /> : null}
      </div>

      <footer className="flex gap-2 border-t border-[var(--g-hairline)] px-5 pb-[max(0.875rem,var(--sella-safe-bottom,0px))] pt-3">
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-red-600 hover:bg-red-500/10 dark:text-red-400"
            aria-label={ui(`Siba ${item.item_name}`, `Delete ${item.item_name}`)}
            title={ui("Siba", "Delete")}
          >
            <Trash2 size={18} strokeWidth={1.8} />
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          disabled={!canWrite}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground active:opacity-80 disabled:opacity-50"
        >
          <Pencil size={16} strokeWidth={2} aria-hidden="true" />
          {ui("Hindura", "Edit item")}
        </button>
      </footer>
    </div>
  );
}

function PricingFields({
  draft,
  errors,
  hideCost,
  setField,
}: {
  draft: ProductDraft;
  errors: DraftErrors;
  hideCost: boolean;
  setField: (field: keyof ProductDraft, value: string) => void;
}) {
  const sell = parsePrice(draft.sellingPrice);
  const cost = parsePrice(draft.costPrice);
  const showMargin = !hideCost && sell != null && cost != null;
  const unitMargin = showMargin ? sell! - cost! : 0;
  const pct = showMargin && sell! > 0 ? (unitMargin / sell!) * 100 : 0;
  return (
    <fieldset className="space-y-3">
      <legend className="sella-inv-group">{ui("Ibiciro", "Pricing")}</legend>
      <div className={cn("grid gap-3", hideCost ? "grid-cols-1" : "grid-cols-2")}>
        <div>
          <label htmlFor="pm-sell" className={labelClass}>
            {ui("Kugurisha (FRW)", "Selling (FRW)")} <span className="text-destructive">*</span>
          </label>
          <Input
            id="pm-sell"
            inputMode="decimal"
            className={cn(fieldClass, "tabular-nums")}
            placeholder={ui("Andika igiciro", "Enter selling price")}
            value={draft.sellingPrice}
            onChange={(e) => setField("sellingPrice", e.target.value)}
            aria-invalid={errors.sellingPrice || undefined}
            aria-describedby={errors.sellingPrice ? "pm-price-error" : undefined}
            enterKeyHint="next"
          />
        </div>
        {!hideCost && (
          <div>
            <label htmlFor="pm-cost" className={labelClass}>
              {ui("Kurangura (FRW)", "Cost (FRW)")} <span className="text-destructive">*</span>
            </label>
            <Input
              id="pm-cost"
              inputMode="decimal"
              className={cn(fieldClass, "tabular-nums")}
              placeholder={ui("Andika igiciro", "Enter cost price")}
              value={draft.costPrice}
              onChange={(e) => setField("costPrice", e.target.value)}
              aria-invalid={errors.costPrice || undefined}
              aria-describedby={errors.costPrice ? "pm-price-error" : undefined}
              enterKeyHint="next"
            />
          </div>
        )}
      </div>
      {(errors.sellingPrice || errors.costPrice) && (
        <p id="pm-price-error" role="alert" className="text-xs text-destructive">{ui("Andika igiciro (0 cyangwa hejuru)", "Enter a price (0 or more)")}</p>
      )}
      {showMargin && (
        <div role={unitMargin < 0 ? "alert" : undefined} className="rounded-xl bg-foreground/[0.035] px-3 py-2">
          <p className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-muted-foreground">
              {unitMargin < 0 ? ui("Igihombo kuri kimwe", "Loss per item") : ui("Inyungu kuri kimwe", "Profit per item")}
            </span>
            <span
              className={cn(
                "font-semibold tabular-nums",
                unitMargin < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
              )}
            >
              {formatCurrency(unitMargin)}
              {sell! > 0 && <span className="ml-1 font-normal text-muted-foreground">· {pct.toFixed(0)}%</span>}
            </span>
          </p>
          {unitMargin < 0 && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {ui("Igiciro cyo kugurisha kiri munsi y'icyo kurangura.", "Selling price is below cost.")}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}

function QuantityHelp({ initial, value, invalid }: { initial: string | null; value: string; invalid: boolean }) {
  const was = initial == null ? null : parseWholeQuantity(initial);
  const now = parseWholeQuantity(value);
  let text = ui("Imibare yuzuye gusa", "Whole numbers only");
  if (invalid) text = ui("Andika umubare wuzuye (0, 1, 2…)", "Enter a whole number (0, 1, 2…)");
  else if (was != null && now != null && now !== was) {
    const diff = now - was;
    text = ui(`Byari ${fmtQty(was)} → ${diff > 0 ? "+" : ""}${diff}`, `Was ${fmtQty(was)} → ${diff > 0 ? "+" : ""}${diff}`);
  }
  return (
    <p id="pm-qty-help" className={cn("mt-1 text-xs tabular-nums", invalid ? "text-destructive" : "text-muted-foreground")}>
      {text}
    </p>
  );
}
