import { isNetworkFailure } from "@/lib/network";
import { ui } from "@/lib/uiLang";

type ErrShape = {
  message?: unknown;
  error_description?: unknown;
  details?: unknown;
  hint?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  name?: unknown;
};

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Pull the rawest useful text out of Errors, Postgrest, Auth, and plain objects. */
export function rawErrorText(err: unknown): string {
  if (err == null) return "";
  if (typeof err === "string") return err.trim();
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === "object") {
    const o = err as ErrShape;
    const message = readString(o.message);
    if (message) return message;
    const desc = readString(o.error_description);
    if (desc) return desc;
    const details = readString(o.details);
    if (details) return details;
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

function errorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const o = err as ErrShape;
  return readString(o.code) || String(o.status ?? o.statusCode ?? "");
}

/**
 * Turn any thrown value into a clear shop-owner message (EN/RW via ui()).
 * Prefer this over `err instanceof Error ? err.message : "Something went wrong"`.
 */
export function userErrorMessage(
  err: unknown,
  fallback = ui("Habaye ikosa. Ongera ugerageze.", "Something went wrong. Please try again.")
): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return ui(
      "Nta interineti. Ongera ugerageze iyo connection yabayeho.",
      "You are offline. Try again when you have a connection."
    );
  }
  if (isNetworkFailure(err)) {
    return ui(
      "Nta connection ya seriveri. Reba interineti, ongera ugerageze.",
      "Could not reach the server. Check your connection and try again."
    );
  }

  const code = errorCode(err);
  const raw = rawErrorText(err);
  const blob = `${code} ${raw}`.toLowerCase();

  if (
    /not signed in|jwt expired|invalid jwt|session.*expired|no.*session|auth session missing|PGRST301/i.test(
      blob
    )
  ) {
    return ui(
      "Ntabwo winjiye — injira nanone (PIN / konti).",
      "You are not signed in — sign in again with your PIN or account."
    );
  }

  if (/no shop access|cashier access is not enabled/i.test(blob)) {
    return ui(
      "Nta uburenganzira bwo gukoresha iduka kuri iyi konti.",
      "This account does not have access to the shop."
    );
  }

  if (
    code === "23505" ||
    /duplicate key|unique constraint|already exists|already used/i.test(blob)
  ) {
    if (/sku/i.test(blob)) {
      return ui(
        "Iyi SKU ikoreshwa n'ikindi kicuruzwa. Hindura SKU.",
        "This SKU is already used by another item. Change the SKU."
      );
    }
    if (/barcode/i.test(blob)) {
      return ui(
        "Iyi barcode ikoreshwa n'ikindi kicuruzwa. Hindura barcode.",
        "This barcode is already used by another item. Change the barcode."
      );
    }
    return ui(
      "Ibi byanditswe bimaze kubaho. Hindura SKU, barcode cyangwa izina.",
      "That value is already used. Change the SKU, barcode, or name."
    );
  }

  if (code === "23503" || /foreign key|violates foreign key/i.test(blob)) {
    return ui(
      "Hari aho bihuje bidahuye. Ongera ugerageze cyangwa uhindure amakuru.",
      "A related record is missing. Check the details and try again."
    );
  }

  if (
    code === "42501" ||
    /row-level security|rls|permission denied|not allowed|violates row-level/i.test(blob)
  ) {
    return ui(
      "Nta uburenganzira bwo gukora iki gikorwa. Injira nk'umuyobozi cyangwa uhindure konti.",
      "You do not have permission for this action. Sign in as the owner or switch account."
    );
  }

  if (/subscription|expired|canwrite|read-only|billing/i.test(blob) && /expir|renew|billing/i.test(blob)) {
    return ui(
      "Subscription yarangiye — jya kuri Billing wishyure.",
      "Subscription expired — open Billing to renew."
    );
  }

  if (/could not find the '([a-z_]+)' column|schema cache|PGRST204/i.test(blob)) {
    return ui(
      "Seriveri iracyari gushyiraho amakuru y'ububiko. Ongera ugerageze mu masegonda make.",
      "Stock database is updating. Please try adding the item again in a moment."
    );
  }

  if (/izina ry'ikintu rirakenewe|item.?name.*required/i.test(blob)) {
    return ui("Andika izina ry'igicuruzwa", "Enter the item name");
  }

  if (/igiciro cyo kugurisha|selling.?price/i.test(blob) && /ntikemewe|invalid/i.test(blob)) {
    return ui("Andika neza igiciro cyo kugurisha", "Enter a valid selling price");
  }

  if (/igiciro cyo kugura|cost.?price/i.test(blob) && /ntikemewe|invalid/i.test(blob)) {
    return ui("Andika neza igiciro cyo kugura", "Enter a valid cost price");
  }

  const stock = /(?:Ububiko ntibuhagije kuri|Stock ya)\s+(.+?)(?:\s+ntihagije)?\s*\(has (\d+), needs (\d+)\)/i.exec(raw);
  if (stock) {
    return ui(
      `Sitoki ya ${stock[1]} ntihagije: hasigaye ${stock[2]}, ukeneye ${stock[3]}.`,
      `Not enough ${stock[1]} in stock: ${stock[2]} left, ${stock[3]} needed.`
    );
  }
  if (/ntibuhagije|ntihagije|insufficient/i.test(blob)) {
    return ui("Sitoki ntihagije kuri iki gicuruzwa.", "There is not enough of this product in stock.");
  }
  if (/ntabwo kibonetse|item not found/i.test(blob)) {
    return ui("Iki gicuruzwa ntikikibonetse. Cyashobora kuba cyasibwe.", "This product no longer exists. It may have been deleted.");
  }
  if (/umubare ntukwiye|invalid quantity/i.test(blob)) {
    return ui("Andika umubare wuzuye (nta bice).", "Enter a whole number.");
  }
  if (/only an empty shop can become a demo/i.test(blob)) {
    return ui("Iduka ririmo ibicuruzwa cyangwa igurisha ntirishobora guhinduka iry'igerageza.", "A shop that already has products or sales cannot become a demo shop.");
  }
  if (/only a demo shop can be reset/i.test(blob)) {
    return ui("Iduka nyaryo ntirishobora gusubizwa ku busa.", "A real shop cannot be reset.");
  }
  if (/server update required/i.test(blob)) {
    return ui("Seriveri ikeneye kuvugururwa. Vugana na Sella.", "The server needs an update. Please contact Sella support.");
  }

  // Technical database / runtime text is never shown to shop staff.
  const technical =
    /violates|constraint|relation "|function .*\(|column|syntax|null value|pgrst|invalid input|uuid|stack|undefined|typeerror|referenceerror|failed to fetch|unexpected token|plpgsql|sqlstate|\bat\s+\S+\s*\(/i;

  // Already a clear bilingual / app message — keep it.
  if (raw && raw.length <= 220 && !technical.test(raw) && !/^[A-Z]{2,}[0-9]+$/.test(raw) && !/^\{/.test(raw)) {
    // Drop noisy PostgREST prefixes when the rest is readable
    const cleaned = raw
      .replace(/^PostgrestError:\s*/i, "")
      .replace(/^AuthApiError:\s*/i, "")
      .replace(/^Error:\s*/i, "")
      .trim();
    if (cleaned) return cleaned;
  }

  return fallback;
}

/** Always throw a real Error with a shop-friendly message. */
export function toAppError(
  err: unknown,
  fallback = ui("Habaye ikosa. Ongera ugerageze.", "Something went wrong. Please try again.")
): Error {
  if (err instanceof Error) {
    const message = userErrorMessage(err, err.message || fallback);
    if (message === err.message) return err;
    return new Error(message);
  }
  return new Error(userErrorMessage(err, fallback));
}

export function throwAppError(
  err: unknown,
  fallback?: string
): never {
  throw toAppError(err, fallback);
}
