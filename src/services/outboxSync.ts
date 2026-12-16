import { getSupabase, isCloudMode } from "@/integrations/supabase/client";
import {
  drainOutbox,
  listPendingOutbox,
  markOutbox,
  OutboxCancelError,
  OutboxConflictError,
  type DrainResult,
  type OutboxItem,
} from "@/db/outbox";
import { db } from "@/db/localDb";
import { clearReadCache } from "@/db/readCache";
import { asOutboxError, isPermanentStockFailure } from "@/lib/syncErrors";
import { notify } from "@/lib/notify";
import { ui } from "@/lib/uiLang";

let listening = false;
let draining = false;

const empty: DrainResult = { synced: 0, failed: 0, cancelled: 0, conflicts: 0 };

async function currentOwner(): Promise<string | null> {
  if (!isCloudMode()) return null;
  try {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

async function restoreLocalStock(items: unknown[]): Promise<boolean> {
  if (!Array.isArray(items) || items.length === 0) return false;
  let restored = false;
  try {
    for (const raw of items) {
      const it = raw as { inventory_item_id?: string; quantity?: number; item_name?: string };
      const id = it.inventory_item_id;
      const qty = Number(it.quantity) || 0;
      if (!id || qty <= 0) continue;
      const inv = await db.inventory_items.get(id);
      if (inv) {
        await db.inventory_items.update(inv.id, {
          quantity: (inv.quantity || 0) + qty,
          updated_at: new Date().toISOString(),
        });
        restored = true;
      }
    }
    if (restored) {
      window.dispatchEvent(new Event("inventoryUpdated"));
      window.dispatchEvent(new CustomEvent("sella:inventory-updated"));
    }
  } catch (err) {
    console.warn("Could not restore local stock after conflict:", err);
  }
  return restored;
}

async function invokeOutboxItem(item: OutboxItem): Promise<void> {
  const sb = getSupabase();
  if (item.operation === "create_sale_order") {
    const { data, error } = await sb.rpc("create_sale_order", {
      p_payload: item.payload,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(String(data.error));
    return;
  }
  if (item.operation === "record_payment") {
    const { data, error } = await sb.rpc("record_payment", {
      p_payload: item.payload,
    });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(String(data.error));
    return;
  }
  if (item.operation === "create_inventory_item") {
    const row = (item.payload as { row?: Record<string, unknown> }).row;
    if (!row?.id) throw new OutboxCancelError("Product data missing");
    const { data: auth } = await sb.auth.getSession();
    const owner = auth.session?.user?.id;
    if (!owner) throw new Error("Not signed in");
    const body: Record<string, unknown> = { ...row, user_id: owner };
    for (let attempt = 0; attempt < 4; attempt++) {
      const { error } = await sb.from("inventory_items").insert(body);
      if (!error) return;
      // Already created by an earlier attempt whose answer was lost.
      if (/inventory_items_pkey/i.test(error.message)) return;
      // An older server without an optional column: drop it and try again.
      const col = /Could not find the '([^']+)' column/i.exec(error.message)?.[1];
      if (col && col in body && col !== "id" && col !== "item_name") {
        delete body[col];
        continue;
      }
      throw new Error(error.message);
    }
    throw new Error("Product could not be created");
  }
  if (item.operation === "adjust_stock") {
    const p = { ...(item.payload as Record<string, unknown>) };
    delete p.item_name;
    delete p.qty_before;
    const { error } = await sb.rpc("adjust_stock", { p_payload: p });
    if (error) throw new Error(error.message);
    return;
  }
  throw new Error(`Unknown outbox operation: ${item.operation}`);
}

export async function syncOutboxNow(): Promise<DrainResult> {
  if (!isCloudMode()) return empty;
  if (typeof navigator !== "undefined" && !navigator.onLine) return empty;
  const owner = await currentOwner();
  if (!owner) return empty;
  if (draining) return empty;
  draining = true;
  try {
    const result = await drainOutbox(owner, async (item) => {
      if (item.owner_key !== owner) {
        throw new Error("Refusing to sync another shop's offline sale");
      }
      // Keep order: anything queued after an offline-created product waits until that product exists.
      if (item.operation !== "create_inventory_item") {
        const waiting = (await listPendingOutbox(owner)).some(
          (row) => row.operation === "create_inventory_item" && row.id !== item.id && row.created_at < item.created_at
        );
        if (waiting) throw new Error("waiting for an offline product to sync first");
      }
      try {
        await invokeOutboxItem(item);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const classified = asOutboxError(item.operation, e);
        if (classified instanceof OutboxConflictError) {
          if (item.operation === "create_sale_order" && isPermanentStockFailure(msg)) {
            const payload = item.payload as
              | { items?: unknown[]; local_stock_adjusted?: boolean }
              | undefined;
            const restored =
              payload?.local_stock_adjusted && payload.items
                ? await restoreLocalStock(payload.items)
                : false;
            if (restored) {
              await markOutbox(item.id, { stock_restored: true });
            }
            notify.warning(
              ui("Igurisha ryabitswe ariko rikeneye isuzuma", "Sale saved, but it needs a review"),
              {
                id: "sync-stock-conflict",
                description: restored
                  ? ui(
                      "Ibicuruzwa byagurishijwe ahandi. Sitoki yo kuri iyi telefone yasubijweho.",
                      "The stock was sold elsewhere. Stock on this device was put back."
                    )
                  : ui("Sitoki ntihagije kuri seriveri. Resi ntiyasibwe.", "Not enough stock on the server. The receipt was not deleted."),
              }
            );
            window.dispatchEvent(
              new CustomEvent("sella:outbox-stock-conflict", { detail: { item, message: msg } })
            );
          }
          throw classified;
        }
        throw classified;
      }
    });
    if (result.synced > 0) {
      await clearReadCache(owner).catch(() => {});
      notify.success(ui("Ibyakozwe nta interineti byageze kuri seriveri", "Offline changes synced"), {
        id: "sync-done",
        description: ui(
          result.synced === 1 ? "Igikorwa 1 cyoherejwe." : `Ibikorwa ${result.synced} byoherejwe.`,
          result.synced === 1 ? "1 change was sent." : `${result.synced} changes were sent.`
        ),
      });
      window.dispatchEvent(new Event("inventoryUpdated"));
      window.dispatchEvent(new CustomEvent("sella:outbox-synced", { detail: result }));
    }
    if (result.failed > 0) {
      notify.warning(ui("Bimwe ntibyoherejwe", "Some changes are not sent yet"), {
        id: "sync-failed",
        description: ui(
          `Ibikorwa ${result.failed} bizongera koherezwa interineti nigaruka.`,
          `${result.failed} will be sent again when the connection is stable.`
        ),
      });
    }
    if (result.conflicts > 0) {
      notify.warning(ui("Hari ibikeneye isuzuma", "Some changes need a review"), {
        id: "sync-conflicts",
        description: ui(
          `Ibikorwa ${result.conflicts} biri mu "Igurisha ritegereje". Nta kintu cyasibwe.`,
          `${result.conflicts} are waiting in Pending sales. Nothing was deleted.`
        ),
        action: { label: ui("Reba", "Review"), onClick: () => window.location.assign("/sync-conflicts") },
      });
    }
    return result;
  } finally {
    draining = false;
  }
}

/** Call once from AppShell — listens for reconnect. */
export function startOutboxSyncListener() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("sella:online", () => {
    void syncOutboxNow();
  });
  window.addEventListener("online", () => {
    void syncOutboxNow();
  });
  window.setTimeout(() => void syncOutboxNow(), 2500);
}
