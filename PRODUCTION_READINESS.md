# Sella — Production Readiness Log

Working log for the `feature/production-readiness` branch. It records what was
found, what was changed, and what is still blocked, so work can continue across
sessions. Older reports in `docs/` (for example `docs/release/SUBMISSION_READINESS_REPORT.md`
and `docs/SECURITY_REMEDIATION_PHASE1.md`) are still valid for the items they cover.

Started: 1 December 2026. Base commit: `23f7b9d` on `main`.

---

## 1. What Sella is

Sella is a POS register, stock book and customer-credit (*ideni*) ledger for
Rwandan shops, plus a public marketplace and storefronts. Owners and cashiers
use it at the counter; customers use `/marketplace`, `/store/:shopCode` and
`/orders`. Kinyarwanda is the default language, with nine others.

| Layer | Technology |
|---|---|
| UI | React 18, Vite 5, Tailwind 3, Radix primitives, lucide icons, sonner toasts |
| State / data | TanStack Query, Dexie (IndexedDB) offline store with an outbox sync, Supabase JS |
| Backend | Supabase Postgres with RLS, 26 Deno edge functions, Vercel functions in `api/` |
| Payments | Paypack (MTN + Airtel MoMo), MTN MoMo and Airtel Open APIs, Flutterwave cards |
| Native | Capacitor 8 (Android `com.sella.app`, iOS `com.sella.app`), Electron desktop shell |
| Tests | Vitest + jsdom + fake-indexeddb (37 files), SQL security tests in `scripts/security` |

---

## 2. Baseline (before any change)

Measured on a clean `npm ci`, Node 22.

| Check | Result |
|---|---|
| `npm run typecheck` | Exit 0, **but it checks no files**: root `tsconfig.json` has `"files": []` and `tsc --noEmit` does not follow references. `tsc -p tsconfig.app.json` reports **61 errors**. |
| `npm run lint` | Exit 0 |
| `npm test` | 37 files, 251 tests passed |
| `npm run build` | Passes in ~12 s. `dist/` is **112 MB**, of which ~97 MB is unreferenced images copied from `public/`. Main chunk `index-*.js` 687 kB (224 kB gzip). |
| `npm audit --omit=dev` | 14 (2 critical, 7 high, 5 moderate). Most have non-breaking fixes. `xlsx` has none on npm. |

---

## 3. Audit findings (prioritised)

Severity: **P0** breaks the product or exposes data · **P1** serious bug or store blocker · **P2** quality / UX · **P3** polish.

### P0
| # | Finding | Evidence |
|---|---|---|
| F1 | Leaving any marketing or marketplace page crashes the whole app to the root error screen. `Seo.tsx` cleanup references an undeclared `previousLang`. Affects 13 pages including `/`, `/pricing`, `/marketplace`, `/store/:code`. | Reproduced in Chromium: `/pricing` → `/login` shows "Something went wrong — root: previousLang is not defined". |
| F2 | Every signed-in screen renders on a black page in light mode. `index.html` (commit `23f7b9d`) paints `html, body, #root` black for the launch handoff, and `.sella-app-shell` is transparent. Headings and cards become unreadable. | Screenshot `dash_light_scrolled.png`: `htmlBg rgb(0,0,0)`. |
| F3 | Type checking is silently disabled (see baseline). 61 real errors hidden, several of them runtime bugs (F4–F8). | `tsc -p tsconfig.app.json` |

### P1
| # | Finding |
|---|---|
| F4 | `Debts.tsx` and `SyncConflicts.tsx` read `isCashier` from `useCashierMode()`, which returns `isCashierMode`. Cashier-mode UI restrictions never apply (delete debt button, conflict retry/close). The data layer and RPCs still block the actions, so this is a UI-guard bug, not a data breach. |
| F5 | Signup business-category dropdown shows 20 blank options (`cat.labelEn` does not exist). |
| F6 | Sale-complete sheet title is blank (`labels.saleComplete` should be `labels.saleCompleted`). |
| F7 | Local-mode "delete account" always fails: `wipeAllBusinessData()` is called without the owner PIN it requires. |
| F8 | `test-payment-confirm` edge function: test confirmation is enabled whenever `APP_ENV` is not exactly `production` and `PAYMENT_MODE=test`. `.env.example` sets `PAYMENT_MODE=test` and does not mention `APP_ENV`. A missed variable lets any signed-in user mark their own subscription as paid. |
| F9 | Android manifest requests `CAMERA`, `READ_MEDIA_IMAGES` and `READ_EXTERNAL_STORAGE`, none of which the app uses (no camera code; only CSV/XLSX import). `READ_MEDIA_IMAGES` triggers Play's Photo & Video permissions declaration and is a common rejection cause. |
| F10 | ~97 MB of unreferenced files ship in every web deploy and native bundle: `public/brand/company/` (63 MB of social posts) and `public/icons/` (34 MB, byte-identical copy of the root `icons/`). |
| F11 | Viewport sets `maximum-scale=1, user-scalable=no`: blocks pinch-zoom (WCAG 1.4.4). |
| F12 | Production dependencies with known advisories: `react-router-dom` (high), `dompurify`, `cross-spawn`, `tar` and others with non-breaking fixes; `xlsx` 0.18.5 (high, no npm fix). |

### P2
| # | Finding |
|---|---|
| F13 | "Dark glass mode" toggle in More does nothing: `ThemeContext` forces light. A control that does nothing erodes trust. |
| F14 | Mixed languages on Kinyarwanda screens ("APPEARANCE", "Notifications", "Terms of Service and Privacy Policy" on signup). Notifications appear twice in More. |
| F15 | Mobile tab bar truncates labels at 375 px ("Ahaba…", "Ibyagu…"). |
| F16 | Signup header: the trial badge overlaps the "Sella" wordmark. |
| F17 | Landing hero shows two disabled "Coming soon" store buttons above the fold. |
| F18 | App entry language picker: ten codes wrap with "LG" alone on a second line; tap targets are below 44 px. |
| F19 | Unknown URLs redirect to `/` instead of showing the 404 page (the guard treats every unknown path as protected). |
| F20 | `src/components/ui/` contains 27 shadcn files whose packages are not installed (accordion, calendar, carousel, chart, command, drawer, form, …). Dead code that only "built" because nothing imports it. |
| F21 | `tsconfig` has `strict: false`, `strictNullChecks: false`. |
| F22 | Vercel `api/payments/webhook.ts` re-serialises the parsed body before HMAC verification. Genuine Paypack webhooks can fail signature checks if key order or spacing differs. The Supabase `paypack-webhook` function reads the raw body correctly. |

### What is working well
- RLS on all tenant tables, a two-shop isolation matrix and SQL security tests.
- PIN credentials moved server-side with lockouts (`docs/SECURITY_REMEDIATION_PHASE1.md`).
- Webhooks fail closed with constant-time comparison; no secrets committed; `.env` ignored.
- Offline-first sales with an idempotent outbox; 251 unit/integration tests.
- Privacy, terms and account-deletion routes exist; store checkout is kept off native builds.
- Safe-area handling, Android back handling and splash handoff are already engineered.

---

## 4. Plan and progress

Status: ✅ done · 🔄 in progress · ⏳ pending · ⛔ blocked (owner action).

See section 5 for the change log; this table is updated as work lands.

| Phase | Item | Status |
|---|---|---|
| 1 | Audit, baseline, screenshots | ✅ |
| 2 | F1–F9 fixes, real typecheck, dependency fixes | ⏳ |
| 3 | Design tokens, shell background, consistent surfaces | ⏳ |
| 4–6 | Screen fixes F13–F19, accessibility F11 | ⏳ |
| 7 | Asset weight F10, dead UI files F20 | ⏳ |
| 8 | Tests for fixed bugs, full verify | ⏳ |
| 9 | Store configuration (permissions, privacy strings) | ⏳ |
| 10 | Docs and final review | ⏳ |

---

## 5. Change log

(filled in as changes land)
