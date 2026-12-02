# Sella launch runbook

**Owner-action draft.** No backend was changed and no store submission was made
during this readiness pass. The approved `main` push completed, but GitHub
created no deployment record; external hosting automation is still unverified.
The live legal URLs remain a blocker. Run these steps in order. Do not publish
until the owner has approved the privacy disclosures, listing content,
business details, and test account.

## 1. Complete Supabase security cutover

1. Use a staging Supabase project first. Apply the migrations in the order
   listed under **Apply order** in
   [`docs/SECURITY_REMEDIATION_PHASE1.md`](../SECURITY_REMEDIATION_PHASE1.md).
   That list is:
   `20261127140000_sale_return_integrity.sql`,
   `20261130150100_sale_quantity_integrity.sql`,
   `20261130150000_tenant_isolation_marketplace.sql`,
   `20261201100000_lock_internal_functions.sql`, then
   `20261201110000_pin_credentials.sql`.
2. After the fifth migration succeeds, redeploy the edge functions listed under
   **After SQL — deploy edge functions** in that same document:
   `pin-login`, `register-shop`, `reset-pin`, `update-pin`,
   `verify-whatsapp-otp`, `cashier-pin-login`,
   `cashier-join-and-set-pin`, `owner-reset-cashier-pin`,
   `lookup-shop-code`, `verify-email-otp`, `delete-account`, and
   `subscription-expiry-reminders`.
3. Set the staging `CRON_SECRET` for `subscription-expiry-reminders`, and
   verify `ENABLE_REVIEWER_BYPASS=false`. Run the document's read-only policy
   and function-permission queries. Confirm that the public profile-browse
   policy is absent and that the listed internal RPC grants are restricted as
   expected. Repeat only after staging is signed off.
4. On production, set Supabase function secrets to
   `APP_ENV=production`, `PAYMENT_MODE=live`, and
   `ENABLE_TEST_PAYMENTS=false`. Also set production `CRON_SECRET` for
   `subscription-expiry-reminders` and verify
   `ENABLE_REVIEWER_BYPASS=false`. Redeploy `test-payment-confirm` with those
   production settings and verify the function does not accept test
   confirmations. Do not run a real charge or payout without the owner's
   explicit approval.
5. Apply the same five migrations to production in the same order, then
   redeploy the edge functions only after the final migration succeeds. Run the
   same read-only verification queries and record the results privately.

## 2. Configure and publish the web app

1. Review the current `.env.example` and all `VITE_*` references in the app.
   At minimum, confirm `VITE_BUSINESS_EMAIL`, `VITE_PUBLIC_SITE_URL`,
   `VITE_ACCOUNT_DOMAIN`, `VITE_APP_URL`, `VITE_SUPABASE_URL`, and
   `VITE_SUPABASE_ANON_KEY`. For the web build set
   `VITE_IS_STORE_BUILD=false` and `VITE_IS_NATIVE_APP=false`. Configure
   payment merchant (`VITE_MOMO_*`, `VITE_AIRTEL_*`), bank (`VITE_BANK_*`),
   billing, analytics (`VITE_GA_MEASUREMENT_ID`), store-link, and download
   variables only when those details are real, approved, and used in production.
2. `VITE_*` values are shipped to browsers and are not secret storage. Never
   put service-role keys, payment secrets, or credentials in them. Keep
   `VITE_DATA_MODE=local` out of production; use the production Supabase
   configuration.
3. After staging acceptance and owner approval, deploy the reviewed `main`
   build. Open these routes in a private browser window, without signing in,
   and confirm each returns successfully over public HTTPS:
   `/privacy`, `/terms`, and `/delete-account`. Check the pages on desktop and
   mobile, and verify that the published privacy statement matches the final
   data declarations.
   **Current check (2 December 2026):** `https://sella.app` redirects to
   `https://hellosella.com`; `/privacy` and `/delete-account` return 404, while
   `/terms` resolves to `/terms-index` rather than the app's terms route. The
   routes are linked in repository UI code, but the live destination is not
   verified and is currently a launch blocker. Confirm the production domain
   and hosting target with the owner before deployment; do not treat a GitHub
   push as proof that these URLs are live.
4. Smoke-test sign-up, sign-in, shop creation, a cash sale, and a credit sale
   against production only with the owner's explicit approval and an agreed
   test shop.

## 3. Complete one real-device shop-day test

Use a non-production test shop first. Record device model, OS version, app
build, steps, and outcome; do not use a real customer's contact or payment
details.

Run the complete workflow on **both a physical Android phone and a physical
iPhone**:

1. Sign up and create a shop; sign out and sign back in.
2. Add stock and confirm quantities, cost, selling price, and low-stock state.
3. Complete a cash sale and confirm its receipt and inventory decrement.
4. Complete a credit sale, confirm the customer/debt balance, and record a
   partial payment.
5. Share or print a receipt using the device's available sharing/printing
   path.
6. Add a cashier, sign out, sign in as the cashier, and confirm cashier
   permissions.
7. Disable connectivity, record an offline sale, restore connectivity, and
   confirm it syncs exactly once with the correct stock and payment totals.
8. Recheck the dashboard, sales history, debt ledger, and inventory after
   sync. Record any discrepancy and stop release until it is resolved.

## 4. Prepare the Google Play submission

1. Confirm the Play developer account, app identity `com.sella.app`, store
   listing owner, support contact, privacy URL, and reviewer-access details.
   The Android project currently targets API 36
   (`android/variables.gradle`); recheck Google's current target API policy
   before each release.
2. Create and back up the upload key outside source control. Configure
   `android/keystore.properties` locally, verify it is ignored by Git, and
   keep a separately secured backup. Do not commit the keystore, passwords, or
   signing properties.
3. From the repository root, build and sign the release bundle:

   ```bash
   npm ci
   # Set VITE_IS_STORE_BUILD=true and VITE_IS_NATIVE_APP=true before building.
   npm run cap:sync
   cd android
   ./gradlew bundleRelease
   ```

   The store-build flag makes the app use the non-checkout, store-compliant
   billing flow. Verify that `/billing` and `/subscribe` show no external
   MoMo/Paypack checkout controls in the built store app. The web build must
   use `VITE_IS_STORE_BUILD=false` and keep its browser checkout available.
   Repeat the same store-build flag setup before the iOS archive.
   Confirm the output is a signed
   `android/app/build/outputs/bundle/release/app-release.aab`; do not upload a
   debug APK. Keep the signing key available for every future update.
4. Upload the AAB to the **internal testing** track, add the approved tester
   list, and install it from Play. Check sign-in, offline sync, notification
   behavior, and the final privacy links on the installed build.
5. Complete Play Console **App content** declarations: Data Safety based on
   the approved [`docs/store/DATA_SAFETY_DRAFT.md`](../store/DATA_SAFETY_DRAFT.md),
   content rating, ads declaration, app access/reviewer instructions, and any
   other declarations Play Console requests. Google's Data Safety form applies
   to collection/sharing by the app and integrated SDKs; its current guidance
   exempts apps active only on an internal-testing track, but complete it
   before moving to another track.
6. Finish the main store listing and upload the four phone screenshots and
   1024 × 500 feature graphic from [`store-assets/`](../../store-assets/).
   Review screenshots at listing size and confirm they show current app
   behavior and no subscription or checkout purchase flow.
7. After internal testing and all declarations are accepted, the owner may
   choose the next track and submit. Do not request production rollout until
   the device test, privacy review, and listing approval are complete.

## 5. Prepare the Apple submission

1. Confirm the Apple Developer account, app identity `com.sella.app`, business
   and support details, privacy policy URL, and intended iPhone/iPad support.
   The project has iPad orientation settings; if iPad is supported, prepare
   Apple's required 13-inch iPad screenshot as well.
2. Use **Xcode 26 or later** with an iOS 26 SDK to archive and upload. Apple's
   minimum upload requirement has applied since April 28, 2026. Set the
   distribution team, signing, bundle identifier, and version/build numbers
   in Xcode; never commit signing certificates or private keys.
3. Open `ios/App/App.xcworkspace`, build/archive the release configuration,
   upload it to App Store Connect, and test the resulting build through
   TestFlight on a physical iPhone and, if supported, iPad.
4. Complete App Store Connect **App Privacy** from the approved draft and the
   final shipped behavior, including integrated third-party SDKs. Review and
   approve the draft `ios/App/App/PrivacyInfo.xcprivacy` before adding it to
   the Xcode project; it is deliberately not included in the project yet.
5. Upload the prepared 6.9-inch, 6.5-inch, and 6.1-inch Dynamic Island
   screenshots from [`store-assets/`](../../store-assets/). The 6.1-inch set
   is 1179 × 2556, an accepted medium-display size in Apple's current
   screenshot reference. Verify every screenshot against the final native
   build. Supply a 13-inch iPad screenshot if the app supports iPadOS.
6. Add App Review notes describing Sella's purpose, business model, external
   services, tested devices/OS versions, and any setup required. Provide
   current demo credentials for both owner and cashier flows, including the
   PIN or other authentication instructions. Keep credentials private and
   verify them immediately before submission.
7. Complete TestFlight review and device checks, then submit only after the
   owner approves the privacy declarations, screenshots, notes, and final
   binary.

## Sources checked 2 December 2026

- [Google Play preview asset requirements](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)
- [Google Play Data Safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- [Google Play app-content/review declarations](https://support.google.com/googleplay/android-developer/answer/9859455?hl=en)
- [Google Play target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- [Apple screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)
- [Apple App Privacy in App Store Connect](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy)
- [Apple privacy manifest files](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files)
- [Apple minimum SDK upload requirement](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a)
- [Apple information required for a complete app review](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/)

## Still blocked on owner action

- Approve the legal/privacy text and the Data Safety/App Privacy answers.
- Complete staging then production Supabase migrations, secrets, function
  deployments, and SQL checks.
- Supply production hosting values, approve deployment, and verify public
  privacy/terms/account-deletion URLs.
- Provide signing identities and private store-console access; create and
  safeguard the Android upload key.
- Run the Android and iPhone physical-device shop-day tests and resolve
  failures.
- Create private, durable reviewer demo accounts and provide exact credentials
  only in the store review consoles.
- Verify the Apple medium-display screenshot set against the final native build
  and decide whether iPad support requires an iPad screenshot.
- Review/add the privacy manifest to Xcode only after confirming its declarations.
- Approve any store submission or rollout. No publishing or deployment is
  authorized by this runbook.
