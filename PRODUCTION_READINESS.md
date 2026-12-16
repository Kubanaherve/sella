# Sella — Production Readiness Log

Working log for the launch-readiness work developed on `feature/store-launch`.
It records what was found, what was changed, and what is still blocked, so work
can continue across sessions. Older reports in `docs/` (for example
`docs/release/SUBMISSION_READINESS_REPORT.md` and
`docs/SECURITY_REMEDIATION_PHASE1.md`) are still valid for the items they cover.

Started: 1 December 2026. Initial audit baseline: `23f7b9d`; launch branch
base: `7bd85b4` (current `main` after PR #2).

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
| F12 dependency advisories | ✅ | 14 → 0; `xlsx` replaced by `src/lib/xlsxReader.ts` (round 2) |
| F13 dead dark-mode toggle | ✅ | removed (mobile + desktop) |
| F14 mixed languages | ✅ | Signed-in screens and marketing routes are bilingual; `src/i18n/catalogue.json`, `src/i18n/locales/rw.json`, and public/marketing shells |
| F15 tab labels truncated | ✅ | fits at 360 px |
| F16 signup badge overlap | ✅ | |
| F17 "Coming soon" above the fold | ✅ | badges appear when a store link is set |
| F18 cramped language picker | ✅ | dropdown |
| F19 404 unreachable | ✅ | `SubscriptionGuard`; route test |
| F20 dead shadcn files | ✅ | 38 files + 3 hooks + 2 packages removed |
| F21 `strict: false` | ✅ | full `strict` on, 0 errors; React 18 types (round 2) |
| F22 Vercel webhook HMAC on re-serialised body | ✅ | raw body read in `api/payments/webhook.ts`; 4 tests (round 2) |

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

Round 2 (after Kubanaherve/sella#1 merged):

| # | Finding | Fix |
|---|---|---|
| N12 | **Imported products got zero stock.** Header matching did not know the app's own labels ("Stock qty", "Min Stock", all Kinyarwanda labels), so those columns were skipped, including "Min Stock" from Sella's own template | Every field label in both languages maps; template test |
| N13 | **Landing menu unreachable on phones.** The menu button sat past the right edge at 320–375 px | Language picker moves into the mobile menu below `sm`; 44 px menu button |
| N14 | iOS app icon had an alpha channel (App Store rejects it) | Saved as opaque RGB (pixels unchanged) |
| N15 | Billing history English-only, six-column table in a scroller | Translated stacked list; shared `AccountHeader` |
| N16 | Cart and import buttons used an undefined `xs:` breakpoint, so they had no visible or accessible label | Named; labels from `sm` |
| N17 | React 19 type definitions on a React 18 app; no `react-dom` types | `@types/react` 18 + `@types/react-dom` |

---

## 5. Change log

Commits on `feature/production-readiness` (oldest first):

1. `fix: crash on leaving public pages, black app background, and hidden type errors` — F1–F12, F20, N3, N4.
2. `fix(ux): settings save and fields, 404 page, tab labels, and dead controls` — F13–F19, N5, N6.
3. `fix(pos): sheets hidden under tab bar, cash sales treated as credit, cart layout` — N1, N2, N7, N8.
4. `perf+a11y: split landing and dashboard out of the main chunk; label form fields` — N10, bundle split.
5. `a11y(ui): readable minimum text size and AA contrast on green actions` — N9, N11.
6. `docs: production readiness log, design system, README` — this file, `docs/DESIGN_SYSTEM.md`, `README.md`, before/after screenshots.

Merged to `main` as Kubanaherve/sella#1. Round 2, on a new `feature/production-readiness` from `main`:

7. `security: replace vulnerable xlsx; fix import mapping, webhook raw body, iOS icon` — F12, F22, N12, N14.
8. `chore(types): enable full TypeScript strict mode` — F21, N17.
9. `fix(billing): translated, phone-friendly payment history; shared account header` — N15.
10. `fix(landing): menu button was off-screen on phones` — N13.
11. `a11y: name the marketplace cart and inventory header buttons; 44 px targets` — N16.
12. `docs: round 2 in production readiness log` — this update.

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

## 6. Round 2 test results (run 2 December 2026, Node 22, Chromium via Playwright)

| Check | Before | After |
|---|---|---|
| `npm run typecheck` | 0 files checked (61 hidden errors) | 0 errors, app + node configs |
| `npm run lint` | pass | pass |
| `npm test` | 251 passed | **278 passed** (42 files) |
| `npm run build` | pass, `dist/` 112 MB | pass, `dist/` 15 MB |
| `node scripts/verify-i18n.js` | — | pass |
| Browser: add product → cash sale → stock and dashboard | product could not be saved (Confirm covered) | stock 20 → 17, dashboard 4,500 FRW, receipt sheet titled |
| Browser: local account deletion with owner PIN | failed (no PIN passed) | deletes and returns to `/` |
| Browser: import a 2-row .xlsx | rows imported with 0 stock | 2 products, 32 in stock, value 39,600 FRW |
| Browser: landing header at 320/360/375/390 px | menu button off-screen | all controls visible |
| `npm audit --omit=dev` | 14 (2 critical) | **0** |
| TypeScript | not checked | full `strict`, 0 errors |
| Browser: 14 signed-in screens at 360 px | — | no horizontal overflow |
| Browser: label/name sweep, 14 screens | 21 unlabeled inputs | 0 unlabeled inputs or buttons |

New tests: Seo unmount (proven to fail without the fix), subscription receipt,
cashier-mode hook, route guard covers every `AppShell` route, payment prefill.

Not run: Android emulator, iOS simulator, real devices, screen readers
(VoiceOver/TalkBack), the SQL security suite (needs Postgres), anything against
the live Supabase project.

---

## 7. Performance (measured with `vite build`)

| Metric | Original baseline | After round 2 | Current launch branch |
|---|---|---|---|
| `dist/` (web deploy and native bundle) | 112 MB | 15 MB | 17 MB |
| Main JS chunk (web / store build) | 687 kB (224 kB gzip) | 583 kB (201 kB gzip) | 462.46 / 424.39 kB |
| Main JS gzip (web / store build) | 224 kB | 201 kB | 160.71 / 150.77 kB |
| Largest PDF JS chunk | 628 kB | 628 kB | 395.39 kB (`jspdf`); PDF.js is 365.15 kB |
| Landing page on native startup | in main chunk | not loaded | not loaded |
| Service-worker precache | 4.31 MB | 3.99 MB | 4,060.92 KiB |
| Spreadsheet import code | 352 kB (`xlsx`) | 22 kB | 22 kB (`fflate` + reader), loaded on demand |

PDF generation and preview code now loads through dynamic imports. The current
web and store builds pass with **no bundle-size warnings**. `pdf.worker` remains
a separate 1.38 MB asset and is only requested for PDF preview. Device timing
and performance on slow networks have not been measured. Vite still emits a
non-size notice that `localDb.ts` is imported both statically and dynamically,
so that module is not moved into a separate chunk.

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
- Production dependency advisories 14 → **0**.
- Payment webhook on Vercel verifies the signature on the raw body.
- `xlsx` 0.18.5 replaced (round 2). The new reader builds rows on null-prototype
  objects (tested with a `__proto__` header) and caps unzipped size. Legacy binary
  `.xls` is no longer accepted; users are told to save as `.xlsx` or CSV.

Still open:
- Decision: CORS `*` on edge functions stays: auth is by bearer token (no cookies), and the
  Android (`https://localhost`) and iOS (`capacitor://localhost`) apps call from
  origins that differ from the website, so one fixed origin would break them.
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
| Privacy policy URL (`/privacy`) public over HTTPS | ⛔ live check redirects from `sella.app` to `hellosella.com` and `/privacy` returns 404 |
| Terms URL (`/terms`) public over HTTPS | ⛔ resolves to `/terms-index`, not the app terms route |
| Account deletion in app and on the web (`/delete-account`) | ✅ app/source route · ⛔ current public URL returns 404 |
| Data safety form | ⚠️ code-evidence draft created in `docs/store/DATA_SAFETY_DRAFT.md` · ⛔ owner verifies deployed flows, provider settings, categories, and final answers |
| Content rating questionnaire | ⛔ owner |
| Store listing draft | ✅ `docs/release/store-listings/google-play.md` |
| Feature graphic 1024×500, phone screenshots | ✅ prepared locally (4 phone screens + feature graphic; see `store-assets/README.md`) · ⛔ owner review/upload and native-build comparison |
| Store billing isolation | ✅ `VITE_IS_STORE_BUILD` uses the non-checkout flow in code/tests · ⛔ set it to `true` in each store release build and verify the installed binary |
| Reviewer test account | ⛔ owner creates one in production |
| Internal testing track | ⛔ owner |

### Apple App Store

| Item | State |
|---|---|
| Bundle id `com.sella.app`, iOS 15 deployment target | ✅ |
| Build with Xcode 26 / iOS 26 SDK | ⛔ needs a Mac |
| Usage strings accurate | ✅ (camera/photos only when the user attaches a file) |
| `ITSAppUsesNonExemptEncryption` | ✅ `false` in Info.plist (HTTPS and SHA-256 only); owner confirms in App Store Connect |
| Privacy manifest (`PrivacyInfo.xcprivacy`) for the app | ⚠️ provisional plist draft passes syntax validation but is not in the Xcode project · ⛔ owner confirms declarations and each shipped SDK/plugin |
| App Privacy form | ⚠️ code-evidence draft created in `docs/store/DATA_SAFETY_DRAFT.md` · ⛔ owner verifies final binary, SDKs, and provider configurations |
| App icon 1024×1024 opaque | ✅ `AppIcon-512@2x.png` is 1024×1024, now without alpha |
| Screenshots 6.9"/6.5"/6.1" | ✅ prepared locally · ⛔ compare with final native build; provide 13-inch iPad capture if iPad is supported |
| Store billing isolation | ✅ `VITE_IS_STORE_BUILD` uses the non-checkout flow in code/tests · ⛔ set it to `true` in the archive build and verify the installed binary |
| Public legal and account deletion URLs | ⛔ `/privacy` and `/delete-account` return 404; `/terms` resolves to `/terms-index` |
| No in-app purchase of digital subscriptions on iOS | ✅ checkout stays on the web (`VITE_IS_NATIVE_APP=true`); owner should confirm this matches App Review guidance for their case |
| Reviewer demo account and notes | ⛔ |
| TestFlight build | ⛔ |

---

## 10. Owner actions (cannot be done from the repository)

1. `main` was fast-forwarded and pushed at `e4e7acd`; GitHub Actions run
   `46900808904` passed. GitHub created no deployment record, but external
   hosting automation remains unverified. The live legal URLs still fail, so
   confirm the actual host/domain and verify those routes before launch.
2. Complete the staging-first migrations, edge-function deployments, and
   read-only SQL checks in `docs/release/LAUNCH_RUNBOOK.md`; only then repeat
   the approved changes in production.
3. Confirm production payment settings and redeploy `test-payment-confirm`;
   set `APP_ENV=production`, `PAYMENT_MODE=live`, and
   `ENABLE_TEST_PAYMENTS=false`.
4. Approve the legal/privacy wording and the evidence-based Play/App Privacy
   drafts; resolve the open provider, analytics, retention, and deletion
   questions before submitting declarations.
5. Set the real public business e-mail and approved web environment values,
   deploy the reviewed build, and verify `/privacy`, `/terms`, and
   `/delete-account` over public HTTPS.
6. Run the full shop-day test on physical Android and iPhone devices, including
   offline sync, and resolve failures. Complete signing, internal testing,
   TestFlight, reviewer access, store declarations, and screenshot/native-build
   checks.
7. Approve any store submission or rollout explicitly. Do not invent business
   details, credentials, signing values, or privacy declarations.

---

## 11. Ratings (out of 10, evidence in §§3–8 and the launch-pass results below)

| Category | Before | After | Basis |
|---|---|---|---|
| UI design | 5 | 8 | targeted shop-owner screens use semantic tokens; checked at 360/375 px; native rendering remains unverified |
| User experience | 4 | 8 | core flows and narrow layouts improved; nine marketing routes now support Kinyarwanda and English |
| Graphics and branding | 6 | 8.5 | 17 store PNGs prepared from the running app and official brand assets; native-build fidelity and owner approval remain |
| Functionality | 5 | 7.5 | core sale, stock, settings and deletion flows verified in a browser |
| Code quality | 4 | 8 | strict TypeScript; date-format regression tests; targeted color literals replaced with shared tokens; 11 brand/payment literals remain in the reviewed shared-render set |
| Security | 6 | 7.5 | 0 production advisories, fail-closed test payments, raw-body webhook; live database not verified |
| Performance | 5 | 8 | bundle 112 → 17 MB; web/store main chunks 462.46/424.39 kB; PDF generation lazy-loaded; no size warnings, but no device timings |
| Accessibility | 4 | 7.5 | zoom, labels, names, contrast, text size, and 44 px targets; no screen-reader testing |
| Mobile compatibility | 5 (web at phone width) · **unverified** on devices | 8 (web at 360–375 px) · **unverified** on devices | shop-owner screens and marketing headers checked in Chromium; no native emulator, simulator, or device run |
| Production readiness | 4 | 6.5 | CI, store assets, drafts, localization, and owner runbook prepared; public legal URLs currently fail, and production configuration, native/device validation, and approvals remain |

### Launch-readiness pass — 2 December 2026

The ratings above are repository-preparation scores, not release approval. A
10 means the item has been verified for release; a high score does not waive
the owner actions below or in the runbook.

Completed in this pass:

- Added `.github/workflows/ci.yml` for pull requests and pushes to `main`, using
  Node 22/npm caching and the typecheck, lint, test, build, and i18n checks.
- Created 17 RGB PNG store assets: four 1080×1920 Google Play phone screens,
  one 1024×500 feature graphic, and four-screen sets at Apple's 6.9", 6.5",
  and 6.1" Dynamic Island sizes. File dimensions and byte sizes are recorded
  in `store-assets/README.md`. These are responsive web captures, not native
  binary screenshots.
- Added code-evidence drafts for Google Play Data Safety and Apple App Privacy,
  plus a provisional `ios/App/App/PrivacyInfo.xcprivacy`. The manifest was
  syntax-checked and deliberately not added to the Xcode project.
- Localized `/features`, `/benefits`, `/how-it-works`, `/pricing`, `/download`,
  `/about`, `/contact`, `/support`, `/faq`, and the marketing shells for
  Kinyarwanda and English. `node scripts/verify-i18n.js` exits successfully;
  it still reports 103 raw-string warnings elsewhere in the repository.
- Replaced literal colors with semantic design tokens on the targeted owner
  screens; the eight page files' 149 hex literals are now zero, and the
  directly rendered shared-component set was reduced from 236 to 11 remaining
  brand/payment literals.
- Added explicit Kinyarwanda date labels and regression tests, shortened the
  narrow-screen debts heading, and removed root `app.json`, which shadowed the
  `/app` entry screen when served by Vite.
- Added `VITE_IS_STORE_BUILD`; store builds now use the same no-external-checkout
  gates as native builds, while the web build keeps browser billing enabled.
  Added regression coverage for both flag values.
- PDF creation, PDF preview, and the native PIN entry page are now lazy-loaded;
  React/router/Dexie and PDF dependencies are split into bounded chunks. The
  web main chunk is 462.46 kB and the store main chunk is 424.39 kB.
- Added the owner-facing, ordered release steps and current official store
  requirement sources in `docs/release/LAUNCH_RUNBOOK.md`.

Verification performed for this pass:

- `npm run verify` — pass: typecheck, lint, 44 test files / 282 tests, and
  production build. The web main JS chunk is 462.46 kB (160.71 kB gzip); all
  chunks are below 500 kB and Vite emits no bundle-size warning. The build
  retains one non-size `localDb.ts` mixed static/dynamic import notice. A
  separate `VITE_IS_STORE_BUILD=true` build also passed with a 424.39 kB main
  chunk and no bundle-size warning. The generated `dist/` directory is 17 MB.
- Targeted PDF tests passed; Playwright/Chromium generated a report PDF and
  rasterized its first page through the lazy PDF.js import.
- Store-gating tests passed: `VITE_IS_STORE_BUILD=true` makes `isNativeApp()`
  true even when `VITE_IS_NATIVE_APP=false`, and both false leave the web
  checkout path available. `BillingPage`, `SubscribePage`, and
  `WebMomoCheckout` all use that gate.
- `node scripts/verify-i18n.js` — exit 0; 103 existing visible raw-string
  warnings remain outside the localized copy covered above.
- GitHub Actions CI on `main` commit `e4e7acd` — all steps passed
  (`npm ci`, typecheck, lint, tests, build, and i18n validation). GitHub also
  emitted a non-blocking Node.js 20 deprecation annotation for
  `actions/checkout@v4` and `actions/setup-node@v4`, which the runner forced to
  Node.js 24.
- `git diff --check` — pass.
- Playwright/Chromium — all nine marketing routes rendered in both `rw` and
  `en`; `/features`, `/pricing`, `/download`, and `/contact` were checked at
  360 px and 375 px with no horizontal overflow. Language controls and the
  public-shell menu button measured at least 44 px. `/app` loaded the shop
  entry screen after removing the conflicting root JSON file.
- Playwright against the production build — `/privacy`, `/terms`, and
  `/delete-account` each rendered their expected page locally with HTTP 200.
  The separate live-domain check still fails as recorded above; local routing
  does not prove that the deployed site is configured correctly.
- The eight populated owner screens were previously checked at 360 px and
  375 px with no horizontal overflow or browser errors; no production backend
  or credentials were used.

Still unverified or blocked:

- Staging and production database state, security migrations, edge-function
  configuration, and live payment mode; no backend changes were made.
- Public web deployment and HTTPS legal/account-deletion URLs.
- Live URL check on 2 December 2026: `sella.app` redirects to `hellosella.com`;
  `/privacy` and `/delete-account` return 404, and `/terms` lands on
  `/terms-index` rather than the app route. Source links exist, but the live
  destination/domain must be corrected and reverified after an approved deploy.
- Physical Android/iPhone shop-day behavior, offline sync, assistive
  technology, native screenshots, native signing, and iPad support decision.
- Real-device performance and accessibility; profile the app and test
  VoiceOver/TalkBack on supported devices before release.
- Final legal/privacy approvals, provider/analytics/retention answers,
  reviewer accounts, and store-console declarations.
- No store submission or direct production rollout was run. GitHub recorded
  no deployment after the authorized `main` push; external hosting must still
  be checked, and the live legal URLs currently fail.

---

## 12. Round 3 — customer entry and keyboard (8 December 2026)

| # | Finding | Fix |
|---|---|---|
| N18 | Checkout asked for the phone before the customer name | Name first (with label), then phone (`type="tel"`), required marks on credit sales |
| N19 | Customer suggestions were substring-only, case-sensitive to spacing/accents, no phone search, max 5, no keyboard use | `src/lib/customerSearch.ts`: ranked name/word/phone matching; `CustomerAutocomplete` is an ARIA combobox with arrow keys, Return, Escape, a "New customer" hint; 7 tests incl. 10,000 customers |
| N20 | Checkout suggestion list was clipped by its card (`overflow-hidden`), showing 2 rows | Customer card allows overflow |
| N21 | Customers screen: no search, rendered every row with an animation; adding an existing name silently replaced its phone | Search by name/phone, pages of 100, similar-name hint while typing, Save becomes Update, replacing a different phone asks first, phone must be 9 digits after the prefix |
| N22 | "Jean  Claude" and "Jean Claude" became two customers | Names are stored with single spaces (cloud + local) |
| N23 | On iOS, fixed bottom sheets and centred dialogs did not move above the keyboard (`resize: body` only shrinks the body) | Keyboard height → `--sella-keyboard-inset` / `--sella-vvh` (Capacitor events on iOS, `visualViewport` on the web); overlays stop at the keyboard, dialogs centre in the visible area and scroll; the focused field is re-revealed when the keyboard finishes opening |
| N24 | Inputs had a grey offset ring and no hover/invalid styling | Visible border + inner shadow before focus, brand border + soft halo on focus, `aria-invalid` red border, disabled fill, reduced-motion safe |

Verified in Chromium at 375 px on a local shop with 1,204 customers: search "jean" → 4 ranked results, "0788 333" → Jean Pierre, add-form recognises "jean  claude", checkout Arrow+Return picks Jean Claude and fills the phone, add-product sheet with a simulated 300 px keyboard ends at the keyboard edge with Confirm visible. `npm run verify` passes (58 files, 370 tests).

Not verified: real iOS/Android keyboards (needs a device or simulator run), VoiceOver/TalkBack.

Noted for the owner: cloud staff PINs are hashed with bcrypt (cost 10, unique salt) in `pin_credentials`, not PBKDF2; the privacy policy says "PBKDF2-derived PIN". bcrypt is an accepted choice, but the policy wording should match.

## 13. Round 4 — Inventory redesign (8 December 2026)

| # | Finding | Fix |
|---|---|---|
| N25 | Each product was a ~150 px card with its own price grid and buttons; on a phone about four fit per screen | One list card with 64 px rows: initial, name, price · category, stock with unit and a status label only when low/out. Tap a row to open the product sheet |
| N26 | "Low" counted out-of-stock items too; out of stock had no filter | `stockStatus` keeps Out and Low separate; summary tiles Low / Out / Slow are the filters, with counts |
| N27 | 40+ categories became a long chip row next to the status chips | Category dropdown plus a Sort dropdown (newest, A–Z, lowest stock, highest value) and a "x of y" result line with Clear filters |
| N28 | Edit sheet did not say which product it was editing, labels were not linked to fields, and the close button had no name | Product sheet titled with the product and its current stock; every field labelled; Escape and backdrop tap close it |
| N29 | Editing quantity "2.5" silently saved 2 (column is `INTEGER`) | `parseWholeQuantity` rejects it with an inline message; stepper (− / +) and a "Was 49 → +2" change line |
| N30 | No way to set the low-stock alert level outside a CSV import | "Alert at or below" field on add and edit (empty = default 3) |
| N31 | **Cashier mode leaked cost prices**: the edit sheet showed and saved the cost price | In cashier mode the sheet hides cost, margin and delete, and never sends `cost_price` |
| N32 | The page loaded inventory twice on every mount | One load, refreshed on `inventoryUpdated` |
| N33 | Delete confirmation was Kinyarwanda-only and did not name the product | Bilingual, names the product; delete lives in the product sheet (owner mode only) |

Logic is in `src/lib/inventoryView.ts` with 7 tests (status, summary, search, filters, sorting, parsing, 10,000-product timing).

Measured in Chromium (Vite dev server, 375 px) with 5,000 products in a local shop: reading inventory from IndexedDB 33 ms; search keystroke to painted rows 14–34 ms; 80 rows rendered, the next 80 load as the list end scrolls into view; JS heap 24 MB; no horizontal overflow at 320 px. Cold reload to first row was 3.3 s on the unbundled dev server — not measured on a production build or a phone. Edit flow verified: 2.5 rejected and nothing saved, +2 saved 51, stock value and cost totals moved by exactly 2 × price.

Not verified: 10,000 products in the browser (seeding through the real data layer runs at ~38 items/s; 10,000 is covered by the unit timing test), Supabase cloud mode with large inventories, real devices.

## 14. Round 5 — Inventory visual polish (8 December 2026)

Inventory only, modelled on the owner's reference (plain white surface, two figures, quiet list). Styles are scoped to `.sella-inv-*` in `index.css`; no shared component was changed.

- No cards: white page (light mode), header without a bottom border, hairline row separators inset past the avatar.
- Summary is two plain figures — Products (with units in stock) and Stock value (with profit and margin; cashier mode shows neither). 20 px figures with a smaller "FRW"; a 27,006,396,750 FRW total fits at 375 px without clipping. The reference's trend percentages were not copied: Sella has no data behind them.
- One row of soft status pills (All · Low · Out · Slow, with counts); 32 px pills with a 44 px tap area; the row fades at the edge instead of cutting off.
- Category reads as a small "All categories ▾" heading (native picker underneath); sort is a single icon (native picker underneath).
- Rows: round pastel initial, 15 px name with a small Low / Out tag beside it (as in the reference), 13 px price · category, quantity right-aligned in a fixed 64 px column.
- Product sheet grouped into Stock / Pricing / Details with 13 px labels, soft-filled 44 px fields, a single margin line instead of a coloured box, quiet Cancel and a trash icon instead of a red block. Name moves to the top when adding.
- Desktop: the same layout in a centred 52 rem column.

Checked in Chromium at 375 px (light and dark), 1280 px desktop; sheet checked in light and dark. `npm run verify` passes (377 tests).

## 15. Round 6 — glass system, product modal, summary cards (8 December 2026)

Supersedes parts of Round 5: the white Inventory page and the pill row are gone; Inventory now uses the shared glass surfaces and summary cards.

**Design system** (`src/index.css`, "SELLA GLASS SYSTEM" block; `src/components/ui/stat-card.tsx`)
- Glass tokens (`--g-*`) with three strengths: soft (cards, lists, stat cards — no `backdrop-filter`, so long lists stay cheap), bar (header, tab bar), strong (modals, popups, sheets — 28 px blur). Without `backdrop-filter` support the surfaces become opaque.
- Overlays dim and blur what is behind them (10 px). Ambient blue wash behind the app shell; no text is blurred.
- Tab bar: floating liquid-glass dock with a sliding selection indicator, a soft blur scrim under it so list content fades rather than collides, hidden while the keyboard is open. Desktop sidebar and top bar use the same hairline.
- `StatCard` / `StatGrid`: one card for every summary figure. Long figures step down a size instead of truncating; sub-lines wrap to two lines; on phones the alert cards use a tone dot instead of an icon tile so labels fit at 320 px.
- Reduced motion: tab indicator, modal and view-swap animations are disabled under `prefers-reduced-motion` (CSS rules; not emulated in a browser).

**Inventory product modal** (`src/components/inventory/ProductModal.tsx`, rules in `src/lib/productDraft.ts`)
- Tapping a product opens a centred glass modal with only real values: name, stock status, category, remaining quantity, selling price, description (if any), barcode (if any), date added. No empty rows.
- "Edit item" slides to a separate form: Basics (name, description, category, unit) · Pricing (selling, cost, profit per item) · Stock (quantity, low-stock alert level) · Codes & more (barcode, SKU, size/colour, brand, supplier, minimum wholesale order). Save returns to the info view, which re-renders from the saved item.
- Cancel, Escape, back and backdrop tap ask "Discard your changes?" when the form is dirty; a tap that starts inside the panel never closes it. Focus moves into the dialog, Tab stays inside it, and focus returns to the row on close.
- Sella has no expiry-date field and no separate stock-adjustment screen, so neither was invented; quantity stays editable in the form, with the safeguards below.

| # | Bug | Fix |
|---|---|---|
| N34 | **Editing a price could overwrite stock.** The edit form always sent the quantity it had loaded; a sale made while the form was open was silently undone | Edits send only changed fields (`buildUpdatePatch`); a price edit never touches quantity. Verified: stock moved 2 → 1 underneath an open form, price saved, stock stayed 1 |
| N35 | Changing quantity while stock moved elsewhere set a stale absolute value | Save is blocked once with "Stock changed while you were editing: it is now X"; the hint re-bases to "Was X → +n"; a second Save is deliberate |
| N36 | SKU, size/colour, brand, supplier, description and minimum order could only be set when adding a product | All editable in the edit form (cloud update still checks SKU/barcode uniqueness) |
| N37 | **Debts: the "customers" count beside the total was the loaded page** (max 50, and filtered by search) while the total was the whole ledger | `summarizeOpenDebts` counts every open debt, distinct customers (same phone counts once) and overdue amount/count by Kigali calendar day |
| N38 | Two "0 FRW" summary tiles above the "No debts" empty state | Debt summary shows only when something is owed |
| N39 | Stock value 27,006,396,750 FRW truncated at 375 px; alert labels clipped at 320 px | Adaptive figure size, wider value column, tone dots on phones |

**Summary cards** (real figures only): Inventory (Products, Stock value with profit · margin or "At selling price" in cashier mode, then Low / Out / Slow as tap-to-filter cards with an active-filter chip), Dashboard (Unpaid, Customers), Debts (Total debt with customers · debts, Overdue), Sales (Total sales, Received, Unpaid; three across when the column is wide — a container query, because the page is capped at 480 px on tablets). Staff already shows "N staff · M active" in its header, so no cards were added there.

**Tests:** `product-draft.test.ts` (9: only changed fields sent, price edit omits quantity, cashier mode never sends cost, text clean-up, validation), `debt-summary.test.ts` (2: ledger-wide counts, same person once, Kigali-day overdue). `npm run verify` passes: 61 files, 388 tests, production build.

**Browser checks** (Chromium, Vite dev server, local test shop with 5,000 products): 24 in-app routes at 320, 375, 768 and 1280 px — no horizontal overflow, no off-screen elements, no console errors, no clipped summary figures. Product modal: add (all fields persisted), view, edit, discard prompts (Cancel / Escape / backdrop), validation (blank name, −4 price, 2.5 quantity), cashier mode (cost, margin and delete hidden), delete (confirm, row removed), 320 × 640 (form scrolls, Save/Cancel stay visible), desktop, dark mode. Debts figures reconciled by hand with three seeded test debts (237,000 FRW, 2 customers, 118,500 FRW overdue).

Not verified: real iPhone/Android devices (blur cost, keyboard with the centred modal), Supabase cloud mode, screen readers, reduced motion in an emulator. Three "Test …" debts remain in the local test shop (deleting them needs the owner PIN).
