# Credentials intake: what to bring, where each value goes

When you have a value below, paste it to Claude in a private session (never in
a Git commit, a public chat or an email). Server secrets go into Supabase with
`supabase secrets set`. They are **never** put in a `VITE_*` variable, because
anything starting with `VITE_` is shipped inside the app and anyone can read it.

| What | Who gives it | Where it goes | Placeholder today |
|---|---|---|---|
| MTN MoMo Collection keys | MTN MoMo partner portal | Supabase edge secrets `MTN_MOMO_*` | `.env.example`, empty |
| RRA VSDC device details | RRA (EBM office) | Database `fiscal_devices`, plus `fiscal_device_secrets` for the cmcKey | `docs/rra/EBM-ACTIVATION.md` §1 |
| Official RRA logo PNG | RRA | `public/rra/rra-logo.png` | — |
| Google sign-in client | Google Cloud console | Supabase → Auth → Providers → Google | `VITE_AUTH_GOOGLE_ENABLED=false` |
| Apple sign-in key | Apple Developer | Supabase → Auth → Providers → Apple | `VITE_AUTH_APPLE_ENABLED=false` |
| Shop MoMoPay / Airtel QR | The shop's sticker | In the app: POS settings → Payment QR → Scan | empty (no QR is shown) |

---

## 1. MTN MoMo (Collection API)

**What this account does:** it collects Sella's **own subscription fees** (owners
paying for Normal/Pro) straight from MTN numbers. Airtel numbers stay on Paypack.
This is what `supabase/functions/_shared/mtnMomo.ts` and `mtn-momo-callback` use.

**What it does not do:** it does not let a shop's customer pay *the shop* at the
till. The money would land in Sella's company wallet, not the shop's. At the till,
MoMo, Airtel and card payments are recorded by the cashier with the transaction
ID, after they see the confirmation SMS. The app says on screen that Sella does
not verify these payments. Verified till payments would need each shop's own
merchant API account; that is a separate, later project.

Bring these values (production, Rwanda):

```text
MTN_MOMO_SUBSCRIPTION_KEY = <Collection product primary key>
MTN_MOMO_API_USER         = <API user UUID>
MTN_MOMO_API_KEY          = <API key for that user>
MTN_MOMO_TARGET_ENV       = mtnrwanda
MTN_MOMO_BASE             = <production base URL exactly as MTN gives it>
MTN_MOMO_CURRENCY         = RWF
MTN_MOMO_CALLBACK_URL     = https://<project-ref>.supabase.co/functions/v1/mtn-momo-callback
```

What Claude runs with them:

```bash
supabase secrets set MTN_MOMO_SUBSCRIPTION_KEY=… MTN_MOMO_API_USER=… MTN_MOMO_API_KEY=… \
  MTN_MOMO_TARGET_ENV=mtnrwanda MTN_MOMO_BASE=… MTN_MOMO_CURRENCY=RWF MTN_MOMO_CALLBACK_URL=…
supabase functions deploy mtn-momo-callback paypack-cashin payment-status
```

Then make one real 100 RWF payment from an MTN number and check that the
subscription turns active. Until that payment succeeds, MoMo collection counts
as **not verified**.

## 2. RRA VSDC (EBM)

Follow `docs/rra/EBM-ACTIVATION.md`: paste the §1 block exactly as RRA wrote it.
The values belong to **one shop's device** and are stored in the database
(`admin_register_fiscal_device`). They are not app or env settings. The cmcKey
comes back from the `initialize` call and is stored only in
`fiscal_device_secrets`, which no app user can read. The only env value is
`RRA_VSDC_TIMEOUT_MS`.

Nothing on a receipt is ever filled with made-up EBM data. Until a device is
**active**, receipts keep the empty RRA certification box.

## 3. Google sign-in

1. Google Cloud console → APIs & Services → Credentials → OAuth client ID → **Web application**.
   - Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
   - OAuth consent screen: app name Sella, support email, privacy policy `https://sella.app/privacy`,
     terms `https://sella.app/terms`; scopes `email`, `profile` only.
2. Supabase → Authentication → Providers → Google: paste the client ID and secret, enable.
3. Supabase → Authentication → URL configuration → Redirect URLs: add
   `https://sella.app/auth/callback` (and the staging site) and `com.sella.app://auth-callback`.
4. Deploy `supabase functions deploy oauth-complete-shop`.
5. Set `VITE_AUTH_GOOGLE_ENABLED=true` in the build environment and rebuild the web, Android and iOS apps.

## 4. Sign in with Apple

Required on iOS as soon as Google sign-in is offered (App Review Guideline 4.8).
The app enforces this: on iOS, the Google button shows only when Apple is on too.

1. Apple Developer → Identifiers: App ID `com.sella.app` with **Sign in with Apple** on;
   a **Services ID** (e.g. `com.sella.app.signin`) with return URL
   `https://<project-ref>.supabase.co/auth/v1/callback` and domain `<project-ref>.supabase.co`.
2. Keys → new key with Sign in with Apple → download the `.p8`; note the Key ID and Team ID.
3. Supabase → Authentication → Providers → Apple: Services ID as client ID, plus the
   secret generated from Team ID, Key ID and the `.p8`. The secret expires after 6 months,
   so put a reminder in the calendar.
4. Set `VITE_AUTH_APPLE_ENABLED=true` and rebuild.

A Google or Apple owner sets the shop name, phone and a 4-digit PIN once (`/auth/callback`).
After that, phone + PIN signs them in too, so cashiers and other devices work as before.
Account deletion (`delete-account`) already covers these accounts.

## 5. After every credential change

```bash
npm run typecheck && npm test && npm run build
npx cap sync
```

Android release: bump `versionCode`, build the AAB with Android Studio's JDK.
iOS: archive in Xcode. Before each store submission, use `docs/release/SUBMISSION_READINESS_REPORT.md`.
