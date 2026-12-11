# Preparing Airtel + MTN while credentials are pending

## Stack reminder

SELLA is **React + Vite + TypeScript + Capacitor 8 + Supabase** (not Flutter).  
Repo: https://github.com/Kubanaherve/sella.git

## Architecture (already wired)

```
SELLA app → Select plan → Choose MTN / Airtel / Card
        → payment backend (Edge Functions)
        → provider collect (test | Paypack | Airtel Open API | MTN MoMo)
        → webhook / test-confirm / admin verify
        → subscription_payments completed
        → user_subscriptions +30 days
        → reminders at 7 / 3 / 2 / 1 / 0 days
        → expire access
```

## Airtel Money — do this now

1. Open https://developers.airtel.africa  
2. Select **Rwanda**  
3. Create a developer account + application  
4. Enable **Collection** APIs  
5. Copy sandbox `client_id` / `client_secret`  
6. Set Supabase secrets:

```text
AIRTEL_CLIENT_ID=...
AIRTEL_CLIENT_SECRET=...
AIRTEL_ENV=sandbox
```

7. Redeploy `paypack-cashin` (uses shared provider resolver).  
   When Airtel secrets exist, Airtel network routes to Open API automatically.

Sandbox base: `https://openapiuat.airtel.africa`  
Production later: `https://openapi.airtel.africa` (after KYC / contract).

## MTN MoMo — direct Collection API (wired)

Code: `supabase/functions/_shared/mtnMomo.ts`, used by `paypack-cashin`
(start), `payment-status` (app polling) and `mtn-momo-callback` (MTN's callback).

How a payment is confirmed:

1. The shop owner picks a plan and enters an MTN number (078/079).
2. `paypack-cashin` records a pending `mtn_momo` payment and calls MTN
   `requesttopay`; MTN sends the PIN prompt to the phone.
3. The app polls `payment-status`; MTN may also call `mtn-momo-callback`.
   Both ask MTN's own status API (`GET requesttopay/{X-Reference-Id}`) with our
   credentials. MTN callbacks are unsigned, so their body is never trusted.
4. Only MTN `SUCCESSFUL` with the plan's exact amount, RWF and our reference
   unlocks the plan (once). `FAILED` / timeout marks the payment rejected.
5. Sandbox (`MTN_MOMO_TARGET_ENV=sandbox`) never unlocks a plan unless the
   project is a test project (`ENABLE_TEST_PAYMENTS=true`, not production).

### Sandbox

```bash
node scripts/test-momo-sandbox.mjs
```

Creates a sandbox API user and key from `MOMO_SUBSCRIPTION_KEY` (if missing),
saves them to `.env`, and runs a test payment against MTN's sandbox number.

### Go live (needs the company's MTN MoMo merchant account)

1. Apply the database migration first (it lets payments be recorded as
   `mtn_momo`), then deploy the functions:

```bash
supabase db push
supabase functions deploy paypack-cashin payment-status mtn-momo-callback
```

   Deploying with no MTN secrets changes nothing: MTN numbers keep their
   current route until step 4. Note `db push` also applies any other pending
   migrations; check `supabase migration list` first.
2. In the MTN MoMo partner portal (MTN Rwanda), with the company's merchant
   account, open **Collections** and get the production subscription key.
3. Create the production API user and API key there. Set its callback host to
   `YOUR_PROJECT_REF.supabase.co`.
4. Set the Supabase secrets:

```bash
supabase secrets set MTN_MOMO_SUBSCRIPTION_KEY=... MTN_MOMO_API_USER=... MTN_MOMO_API_KEY=... MTN_MOMO_TARGET_ENV=mtnrwanda MTN_MOMO_BASE=https://proxy.momoapi.mtn.com MTN_MOMO_CALLBACK_URL=https://YOUR_PROJECT_REF.supabase.co/functions/v1/mtn-momo-callback PAYMENT_MODE=live APP_ENV=production ENABLE_TEST_PAYMENTS=false
```

5. Pay the smallest plan once with a real MTN number and check `/admin/payments`.

## Test lifecycle (no real money)

1. Set `PAYMENT_MODE=test` and `ENABLE_TEST_PAYMENTS=true` in Supabase secrets.  
2. Deploy `test-payment-confirm`.  
3. On `/subscribe`, choose MTN or Airtel → Pay.  
4. UI shows **Confirm test payment** (explicit — not automatic success).  
5. Confirm → `subscription_payments.completed` + 30-day `user_subscriptions`.  
6. Admin `/admin` shows stats; `/admin/payments` shows the ledger.

## Company identity (KYC alignment)

| Item | Value |
|------|--------|
| Company | KUBANA Friend TECHNOLOGIES LTD |
| Company code / TIN | 157374984 |
| Registered office | P.O. Box 4062, Kigali, Rwanda, Kigarama, Nyagahinga, Rusororo, Gasabo, Umujyi wa Kigali, Rwanda |
| Phone | +250796580545 |
| Email | hervekubana.dev@gmail.com |
| Chief Executive Officer | Friend Herve KUBANA |
| Product | SELLA |
| Merchant brand | SELLA |

These match the RDB certificate (registered 2026/11/14) and `RDB_REGISTRATION` in `src/lib/company.ts`.

Keep MTN / Airtel merchant registration under the same legal entity.
