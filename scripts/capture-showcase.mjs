// Retake the website's phone screens (public/showcase) from the running app.
// Needs the local-mode dev server on :8093 (preview "web-local") and Google Chrome.
// It seeds a demo shop in a throwaway Chrome profile, then saves 1080×1995 PNGs:
//   node scripts/capture-showcase.mjs
// Then crop each to 1080×1994 and convert with cwebp (q 82 full, q 84 at 540 wide)
// into public/showcase/<name>.webp and <name>-540.webp.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const HERE = `${tmpdir()}/sella-showcase/`;
const OUT = `${HERE}out`;
console.log("Saving to", OUT);
const BASE = "http://localhost:8093";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;
rmSync(`${HERE}profile`, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${HERE}profile`,
  "--no-first-run",
  "--hide-scrollbars",
  "--force-color-profile=srgb",
  "--lang=rw",
  "about:blank",
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pageWs;
for (let i = 0; i < 50; i++) {
  try {
    const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
    pageWs = list.find((t) => t.type === "page")?.webSocketDebuggerUrl;
    if (pageWs) break;
  } catch {}
  await sleep(200);
}
const ws = new WebSocket(pageWs);
let id = 0;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
});
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });
async function js(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
  return r.result.value;
}
async function go(path, wait = 2500) {
  await send("Page.navigate", { url: BASE + path });
  await sleep(wait);
  await js(`(() => { const s = document.createElement("style"); s.textContent = "[data-sonner-toaster]{display:none!important} *{caret-color:transparent!important}"; document.head.appendChild(s); return 1 })()`);
}
async function shot(name) {
  await sleep(900);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, "base64"));
  console.log("captured", name);
}

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 665, deviceScaleFactor: 3, mobile: true });
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });

// ── Seed a Kigali shop through the app's own data layer ──
await go("/app", 3000);
console.log(
  await js(`(async () => {
  const local = await import("/src/db/localApi.ts");
  const api = await import("/src/db/api.ts");
  const { setAppUnlocked } = await import("/src/lib/appUnlock.ts");
  const { setAppLanguage } = await import("/src/lib/appLanguage.ts");
  const { recordAcceptance } = await import("/src/lib/legalConsent.ts");
  setAppLanguage("rw");
  const r = await local.signupLocal({ phone: "0788123450", pin: "2468", displayName: "Aline Uwase", businessName: "Kigali Mini Market", businessCategory: "grocery_supermarket" });
  if (r.error) return "signup: " + r.error;
  const p = r.profile;
  setAppUnlocked(true);
  recordAcceptance(p.id);
  for (const k of [p.shop_code, p.id, "default"]) localStorage.setItem("sella_onboarding_dismissed:" + k, "1");

  const P = [
    ["Umuceri Basmati 5 kg", 9500, 8200, 24, "pcs", "6009880000011"],
    ["Amata Inyange 500 ml", 600, 480, 60, "pcs", "6009880000028"],
    ["Fanta 50 cl", 700, 550, 48, "pcs", "5449000131805"],
    ["Isukari 1 kg", 1800, 1500, 40, "pcs", "6009880000035"],
    ["Amavuta yo guteka 1 L", 3200, 2700, 18, "pcs", "6009880000042"],
    ["Umugati", 1000, 750, 15, "pcs", "6009880000059"],
    ["Isabune Igikoma", 500, 380, 70, "pcs", "6009880000066"],
    ["Ifu y'ibigori 2 kg", 2400, 1950, 4, "pcs", "6009880000073"],
    ["Amazi Inyange 1.5 L", 800, 600, 36, "pcs", "6009880000080"],
  ];
  const items = {};
  for (const [item_name, selling_price, cost_price, quantity, unit, barcode] of P) {
    const it = await api.addInventoryItem({ item_name, selling_price, cost_price, quantity, unit, barcode });
    items[item_name] = it;
  }
  const line = (n, q) => ({ inventory_item_id: items[n].id, item_name: n, quantity: q, unit_price: items[n].selling_price });
  const sum = (ls) => ls.reduce((a, l) => a + l.unit_price * l.quantity, 0);
  const day = (d, h) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, 12, 0, 0); return t.toISOString(); };
  const paid = async (ls, method, soldAt) => api.createSaleOrder({ amount: sum(ls), items: ls, payments: [{ method, amount: sum(ls), referenceNumber: null }], soldAt });
  const credit = async (ls, clientName, phone, part, soldAt) => api.createSaleOrder({ amount: sum(ls), items: ls, clientName, phone, dueDate: soldAt.slice(0, 10), payments: part ? [{ method: "cash", amount: part, referenceNumber: null }] : [], soldAt });

  // The past week
  for (let d = 6; d >= 1; d--) {
    await paid([line("Isukari 1 kg", 2), line("Amata Inyange 500 ml", 3)], "cash", day(d, 9));
    await paid([line("Umuceri Basmati 5 kg", 1), line("Fanta 50 cl", 2)], d % 2 ? "momo" : "cash", day(d, 13));
    if (d % 2 === 0) await paid([line("Amavuta yo guteka 1 L", 1), line("Umugati", 2)], "airtel", day(d, 17));
  }
  await credit([line("Umuceri Basmati 5 kg", 2), line("Isukari 1 kg", 3)], "Jean Bosco Habimana", "0788456123", 10000, day(4, 11));
  await credit([line("Amavuta yo guteka 1 L", 2), line("Isabune Igikoma", 4)], "Claudine Mukeshimana", "0722334455", 0, day(2, 15));
  // Today, earlier hours only (never in the future)
  const now = new Date();
  const today = (h) => { const t = new Date(); t.setHours(Math.min(h, Math.max(0, now.getHours() - 1)), 5, 0, 0); return t.toISOString(); };
  await paid([line("Umuceri Basmati 5 kg", 2), line("Amata Inyange 500 ml", 4), line("Fanta 50 cl", 3)], "cash", today(8));
  await paid([line("Isukari 1 kg", 3), line("Amazi Inyange 1.5 L", 2)], "momo", today(10));
  await paid([line("Amavuta yo guteka 1 L", 2), line("Umugati", 3)], "cash", today(12));
  await credit([line("Isukari 1 kg", 2), line("Amata Inyange 500 ml", 5)], "Eric Niyonzima", "0788990011", 0, today(11));
  return "seeded " + Object.keys(items).length + " products";
})()`)
);

// ── Screens ──
await go("/dashboard", 3500); // the once-a-day overview opens here
await go("/dashboard", 3500);
await shot("dashboard");

const add = (names) =>
  js(`(async () => { for (const n of ${JSON.stringify(names)}) { const first = document.querySelector('[aria-label="Ongeraho ' + n + '"]'); if (first) first.click(); else { const row = [...document.querySelectorAll(".sf-body:not(.sf-ghost) li, .sf-body:not(.sf-ghost) [role=listitem], .sf-body:not(.sf-ghost) div")].find(el => el.querySelector('[aria-label="Ongeraho"]') && el.textContent.startsWith(n[0]) && el.textContent.includes(n) && el.querySelectorAll('[aria-label="Ongeraho"]').length === 1); row?.querySelector('[aria-label="Ongeraho"]').click(); } await new Promise(r => setTimeout(r, 250)); } return document.querySelector(".sf-body:not(.sf-ghost)")?.innerText.slice(0, 80) })()`);
const next = () => js(`(() => { document.querySelector("form[role=dialog]").requestSubmit(); return 1 })()`);

await go("/dashboard?sell=1", 3000);
console.log(await add(["Amata Inyange 500 ml", "Amata Inyange 500 ml", "Fanta 50 cl", "Fanta 50 cl", "Amavuta yo guteka 1 L"]));
await js(`document.querySelector(".sf-body:not(.sf-ghost)").scrollTop = 0`);
await shot("new-sale");

await next(); await sleep(700); // pay (paid, cash)
await next(); await sleep(700); // customer → skip
await next(); await sleep(900); // confirm
await shot("checkout");

// Ideni with a short reminder message
await go("/dashboard?sell=credit", 3000);
await add(["Isukari 1 kg", "Isukari 1 kg", "Amavuta yo guteka 1 L"]);
await next(); await sleep(700); // pay: credit
await next(); await sleep(900); // customer
await js(`(() => {
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
  const ins = document.querySelectorAll(".sf-body:not(.sf-ghost) input");
  set(ins[0], "Diane Uwimana"); set(ins[1], "0788234567"); return ins.length })()`);
await sleep(300);
await next(); await sleep(900); // confirm
await next(); await sleep(2200); // save → Ideni saved card
await shot("ideni-saved");

await go("/debts", 3500);
await shot("debts");
await go("/inventory", 3500);
await shot("stock");
await go("/sales", 3500);
await shot("sales");

// Add product card with scan + profit
await go("/inventory?add=1", 3000);
await js(`(() => { const i = document.querySelector(".sf-body:not(.sf-ghost) input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "Amata Inyange 1 L"); i.dispatchEvent(new Event("input", { bubbles: true })); return 1 })()`);
await next(); await sleep(900);
await js(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }; const ins = document.querySelectorAll(".sf-body:not(.sf-ghost) input"); set(ins[0], "1100"); set(ins[1], "900"); document.activeElement?.blur(); return ins.length })()`);
await shot("add-product");

ws.close();
chrome.kill();
