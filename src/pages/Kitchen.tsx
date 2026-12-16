import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { ChefHat, Plus, RefreshCw, Trash2, UtensilsCrossed, X } from "lucide-react";
import { Link } from "react-router-dom";
import { listInventory } from "@/db/api";
import type { InventoryItem } from "@/db/types";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { useRecipes } from "@/hooks/useRecipes";
import { useCashierMode } from "@/hooks/useCashierMode";
import { useAuth } from "@/contexts/AuthContext";
import { formatUnitLabel, normalizeUnit } from "@/lib/inventoryUnits";
import {
  KITCHEN_UNIT_VALUES,
  dishCapacity,
  isKitchenUnit,
  readCarry,
  sanitizePerPortion,
  type KitchenStock,
  type Recipe,
  type RecipeIngredient,
} from "@/lib/kitchen";
import { syncDishCapacity } from "@/lib/kitchenRuntime";
import { notify } from "@/lib/notify";
import { getAppLanguage } from "@/lib/appLanguage";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

type DraftIngredient = { itemId: string; perPortion: string };

const fieldClass =
  "h-11 w-full rounded-xl border border-slate-200/80 bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30 dark:border-white/10";

function unitLabel(item: InventoryItem | undefined): string {
  if (!item) return "";
  return formatUnitLabel(item.unit, getAppLanguage() === "en" ? "en" : "rw");
}

export default function KitchenPage() {
  useAppLanguage();
  const { canWrite } = useAuth();
  const { isCashierMode } = useCashierMode();
  const [recipes, saveRecipes] = useRecipes();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [dishId, setDishId] = useState("");
  const [draft, setDraft] = useState<DraftIngredient[]>([{ itemId: "", perPortion: "" }]);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listInventory());
    } catch (error) {
      console.error(error);
      notify.fromError(error, ui("Ntibyashobotse gufata ububiko", "Could not load stock"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onUpdate = () => void load();
    window.addEventListener("inventoryUpdated", onUpdate);
    return () => window.removeEventListener("inventoryUpdated", onUpdate);
  }, [load]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const stock = useMemo<KitchenStock>(() => Object.fromEntries(items.map((i) => [i.id, i.quantity])), [items]);
  const carry = readCarry();

  const usedDishes = useMemo(() => new Set(recipes.map((r) => r.dishItemId)), [recipes]);
  const dishChoices = items.filter((i) => !usedDishes.has(i.id));
  const ingredientChoices = items.filter((i) => i.id !== dishId && isKitchenUnit(normalizeUnit(i.unit)));

  const resetForm = () => {
    setDishId("");
    setDraft([{ itemId: "", perPortion: "" }]);
    setFormOpen(false);
  };

  const submit = async () => {
    if (!canWrite) {
      notify.error(ui("Subscription yarangiye — jya kuri Billing wishyure.", "Subscription expired — open Billing to renew."));
      return;
    }
    const dish = byId.get(dishId);
    if (!dish) {
      notify.error(ui("Hitamo ikiryo kigurishwa", "Choose the dish you sell"));
      return;
    }
    const ingredients: RecipeIngredient[] = [];
    for (const row of draft) {
      if (!row.itemId && !row.perPortion) continue;
      const perPortion = sanitizePerPortion(row.perPortion);
      if (!row.itemId || perPortion <= 0) {
        notify.error(ui("Buri kintu gikenewe gifite umubare urenze 0", "Every ingredient needs an amount above 0"));
        return;
      }
      ingredients.push({ itemId: row.itemId, perPortion });
    }
    if (ingredients.length === 0) {
      notify.error(ui("Ongeraho nibura ikintu kimwe gikenewe", "Add at least one ingredient"));
      return;
    }
    const recipe: Recipe = {
      id: `rcp-${dish.id}`,
      dishItemId: dish.id,
      dishName: dish.item_name,
      ingredients,
    };
    const saved = await saveRecipes([...recipes, recipe]);
    resetForm();
    if (saved.length > 0) {
      try {
        await syncDishCapacity();
        await load();
      } catch (error) {
        console.error(error);
      }
    }
    notify.success(ui("Ibisobanuro by'ibiryo byabitswe", "Recipe saved"));
  };

  const remove = async (recipe: Recipe) => {
    if (!canWrite) return;
    const ok = await confirmAction({
      tone: "danger",
      title: ui(`Gusiba ibisobanuro bya ${recipe.dishName}?`, `Delete the recipe for ${recipe.dishName}?`),
      description: ui("Ibikoresho byo mu bubiko ntibizahinduka.", "Your kitchen stock is not changed."),
      confirmLabel: ui("Siba", "Delete"),
    });
    if (!ok) return;
    await saveRecipes(recipes.filter((r) => r.id !== recipe.id));
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const changed = await syncDishCapacity();
      await load();
      notify.success(
        changed > 0
          ? ui(`Stock y'ibiryo ${changed} yahinduwe`, `${changed} dish stock level(s) updated`)
          : ui("Sitoki y'ibiryo irahuye", "Dish stock is already up to date")
      );
    } catch (error) {
      console.error(error);
      notify.fromError(error, ui("Ntibyashobotse guhuza sitoki", "Could not sync stock"));
    } finally {
      setSyncing(false);
    }
  };

  if (isCashierMode) {
    return (
      <div className="sella-page">
        <PageHeader title={ui("Igikoni", "Kitchen")} />
        <main className="sella-page-body">
          <EmptyState
            icon={ChefHat}
            title={ui("Igikoni ni icy'umuyobozi", "The kitchen is for the owner")}
            description={ui("Sohoka muri Cashier Mode kugira ngo ucunge ibisobanuro.", "Leave Cashier Mode to manage recipes.")}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Igikoni n'ibisobanuro", "Kitchen & recipes")}
        subtitle={ui("Sitoki ikurwaho yonyine iyo igiryo kigurishijwe", "Stock comes off by itself when a dish sells")}
        right={
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="sella-btn-glass-solid h-11 min-w-11 rounded-xl px-3 text-sm"
            aria-label={ui("Ongeraho igiryo", "Add dish")}
          >
            <Plus size={16} aria-hidden="true" />
            <span className="hidden min-[372px]:inline">{ui("Igiryo", "Dish")}</span>
          </button>
        }
      />

      <main className="sella-page-body space-y-4">
        <p className="text-sm text-muted-foreground">
          {ui(
            `Ipima rya buri kintu rishobora kuba kimwe muri ${KITCHEN_UNIT_VALUES.length}: amakarito, amacupa, kg, litiro, ibyokurya n'ibindi. Ibiryo bigurishwa nk'ibindi bicuruzwa kuri Igurisha rishya.`,
            `Every ingredient can use one of ${KITCHEN_UNIT_VALUES.length} units: crates, bottles, kg, litres, portions and more. Dishes are sold like any other item in New sale.`
          )}
        </p>

        {loading ? null : recipes.length === 0 ? (
          <EmptyState
            icon={UtensilsCrossed}
            title={ui("Nta bisobanuro biraboneka", "No recipes yet")}
            description={ui(
              "Ongeraho igiryo, hanyuma ushyireho ibikenerwa kuri buri gice kimwe.",
              "Add a dish, then list what one portion uses."
            )}
            actionLabel={items.length > 0 ? ui("Ongeraho igiryo", "Add a dish") : undefined}
            onAction={items.length > 0 ? () => setFormOpen(true) : undefined}
          />
        ) : (
          <>
            <div className="space-y-3">
              {recipes.map((recipe) => {
                const dish = byId.get(recipe.dishItemId);
                const capacity = dishCapacity(recipe, stock, carry);
                return (
                  <article key={recipe.id} className="sella-list-card p-3.5 sm:p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-foreground">
                          {dish?.item_name || recipe.dishName}
                        </h2>
                        <p
                          className={cn(
                            "mt-0.5 text-xs font-medium",
                            capacity === 0 ? "text-rose-600 dark:text-rose-300" : "text-muted-foreground"
                          )}
                        >
                          {ui(
                            `Bishobora gukorwa: ibice ${capacity}`,
                            `Can make: ${capacity} portions`
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void remove(recipe)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-200/60 bg-rose-500/10 text-rose-600 dark:border-rose-500/30 dark:text-rose-300"
                        aria-label={ui("Siba ibisobanuro", "Delete recipe")}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {recipe.ingredients.map((ing) => {
                        const item = byId.get(ing.itemId);
                        return (
                          <li key={ing.itemId} className="flex items-center justify-between gap-2 text-sm">
                            <span className="truncate text-foreground">{item?.item_name || ui("(ikintu cyasibwe)", "(deleted item)")}</span>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              {ing.perPortion} {unitLabel(item)} · {ui("hasigaye", "left")} {item?.quantity ?? 0}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => void sync()}
              disabled={syncing}
              className="sella-btn-glass flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm"
            >
              <RefreshCw size={16} className={cn(syncing && "animate-spin")} />
              {ui("Huza sitoki y'ibiryo n'ibikoresho", "Sync dish stock with ingredients")}
            </button>
          </>
        )}

        {items.length === 0 && !loading ? (
          <p className="text-sm text-muted-foreground">
            {ui("Banza wongere ibicuruzwa mu ", "Add items to ")}
            <Link to="/inventory" className="font-semibold text-primary underline">
              {ui("Ububiko", "Inventory")}
            </Link>
            {ui(" mbere yo gukora ibisobanuro.", " before creating recipes.")}
          </p>
        ) : null}
      </main>

      {formOpen && (
        <div className="fixed inset-0 z-[90] sella-overlay flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="sella-sheet-glass flex max-h-[90dvh] w-full flex-col rounded-t-3xl sm:max-w-md sm:rounded-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-primary/10 px-4 py-3">
              <h2 className="sella-section-title">{ui("Igiryo gishya", "New dish")}</h2>
              <button type="button" onClick={resetForm} className="sella-modal-close sella-btn-glass" aria-label={ui("Funga", "Close")}>
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              <div>
                <label htmlFor="kitchen-dish-id" className="text-xs font-semibold text-muted-foreground">{ui("Igiryo kigurishwa *", "Dish you sell *")}</label>
                <select id="kitchen-dish-id" className={cn(fieldClass, "mt-1")} value={dishId} onChange={(e) => setDishId(e.target.value)}>
                  <option value="">{ui("Hitamo…", "Choose…")}</option>
                  {dishChoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.item_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">{ui("Ibikenerwa kuri igice 1 *", "Used by 1 portion *")}</p>
                {draft.map((row, idx) => {
                  const item = byId.get(row.itemId);
                  return (
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_5.5rem_2.75rem] items-center gap-2">
                      <select
                        className={fieldClass}
                        aria-label={ui(`Ikintu cya ${idx + 1}`, `Ingredient ${idx + 1}`)}
                        value={row.itemId}
                        onChange={(e) => setDraft(draft.map((d, i) => (i === idx ? { ...d, itemId: e.target.value } : d)))}
                      >
                        <option value="">{ui("Ikintu…", "Item…")}</option>
                        {ingredientChoices.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.item_name}
                          </option>
                        ))}
                      </select>
                      <input
                        className={cn(fieldClass, "text-center tabular-nums")}
                        inputMode="decimal"
                        placeholder="0.25"
                        value={row.perPortion}
                        onChange={(e) => setDraft(draft.map((d, i) => (i === idx ? { ...d, perPortion: e.target.value } : d)))}
                        aria-label={ui("Umubare kuri igice 1", "Amount per portion")}
                      />
                      <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground"
                        onClick={() => setDraft(draft.length > 1 ? draft.filter((_, i) => i !== idx) : [{ itemId: "", perPortion: "" }])}
                        aria-label={ui("Kuraho umurongo", "Remove row")}
                      >
                        <X size={16} />
                      </button>
                      {item ? (
                        <p className="col-span-3 -mt-1 text-xs text-muted-foreground">
                          {ui("Ipima", "Unit")}: {unitLabel(item)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary"
                  onClick={() => setDraft([...draft, { itemId: "", perPortion: "" }])}
                >
                  <Plus size={14} /> {ui("Ongeraho ikintu", "Add ingredient")}
                </button>
              </div>
            </div>
            <div className="sella-safe-pad-bottom grid grid-cols-2 gap-2 border-t border-primary/10 px-4 pt-3">
              <button type="button" onClick={resetForm} className="sella-btn-glass min-h-11 rounded-xl text-sm">
                {ui("Bireke", "Cancel")}
              </button>
              <button type="button" onClick={() => void submit()} className="sella-btn-confirm min-h-11 rounded-xl text-sm">
                {ui("Bika", "Save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
