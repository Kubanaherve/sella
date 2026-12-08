import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ui } from "@/lib/uiLang";
import { labels, formatCurrency } from "@/lib/kinyarwanda";
import { recordCashSale } from "@/db/api";
import { useAuth } from "@/contexts/AuthContext";
import { useCashierMode } from "@/hooks/useCashierMode";
import { calendarDateKeyInKigali } from "@/lib/dates";
import { saleQuantity, toRwf } from "@/lib/money";
import { WriteGate } from "@/components/WriteGate";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";
import { X, Save, Package } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ItemAutocomplete } from "./ItemAutocomplete";
import { useInventorySuggestions, type InventoryItem } from "@/hooks/useInventorySuggestions";

interface RecordSaleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  preSelectedItem?: InventoryItem | null;
}

export const RecordSaleModal = ({
  open,
  onOpenChange,
  onSuccess,
  preSelectedItem,
}: RecordSaleModalProps) => {
  const { canWrite } = useAuth();
  const { isCashierMode } = useCashierMode();
  const { items, fetchItems, getItemByName } = useInventorySuggestions();
  const [isSaving, setIsSaving] = useState(false);
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryItem | null>(null);

  const [form, setForm] = useState({
    item_name: "",
    quantity: "1",
    cost_price: "",
    sale_price: "",
    date_sold: new Date().toISOString().split("T")[0],
  });

  // Handle pre-selected item
  useEffect(() => {
    if (preSelectedItem && open) {
      setForm({
        item_name: preSelectedItem.item_name,
        quantity: "1",
        cost_price: preSelectedItem.cost_price.toString(),
        sale_price: preSelectedItem.selling_price.toString(),
        date_sold: new Date().toISOString().split("T")[0],
      });
      setSelectedInventoryItem(preSelectedItem);
    }
  }, [preSelectedItem, open]);

  const handleItemSelect = (itemName: string) => {
    const item = getItemByName(itemName);
    if (item) {
      setSelectedInventoryItem(item);
      setForm(prev => ({
        ...prev,
        item_name: item.item_name,
        cost_price: item.cost_price.toString(),
        sale_price: item.selling_price.toString(),
      }));
    }
  };

  const handleItemChange = (value: string) => {
    setForm(prev => ({ ...prev, item_name: value }));
    
    // Check if the typed value matches an inventory item
    const item = getItemByName(value);
    if (item) {
      setSelectedInventoryItem(item);
      setForm(prev => ({
        ...prev,
        cost_price: item.cost_price.toString(),
        sale_price: item.selling_price.toString(),
      }));
    } else {
      setSelectedInventoryItem(null);
    }
  };

  const handleSubmit = async () => {
    if (!canWrite) {
      toast.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."));
      return;
    }
    if (!form.item_name.trim()) {
      toast.error(ui("Andika izina ry'ikintu", "Enter the item name"));
      return;
    }
    if (!form.sale_price || toRwf(form.sale_price) <= 0) {
      toast.error(ui("Andika igiciro cy'igurisha", "Enter the selling price"));
      return;
    }
    let quantity = 0;
    try {
      quantity = saleQuantity(form.quantity);
    } catch {
      toast.error(ui("Andika umubare 1 nibura", "Enter a quantity of at least 1"));
      return;
    }
    if (selectedInventoryItem && quantity > selectedInventoryItem.quantity) {
      toast.error(labels.notEnoughStock);
      return;
    }
    if (form.date_sold && form.date_sold > calendarDateKeyInKigali()) {
      toast.error(ui("Ntushobora kwandika igurisha ry'ejo hazaza", "You cannot record a sale in the future"));
      return;
    }

    setIsSaving(true);
    try {
      const todayKey = calendarDateKeyInKigali();
      const soldAt =
        form.date_sold && form.date_sold < todayKey
          ? new Date(`${form.date_sold}T12:00:00+02:00`).toISOString()
          : undefined;

      await recordCashSale({
        item_name: form.item_name.trim(),
        quantity,
        cost_price: isCashierMode ? 0 : toRwf(form.cost_price || 0),
        sale_price: toRwf(form.sale_price),
        inventory_item_id: selectedInventoryItem?.id ?? null,
        payment_method: "cash",
        soldAt,
      });

      await fetchItems();
      toast.success(ui("Byashyizweho neza! ✨", "Saved! ✨"));
      onOpenChange(false);
      resetForm();
      onSuccess();
    } catch (error) {
      console.error("Save error:", error);
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
    } finally {
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setForm({
      item_name: "",
      quantity: "1",
      cost_price: "",
      sale_price: "",
      date_sold: new Date().toISOString().split("T")[0],
    });
    setSelectedInventoryItem(null);
  };

  const qtyPreview = Math.max(0, Math.floor(Number(form.quantity) || 0));
  const profit =
    (toRwf(form.sale_price || 0) - (isCashierMode ? 0 : toRwf(form.cost_price || 0))) *
    (qtyPreview || 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm mx-4 rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            <Package size={18} />
            {ui("Andika icyo wagurishije", "Record a sale")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!canWrite && <WriteGate actionLabel={ui("Kwandika igurisha", "Recording a sale")} />}
          {/* Item Name with Autocomplete */}
          <div>
            <label htmlFor="record-sale-modal-item" className="block text-xs font-medium mb-1.5">
              {labels.itemName} <span aria-hidden="true" className="text-destructive">*</span>
            </label>
            <ItemAutocomplete
              id="record-sale-modal-item"
              value={form.item_name}
              onChange={handleItemChange}
              onSelect={handleItemSelect}
              suggestions={items.map(i => ({ item_name: i.item_name }))}
              placeholder={ui("Andika cyangwa uhitemo igicuruzwa", "Type or choose a product")}
            />
            {selectedInventoryItem && (
              <p className="text-[11px] text-muted-foreground mt-1">
                📦 {ui(`${selectedInventoryItem.quantity} bisigaye`, `${selectedInventoryItem.quantity} left`)} • {ui("Igiciro", "Selling")}: {formatCurrency(selectedInventoryItem.selling_price)}
                {isCashierMode
                  ? ""
                  : ` • ${ui("Kurangura", "Cost")}: ${formatCurrency(selectedInventoryItem.cost_price)}`}
              </p>
            )}
          </div>

          <div className={isCashierMode ? "" : "grid grid-cols-2 gap-3"}>
            <div>
              <label htmlFor="record-sale-modal-quantity" className="block text-xs font-medium mb-1.5">
                {labels.quantity}
              </label>
              <Input id="record-sale-modal-quantity"
                type="number"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder="1"
                className="bg-muted/50 input-glow"
                inputMode="numeric"
                min={1}
                max={selectedInventoryItem?.quantity}
              />
            </div>
            {!isCashierMode && (
              <div>
                <label htmlFor="record-sale-modal-cost-price" className="block text-xs font-medium mb-1.5">
                  {ui("Igiciro cyo kurangura", "Cost price")}
                </label>
                <Input id="record-sale-modal-cost-price"
                  type="number"
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                  placeholder="0"
                  className="bg-muted/50 input-glow"
                  inputMode="numeric"
                  disabled={!!selectedInventoryItem}
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="record-sale-modal-sale-price" className="block text-xs font-medium mb-1.5">
              {ui("Igiciro cy'igurisha *", "Selling price *")}
            </label>
            <Input id="record-sale-modal-sale-price"
              type="number"
              value={form.sale_price}
              onChange={(e) => setForm({ ...form, sale_price: e.target.value })}
              placeholder="0"
              className="bg-muted/50 input-glow text-lg font-bold"
              inputMode="numeric"
              autoFocus={!preSelectedItem}
            />
          </div>

          {/* Profit Preview */}
          {form.sale_price && !isCashierMode && (
            <div className={`glass-card p-3 ${profit >= 0 ? 'bg-green-500/10' : 'bg-red-500/10'}`}>
              <p className="text-xs text-muted-foreground">{ui("Inyungu / Igihombo", "Profit / Loss")}</p>
              <p className={`font-bold ${profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {profit >= 0 ? '+' : ''}{formatCurrency(profit)}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="record-sale-modal-date-sold" className="block text-xs font-medium mb-1.5">
              {ui("Itariki", "Date")}
            </label>
            <Input id="record-sale-modal-date-sold"
              type="date"
              value={form.date_sold}
              onChange={(e) => setForm({ ...form, date_sold: e.target.value })}
              className="bg-muted/50 input-glow"
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              onClick={() => {
                onOpenChange(false);
                resetForm();
              }}
              variant="outline"
              className="flex-1"
              disabled={isSaving}
            >
              <X size={16} className="mr-1" />
              {labels.cancel}
            </Button>
            <Button
              onClick={handleSubmit}
              className="flex-1 btn-gold"
              disabled={isSaving}
            >
              {isSaving ? (
                <div className="w-4 h-4 border-2 border-foreground/30 border-t-foreground rounded-full animate-spin" />
              ) : (
                <>
                  <Save size={16} className="mr-1" />
                  {labels.save}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
