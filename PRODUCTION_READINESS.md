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

## 4. Progress

Status: ✅ done · ⚠️ partly done · ⏳ not started · ⛔ needs the owner.

| Finding | Status | Where |
|---|---|---|
| F1 crash leaving public pages | ✅ | `Seo.tsx`; regression test |
| F2 black background behind app | ✅ | `.sella-app-shell` in `index.css` |
| F3 typecheck checked nothing | ✅ | `package.json` typecheck; 61 → 0 errors |
| F4 cashier flag never read | ✅ | `Debts.tsx`, `SyncConflicts.tsx`; test |
| F5 blank signup categories | ✅ | `Signup.tsx` |
| F6 blank sale-complete title | ✅ | `SaleComplete.tsx` |
| F7 local account delete failed | ✅ | `Settings.tsx` asks owner PIN; tested in browser |
| F8 test payment confirm fail-open | ✅ code · ⛔ deploy | `test-payment-confirm`; needs redeploy + `APP_ENV=production` |
| F9 unused Android permissions | ✅ | `AndroidManifest.xml`; iOS strings reworded |
| F10 97 MB unused assets shipped | ✅ | posters → `marketing/social/`; duplicate icons removed |
| F11 pinch-zoom blocked | ✅ | `index.html` |
| F12 dependency advisories | ⚠️ | 14 → 1; `xlsx` remains (see §8) |
| F13 dead dark-mode toggle | ✅ | removed (mobile + desktop) |
| F14 mixed languages | ⚠️ | Settings, More, Signup fixed; other screens still have English fragments |
| F15 tab labels truncated | ✅ | fits at 360 px |
| F16 signup badge overlap | ✅ | |
| F17 "Coming soon" above the fold | ✅ | badges appear when a store link is set |
| F18 cramped language picker | ✅ | dropdown |
| F19 404 unreachable | ✅ | `SubscriptionGuard`; route test |
| F20 dead shadcn files | ✅ | 38 files + 3 hooks + 2 packages removed |
| F21 `strict: false` | ⏳ | turning it on costs 29 errors; next step |
| F22 Vercel webhook HMAC on re-serialised body | ⏳ | needs raw-body config on Vercel; Supabase webhook is correct |

Found and fixed during implementation (not in the first audit):

| # | Finding | Fix |
|---|---|---|
| N1 | **Page sheets and modals rendered under the tab bar.** The page fade used `animation-fill-mode: both`, leaving a stacking context on every page. On the original build the add-product sheet's Confirm button is covered, and an automated run could not save a product. | `backwards` fill mode (`index.css`) |
| N2 | **Cash sales were recorded as credit.** Choosing "Cash" left the amount at 0, so Confirm demanded a customer name for a debt. | Choosing a method fills the balance due (`src/lib/paySlices.ts`, 5 tests) |
| N3 | Subscription receipts had no line items, a placeholder phone `+250 788 123 456`, and a personal e-mail hard-coded | Shared `buildSubscriptionReceipt` using `COMPANY.businessEmail`; tests |
| N4 | Push registration called `.remove()` on a Promise and attached listeners after `register()` | Rewritten in `pushNotifications.ts` |
| N5 | Settings: fields stayed empty when the profile loaded late; Save always failed in local mode | Sync from profile; save through `src/db/api.ts` |
| N6 | Owner name missing for local shops (`owner_name` never written) | `signupLocal` writes it; Settings falls back to `display_name` |
| N7 | Basket rows truncated the product name; remove action was 10 px text | Two-row layout, 44 px controls with labels |
| N8 | Search icons hidden behind glass inputs; toast close button detached | `z-10`; toast CSS |
| N9 | White on confirm green 3.3:1; 109 uses of 9–10 px text | green-700; 11 px minimum |
| N10 | 21 form labels not linked to inputs; unnamed search fields and buttons | `htmlFor`/`id`, `aria-label` |
| N11 | Debts showed two identical PDF buttons; inventory empty state was a card in a card | Removed duplicates |

---

## 5. Change log

Commits on `feature/production-readiness` (oldest first):

1. `fix: crash on leaving public pages, black app background, and hidden type errors` — F1–F12, F20, N3, N4.
2. `fix(ux): settings save and fields, 404 page, tab labels, and dead controls` — F13–F19, N5, N6.
3. `fix(pos): sheets hidden under tab bar, cash sales treated as credit, cart layout` — N1, N2, N7, N8.
4. `perf+a11y: split landing and dashboard out of the main chunk; label form fields` — N10, bundle split.
5. `a11y(ui): readable minimum text size and AA contrast on green actions` — N9, N11.
6. `docs: production readiness log, design system, README` — this file, `docs/DESIGN_SYSTEM.md`, `README.md`, before/after screenshots.

Files added: `PRODUCTION_READINESS.md`, `docs/DESIGN_SYSTEM.md`,
`docs/production-readiness/screens/*.png`, `marketing/README.md`,
`src/lib/paySlices.ts`, `src/lib/subscriptionReceipt.ts`, three test files.
Files removed: 38 unused `src/components/ui/*` files, `src/hooks/use-toast.ts`,
`src/hooks/use-mobile.tsx`, `src/components/ThemeToggle.tsx`, `public/icons/`
(duplicate of `icons/`). Moved: `public/brand/company/` → `marketing/social/`.
Everything else is an edit; `git diff 23f7b9d..feature/production-readiness`
shows each one.

Before/after screenshots (375 px, same journey on both builds):
`docs/production-readiness/screens/`.

---

## 6. Test results (run 2 December 2026, Node 22, Chromium via Playwright)

| Check | Before | After |
|---|---|---|
| `npm run typecheck` | 0 files checked (61 hidden errors) | 0 errors, app + node configs |
| `npm run lint` | pass | pass |
| `npm test` | 251 passed | **264 passed** (39 files) |
| `npm run build` | pass, `dist/` 112 MB | pass, `dist/` 15 MB |
| `node scripts/verify-i18n.js` | — | pass |
| Browser: add product → cash sale → stock and dashboard | product could not be saved (Confirm covered) | stock 20 → 17, dashboard 4,500 FRW, receipt sheet titled |
| Browser: local account deletion with owner PIN | failed (no PIN passed) | deletes and returns to `/` |
| Browser: 13 signed-in screens at 360 px | — | no horizontal overflow |
| Browser: label/name sweep, 14 screens | 21 unlabeled inputs | 0 unlabeled inputs or buttons |

New tests: Seo unmount (proven to fail without the fix), subscription receipt,
cashier-mode hook, route guard covers every `AppShell` route, payment prefill.

Not run: Android emulator, iOS simulator, real devices, screen readers
(VoiceOver/TalkBack), the SQL security suite (needs Postgres), anything against
the live Supabase project.

---

## 7. Performance (measured with `vite build`)

| Metric | Before | After |
|---|---|---|
| `dist/` (web deploy and native bundle) | 112 MB | 15 MB |
| Main JS chunk | 687 kB (224 kB gzip) | 583 kB (201 kB gzip) |
| Landing page on native startup | in main chunk | not loaded |
| Service-worker precache | 4.31 MB | 4.30 MB |

Remaining weight: `react-router` and `dexie` dominate the main chunk; PDF
libraries (≈1 MB) and `xlsx` (350 kB) are already lazy. No device timing was
measured.

---

## 8. Security results

Done in the repository:
- No secrets in the repo or its history (pattern scan); `.env`, keystores and
  `keystore.properties` ignored.
- Webhooks (Paypack, Flutterwave) fail closed and compare in constant time.
- `test-payment-confirm` now fails closed (F8).
- Cashier-mode UI guards work again (F4); the data layer and RPCs already
  enforced them.
- Android requests only `INTERNET` (plus what plugins merge, e.g. notifications).
- Production dependency advisories 14 → 1.

Still open:
- `xlsx` 0.18.5 (prototype pollution, ReDoS; only parses files the owner picks).
  Fix: install SheetJS 0.20.3+ from `https://cdn.sheetjs.com/` (not on npm),
  or parse XLSX with a maintained library. The CDN was not reachable here.
- CORS `*` on edge functions is acceptable (bearer tokens, no cookies) but can
  be narrowed to the production origin.
- The migrations and edge-function changes listed in
  `docs/SECURITY_REMEDIATION_PHASE1.md` must be applied to staging and
  production; this session had no access to verify the live database.

---

## 9. Store readiness

Requirements checked 2 December 2026: Google Play needs new apps and updates to
target API 36 by 31 August 2026; App Store Connect has required Xcode 26 and
the iOS 26 SDK since April 2026.

### Google Play

| Item | State |
|---|---|
| Application id `com.sella.app`, versionCode/versionName | ✅ in `android/app/build.gradle` |
| Target API 36, min API 24 | ✅ |
| Release signing reads `keystore.properties` | ✅ code · ⛔ owner creates the upload key |
| Signed `.aab` | ⛔ build on a machine with the key |
| Permissions minimal | ✅ (F9) |
| Privacy policy URL (`/privacy`) public over HTTPS | ⛔ deploy the web app |
| Account deletion in app and on the web (`/delete-account`) | ✅ code · ⛔ public URL |
| Data safety form | ⛔ owner (data: phone, e-mail, name, shop sales/customer records; payments via Paypack/Flutterwave on web) |
| Content rating questionnaire | ⛔ owner |
| Store listing draft | ✅ `docs/release/store-listings/google-play.md` |
| Feature graphic 1024×500, phone screenshots | ⛔ owner (see `docs/store/PLAY_ASSETS.md`) |
| Reviewer test account | ⛔ owner creates one in production |
| Internal testing track | ⛔ owner |

### Apple App Store

| Item | State |
|---|---|
| Bundle id `com.sella.app`, iOS 15 deployment target | ✅ |
| Build with Xcode 26 / iOS 26 SDK | ⛔ needs a Mac |
| Usage strings accurate | ✅ (camera/photos only when the user attaches a file) |
| `ITSAppUsesNonExemptEncryption` | ⛔ set in Info.plist when archiving (HTTPS only → usually `NO`) |
| Privacy manifest (`PrivacyInfo.xcprivacy`) for the app | ⛔ owner declares collected data; confirm each Capacitor plugin ships its own manifest |
| App icon 1024×1024 opaque | ⛔ only 512 px source exists (see `docs/release/SUBMISSION_READINESS_REPORT.md`) |
| Screenshots 6.9"/6.5" | ⛔ |
| Account deletion in app | ✅ |
| No in-app purchase of digital subscriptions on iOS | ✅ checkout stays on the web (`VITE_IS_NATIVE_APP=true`); owner should confirm this matches App Review guidance for their case |
| Reviewer demo account and notes | ⛔ |
| TestFlight build | ⛔ |

---

## 10. Owner actions (cannot be done from the repository)

1. **Push this branch.** The session could read the public repo but GitHub refused
   the push (the Claude GitHub App is not installed on `Kubanaherve`). A git
   bundle with all commits was provided instead (see the session summary).
2. Redeploy `test-payment-confirm` and set `APP_ENV=production`,
   `PAYMENT_MODE=live`, `ENABLE_TEST_PAYMENTS=false` on production.
3. Apply the pending security migrations (`docs/SECURITY_REMEDIATION_PHASE1.md`).
4. Decide the public business e-mail: `COMPANY.businessEmail` falls back to a
   personal student address when `VITE_BUSINESS_EMAIL` is not set. Set it in
   every build.
5. Replace `xlsx` (§8).
6. Create signing keys, store accounts, listings, graphics, ratings and data
   disclosures (§9). Do not invent declarations; describe what the app collects.
7. Deploy the web app so `/privacy`, `/terms`, `/delete-account` have public URLs.
8. Test on real Android and iOS devices, including TalkBack and VoiceOver.

---

## 11. Ratings (out of 10, evidence in §§3–8)

| Category | Before | After | Basis |
|---|---|---|---|
| UI design | 5 | 7 | black app background, overlaps and clipped controls fixed; still ~750 hard-coded colours and heavy glass styling |
| User experience | 4 | 7 | crash on navigation, covered sheet buttons and cash-as-credit fixed; some screens still mix languages |
| Graphics and branding | 6 | 6 | brand assets unchanged; asset hygiene better; Apple 1024 icon and store graphics still missing |
| Functionality | 5 | 7.5 | core sale, stock, settings and deletion flows verified in a browser |
| Code quality | 4 | 6.5 | real typecheck at 0 errors, dead code removed, new helpers tested; `strict` still off |
| Security | 6 | 7 | repo-level fixes; live database not verified |
| Performance | 5 | 6.5 | bundle 112 → 15 MB, main chunk −15%; no device timings |
| Accessibility | 4 | 6.5 | zoom, labels, contrast, text size fixed; no screen-reader testing |
| Mobile compatibility | 5 (web at phone width) · **unverified** on devices | 7 (web at 360–375 px) · **unverified** on devices | no emulator or simulator in this environment |
| Production readiness | 4 | 5.5 | code is closer; signing, store assets, legal disclosures and deployment remain |
