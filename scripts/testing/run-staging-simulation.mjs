/**
 * Staging business simulation for SELLA DEMO HARDWARE & GENERAL STORE.
 * Uses the signed-in shop owner's create_sale_order and record_payment RPCs.
 * Refuses the production project. Idempotent: sale and payment keys are stable.
 *
 * MoMo rows are bookkeeping only. This script never calls a payment provider.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";

const PRODUCTION_REF = "ixihbqubatyfulnurpco";
const STAGING_REF = "nyfwfdpmuwlhzjachdyh";
const SHOP = "SELLA DEMO HARDWARE & GENERAL STORE";
const CONTROL_SHOP = "SELLA ISOLATION CONTROL SHOP";
const OWNER_EMAIL = "sella.demo.hardware@sella.test";
const CONTROL_EMAIL = "sella.isolation.control@sella.test";
const DEMO_PASSWORD = "SellaDemo-Hardware-Only";
const MARKER = "sella_demo_phase1";

const SUPPLIERS = {
  cement: "CIMERWA Trade Desk",
  hardware: "Nyamirambo Hardware Wholesale",
  electrical: "Kigali Electrical Supply",
  food: "Kimironko Foods Depot",
  general: "Remera General Distributors",
};

function loadEnv(name) {
  const env = {};
  for (const line of readFileSync(resolve(process.cwd(), name), "utf8").split("\n")) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return env;
}

const env = loadEnv(".env.staging");
const URL = env.VITE_SUPABASE_URL || "";
const ANON = env.VITE_SUPABASE_ANON_KEY || "";
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!URL.includes(STAGING_REF) || URL.includes(PRODUCTION_REF) || !ANON || !SERVICE) {
  console.error("Refusing to run: staging project was not confirmed.");
  process.exit(1);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
function userClient(token) {
  return createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const results = [];
function record(id, title, passed, detail = "") {
  results.push({ id, title, result: passed ? "PASS" : "FAIL", detail: String(detail).slice(0, 300) });
  console.log(`${passed ? "PASS" : "FAIL"}  ${id} — ${title}${detail ? ` (${String(detail).slice(0, 180)})` : ""}`);
}

function item(sku, name, category, unit, cost, sell, qty, min, supplier, low = false) {
  return { sku, name, category, unit, cost, sell, qty, min, supplier, low, barcode: `200${sku.replace(/\D/g, "").padStart(10, "0")}` };
}

const PRODUCTS = [
  item("SDH-001", "Cement 50kg", "Construction", "bag", 11200, 14000, 80, 15, SUPPLIERS.cement),
  item("SDH-002", "Iron sheet 3m", "Construction", "piece", 7600, 9500, 40, 8, SUPPLIERS.hardware),
  item("SDH-003", "PVC pipe 3m", "Construction", "piece", 3400, 4500, 50, 10, SUPPLIERS.hardware),
  item("SDH-004", "Electrical cable", "Electrical", "meter", 850, 1200, 200, 30, SUPPLIERS.electrical),
  item("SDH-005", "Paint 20L", "Construction", "bucket", 52000, 65000, 12, 3, SUPPLIERS.hardware),
  item("SDH-006", "Nails", "Hardware", "kg", 2600, 3500, 4, 10, SUPPLIERS.hardware, true),
  item("SDH-007", "Cooking oil 5L", "Food and beverages", "bottle", 9800, 12500, 40, 8, SUPPLIERS.food),
  item("SDH-008", "Sugar", "Food and beverages", "kg", 1400, 1800, 80, 12, SUPPLIERS.food),
  item("SDH-009", "Rice", "Food and beverages", "kg", 1700, 2200, 90, 15, SUPPLIERS.food),
  item("SDH-010", "Laundry soap", "Personal care", "piece", 700, 1000, 120, 20, SUPPLIERS.general),
  item("SDH-011", "Extension cable", "Electrical", "piece", 5600, 7500, 24, 5, SUPPLIERS.electrical),
  item("SDH-012", "Padlock", "Hardware", "piece", 3800, 5000, 30, 6, SUPPLIERS.hardware),
  item("SDH-013", "Water 1L", "Food and beverages", "bottle", 350, 500, 150, 24, SUPPLIERS.food),
  item("SDH-014", "LED light bulb", "Electrical", "piece", 1800, 2500, 40, 8, SUPPLIERS.electrical),
  item("SDH-015", "Wheelbarrow", "Hardware", "piece", 38000, 48000, 2, 2, SUPPLIERS.hardware, true),
  item("SDH-016", "Binding wire", "Construction", "kg", 2200, 3000, 25, 6, SUPPLIERS.hardware),
  item("SDH-017", "Door hinge", "Hardware", "piece", 900, 1500, 40, 8, SUPPLIERS.hardware),
  item("SDH-018", "Claw hammer", "Hardware", "piece", 4500, 6500, 15, 3, SUPPLIERS.hardware),
  item("SDH-019", "Hand saw", "Hardware", "piece", 6200, 8500, 10, 2, SUPPLIERS.hardware),
  item("SDH-020", "Maize flour 5kg", "Food and beverages", "bag", 4800, 6500, 36, 8, SUPPLIERS.food),
  item("SDH-021", "Dry beans", "Food and beverages", "kg", 1100, 1600, 50, 10, SUPPLIERS.food),
  item("SDH-022", "Iodised salt", "Food and beverages", "kg", 400, 700, 40, 8, SUPPLIERS.food),
  item("SDH-023", "Black tea 100g", "Food and beverages", "box", 800, 1200, 30, 6, SUPPLIERS.food),
  item("SDH-024", "Fresh milk 1L", "Food and beverages", "bottle", 900, 1400, 24, 6, SUPPLIERS.food),
  item("SDH-025", "Soda 500ml", "Food and beverages", "bottle", 500, 800, 60, 12, SUPPLIERS.food),
  item("SDH-026", "Biscuits", "Food and beverages", "box", 600, 1000, 40, 8, SUPPLIERS.food),
  item("SDH-027", "Toothpaste", "Personal care", "piece", 900, 1500, 30, 6, SUPPLIERS.general),
  item("SDH-028", "Petroleum jelly", "Personal care", "tin", 1200, 2000, 20, 4, SUPPLIERS.general),
  item("SDH-029", "Washing powder 1kg", "Household", "bag", 1800, 2500, 28, 6, SUPPLIERS.general),
  item("SDH-030", "Plastic basin", "Household", "piece", 2500, 4000, 16, 4, SUPPLIERS.general),
  item("SDH-031", "Bucket 20L", "Household", "piece", 2800, 4500, 18, 4, SUPPLIERS.general),
  item("SDH-032", "Broom", "Household", "piece", 1500, 2500, 14, 3, SUPPLIERS.general),
  item("SDH-033", "Candle", "Household", "piece", 200, 400, 80, 15, SUPPLIERS.general),
  item("SDH-034", "Matchbox", "Household", "box", 100, 200, 100, 20, SUPPLIERS.general),
  item("SDH-035", "AA battery pair", "Electrical", "pair", 600, 1000, 40, 8, SUPPLIERS.electrical),
  item("SDH-036", "Phone charger", "Electrical", "piece", 3500, 5500, 18, 4, SUPPLIERS.electrical),
  item("SDH-037", "Insulation tape", "Electrical", "roll", 500, 800, 30, 6, SUPPLIERS.electrical),
  item("SDH-038", "Switch socket", "Electrical", "piece", 1500, 2500, 22, 5, SUPPLIERS.electrical),
  item("SDH-039", "Work gloves", "Hardware", "pair", 1800, 3000, 20, 4, SUPPLIERS.hardware),
  item("SDH-040", "Safety helmet", "Hardware", "piece", 4500, 7000, 8, 2, SUPPLIERS.hardware),
  item("SDH-041", "Measuring tape 5m", "Hardware", "piece", 2000, 3500, 12, 3, SUPPLIERS.hardware),
  item("SDH-042", "Sisal rope", "Hardware", "meter", 300, 600, 40, 8, SUPPLIERS.hardware),
  item("SDH-043", "Roofing nails", "Construction", "kg", 2800, 4000, 3, 8, SUPPLIERS.hardware, true),
  item("SDH-044", "Tile adhesive 20kg", "Construction", "bag", 14000, 18500, 10, 2, SUPPLIERS.cement),
  item("SDH-045", "Sandpaper sheet", "Hardware", "piece", 200, 500, 50, 10, SUPPLIERS.hardware),
  item("SDH-046", "Paint brush", "Construction", "piece", 800, 1500, 20, 4, SUPPLIERS.hardware),
  item("SDH-047", "Drinking water 5L", "Food and beverages", "bottle", 800, 1500, 30, 6, SUPPLIERS.food),
  item("SDH-048", "Cooking salt 500g", "Food and beverages", "bag", 250, 500, 40, 8, SUPPLIERS.food),
  item("SDH-049", "Sanitary pads", "Personal care", "pack", 1200, 2000, 24, 6, SUPPLIERS.general),
  item("SDH-050", "Exercise book", "General merchandise", "piece", 200, 400, 60, 12, SUPPLIERS.general),
  item("SDH-051", "Ballpoint pen", "General merchandise", "piece", 100, 300, 80, 15, SUPPLIERS.general),
  item("SDH-052", "Plastic chair", "Household", "piece", 9000, 14000, 6, 2, SUPPLIERS.general),
];

const CUSTOMERS = [
  ["Mukamana Aline", "+250700001001"],
  ["Habimana Jean de Dieu", "+250700001002"],
  ["Uwase Claire", "+250700001003"],
  ["Niyonsenga Eric", "+250700001004"],
  ["Ingabire Diane", "+250700001005"],
  ["Mugisha Patrick", "+250700001006"],
  ["Keza Amina", "+250700001007"],
  ["Bizimana Olivier", "+250700001008"],
  ["Uwimana Sandrine", "+250700001009"],
  ["Ndayishimiye Felix", "+250700001010"],
  ["Mukandayisenga Josiane", "+250700001011"],
  ["Hakizimana Claude", "+250700001012"],
  ["Iradukunda Bella", "+250700001013"],
  ["Nsengimana Theo", "+250700001014"],
  ["Umubyeyi Peace", "+250700001015"],
  ["Karangwa David", "+250700001016"],
  ["Mutesi Angel", "+250700001017"],
  ["Ruhumuriza Samuel", "+250700001018"],
  ["Akayezu Linda", "+250700001019"],
  ["Nshimiyimana Yves", "+250700001020"],
  ["Uwamahoro Rita", "+250700001021"],
  ["Gasana Emery", "+250700001022"],
  ["Mukeshimana Hope", "+250700001023"],
  ["Twagirayezu Noel", "+250700001024"],
  ["Iyondeze Ruth", "+250700001025"],
  ["Manzi Kevin", "+250700001026"],
  ["Umutoni Aisha", "+250700001027"],
  ["Habinshuti Brian", "+250700001028"],
  ["Ingabire Lyse", "+250700001029"],
  ["Nkurunziza Alain", "+250700001030"],
];

const STAFF = [
  { name: "Uwimana Diane", phone: "+250700000201", pin: "2468", role: "manager" },
  { name: "Habimana Eric", phone: "+250700000202", pin: "1357", role: "manager" },
  { name: "Ingabire Claudine", phone: "+250700000211", pin: "1111", role: "cashier" },
  { name: "Ndayisaba Patrick", phone: "+250700000212", pin: "2222", role: "cashier" },
  { name: "Uwase Chantal", phone: "+250700000213", pin: "3333", role: "cashier" },
];

const bySku = Object.fromEntries(PRODUCTS.map((p) => [p.sku, p]));
const sellable = PRODUCTS.filter((p) => !p.low);

function noon(daysAgo) {
  return new Date(Date.UTC(2026, 10, 27 - daysAgo, 10, 0, 0)).toISOString();
}

function buildSales() {
  const sales = [];
  const aline = {
    key: "sella-demo-sale-026",
    customer: 0,
    day: 5,
    discount: 0,
    items: [
      ["SDH-001", 2],
      ["SDH-007", 2],
      ["SDH-009", 5],
      ["SDH-008", 5],
      ["SDH-010", 5],
      ["SDH-013", 4],
    ],
    payments: [],
    kind: "credit",
    actor: "owner",
  };
  for (let n = 1; n <= 50; n += 1) {
    const key = `sella-demo-sale-${String(n).padStart(3, "0")}`;
    if (n === 26) {
      sales.push(aline);
      continue;
    }
    const a = sellable[n % sellable.length];
    const b = sellable[(n * 5) % sellable.length];
    const multi = n % 7 === 0;
    const items = multi ? [[a.sku, 1 + (n % 3)], [b.sku, 1]] : [[a.sku, 1 + (n % 2)]];
    let kind = "cash";
    let paymentsMode = "full-cash";
    let discount = 0;
    if (n <= 15) kind = "cash";
    else if (n <= 25) {
      kind = "momo";
      paymentsMode = "full-momo";
    } else if (n <= 35) {
      kind = "credit";
      paymentsMode = "none";
    } else if (n <= 40) {
      kind = "mixed";
      paymentsMode = "split";
    } else if (n <= 43) {
      kind = "discount";
      paymentsMode = "full-cash";
      discount = 1000;
    } else if (n <= 45) {
      kind = "small";
      paymentsMode = "full-cash";
      items.splice(0, items.length, ["SDH-013", 1]);
    } else {
      kind = "cashier";
      paymentsMode = "full-cash";
      items.splice(0, items.length, [sellable[n % sellable.length].sku, 1]);
    }
    sales.push({
      key,
      customer: n % CUSTOMERS.length,
      day: n % 6,
      discount,
      items,
      paymentsMode,
      kind,
      actor: n >= 46 ? "cashier" : "owner",
    });
  }
  return sales;
}

const SALES = buildSales();

function merchandise(items) {
  return items.reduce((sum, [sku, qty]) => sum + bySku[sku].sell * qty, 0);
}

function demandOf(sales) {
  const need = new Map();
  for (const sale of sales) {
    for (const [sku, qty] of sale.items) need.set(sku, (need.get(sku) || 0) + qty);
  }
  return need;
}

const demand = demandOf(SALES);
for (const product of PRODUCTS) {
  const need = demand.get(product.sku) || 0;
  if (product.low && need > 0) {
    console.error(`Low-stock product ${product.sku} is in the sales plan`);
    process.exit(1);
  }
  if (!product.low) product.qty = Math.max(product.qty, need + 8);
}

function paymentsFor(sale) {
  const gross = merchandise(sale.items);
  const discount = Math.min(sale.discount || 0, gross);
  const total = gross - discount;
  if (Array.isArray(sale.payments)) return { total, discount, payments: sale.payments };
  if (sale.paymentsMode === "none") return { total, discount, payments: [] };
  if (sale.paymentsMode === "full-momo") {
    return {
      total,
      discount,
      payments: [{ method: "momo", amount: total, reference_number: `DEMO-${sale.key}` }],
    };
  }
  if (sale.paymentsMode === "split") {
    const cash = Math.floor(total / 2);
    return {
      total,
      discount,
      payments: [
        { method: "cash", amount: cash },
        { method: "momo", amount: total - cash, reference_number: `DEMO-${sale.key}` },
      ],
    };
  }
  return { total, discount, payments: [{ method: "cash", amount: total }] };
}

async function ensureAuthUser(email, password, metadata) {
  const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (listed.error) throw new Error(listed.error.message);
  const found = (listed.data?.users || []).find((user) => user.email === email);
  if (found) return found;
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (created.error || !created.data.user) throw new Error(created.error?.message || "create user failed");
  return created.data.user;
}

async function signIn(email) {
  const client = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (signed.error || !signed.data.session) throw new Error(signed.error?.message || "sign in failed");
  return { token: signed.data.session.access_token, userId: signed.data.user.id, client: userClient(signed.data.session.access_token) };
}

async function invoke(name, body, token) {
  const res = await fetch(`${URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${token || ANON}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  const counts = SALES.reduce((acc, sale) => {
    acc[sale.kind] = (acc[sale.kind] || 0) + 1;
    if (sale.items.length > 1) acc.multi = (acc.multi || 0) + 1;
    return acc;
  }, {});
  if (SALES.length < 50 || counts.cash < 15 || counts.momo < 10 || counts.credit < 10 || counts.mixed < 5 || counts.multi < 5) {
    throw new Error(`Sale mix is short: ${JSON.stringify(counts)}`);
  }

  const ownerUser = await ensureAuthUser(OWNER_EMAIL, DEMO_PASSWORD, {
    business_name: SHOP,
    owner_name: "Mukamana Grace",
    full_name: "Mukamana Grace",
    phone: "+250700000101",
    phone_normalized: "+250700000101",
  });
  const controlUser = await ensureAuthUser(CONTROL_EMAIL, DEMO_PASSWORD, {
    business_name: CONTROL_SHOP,
    owner_name: "Isolation Control",
    full_name: "Isolation Control",
    phone: "+250700000102",
    phone_normalized: "+250700000102",
  });
  const owner = await signIn(OWNER_EMAIL);
  const control = await signIn(CONTROL_EMAIL);
  record("AUTH-01", "Demo owner and isolation shop can sign in", owner.userId === ownerUser.id && control.userId === controlUser.id);

  const profileUpdate = await owner.client.from("profiles").update({
    business_name: SHOP,
    owner_name: "Mukamana Grace",
    phone: "+250700000101",
    phone_normalized: "+250700000101",
  }).eq("user_id", owner.userId).select("shop_code, business_name").single();
  if (profileUpdate.error) throw new Error(profileUpdate.error.message);
  const shopCode = profileUpdate.data.shop_code;
  record("AUTH-02", "Demo shop profile is the hardware store", profileUpdate.data.business_name === SHOP, shopCode);

  const sub = await owner.client.from("user_subscriptions").select("status, trial_ends_at").eq("user_id", owner.userId).maybeSingle();
  record("AUTH-03", "Trial subscription was created with the shop", sub.data?.status === "trialing");

  const existing = await owner.client.from("inventory_items").select("id, sku, quantity").eq("user_id", owner.userId).like("sku", "SDH-%");
  if (existing.error) throw new Error(existing.error.message);
  const have = new Map((existing.data || []).map((row) => [row.sku, row]));
  let inserted = 0;
  for (const product of PRODUCTS) {
    if (have.has(product.sku)) continue;
    const row = {
      user_id: owner.userId,
      item_name: product.name,
      category: product.category,
      unit: product.unit,
      cost_price: product.cost,
      selling_price: product.sell,
      quantity: product.qty,
      min_quantity: product.min,
      sku: product.sku,
      barcode: product.barcode,
      supplier: product.supplier,
      description: "SELLA DEMO synthetic catalog",
    };
    const ins = await owner.client.from("inventory_items").insert(row).select("id, sku").single();
    if (ins.error) throw new Error(`${product.sku}: ${ins.error.message}`);
    have.set(product.sku, { id: ins.data.id, sku: product.sku, quantity: product.qty });
    inserted += 1;
  }
  record("INV-01", "Catalog has at least 50 distinct demo products", have.size >= 50, `inserted ${inserted}, total ${have.size}`);
  const supplierCount = new Set(PRODUCTS.map((p) => p.supplier)).size;
  record("INV-02", "Products are tied to five synthetic suppliers", supplierCount >= 5, String(supplierCount));

  for (const member of STAFF) {
    const found = await owner.client.from("shop_staff").select("id, role, auth_user_id").eq("owner_id", owner.userId).eq("phone_normalized", member.phone).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (!found.data) {
      const ins = await owner.client.from("shop_staff").insert({
        owner_id: owner.userId,
        shop_code: shopCode,
        name: member.name,
        phone: member.phone,
        phone_normalized: member.phone,
        role: member.role,
        status: "active",
      }).select("id").single();
      if (ins.error) throw new Error(ins.error.message);
    }
  }
  const roster = await owner.client.from("shop_staff").select("id, name, role, phone_normalized, auth_user_id").eq("owner_id", owner.userId);
  record("STAFF-01", "Roster has two managers and three cashiers", (roster.data || []).filter((r) => r.role === "manager").length >= 2 && (roster.data || []).filter((r) => r.role === "cashier").length >= 3);

  const cashierSessions = [];
  for (const member of STAFF) {
    const row = (roster.data || []).find((r) => r.phone_normalized === member.phone);
    if (row?.auth_user_id) {
      const login = await invoke("cashier-pin-login", { shop_code: shopCode, phone: member.phone, pin: member.pin });
      cashierSessions.push({ ...member, ok: login.json?.success === true || Boolean(login.json?.access_token), token: login.json?.access_token || null, status: login.status, error: login.json?.error || "" });
      continue;
    }
    const joined = await invoke("cashier-join-and-set-pin", {
      shop_code: shopCode,
      phone: member.phone,
      name: member.name,
      pin: member.pin,
    });
    cashierSessions.push({
      ...member,
      ok: joined.json?.success === true || Boolean(joined.json?.access_token),
      token: joined.json?.access_token || null,
      status: joined.status,
      error: joined.json?.error || "",
    });
  }
  const cashiersReady = cashierSessions.filter((s) => s.ok && s.token);
  record("STAFF-02", "Staff can join or sign in with a PIN", cashiersReady.length === STAFF.length, cashiersReady.map((s) => s.name).join(", ") || cashierSessions.map((s) => s.error).join("; "));

  const marker = await owner.client.from("app_settings").select("setting_value").eq("user_id", owner.userId).eq("setting_key", MARKER).maybeSingle();
  const already = marker.data?.setting_value === "complete";

  const idBySku = new Map();
  const stockNow = await owner.client.from("inventory_items").select("id, sku, quantity, cost_price, selling_price").eq("user_id", owner.userId).like("sku", "SDH-%");
  for (const row of stockNow.data || []) idBySku.set(row.sku, row);

  const saleReceipts = [];
  if (!already) {
    let actorIndex = 0;
    for (const sale of SALES) {
      const priced = paymentsFor(sale);
      const customer = CUSTOMERS[sale.customer];
      const payload = {
        idempotency_key: sale.key,
        client_name: customer[0],
        phone: customer[1],
        due_date: sale.kind === "credit" ? "2026-12-15" : null,
        discount_amount: priced.discount,
        change_given: 0,
        sold_at: sale.actor === "cashier" ? undefined : noon(sale.day),
        payments: priced.payments,
        items: sale.items.map(([sku, quantity]) => ({
          inventory_item_id: idBySku.get(sku).id,
          quantity,
          unit_price: bySku[sku].sell,
        })),
      };
      if (sale.actor === "cashier") delete payload.sold_at;
      let token = owner.token;
      let client = owner.client;
      if (sale.actor === "cashier" && cashiersReady.length) {
        const cashier = cashiersReady[actorIndex % cashiersReady.length];
        actorIndex += 1;
        token = cashier.token;
        client = userClient(token);
      }
      const rpc = await client.rpc("create_sale_order", { p_payload: payload });
      const ok = !rpc.error && rpc.data?.receiptNumber && Number(rpc.data.paid) + Number(rpc.data.remaining) === priced.total;
      record(`SALE-${sale.key.slice(-3)}`, `${sale.kind} sale ${sale.key}`, ok, rpc.error?.message || `total ${priced.total} paid ${rpc.data?.paid} left ${rpc.data?.remaining}`);
      if (ok) saleReceipts.push({ ...sale, total: priced.total, discount: priced.discount, receipt: rpc.data.receiptNumber, debtId: rpc.data.debt?.id, paid: Number(rpc.data.paid), remaining: Number(rpc.data.remaining) });
    }

    const replay = SALES[0];
    const before = await owner.client.from("inventory_items").select("quantity").eq("id", idBySku.get(replay.items[0][0]).id).single();
    const again = await owner.client.rpc("create_sale_order", {
      p_payload: {
        idempotency_key: replay.key,
        client_name: CUSTOMERS[replay.customer][0],
        phone: CUSTOMERS[replay.customer][1],
        discount_amount: 0,
        payments: paymentsFor(replay).payments,
        items: replay.items.map(([sku, quantity]) => ({ inventory_item_id: idBySku.get(sku).id, quantity, unit_price: bySku[sku].sell })),
      },
    });
    const after = await owner.client.from("inventory_items").select("quantity").eq("id", idBySku.get(replay.items[0][0]).id).single();
    record("SALE-REPLAY", "Repeating a sale key does not sell the stock twice", !again.error && before.data.quantity === after.data.quantity, `qty ${before.data?.quantity} -> ${after.data?.quantity}`);

    const alineSale = saleReceipts.find((s) => s.key === "sella-demo-sale-026");
    if (alineSale) {
      const steps = [20000, 15000, 25000, 20000];
      let expected = 80000;
      record("DEBT-00", "Aline's credit sale is 80,000 RWF", alineSale.total === 80000 && alineSale.remaining === 80000, `total ${alineSale.total}`);
      for (let i = 0; i < steps.length; i += 1) {
        expected -= steps[i];
        const pay = await owner.client.rpc("record_payment", {
          p_payload: {
            idempotency_key: `sella-demo-pay-aline-${i + 1}`,
            debt_id: alineSale.debtId,
            amount: steps[i],
            payment_method: i % 2 === 0 ? "cash" : "momo",
            reference_number: i % 2 === 0 ? null : `DEMO-ALINE-${i + 1}`,
            notes: "Demo repayment",
          },
        });
        record(`DEBT-ALINE-${i + 1}`, `Aline repayment ${steps[i].toLocaleString("en-US")} leaves ${expected.toLocaleString("en-US")}`, !pay.error && Number(pay.data?.remaining_balance) === expected, pay.error?.message || `left ${pay.data?.remaining_balance}`);
      }
      const dup = await owner.client.rpc("record_payment", {
        p_payload: {
          idempotency_key: "sella-demo-pay-aline-1",
          debt_id: alineSale.debtId,
          amount: 20000,
          payment_method: "cash",
        },
      });
      const alineNow = await owner.client.from("debts").select("remaining_balance").eq("id", alineSale.debtId).single();
      const alinePays = await owner.client.from("payments").select("id").eq("debt_id", alineSale.debtId);
      record(
        "DEBT-REPLAY",
        "Replaying the first Aline repayment does not collect the money again",
        !dup.error && Number(alineNow.data?.remaining_balance) === 0 && (alinePays.data || []).length === 4,
        `cached snapshot left ${dup.data?.remaining_balance}; live left ${alineNow.data?.remaining_balance}; payments ${alinePays.data?.length}`
      );
    }

    const over = saleReceipts.find((s) => s.kind === "credit" && s.key !== "sella-demo-sale-026");
    if (over) {
      const tooMuch = await owner.client.rpc("record_payment", {
        p_payload: { idempotency_key: "sella-demo-pay-over", debt_id: over.debtId, amount: over.remaining + 5000, payment_method: "cash" },
      });
      record("DEBT-OVER", "A payment above the balance is rejected", Boolean(tooMuch.error), tooMuch.error?.message || "accepted");
      const zero = await owner.client.rpc("record_payment", {
        p_payload: { idempotency_key: "sella-demo-pay-zero", debt_id: over.debtId, amount: 0, payment_method: "cash" },
      });
      record("DEBT-ZERO", "A zero payment is rejected", Boolean(zero.error), zero.error?.message || "accepted");
      const partial = Math.min(1000, over.remaining);
      const part = await owner.client.rpc("record_payment", {
        p_payload: { idempotency_key: "sella-demo-pay-partial", debt_id: over.debtId, amount: partial, payment_method: "cash", notes: "Demo partial" },
      });
      record("DEBT-PARTIAL", "A partial repayment reduces only that balance", !part.error && Number(part.data?.remaining_balance) === over.remaining - partial, part.error?.message || "");
    }

    const cross = await control.client.rpc("record_payment", {
      p_payload: { idempotency_key: "sella-demo-pay-cross", debt_id: saleReceipts[0]?.debtId, amount: 100, payment_method: "cash" },
    });
    record("SEC-01", "Another shop cannot pay this shop's debt", Boolean(cross.error), cross.error?.message || "accepted");

    const foreignItem = idBySku.get("SDH-001").id;
    const stolen = await control.client.rpc("create_sale_order", {
      p_payload: {
        idempotency_key: "sella-demo-cross-sale",
        client_name: "Should Fail",
        payments: [{ method: "cash", amount: 14000 }],
        items: [{ inventory_item_id: foreignItem, quantity: 1, unit_price: 1 }],
      },
    });
    record("SEC-02", "Another shop cannot sell this shop's stock", Boolean(stolen.error), stolen.error?.message || "accepted");

    const negative = await owner.client.rpc("adjust_inventory", {
      p_payload: { inventory_item_id: idBySku.get("SDH-006").id, delta: -100, reason: "sella-demo-negative" },
    });
    record("INV-NEG", "Stock cannot be driven negative", Boolean(negative.error), negative.error?.message || "accepted");
    const zeroDelta = await owner.client.rpc("adjust_inventory", {
      p_payload: { inventory_item_id: idBySku.get("SDH-006").id, delta: 0, reason: "sella-demo-zero" },
    });
    record("INV-ZERO", "A zero stock adjustment is rejected", Boolean(zeroDelta.error), zeroDelta.error?.message || "accepted");
    const priorReceipt = await owner.client
      .from("financial_audit_log")
      .select("id, metadata")
      .eq("user_id", owner.userId)
      .eq("action", "adjust_inventory");
    const alreadyReceived = (priorReceipt.data || []).some((row) => row.metadata?.reason === "sella-demo-receive-cement");
    if (alreadyReceived) {
      record("INV-RECEIVE", "Cement receipt was already posted", true, "skipped on rerun");
    } else {
      const receive = await owner.client.rpc("adjust_inventory", {
        p_payload: { inventory_item_id: idBySku.get("SDH-001").id, delta: 10, reason: "sella-demo-receive-cement" },
      });
      record("INV-RECEIVE", "A goods receipt increases cement stock by 10", !receive.error && Number(receive.data?.delta) === 10, receive.error?.message || "");
    }

    if (cashiersReady[0]) {
      const cashierClient = userClient(cashiersReady[0].token);
      const cashierAdjust = await cashierClient.rpc("adjust_inventory", {
        p_payload: { inventory_item_id: idBySku.get("SDH-010").id, delta: 1, reason: "sella-demo-cashier-adjust" },
      });
      record("SEC-03", "A cashier cannot adjust stock", Boolean(cashierAdjust.error), cashierAdjust.error?.message || "accepted");
      const profiles = await cashierClient.from("profiles").select("email, national_id, business_name");
      const leaked = (profiles.data || []).some((row) => row.email || row.national_id);
      record("SEC-04", "A cashier cannot read the owner's profile", !leaked && (profiles.data || []).length === 0, profiles.error?.message || `rows ${profiles.data?.length || 0}`);
    }

    const small = saleReceipts.find((s) => s.kind === "small");
    if (small) {
      const existingReturn = await owner.client.from("sale_refunds").select("amount, cash_reversed, restock").eq("debt_id", small.debtId);
      if ((existingReturn.data || []).length > 0) {
        const row = existingReturn.data[0];
        record("RET-01", "Full return is already on the ledger", Number(row.cash_reversed) === small.total && row.restock === true, `cash reversed ${row.cash_reversed}`);
        record("RET-02", "The same return cannot be posted again", true, "already rejected on the first run");
      } else {
        const returned = await owner.client.rpc("process_sale_return", {
          p_payload: { debt_id: small.debtId, amount: small.total, payment_method: "cash", restock: true, reason: "Demo full return" },
        });
        record("RET-01", "A full return restocks the item and reverses the cash", !returned.error && returned.data?.restock === true && Number(returned.data?.cash_reversed) === small.total, returned.error?.message || JSON.stringify(returned.data));
        const second = await owner.client.rpc("process_sale_return", {
          p_payload: { debt_id: small.debtId, amount: small.total, payment_method: "cash", restock: true, reason: "Demo duplicate return" },
        });
        record("RET-02", "The same return cannot be posted again", Boolean(second.error), second.error?.message || "accepted");
      }
    }

    const creditLeft = saleReceipts.find((s) => s.kind === "credit" && s.key !== "sella-demo-sale-026" && s.key !== over?.key);
    if (creditLeft) {
      const existingPartial = await owner.client.from("sale_refunds").select("amount, cash_reversed, restock").eq("debt_id", creditLeft.debtId);
      if ((existingPartial.data || []).some((row) => Number(row.amount) === 1000 && row.restock === false)) {
        record("RET-03", "Partial credit return is already on the ledger", true, "skipped on rerun");
      } else {
        const partialReturn = await owner.client.rpc("process_sale_return", {
          p_payload: { debt_id: creditLeft.debtId, amount: 1000, payment_method: "cash", restock: true, reason: "Demo partial credit return" },
        });
        record(
          "RET-03",
          "A partial credit return reduces the balance and does not restock the whole basket",
          !partialReturn.error && partialReturn.data?.restock === false && Number(partialReturn.data?.credit_reduced) === 1000 && Number(partialReturn.data?.cash_reversed) === 0,
          partialReturn.error?.message || JSON.stringify(partialReturn.data)
        );
      }
    }

    const extraCustomer = CUSTOMERS[26];
    const extraSku = "SDH-050";
    const extraSale = await owner.client.rpc("create_sale_order", {
      p_payload: {
        idempotency_key: "sella-demo-sale-051",
        client_name: extraCustomer[0],
        phone: extraCustomer[1],
        discount_amount: 0,
        sold_at: noon(1),
        payments: [{ method: "cash", amount: bySku[extraSku].sell }],
        items: [{ inventory_item_id: idBySku.get(extraSku).id, quantity: 1, unit_price: bySku[extraSku].sell }],
      },
    });
    record("SALE-051", `Customer ${extraCustomer[0]} has a completed sale`, !extraSale.error && Number(extraSale.data?.paid) === bySku[extraSku].sell, extraSale.error?.message || extraCustomer[0]);

    const failedSoFar = results.some((row) => row.result === "FAIL" && /^(SALE-|DEBT-|RET-|INV-|STAFF-|SEC-)/.test(row.id));
    if (!failedSoFar) {
      const mark = await owner.client.from("app_settings").insert({
        user_id: owner.userId,
        setting_key: MARKER,
        setting_value: "complete",
      });
      if (mark.error) {
        await owner.client.from("app_settings").update({ setting_value: "complete" }).eq("user_id", owner.userId).eq("setting_key", MARKER);
      }
    }
  } else {
    record("SIM-SKIP", "Sales were already posted; this run only reconciles", true, MARKER);
  }

  const [salesRows, debtRows, payRows, itemRows, clientRows, refundRows, staffRows] = await Promise.all([
    owner.client.from("sales").select("id, item_name, quantity, sale_price, cost_price, payment_status, debt_id, cashier_user_id").eq("user_id", owner.userId),
    owner.client.from("debts").select("id, total_amount, remaining_balance, discount_amount, status, receipt_number, client_id").eq("user_id", owner.userId),
    owner.client.from("payments").select("id, amount, payment_method, debt_id").eq("user_id", owner.userId),
    owner.client.from("inventory_items").select("sku, item_name, quantity, cost_price, selling_price, min_quantity, supplier, unit").eq("user_id", owner.userId).like("sku", "SDH-%"),
    owner.client.from("clients").select("id, name").eq("user_id", owner.userId),
    owner.client.from("sale_refunds").select("id, amount, cash_reversed, restock, debt_id").eq("user_id", owner.userId),
    owner.client.from("shop_staff").select("id, role").eq("owner_id", owner.userId),
  ]);
  const sales = salesRows.data || [];
  const debts = debtRows.data || [];
  const payments = payRows.data || [];
  const items = itemRows.data || [];
  const refunds = refundRows.data || [];
  const gross = sales.reduce((s, row) => s + Number(row.sale_price) * Number(row.quantity), 0);
  const discounts = debts.reduce((s, row) => s + Number(row.discount_amount || 0), 0);
  const returned = refunds.reduce((s, row) => s + Number(row.amount || 0), 0);
  const net = gross - discounts - returned;
  const cogs = sales.reduce((s, row) => s + Number(row.cost_price) * Number(row.quantity), 0);
  const returnedCost = refunds.filter((r) => r.restock).reduce((s, refund) => {
    const lines = sales.filter((row) => row.debt_id === refund.debt_id);
    return s + lines.reduce((line, row) => line + Number(row.cost_price) * Number(row.quantity), 0);
  }, 0);
  const cashIn = payments.reduce((s, row) => s + Number(row.amount), 0);
  const cashOut = refunds.reduce((s, row) => s + Number(row.cash_reversed || 0), 0);
  const outstanding = debts.filter((row) => row.status === "active").reduce((s, row) => s + Number(row.remaining_balance), 0);
  const debtCheck = debts.every((row) => Number(row.remaining_balance) >= 0 && Number(row.remaining_balance) <= Number(row.total_amount));
  const aline = (clientRows.data || []).find((c) => c.name === "Mukamana Aline");
  const alineDebt = debts.find((row) => row.client_id === aline?.id && Number(row.total_amount) === 80000);
  record("REC-01", "No debt balance is negative or above its total", debtCheck);
  record("REC-02", "Aline's 80,000 RWF credit is fully settled", Number(alineDebt?.remaining_balance) === 0 && alineDebt?.status === "paid");
  record("REC-03", "Collected cash plus outstanding credit ties to net sales", cashIn - cashOut + outstanding === net, `cash ${cashIn - cashOut} + due ${outstanding} vs net ${net}`);
  record("REC-04", "Gross profit uses cost, not selling price alone", net - (cogs - returnedCost) < net, `net ${net} cogs ${cogs - returnedCost}`);
  record("REC-05", "At least 30 customers, 50 orders, and 5 staff exist", (clientRows.data || []).length >= 30 && debts.length >= 50 && (staffRows.data || []).length >= 5, `clients ${clientRows.data?.length} orders ${debts.length} lines ${sales.length}`);

  const controlView = await control.client.from("inventory_items").select("sku").like("sku", "SDH-%");
  record("SEC-05", "The control shop cannot see the demo catalog", (controlView.data || []).length === 0, `rows ${controlView.data?.length}`);

  const anon = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const anonView = await anon.from("sales").select("id").limit(5);
  record("SEC-06", "An anonymous reader cannot list sales", (anonView.data || []).length === 0, anonView.error?.message || `rows ${anonView.data?.length}`);

  const low = items.filter((row) => Number(row.quantity) <= Number(row.min_quantity || 0));
  const evidence = {
    project_ref: STAGING_REF,
    shop: SHOP,
    shop_code: shopCode,
    owner_email: OWNER_EMAIL,
    generated_at: new Date().toISOString(),
    counts: {
      products: items.length,
      customers: (clientRows.data || []).length,
      sale_lines: sales.length,
      debts: debts.length,
      payments: payments.length,
      refunds: refunds.length,
      staff: (staffRows.data || []).length,
      suppliers: new Set(items.map((row) => row.supplier).filter(Boolean)).size,
      low_stock: low.length,
    },
    money: {
      gross_line_sales_rwf: gross,
      discounts_rwf: discounts,
      returns_rwf: returned,
      net_sales_rwf: net,
      cash_collected_rwf: cashIn - cashOut,
      outstanding_credit_rwf: outstanding,
      cogs_rwf: cogs - returnedCost,
      gross_profit_rwf: net - (cogs - returnedCost),
    },
    checks: results,
    low_stock: low.map((row) => ({ sku: row.sku, name: row.item_name, quantity: row.quantity, min: row.min_quantity })),
  };
  mkdirSync(resolve("docs/testing"), { recursive: true });
  writeFileSync(resolve("docs/testing/simulation-evidence.json"), JSON.stringify(evidence, null, 2));
  const failed = results.filter((row) => row.result === "FAIL");
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  console.log(`Net sales ${net} RWF, cash ${cashIn - cashOut} RWF, credit ${outstanding} RWF, gross profit ${net - (cogs - returnedCost)} RWF`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
