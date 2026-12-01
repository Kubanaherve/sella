import "fake-indexeddb/auto";

// ---------------------------------------------------------------------------
// Isolation from real backends.
// Tests run with no credentials and no network. A test that needs a backend
// must inject a fake (see the `injected` / `io` parameters in
// src/server/staffApiHandler.ts) or stub fetch itself with vi.stubGlobal.
// ---------------------------------------------------------------------------
const SERVER_SECRETS = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_ACCESS_TOKEN",
  "SUPABASE_DB_PASSWORD",
  "RESEND_API_KEY",
  "PAYPACK_CLIENT_ID",
  "PAYPACK_CLIENT_SECRET",
  "PAYPACK_WEBHOOK_SECRET",
  "FLW_SECRET_KEY",
  "CRON_SECRET",
];
for (const name of SERVER_SECRETS) delete process.env[name];
for (const name of ["SUPABASE_URL", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY"]) {
  process.env[name] = "";
}

const PRODUCTION_PROJECT_REF = "ixihbqubatyfulnurpco";
const envSnapshot = [
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
]
  .filter(Boolean)
  .join("|");
if (envSnapshot.includes(PRODUCTION_PROJECT_REF)) {
  throw new Error("Refusing tests: production Supabase project ref detected in environment");
}
if ((process.env.SUPABASE_SERVICE_ROLE_KEY || "").length > 0) {
  throw new Error("Refusing tests: SUPABASE_SERVICE_ROLE_KEY must be empty");
}

function requestUrl(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return (input as { url?: string } | null)?.url ?? String(input);
}

const blockedFetch: typeof fetch = (input) =>
  Promise.reject(
    new Error(`Network access is blocked in tests (attempted: ${requestUrl(input)})`)
  );
Object.defineProperty(globalThis, "fetch", {
  value: blockedFetch,
  writable: true,
  configurable: true,
});

if (typeof XMLHttpRequest !== "undefined") {
  XMLHttpRequest.prototype.open = function blockedOpen(_method: string, url: string | URL) {
    throw new Error(`Network access is blocked in tests (attempted: ${String(url)})`);
  };
}

const memoryStore = new Map<string, string>();

const localStorageMock: Storage = {
  get length() {
    return memoryStore.size;
  },
  clear() {
    memoryStore.clear();
  },
  getItem(key: string) {
    return memoryStore.has(key) ? memoryStore.get(key)! : null;
  },
  key(index: number) {
    return Array.from(memoryStore.keys())[index] ?? null;
  },
  removeItem(key: string) {
    memoryStore.delete(key);
  },
  setItem(key: string, value: string) {
    memoryStore.set(key, String(value));
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  writable: true,
  configurable: true,
});
Object.defineProperty(window, "localStorage", {
  value: localStorageMock,
  writable: true,
  configurable: true,
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

if (!globalThis.crypto?.subtle) {
  // jsdom may lack subtle; pin hash needs it — use node webcrypto
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { webcrypto } = require("node:crypto");
  Object.defineProperty(globalThis, "crypto", { value: webcrypto });
}
