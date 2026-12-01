# Sella Production Sprint — Screen Inventory

Status legend: **PASS** (meets sprint bar) · **FIXED** (improved this sprint) · **BLOCKED** (external dependency)

Store-safe billing baseline (Stage 0): Verified. Native apps must not open Paypack/MoMo checkout. Web/PWA keep Paypack. No Apple IAP / Play Billing this sprint. Compliance tests in `src/test/store-monetization-compliance.test.ts`.

| Path | Screen | Status | Notes |
|------|--------|--------|-------|
| `/` | Landing (web) / Auth (native/desktop) | FIXED | Auth polish + notify |
| `/app` | Auth | FIXED | Auth polish |
| `/login` | Login | PASS | Existing; minor notify if touched |
| `/signup` | Signup | PASS | |
| `/forgot-password` | Forgot password | PASS | |
| `/reset-password` | Reset password | PASS | |
| `/dashboard` | Dashboard | PASS | |
| `/debts` | Debts / Idéni | FIXED | Messages, share honesty, EN+RW toasts |
| `/sales` | Sales | FIXED | Notify + empty-state i18n |
| `/inventory` | Inventory | FIXED | Notify + subscription toast EN+RW |
| `/new-sale` `/add-debt` | POS / sale | FIXED | Touch + notify + duplicate guard |
| `/clients` | Clients | PASS | |
| `/inbox` | Inbox | PASS | |
| `/more` | More menu | PASS | Nav integrity preserved |
| `/assistant` | Assistant (Pro) | PASS | |
| `/staff` | Staff | PASS | |
| `/account` `/settings` | Settings | FIXED | EN+RW |
| `/billing` | Billing | FIXED | EN+RW + store-safe clarity |
| `/subscribe` | Subscribe | FIXED | Native vs web clarity |
| `/receipt-settings` | Receipt settings | PASS | |
| `/sync-conflicts` | Sync conflicts | PASS | |
| `/notifications` | Notifications | PASS | |
| `/import-customers` | Import customers | PASS | Pro gated |
| `/import-inventory` | Import inventory | PASS | Pro gated |
| `/orders-manage` | Merchant orders | PASS | |
| `/admin` `/admin/payments` | Superadmin | PASS | |
| `/marketplace` etc. | Public marketplace | PASS | Not expanded |
| Marketing `/features`… | Marketing | PASS | PricingCards native check |
| `/privacy` `/terms` `/delete-account` | Legal | PASS | Public URL deploy BLOCKED |
| Store builds AAB/IPA/MSIX | Distribution | BLOCKED | Signing / store accounts |
