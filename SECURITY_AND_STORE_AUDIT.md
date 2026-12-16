# Sella — security, privacy, forms and store-readiness audit (8 December 2026)

Scope: the code in this repository (React/Vite web app, Capacitor iOS/Android shells, Electron desktop, Supabase migrations and Edge Functions). Nothing was run against the production or staging databases, and no Edge Function was deployed. "Tested" means an automated test in this repository or the local database test below passes; "read" means established by reading the code only.

This is not a certification. A real deployment can differ from the repository (see A18), so the server-side items marked "not deployed" are not in effect until deployed and checked.

Status key: **Fixed** (changed and tested; takes effect with the next app release) · **Fixed, not deployed** (server code changed and tested locally; needs deploying) · **Owner action** (needs credentials, a decision or legal input) · **Open** (not changed) · **By design** (documented).

## Architecture inspected

| Layer | What it is |
|---|---|
| Client | React 18 + TypeScript + Vite, Tailwind, Radix Dialog, TanStack Query, Dexie (IndexedDB) |
| Data modes | `local` (all data in IndexedDB on the device, no server) and `cloud` (Supabase Postgres with RLS, plus an offline outbox) |
| Auth (cloud) | Phone + 4-digit PIN through the `pin-login` Edge Function → server-side bcrypt check (`sella_check_pin`) → one-shot Supabase password session. Email/WhatsApp OTP at registration and PIN reset. Staff (cashiers) have their own Supabase users with `app_metadata.role = cashier`, and their access is bound to their current session id |
| Auth (local) | PIN hash stored in IndexedDB (now salted PBKDF2, see A5) |
| Native | Capacitor 8 (iOS deployment target 15.0; Android min 24, target/compile 36). Electron desktop |
| Payments | MTN MoMo / Airtel via Paypack (the live path), Flutterwave cards and mobile money (Edge Functions with webhooks). A direct MTN Collections API path exists in code but is not usable (§Payments) |
| Email / messaging | Resend (email), Twilio WhatsApp (OTP) |
| Analytics | Google Analytics loader for marketing pages only, active only when `VITE_GA_MEASUREMENT_ID` is set (not set in `.env` or `.env.staging`) |

## Findings, most severe first

| # | Priority | Finding | Status |
|---|---|---|---|
| A1 | Critical | Privacy Policy stated things the app does not do (PBKDF2 server PINs, IndexedDB encryption, "strictly comply", PCI certification of partners, crash logs, "purged within 72 hours") | **Fixed** — rewritten from the code; legal review still required (§Privacy) |
| A2 | High | A cashier login can read `cost_price` (and therefore margins) through the API: `inventory_items`, `sales` and `debt_items` grant cashiers SELECT on every column. The app hides cost; the database does not. Confirmed by the isolation test ("KNOWN A2") | **Open** — design in §Security |
| A3 | High | In-app cloud account deletion did not re-verify the owner (typing DELETE was enough; the function accepted any session, including a cashier's) | **Fixed, not deployed** — owner PIN required and checked on the server with the lockout; staff logins refused |
| A4 | High | `delete-account` ignored every delete error, then deleted the login — a failure left data behind with no account to request deletion from | **Fixed, not deployed** — every step checked; login removed only after all data is gone; retry-safe |
| A5 | High | Local-mode PINs were unsalted SHA-256 with no attempt limit | **Fixed** — salted PBKDF2-SHA256 (210,000 rounds), old hashes upgraded on next sign-in; 8 wrong PINs in 15 min locks for 15 min (login, owner PIN, staff) |
| A6 | Medium | `pin-login` limits attempts per phone (8 / 15 min, fail-closed) but not per client, so one PIN can be tried against many phones | **Open** — needs the client-IP header confirmed on the real platform first (§Security) |
| A7 | Medium | Server PIN hashing is bcrypt (cost 10, per-PIN salt), not PBKDF2 as the brief specifies. bcrypt is an accepted password hash | **Owner action** (decision). Local PINs now use PBKDF2 |
| A8 | Medium | Audit log covers sales, payments, debts and refunds (written by `SECURITY DEFINER` functions; users can only read it — tested). It does not record sign-ins, failed logins, PIN resets, product edits, stock changes outside sales, or staff changes, and its rows are deleted with the account | **Open** |
| A9 | Medium | ~90 form fields had no label tied to the field | **Fixed** — every data-entry field now has a connected visible label (§Forms) |
| A10 | Medium | `pin-login` reveals whether a phone has an account (404 vs 401). Registration also has to reveal this, so the gain from hiding it is small | **Open** (not changed) |
| A11 | Medium | Cashier Mode on the owner's device is a UI mode inside the owner's session; it cannot stop API calls from that device. Real separation is the staff accounts | **By design** — documented |
| A12 | Medium | Privacy contact was a personal student email; NCSA registration as data controller (Law 058/2021) not evidenced | **Partly fixed**: the contact is now the company email on the RDB certificate (hervekubana.dev@gmail.com). NCSA registration is still an owner action |
| A13 | Medium | Account deletion removes all records immediately, including Sella's own subscription-payment records, which Sella may need to keep for tax/accounting. Merchants may also have record-keeping duties | **Owner action** (legal decision) — the policy now states current behaviour honestly |
| A14 | High | No Google or Apple sign-in exists | **Not implemented** — needs credentials and a product decision (§Sign-in) |
| A15 | Low | `pin-login` returns internal error messages on 500 | **Open** (fixed in `delete-account` and `update-pin`) |
| A16 | High | **Every cloud shop is published in the public marketplace with no opt-in.** `list_marketplace_storefronts()` and `list_marketplace_catalog()` are callable without signing in and return each shop's owner name, address, description and images, and every in-stock product with selling price and quantity (stock levels are visible to competitors) | **Owner action** — now disclosed in the Privacy Policy and Terms; recommend an opt-in setting (§Privacy) |
| A17 | Medium | Card number and CVV pass through Sella's `flutterwave-card-charge` function (then encrypted for Flutterwave). They are not stored or logged, but this puts Sella's server in PCI DSS scope | **Owner action** — recommend Flutterwave's hosted/inline checkout so card data never reaches Sella's server |
| A18 | Medium | **The migrations cannot rebuild the database from empty.** The five `202601*` migrations and `20261112000000_saas_workspaces_billing.sql` conflict with `20261111000000_v2_normalized_empty.sql`; `20261112050000` uses `debt_items.cost_price`, which no migration adds; `profiles.pin_hash` is NOT NULL in the migrations but sign-up leaves it empty. Production must therefore differ from the repository; disaster recovery and new environments are at risk | **Open** — export the production schema (`supabase db dump --schema-only`) and commit a baseline migration |
| A19 | Medium | `update-pin` checked the current PIN with no attempt limit: a stolen session could try all 10,000 PINs | **Fixed, not deployed** — same lockout as the owner PIN (8 / 15 min, fail-closed) |
| A20 | Medium | If the `workspaces` table exists in a database (from the conflicting migration), its `ON DELETE RESTRICT` foreign key blocks deleting any login | **Fixed, not deployed** — `delete-account` removes those rows first; harmless where the table is absent |
| A21 | Low | Marketing copy claimed "certified PDF balance sheets with official digital stamps"; nothing certifies them | **Fixed** — now "PDF reports with your shop's stamp" in all languages |
| A22 | Medium | Owners had no way to change their PIN in the app: the Change PIN card was dropped from the Account page on 22 Nov 2026 (commit cf9473c), leaving only "Forgot PIN". The account-deletion page subtitle also claimed "Apple App Store (Guideline 5.1.1) & Google Play Data Safety Compliance" | **Fixed** — Change PIN is back in Settings (current PIN checked with the 8-try lockout; server errors 401/429 shown as "wrong PIN" / "locked for N minutes"); the subtitle now says what the page does |
| A23 | Critical | Web checkout showed "Payment confirmed" for any reference starting `MTN-SANDBOX-` without asking the server | **Fixed** — removed; the success screen now loads the payment from the server and shows documents only once the server has confirmed it |
| A24 | High | A shop could edit its own pending `subscription_payments` row: policy `sub_pay_update_pending_proof` only kept the status at `pending`, so amount, plan, payment method and references could be changed before the provider confirmed | **Fixed, not deployed** — trigger `subscription_payments_guard` (migration `20261208130000`): from the app only the proof image of a pending payment can change; tested |
| A25 | High | The website's `/api/payments/*` (Vercel) MTN route: in MTN sandbox mode the test number got an in-memory "SUCCESSFUL" after 2.5 s, the status route then marked the payment completed and unlocked the plan with the service-role key, and a real request charged a fixed "100" (default currency EUR) instead of the plan price. It only fails today because the database refuses `payment_method = 'mtn_momo'` | **Fixed** — no fake approvals; the real plan price is requested; a sandbox or test provider can never unlock a plan; the route only reads Paypack/Flutterwave payments and leaves them to their signed webhooks (`direct-momo-safety` test) |
| A26 | High | iOS/Android apps told users to pay outside the store ("How to pay in 3 easy steps: open sella.app… pay with MTN MoMo", "Renew from RWF 27,000/month"). Apple 3.1.1 / 3.1.3(f) and Google Play's Payments policy reject that | **Fixed** — phone apps show plan status and "Check status" only: no prices, payment methods, web address or links (`store-payment-wording` test). The website keeps its checkout |
| A27 | Medium | PIN-reset codes could be sent to any email or WhatsApp number typed in, not only the one on the account (spam/cost abuse; no account access) | **Fixed, not deployed** — `send-email-otp` and `send-whatsapp-otp` send reset codes only to the account's own email/phone and answer the same either way |
| A28 | Medium | Subscription payments had no numbered invoice or receipt, and no way to find past documents by date | **Fixed, not deployed** — numbered invoices and receipts issued by the database on confirmation (§Billing documents) |

Verified as sound in this pass (read, and where noted tested): server-side PIN lockout 8 attempts / 15 min that fails closed when the limiter is down; owner-PIN RPC (`verify_owner_pin`) rate-limited on the server — **tested**: locks after 8 wrong PINs, refuses the right PIN while locked, does not affect other shops, refuses cashiers; `pin_credentials`, `sella_check_pin`, `sella_set_pin`, `check_auth_rate_limit` not reachable by users — **tested**; OTP codes expire after 10 min with 5 tries and sending is capped; the store-reviewer OTP bypass is off unless explicitly enabled; **tenant isolation — tested** (51 checks, §Isolation test); cashier access bound to the current session id — **tested**; **no secrets in tracked files or git history** (`.env*` ignored, only `.env.example` tracked; pattern scan for Supabase service keys, Resend, Flutterwave, AWS, Google API keys, private keys — nothing to rotate); Android requests only `INTERNET`; iOS has a privacy manifest and accurate purpose strings for camera and photos; card details are not stored or logged.

## Security

### Changed in this pass

| Change | Files | Tests |
|---|---|---|
| Local PINs: salted PBKDF2-SHA256, 210,000 rounds, constant-time compare; legacy hashes still accepted and upgraded on next successful check | `src/lib/pin.ts`, `src/db/localApi.ts`, `src/lib/staff.ts` | `src/test/pin-security.test.ts` |
| Local lockout: 8 wrong PINs in 15 min locks that bucket (`login:<phone>`, `owner:<profile>`, `staff:<id>`) for 15 min; lock message shown in login, owner-PIN and change-PIN flows | `src/lib/pinLockout.ts`, `src/lib/ownerGate.ts`, `src/components/ChangePinCard.tsx` | `src/test/pin-security.test.ts` (incl. a real local login refusing the right PIN while locked) |
| `delete-account`: owner PIN required (server lockout, fail-closed), staff refused, every step checked, profile deleted last, login removed last, receipts listed past the first 100 files, blocking `workspaces` rows removed, no internal errors returned | `supabase/functions/delete-account/index.ts`, `supabase/functions/_shared/accountDeletion.ts`, `supabase/functions/_shared/ownerPinGate.ts` | `src/test/account-deletion.test.ts`; deletion order checked against real foreign keys in the isolation test |
| `update-pin`: current-PIN check under the owner-PIN lockout | `supabase/functions/update-pin/index.ts`, `supabase/functions/_shared/pinAuth.ts` | `src/test/account-deletion.test.ts` |
| Settings and `/delete-account` send the owner PIN; failures shown in the shop's language | `src/pages/Settings.tsx`, `src/pages/DeleteAccountRequest.tsx`, `src/services/billing.ts` | typecheck |

Honest limit of the local lockout: it lives in the device's storage. Someone who wipes the app's storage resets it, but that also erases the local shop. Cloud logins are limited on the server and are not affected by clearing the app.

**Deploying** (owner): `supabase functions deploy delete-account update-pin` on staging, test deletion with a throwaway account and a wrong-PIN lockout, then production. The app change (Settings sends the PIN) must ship together with the function, or in-app cloud deletion will fail with "Enter your 4-digit PIN". Deno is not installed on this machine, so the function entry files were not type-checked; the shared logic they use is.

### A2 — cashier cost visibility (design, not implemented)

Postgres column privileges cannot tell owners and cashiers apart (both are the `authenticated` role), so the fix has to move cashier reads off the tables:

1. Drop the `*_cashier_read` policies on `inventory_items`, `sales` and `debt_items`.
2. Add `SECURITY DEFINER` functions (or `security_barrier` views) that return those rows for `sella_tenant_owner_id()` without `cost_price`.
3. In `src/db/cloudApi.ts`, route cashier sessions to them (`listInventory`, barcode/SKU lookup, sales and debt lists, reports).
4. Realtime subscriptions on these tables stop working for cashiers; they would need polling or a broadcast channel.

This touches every cashier read path and needs a live cashier session to verify, so it was not changed blind. `scripts/db-isolation-test.sh` will turn the "KNOWN A2" line into a pass/fail check once done.

### A6 — per-client throttle on `pin-login`

Supabase Edge Functions sit behind a proxy; the first `X-Forwarded-For` entry can be set by the caller, and the trusted hop is platform-specific. A wrong choice either makes the limit trivially bypassable or puts every user behind one proxy IP into one shared bucket (a self-inflicted lockout). Next step: log the forwarding headers from a test function on staging, pick the trusted value, then count failed PINs per IP (for example 50 per 15 min, to allow carrier-grade NAT).

### Isolation test

`bash scripts/db-isolation-test.sh` builds a throwaway local Postgres (no network, no Supabase project), applies the migrations with the A18 workarounds, and runs `supabase/verification/tenant_isolation_behaviour.sql` in a transaction that is rolled back. Result on 8 Dec 2026: **54 checks passed, 0 failed, 1 known (A2)**. It acts as two owners, a cashier of each shop, a cashier on a revoked session, and an anonymous visitor, and checks:

- each owner sees and changes only their own products, customers, sales, staff, audit rows, profile and subscription; IDOR by id and moving rows into another shop are refused;
- no self-promotion to super-admin, no self-upgrade to a paid plan, no completed payment written by the user;
- audit log cannot be inserted, edited or deleted by users;
- PIN hashes, OTP codes, the rate limiter and the lockout counters are out of reach;
- an owner cannot attach another shop's cashier or hand their staff to another shop;
- `create_sale_order` refuses another shop's product id and the other shop's stock is unchanged;
- owner-PIN lockout after 8 wrong tries, per shop;
- cashiers read only their shop, cannot change prices, products, customers, sales, staff or the owner profile, and get `forbidden` from the owner-PIN check; a revoked session sees nothing;
- anonymous users read and write nothing;
- deleting a fully linked shop in the `delete-account` order hits no foreign-key error and leaves the other shop untouched.

Limits: it runs on the repository's migrations, which do not match production exactly (A18), and on stand-ins for Supabase's `auth` schema. `scripts/staging-two-shop.mjs` runs similar checks against the real staging project; it creates test accounts there, so it needs the owner's go-ahead.

## Privacy

`src/pages/PrivacyPolicy.tsx` and `src/pages/LegalTerms.tsx` were rewritten or extended from what the code does: the two storage modes, each category of data, each service provider and what it receives, the public marketplace, card data passing through the server, storage possibly outside Rwanda, security measures that were tested, immediate deletion and backups, rights under Law Nº 058/2021, and the NCSA as the authority to complain to. They make no compliance or certification claim and invent no address or registration number (the registered name and address are the ones already in `src/lib/company.ts`).

**Before release, a lawyer must review**, and the owner must decide or supply:

1. Whether a named data protection officer is required (the privacy contact is now the company email on the RDB certificate).
2. Registration with NCSA as data controller/processor under Law 058/2021, and the legal basis for each processing purpose.
3. Cross-border transfer: Supabase's region for the production project, and the transfer basis or authorisation Law 058/2021 requires.
4. Retention (A13): whether Sella must keep subscription-payment records after account deletion, for how long, and how merchants are told about their own record-keeping duties. If records are kept, `USER_SCOPED_TABLES` in `supabase/functions/_shared/accountDeletion.ts` changes and the policy changes with it.
5. Backup retention period on the Supabase plan in use (the policy currently says copies remain "until those backups expire").
6. Marketplace (A16): whether listing should be opt-in. Recommended: a "Show my shop in the marketplace" switch, off by default for new shops, with `list_marketplace_*` filtering on it.
7. Breach-notification commitment wording and timeline.
8. Refund and "no refund on deletion" terms, liability wording, and governing-law clause.
9. Controller/processor roles for merchants' customer data (the policy says the merchant decides what is recorded).

Account deletion vs record retention, as built today: deleting a cloud account removes the login, all shop records, staff logins, subscription records, uploaded receipts and the audit log at once; nothing is retained by Sella except in provider backups until they expire. A device-only shop never reaches the server. Nothing is retained "for legal reasons" today; if that changes, the Privacy Policy, the Terms and the Google Play Data safety deletion answers must change together.

## Forms

- New `src/components/ui/field.tsx`: visible label tied to the control, required marker, hint/error linked with `aria-describedby`, `aria-invalid` on error, error announced (`role="alert"`). Tested in `src/test/field-a11y.test.tsx` (the test caught a dangling hint reference, fixed).
- 29 captions that were already on screen but not connected are now tied to their fields (shop profile, store checkout, staff, support, record sale, kitchen, receipt settings, deletion page); a check confirmed each label points at the field directly after it (one wrong pairing found and fixed).
- Fields that had only a placeholder now have visible labels: PIN dialogs (owner PIN, change PIN, clear-history PIN), card payment, EBM buyer, Forgot PIN, sign-in phone and code, checkout discount / payment amount / MoMo reference, WhatsApp receipt number, import column mapping, admin unlock.
- Placeholders say what to enter ("Enter product name (e.g. Rice 10 kg)", "Scan or enter barcode", "Enter selling price", "0788 123 456", "Enter PIN"); phone fields use `type="tel"` and `autoComplete`; the owner-PIN and change-PIN dialogs now submit with Enter.
- Search and chat boxes keep their icon + placeholder and have an accessible name instead of a visible caption.

Not re-done here: keyboard-aware sheets and next-field focus (done in earlier rounds), and a manual screen-reader pass on a phone.

## Sign-in with Google and Apple (A14) — not implemented

Nothing was added, because it cannot be done honestly without credentials and a test of the real flow. What it needs:

**Decision first — how social sign-in fits the PIN model.** Sella identifies a shop by phone + PIN and keeps the PIN as the counter lock. Recommended: Google/Apple sign-in *links to* an existing shop (matched by verified email, confirmed with the shop's PIN once), and new shops still register a phone and PIN. This avoids a second, PIN-less way into a shop.

**Apple guideline 4.8.** Sella has no third-party login today, so Sign in with Apple is not required now. Adding Google sign-in to the iOS app makes an equivalent option required; Sign in with Apple satisfies it. Apple also requires that an account created with Sign in with Apple can be deleted in the app (5.1.1(v), already met) and that Sella handles the private-relay email.

**Credentials and configuration needed (owner):**

| Item | Where |
|---|---|
| Google OAuth clients: Web, iOS and Android (Android needs the SHA-1/SHA-256 of the upload and Play signing keys) | Google Cloud Console, project with an OAuth consent screen (verified if sensitive scopes are used; name + email do not need it) |
| Apple: Sign in with Apple capability on `com.sella.app`, a Services ID (web), a Sign in with Apple key (.p8, key ID, team ID), the return URL `https://<project>.supabase.co/auth/v1/callback`, and an email relay domain registered for private-relay mail (Resend sending domain) | Apple Developer account |
| Supabase: enable Google and Apple providers, add all client IDs, set redirect URLs (`sella://` deep link for native, the web origin for web) | Supabase dashboard (staging first) |
| Native plugin for Capacitor (for example `@capacitor-community/apple-sign-in` and a Google sign-in plugin) and `signInWithIdToken` with a nonce: raw nonce to Supabase, SHA-256 of it to Apple | App code |
| Server: an Edge Function that links the provider identity to a shop after PIN confirmation; nothing trusts a client-supplied email | Edge Function + migration |

Testing that must happen before claiming it works: real sign-in on an iPhone and an Android phone, cancel, sign-out, revoked Apple ID, private-relay email, linking to an existing shop, and deleting an Apple-created account (including revoking the Apple token via Apple's REST API).

## Store readiness checklist

Checked against the official pages on 8 Dec 2026. Approval is decided by Apple and Google; this list reduces known rejection risks and does not guarantee approval.

| Requirement | State |
|---|---|
| Apple: built with Xcode 26+ and the iOS 26 SDK (required for uploads since 28 Apr 2026) | Xcode 27.2 installed — met when built on this machine |
| Apple: minimum deployment target iOS 13+ (from 9 Sep 2026) | iOS 15.0 — met |
| Apple: privacy manifest (`PrivacyInfo.xcprivacy`) and accurate purpose strings | Present; camera/photo strings match actual use |
| Apple 5.1.1(v): account deletion inside the app | Present (Settings → Delete account); server change A3/A4 must be deployed with the next build |
| Apple 4.8: equivalent login option | Not applicable today (no third-party login) |
| Apple 3.1.1 / 3.1.3 and Google Play Payments: no selling of the subscription in the app, and no pointing to another way to pay | There is **no** In-App Purchase or Play Billing (`startAppleIap` is a stub and hidden). Phone and store builds now sell nothing and mention no price, payment method or website (A26; `store-payment-wording`, `store-build-gating`, `pro-lock-store-build` tests). Apple may still ask for IAP because the app unlocks features with a subscription bought elsewhere — see §Store billing |
| Apple App Privacy answers and Google Play Data safety | Draft in `docs/store/DATA_SAFETY_DRAFT.md`; must match the new Privacy Policy and include the public marketplace (A16) |
| Google Play: new apps and updates target API 36 (since 31 Aug 2026) | `targetSdkVersion = 36` — met |
| Google Play: in-app account deletion **and** a web deletion link in the Data safety form | In-app: yes. Web: `/delete-account` (phone + PIN, or email) — enter the URL in Play Console |
| Google Play: disclose any data kept after deletion | Nothing kept today; update if A13 changes this |
| Reviewer access: a working demo shop and instructions in the review notes | Owner action — create on production with test data only; do not enable the OTP bypass in production unless the reviewer flow needs it |
| Privacy Policy URL reachable without signing in | `/privacy` — yes; legal review pending |
| Version/build numbers raised for the upload | iOS 1.2.0 (4), Android 1.2.0 (4) — raise before the next upload |

Sources: [Apple — upcoming requirements](https://developer.apple.com/support/upcoming-requirements/), [Google Play — Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818), [Apple — offering account deletion in your app](https://developer.apple.com/support/offering-account-deletion-in-your-app), [Apple — App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Google Play — target API level requirements](https://support.google.com/googleplay/android-developer/answer/11926878), [Google Play — account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111), [Supabase — Sign in with Apple](https://supabase.com/docs/guides/auth/social-login/auth-apple), [Supabase — Sign in with Google](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Payments: what is live (MTN MoMo and Airtel Money)

Read from the code; no payment was made against a real provider in this pass, and production secrets were not looked at.

| Path | Classification | Evidence |
|---|---|---|
| **Paypack** (MTN MoMo and Airtel Money push prompts) | **Implemented; live only if the production Paypack account and secrets are set** — owner to confirm | `paypack-cashin` starts the prompt, `paypack-webhook` checks the HMAC signature, then `activateFromPayment` checks the amount against the catalogue (Normal 27,000 / 270,000 RWF; Pro 48,500 / 485,000 RWF) before unlocking. Without `PAYPACK_CLIENT_ID`/`PAYPACK_CLIENT_SECRET` it fails closed. Optional `PAYPACK_REVERIFY` re-checks with Paypack's API |
| **Flutterwave** (cards, MoMo) | Implemented; live only with production Flutterwave keys and webhook secret | `flutterwave-*` functions, `flutterwave-webhook` checks `FLW_WEBHOOK_SECRET` |
| **MTN MoMo Collections API, direct** (Edge Function) | **Code present, switched off on purpose** | `_shared/paymentProviders.ts` refuses `mtn_momo` and `airtel_open_api` "until a signed webhook path exists" |
| **MTN MoMo direct** (website `/api/payments`, Vercel) | **Code present, not usable, now safe** (A25) | Payments it creates use `payment_method = 'mtn_momo'`, which the database constraint does not allow, so nothing can be recorded |
| **Airtel Money** | Through Paypack (and Flutterwave). Direct Airtel Open API: switched off like direct MTN | as above |
| **Test mode** | `PAYMENT_MODE=test` (Edge Functions) and `ENABLE_TEST_PAYMENTS` (`test-payment-confirm`) | Must be off in production; check the production function secrets |

**What the owner needs to do (no secrets in code or chat):**

1. Confirm the Paypack account is a **production** business account for Sella's merchant, and that the production Supabase project has `PAYPACK_CLIENT_ID`, `PAYPACK_CLIENT_SECRET`, `PAYPACK_WEBHOOK_SECRET` set as function secrets (`supabase secrets set …`, typed into your own terminal). Register the webhook URL `https://<project>.supabase.co/functions/v1/paypack-webhook` in the Paypack dashboard.
2. Make sure `PAYMENT_MODE` is not `test` and `ENABLE_TEST_PAYMENTS` is not `true` in production.
3. Do one real low-risk payment on staging and one on production with the owner's own number; check that the payment row becomes `completed`, an invoice and receipt number appear, and the plan date moves.
4. Only if you want MTN **directly** (without Paypack): apply on MTN's MoMo Developer portal for **Collections** in Rwanda with the registered company (RDB certificate, TIN, director ID, bank/MoMo merchant account, website and contact); you receive a production subscription key and create an API user and API key on the production environment; give a callback URL. Then the code needs a signed callback/polling path and a migration allowing `mtn_momo` before it can be switched on. Until then, keep using Paypack.

## Billing documents (invoices and receipts)

No email, SMS or WhatsApp is sent for documents, and no new service was added. Documents are drawn in the browser with jsPDF, which the project already used for sales receipts and reports.

| Part | What it does | Where |
|---|---|---|
| Numbering | `INV-YYYY-NNNNNN` and `RCT-YYYY-NNNNNN` (Kigali year) from two database sequences, given once when a payment becomes `completed` on the server; never changed afterwards; unique indexes; existing paid rows numbered in payment order | `supabase/migrations/20261208130000_billing_documents.sql` |
| Tamper guard | From the app, only the proof image of a pending payment can change; numbers sent by the app are dropped | trigger `subscription_payments_guard` |
| Retrieval | `list_my_billing_history(from, to, payment_id)` returns only the signed-in owner's rows (`user_id = auth.uid()`, RLS still applies); cashiers and visitors get nothing | same migration |
| Success screen | After checkout the app opens `/billing?paid=<reference>`, asks the server, waits while pending, and shows the invoice and receipt only once confirmed; a failed or someone else's payment shows no document | `src/components/billing/SubscriptionDocumentsSuccess.tsx` |
| History | Every payment with status, date filter, and invoice/receipt download for confirmed ones | `src/components/billing/BillingDocumentsSection.tsx` |
| Content | Seller, customer (shop, owner, phone, email), plan, billing period, amounts, payment method, transaction reference, status; VAT shown as "Not charged". Seller name, TIN 157374984, registered office, phone and email are copied exactly from the RDB certificate into `RDB_REGISTRATION` (`src/lib/company.ts`) and cannot be overridden by build settings; a test checks them word for word | `src/lib/billingDocuments.ts`, `src/lib/billingDocumentPdf.ts` |
| Template | A4 page: brand accent bar, the official logo (`public/brand/sella-brand/assets/sella-horizontal-glass-light.svg`, drawn unchanged at about 900 dpi), title with number and PAID/VOID stamp, From / Billed to / Details columns, line-item table (description, period, qty, unit price, amount), totals with subtotal, VAT, total, amount paid and balance due, payment block, footer with company details and page number. Colours and sizes live in one place so the PDF and the on-screen copy match | `src/lib/billingDocumentStyle.ts`, `src/components/billing/BillingDocumentPaper.tsx` |
| **RRA certification space** | **Every invoice and receipt keeps an empty dashed box (66 x 34 mm, bottom right, above the footer) labelled "RRA certification" / "Icyemezo cya RRA" for the Rwanda Revenue Authority EBM mark (SDC details and QR code). It stays empty until Sella is connected to a certified EBM; never fill it with made-up SDC IDs, MRC numbers, signatures or QR codes.** A test fails if the box goes missing or holds EBM data | `src/lib/billingDocumentPdf.ts`, `src/test/billing-documents.test.tsx` |

Tested: 21 database checks in the isolation test (numbers only on confirmation, distinct per shop, unchanged on repeat confirmation, none for rejected, owner cannot read or fetch another shop's payments, cannot change amount/plan/numbers, cashier and visitor see nothing), 18 app tests (including the logo, the table and totals, and the RRA box in both languages), the PDFs checked in pdf.js and the macOS viewer, and the screens checked in the browser at phone and desktop sizes with sample data. **Tested end to end on staging on 8 December 2026** (test payments only, no real money): two throwaway shops; a Pro and a Normal payment started from the web checkout and confirmed with the staging-only test confirmation; numbers issued only on confirmation (INV/RCT-2026-000005 and -000006); success screen, invoice and receipt, PDF download (logo embedded) and history with date filter checked in the app; 12 isolation checks passed (shop B saw none of shop A's payments by id, reference or direct read, was refused by payment-status and test confirmation, and could not change A's numbers; A could not rewrite its own number or amount). Two bugs found and fixed: the history did not reload after a payment was confirmed on the same page, and a slow, older date-filter request could replace a newer one. The test shops and all their rows were deleted. Production was not touched; it still needs the migration and functions deployed. Ask an accountant whether the documents need a TIN, VAT wording or EBM (Rwanda Revenue Authority electronic billing) before relying on them as tax invoices.

## OTP channels and costs

| Where codes are used | Channels | Works when |
|---|---|---|
| New shop registration, PIN reset | Email or WhatsApp — the user chooses | Email: `RESEND_API_KEY` set **and** a verified sending domain in Resend (without one, Resend only delivers to the account owner's own address). WhatsApp: either Meta Cloud API (`WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, an approved authentication template `WHATSAPP_OTP_TEMPLATE`) or Twilio (`TWILIO_*`) |
| Sign-in | None — sign-in is phone + PIN with server lockout | — |

Codes are stored only as SHA-256 hashes, expire after 10 minutes, allow 5 tries, and sending is rate-limited. Reset codes go only to the account's own email or phone (A27). Which channels actually deliver in production depends on secrets that were not inspected; send one code of each kind on staging to confirm.

Costs (confirm on the providers' current price pages before relying on them):
- **Email (Resend):** has a free tier with daily and monthly limits; above that it is paid. Needs DNS records (SPF/DKIM) on the sending domain.
- **WhatsApp:** Meta charges per delivered authentication message, at a per-country rate; Twilio adds its own fee per message on top. Needs a Meta Business account, a WhatsApp Business number, and an approved template. This is the only channel here with a cost per code.
- Nothing new and paid was added in this pass.

## Store billing (Apple and Google)

Sella has no In-App Purchase or Google Play Billing. The phone apps now sell nothing and say nothing about paying elsewhere (A26). The routes that fit this are Apple **3.1.3(f)** (a free app that accompanies a paid web tool, "provided there is no purchasing inside the app, or calls to action for purchase outside of the app") and, on Google Play, an app that sells nothing in-app and does not lead users to another payment method. Apple can still decide that an app unlocking features with a subscription must offer IAP (3.1.1; 3.1.3(b) requires the item to be available as IAP too). If that happens, the options are: add IAP/Play Billing at store prices (Apple and Google take a commission, typically 15% for small developers), or make the store apps free to use without the paid lock. Approval is not guaranteed either way. In the review notes, say plainly: the app is a free companion to Sella's web service; there is no purchase in the app.

## Release verdicts (8 December 2026)

Each verdict reflects the repository. Nothing here has been submitted, published or deployed.

**Website — READY AFTER OWNER ACTIONS**
- [ ] Deploy migration `20261208130000_billing_documents.sql` and the functions `send-email-otp`, `send-whatsapp-otp`, `delete-account`, `update-pin` to **staging**, then test (a real Paypack payment with documents, PIN reset by email and WhatsApp, account deletion), then production.
- [ ] Confirm production Paypack credentials, webhook URL and secret; test mode off (§Payments).
- [ ] Accountant check of invoice wording (VAT/EBM).
- [ ] If the RDB record changes (address, phone, email, name), update `RDB_REGISTRATION` in `src/lib/company.ts` the same day.
- [ ] When Sella gets a certified EBM (RRA), print its mark, SDC details and QR code inside the reserved RRA box on invoices and receipts.
- [ ] Optional: a vector logo in the PDF needs the `svg2pdf.js` package (not installed; it needs approval). The logo is currently a high-resolution image of the exact SVG.
- [ ] Legal review of the Privacy Policy and Terms; replace the student contact email with a company address.
- [ ] Resend sending domain verified (or accept that email codes only reach the owner's own address).

**Google Play — READY AFTER OWNER ACTIONS**
- [ ] Everything under Website that affects the app (server functions, migration).
- [ ] Build with the store flag (`VITE_IS_STORE_BUILD=true`), raise version/build, sign with the upload key.
- [ ] Data safety form from `docs/store/DATA_SAFETY_DRAFT.md`, account-deletion web link `/delete-account`, reviewer demo shop and notes.
- [ ] Check the submitted build shows no prices or pay-elsewhere wording.

**Apple App Store — READY AFTER OWNER ACTIONS, with a real risk under 3.1.1**
- [ ] Everything above, plus an archive built with Xcode 26+ and App Privacy answers.
- [ ] Review notes explaining the free companion model (§Store billing); be ready to add IAP or remove the paid lock in the iOS app if Apple asks.
- [ ] Reviewer demo shop with test data only; leave the OTP bypass off unless the reviewer flow needs it.

