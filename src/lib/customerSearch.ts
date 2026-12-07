/**
 * Customer lookup used by checkout, the customers screen and anywhere a
 * shopkeeper types a name. Pure functions so they can be tested and so a
 * list of thousands of customers is searched without extra requests.
 *
 * Matching rules:
 * - Case, accents and repeated spaces are ignored ("  jean   CLAUDE" = "Jean Claude").
 * - A name matches when every typed word starts a word in the name, or the
 *   whole query appears inside it ("cla" finds "Jean Claude").
 * - Three or more digits are matched against the phone number, ignoring
 *   spaces and the +250 / 0 prefix.
 * - Best matches first: exact name, then name starts with the query, then a
 *   word starts with it, then anywhere in the name, then phone matches.
 */

export interface CustomerLike {
  name: string;
  phone: string | null;
}

/** Lowercase, strip accents, collapse whitespace. */
export function normalizeCustomerName(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** The name as it should be stored: trimmed, single spaces, original letters kept. */
export function tidyCustomerName(value: string): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/** Last nine digits of a Rwandan number (drops +250 / 250 / leading 0). */
export function phoneKey(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length > 9 ? digits.slice(-9) : digits.replace(/^0/, "");
}

function rank(customer: CustomerLike, q: string, qWords: string[], qDigits: string): number {
  const name = normalizeCustomerName(customer.name);
  if (q) {
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    const words = name.split(" ");
    if (qWords.every((w) => words.some((nw) => nw.startsWith(w)))) return 2;
    if (name.includes(q)) return 3;
  }
  if (qDigits.length >= 3) {
    const p = phoneKey(customer.phone);
    if (p && p.includes(qDigits)) return 4;
  }
  return -1;
}

/**
 * Ranked matches for what the shopkeeper typed. Empty query gives no results
 * (the caller shows its normal list instead).
 */
export function searchCustomers<T extends CustomerLike>(
  customers: readonly T[],
  query: string,
  limit = 6
): T[] {
  const q = normalizeCustomerName(query);
  const rawDigits = String(query ?? "").replace(/\D/g, "");
  // Only treat the query as a phone search when it is mostly digits.
  const looksLikePhone = rawDigits.length >= 3 && rawDigits.length >= q.replace(/[\s+()-]/g, "").length - 1;
  const qDigits = looksLikePhone ? rawDigits.replace(/^(250|0)/, "") : "";
  if (!q && !qDigits) return [];
  const nameQuery = looksLikePhone ? "" : q;
  const qWords = nameQuery.split(" ").filter(Boolean);

  const scored: { c: T; r: number; n: string }[] = [];
  for (const c of customers) {
    if (!c || typeof c.name !== "string") continue;
    const r = rank(c, nameQuery, qWords, qDigits);
    if (r >= 0) scored.push({ c, r, n: normalizeCustomerName(c.name) });
  }
  scored.sort((a, b) => a.r - b.r || a.n.length - b.n.length || a.n.localeCompare(b.n));
  return scored.slice(0, Math.max(0, limit)).map((s) => s.c);
}

/** The saved customer with exactly this name (ignoring case, accents, spacing). */
export function findExactCustomer<T extends CustomerLike>(
  customers: readonly T[],
  name: string
): T | undefined {
  const q = normalizeCustomerName(name);
  if (!q) return undefined;
  return customers.find((c) => normalizeCustomerName(c.name) === q);
}

/** The saved customer whose phone is this number (last nine digits). */
export function findCustomerByPhone<T extends CustomerLike>(
  customers: readonly T[],
  phone: string
): T | undefined {
  const key = phoneKey(phone);
  if (key.length < 9) return undefined;
  return customers.find((c) => phoneKey(c.phone) === key);
}
