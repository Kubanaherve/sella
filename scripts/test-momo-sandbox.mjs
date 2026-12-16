#!/usr/bin/env node
/**
 * MTN MoMo SANDBOX check (no real money).
 *
 *   node scripts/test-momo-sandbox.mjs            # create API user/key if missing, then test
 *   node scripts/test-momo-sandbox.mjs --no-pay   # only create/check the API user
 *
 * Reads MOMO_SUBSCRIPTION_KEY (or MTN_MOMO_SUBSCRIPTION_KEY) from .env.
 * When MOMO_API_USER / MOMO_API_KEY are empty it creates them in MTN's sandbox
 * (provisioning API) and writes them back to .env. Then it sends a
 * requesttopay to MTN's sandbox test number and reads the status back.
 *
 * Sandbox only: this script refuses to run against MTN production, where the
 * API user and key come from the MTN MoMo partner portal instead.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const envPath = path.resolve(process.cwd(), ".env");
const envText = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
const env = {};
for (const line of envText.split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const get = (...names) => names.map((n) => process.env[n] || env[n] || "").find(Boolean) || "";

const base = "https://sandbox.momodeveloper.mtn.com";
const targetEnv = get("MTN_MOMO_TARGET_ENV", "MOMO_TARGET_ENV") || "sandbox";
if (targetEnv !== "sandbox") {
  console.error("Refusing: target environment is not sandbox. Production API users come from MTN's partner portal.");
  process.exit(1);
}
const subKey = get("MTN_MOMO_SUBSCRIPTION_KEY", "MOMO_SUBSCRIPTION_KEY");
if (!subKey) {
  console.error("Set MOMO_SUBSCRIPTION_KEY (Collection product primary key from momodeveloper.mtn.com) in .env first.");
  process.exit(1);
}
let apiUser = get("MTN_MOMO_API_USER", "MOMO_API_USER");
let apiKey = get("MTN_MOMO_API_KEY", "MOMO_API_KEY");

function writeEnv(key, value) {
  let text = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const re = new RegExp(`^${key}=.*$`, "m");
  text = re.test(text) ? text.replace(re, `${key}=${value}`) : `${text.replace(/\n?$/, "\n")}${key}=${value}\n`;
  fs.writeFileSync(envPath, text);
}

async function call(method, url, headers = {}, body) {
  const res = await fetch(url, {
    method,
    headers: { "Ocp-Apim-Subscription-Key": subKey, "Cache-Control": "no-cache", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text };
}

if (!apiUser || !apiKey) {
  apiUser = crypto.randomUUID();
  const created = await call(
    "POST",
    `${base}/v1_0/apiuser`,
    { "X-Reference-Id": apiUser, "Content-Type": "application/json" },
    { providerCallbackHost: "localhost" }
  );
  if (created.status !== 201) {
    console.error(`Could not create sandbox API user (${created.status}): ${created.text.slice(0, 200)}`);
    process.exit(1);
  }
  const key = await call("POST", `${base}/v1_0/apiuser/${apiUser}/apikey`);
  if (key.status !== 201 || !key.json.apiKey) {
    console.error(`Could not create sandbox API key (${key.status}): ${key.text.slice(0, 200)}`);
    process.exit(1);
  }
  apiKey = key.json.apiKey;
  writeEnv("MOMO_API_USER", apiUser);
  writeEnv("MOMO_API_KEY", apiKey);
  console.log("Created a sandbox API user and key and saved them to .env (MOMO_API_USER, MOMO_API_KEY).");
}

const basic = Buffer.from(`${apiUser}:${apiKey}`).toString("base64");
const token = await call("POST", `${base}/collection/token/`, { Authorization: `Basic ${basic}` });
if (token.status !== 200 || !token.json.access_token) {
  console.error(`Token failed (${token.status}): ${token.text.slice(0, 200)}`);
  process.exit(1);
}
console.log("Token OK: the sandbox subscription key, API user and API key work together.");

if (process.argv.includes("--no-pay")) process.exit(0);

const ref = crypto.randomUUID();
const pay = await call(
  "POST",
  `${base}/collection/v1_0/requesttopay`,
  {
    Authorization: `Bearer ${token.json.access_token}`,
    "X-Reference-Id": ref,
    "X-Target-Environment": "sandbox",
    "Content-Type": "application/json",
  },
  {
    amount: "27000",
    currency: get("MTN_MOMO_CURRENCY", "MOMO_CURRENCY") || "EUR",
    externalId: `sella_sandbox_${Date.now()}`,
    payer: { partyIdType: "MSISDN", partyId: "46733123454" },
    payerMessage: "SELLA sandbox test",
    payeeNote: "SELLA sandbox test",
  }
);
if (pay.status !== 202) {
  console.error(`requesttopay failed (${pay.status}): ${pay.text.slice(0, 200)}`);
  process.exit(1);
}
console.log("requesttopay accepted (202).");

for (let i = 0; i < 10; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const st = await call("GET", `${base}/collection/v1_0/requesttopay/${ref}`, {
    Authorization: `Bearer ${token.json.access_token}`,
    "X-Target-Environment": "sandbox",
  });
  const status = String(st.json.status || "");
  console.log(`status: ${status || st.status}`);
  if (status && status !== "PENDING") break;
}
