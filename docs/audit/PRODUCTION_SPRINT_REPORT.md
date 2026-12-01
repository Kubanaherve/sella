# Sella Production Sprint Report (1A + 2A)

Date: 30 November 2026  
Scope: Production sprint — highest-impact fixes. Not a full redesign of every route.  
Native billing: Store-safe web-only (no Apple IAP / Google Play Billing).  
**Nothing was published or submitted to any store.**

## 1. Screen inventory

See [PRODUCTION_SPRINT_INVENTORY.md](./PRODUCTION_SPRINT_INVENTORY.md). Summary:

| Status | Count (approx.) |
|--------|-----------------|
| FIXED this sprint | Auth, Debts, Sales, Inventory, Settings, Billing, Subscribe/native notices, POS share/receipt feedback, notifications system |
| PASS (meets sprint bar / unchanged) | Dashboard, Clients, Inbox, More, Staff, marketing, marketplace (not expanded), legal pages, admin |
| BLOCKED | Signed AAB/IPA/MSIX, public privacy HTTPS deploy, full 10-language parity, device WhatsApp/PDF matrix |

## 2. Implemented improvements

### Notifications (Stage 1)
- Glass Sonner theme (`src/components/ui/sonner.tsx` + `index.css`)
- Central `notify` helper (`src/lib/notify.ts`) with duration tiers + `shareResult` honesty
- Removed unused Radix `<Toaster />` dual system from `App.tsx`
- Migrated critical surfaces: Auth, Debts, Sales, Inventory, SaleComplete, Settings, Billing, AccountStatus, ProMembership

### Auth / Settings / Billing (Stage 2)
- Auth loading state polished (clear wait copy EN/RW)
- Settings + Billing key copy EN+RW via `ui()`
- Native Billing explains browser-managed subscription (no in-app purchase CTA)

### Idéni + PDF (Stage 3)
- `debtPaymentAckMessage` EN/RW with name, amount paid, remaining balance
- Currency wording FRW → RWF in customer message helpers
- Payment recorded **before** any WhatsApp offer; WhatsApp is an explicit toast action (no auto-send)
- Share toasts distinguish shared vs downloaded; cancel is silent

### Subscription / POS / Nav (Stage 4)
- PricingCards already store-safe on native (verified PASS)
- POS confirm controls already ≥52px (`sella-btn-confirm`); duplicate-submit guard retained in PaymentModal
- Marketplace not expanded; nav left intact (no empty gaps introduced)

## 3. Store readiness (no approval guarantee)

### Google Play
| Item | Status |
|------|--------|
| External MoMo blocked on native | PASS (existing + tests) |
| `accountHost()` plain text (no https buy links in compliance copy) | PASS |
| Signed AAB / Play Console upload | BLOCKED |
| Feature graphic / screenshots | WARNING (assets missing per prior readiness doc) |
| Privacy public URL | WARNING / BLOCKED until production deploy |

### Apple
| Item | Status |
|------|--------|
| No in-app Paypack checkout | PASS |
| Reader-style manage-on-web copy | PASS / FIXED clarity |
| StoreKit / IAP | BLOCKED (out of sprint) |
| Signed IPA / TestFlight | BLOCKED |
| Privacy nutrition labels / demo account | WARNING |

### Microsoft
| Item | Status |
|------|--------|
| Electron shell | PASS (dev) |
| Signed MSIX | BLOCKED |

### Web / PWA
| Item | Status |
|------|--------|
| Paypack MoMo/Airtel checkout | PASS (preserved) |
| Production build + PWA SW | PASS (this sprint) |
| Manifest `background_color` | PASS (`#000000` from prior launch work) |

## 4. Verification run

| Command | Result |
|---------|--------|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` | 247/247 pass (incl. store-monetization + debtPaymentAck) |
| `npm run build` | Pass |
| `npx cap sync` | Pass (android + ios) |

## 5. Outstanding / manual QA still required

- Device cold-start: Android / iOS splash → Auth → PIN
- Record Idéni payment → confirm balance → optional WhatsApp (do **not** message real customers)
- Generate/share PDF on native share sheet vs web download
- Switch EN ↔ RW on Settings, Billing, Debts, Sales, Inventory
- Cashier POS sale + receipt share on small phone
- Reviewer demo shop + public `https://…/privacy` before store submission
- Remaining non-critical toast literals (~200 call sites) still mixed RW/EN — migrate gradually to `notify` + catalogue

## 6. Explicit non-claims

- Not every route was visually redesigned.
- Store approval is not guaranteed or claimed.
- Application was not published or submitted.
