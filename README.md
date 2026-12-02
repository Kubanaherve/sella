# Sella

POS register, stock book and customer-credit (*ideni*) ledger for Rwandan shops,
with a public marketplace and shop storefronts. Kinyarwanda first, English
second, eight more languages for the shop UI.

Owners and cashiers use it at the counter on Android, iOS, the web (PWA) and a
desktop shell. Customers use the marketplace (`/marketplace`), storefronts
(`/store/:shopCode`) and order tracking (`/orders`).

> Status: the production-readiness work, its findings and what still blocks a
> store release are tracked in [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md).

---

## Features

- **Counter sales**: cash, MTN MoMo, Airtel Money, bank and split payments; credit
  sales create a debt; review step before saving; receipts as PDF, WhatsApp, SMS
  or 58/80 mm thermal print.
- **Customer credit**: debts with line items, partial payments, WhatsApp
  reminders with a PDF statement.
- **Stock**: units, cost and selling price, margins, low-stock filter, CSV/XLSX
  import (Pro), barcode scanners that type into the field.
- **Staff**: cashier accounts with shop code + 4-digit PIN, cashier mode that
  hides costs and deletes, owner-PIN gates.
- **Offline first**: sales are written to IndexedDB and synced through an
  idempotent outbox; conflicts are listed for the owner.
- **Marketplace**: shop storefronts, cart, pickup or delivery orders, seller
  order management.
- **Billing**: 7-day trial, Normal and Pro plans paid on the web (Paypack MoMo,
  Flutterwave cards). Native store builds do not sell subscriptions.

| Plan | Month | Year | Limits |
|---|---|---|---|
| Normal | 27,000 RWF | 270,000 RWF | 1 shop, 1 cashier |
| Pro | 48,500 RWF | 485,000 RWF | 3 shops, 5 cashiers, import, assistant, marketplace tools |

## Technology

| Layer | Stack |
|---|---|
| App | React 18, TypeScript, Vite 5, Tailwind 3, Radix primitives, lucide icons, sonner |
| Data | TanStack Query, Dexie (IndexedDB), Supabase JS |
| Backend | Supabase Postgres with row-level security, Deno edge functions (`supabase/functions`), Vercel functions (`api/`) |
| Native | Capacitor 8 (Android + iOS, app id `com.sella.app`), Electron shell (`desktop/`) |
| Tests | Vitest + jsdom + fake-indexeddb; SQL security tests in `scripts/security` |

## Project layout

```
src/
  pages/            one file per route (lazy-loaded except the PIN screen)
  components/       shared UI; ui/ holds the Radix primitives
  contexts/         Auth, Theme, Cart, AccountStatus providers
  db/               data layer: api.ts picks cloudApi.ts or localApi.ts; outbox.ts
  services/         billing, payments, outbox sync, push notifications
  lib/              pure helpers (money, phone, receipts, entitlements, i18n glue)
  i18n/             catalogue.json + locales; checked by scripts/verify-i18n.js
  server/           shared handlers used by Vercel functions and the dev server
  test/             Vitest suites
supabase/
  migrations/       SQL, applied in filename order
  functions/        edge functions (PIN login, registration, payments, webhooks)
android/, ios/      Capacitor native projects
api/                Vercel serverless functions (payments)
docs/               runbooks, design system, release notes
marketing/          social posts and lockups (not shipped in the app)
```

UI code calls `src/db/api.ts`, never Supabase or Dexie directly. That module
chooses the cloud or local implementation from `VITE_DATA_MODE`.

## Getting started

Requirements: Node 20 or 22, npm 10.

```bash
npm ci
cp .env.example .env
```

For an offline demo with no backend, set `VITE_DATA_MODE=local` in `.env`. The
in-app registration (`/app`, the native entry screen) works fully in local
mode; the web `/signup` page needs Supabase.

```bash
npm run dev        # http://localhost:8080
```

### Environment variables

`.env.example` lists every variable with comments. The groups:

| Group | Variables | Where they live |
|---|---|---|
| Client (bundled) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DATA_MODE`, `VITE_IS_NATIVE_APP`, `VITE_PUBLIC_SITE_URL`, `VITE_BUSINESS_EMAIL`, store links | Host build settings / `.env` |
| Server only | `SUPABASE_SERVICE_ROLE_KEY`, Paypack, Flutterwave, MTN/Airtel, WhatsApp, Resend, `CRON_SECRET` | Supabase function secrets and Vercel env — never prefix with `VITE_` |
| Safety switches | `APP_ENV=production`, `PAYMENT_MODE=live`, `ENABLE_TEST_PAYMENTS=false`, `ENABLE_REVIEWER_BYPASS=false` | Production must use exactly these values |

Never commit `.env`, keystores or `android/keystore.properties` (all ignored).

## Checks

```bash
npm run typecheck   # tsc on the app and the Vite config
npm run lint
npm test            # 278 tests
npm run build
npm run verify      # all four
node scripts/verify-i18n.js
```

`npm run test:rls` and `scripts/security/local-db.sh` run the row-level-security
checks against a throwaway Postgres; see `docs/security/RLS_TWO_SHOP_MATRIX.md`.

## Backend

1. Create a Supabase project and apply `supabase/migrations/` in order. The
   security migrations have an apply order in `docs/SECURITY_REMEDIATION_PHASE1.md`.
2. Deploy the edge functions (`supabase functions deploy <name>`) and set their
   secrets from `.env.example`.
3. Point the Paypack and Flutterwave webhooks at the URLs in `.env.example`.
4. Deploy the web app (Vercel: `vercel.json` rewrites every non-`/api` path to
   the SPA).

Details: `docs/PRODUCTION.md`, `docs/PAYMENTS_SETUP.md`.

## Android

Requirements: Android Studio, JDK 21, Android SDK 36.

```bash
npm run android:sync          # build web, cap sync, open Android Studio
npm run android:apk           # debug APK (not for Play)
```

Release bundle for Play: create an upload keystore outside the repo, add
`android/keystore.properties` (ignored) with `storeFile`, `storePassword`,
`keyAlias`, `keyPassword`, then:

```bash
npm run cap:sync
cd android && ./gradlew bundleRelease
```

Output: `android/app/build/outputs/bundle/release/app-release.aab`. Raise
`versionCode` in `android/app/build.gradle` for every upload. The app targets
API 36, which Play requires for new apps and updates from 31 August 2026.

## iOS

Requirements: macOS, Xcode 26 or later (App Store Connect requires the iOS 26
SDK since April 2026), an Apple Developer account.

```bash
npm run ios:sync              # build web, cap sync, open Xcode
```

In Xcode: select the team, keep bundle id `com.sella.app`, set
`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`, then Product → Archive →
Distribute to App Store Connect / TestFlight. Deployment target is iOS 15.

## Desktop

```bash
npm run desktop:dev           # Electron against the dev server
npm run desktop               # Electron against the built app
```

There is no packaged installer yet.

## Documentation

| Topic | File |
|---|---|
| Production readiness, findings, blockers | `PRODUCTION_READINESS.md` |
| Design system | `docs/DESIGN_SYSTEM.md` |
| Production setup | `docs/PRODUCTION.md` |
| Payments | `docs/PAYMENTS_SETUP.md`, `docs/AIRTEL_AND_MTN_PREP.md` |
| Security remediation | `docs/SECURITY_REMEDIATION_PHASE1.md`, `docs/security/` |
| Store submission | `docs/STORE_LAUNCH.md`, `docs/release/`, `docs/store/PLAY_ASSETS.md` |
| Testing | `docs/testing/` |

## Licence

Copyright © 2026 KUBANA Friend TECHNOLOGIES. All rights reserved.
