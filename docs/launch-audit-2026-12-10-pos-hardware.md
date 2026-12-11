# Sella: POS hardware, Android and launch audit (2026-12-10)

Second pass after the UI/website audit (`docs/launch-audit-2026-12-10.md`). This one covers device support, barcode scanning, receipt printing, sound, payments, offline use, Google Play readiness, and whether the website's hardware claims are true.

What was tested, and how:
- **Browser (in-app Chromium):** the local data build (`web-local`, port 8093) with the test shop.
- **Unit tests:** vitest.
- **Android:** a debug build compiled from the current code.
- **Not tested:** anything that needs a physical phone, POS terminal, scanner or printer. Every such item is marked **NOT TESTED**.

---

## A. Executive summary

Sella is in good shape for a controlled release:
- **Core selling and credit work.** Cash sales, Ideni (credit) sales, split payments, stock deduction and receipts all work, and the totals were right.
- **Offline is real.** Sales go to a local queue that syncs later, with a pending count and a page for sync conflicts.
- **Native apps exist.** Sella is already a Capacitor app for Android and iOS, plus an Electron desktop app, all with release signing set up.

The main risks found this pass were in **hardware and claims**, not in business logic:

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | **Print did nothing in the Android/iOS apps.** `window.print()` and blob tabs are no-ops in the Capacitor web view, so the Print button silently failed on phones and POS terminals. | P1 | Fixed: the receipt PDF now goes to the system share sheet (AirPrint on iOS, printer apps on Android) |
| 2 | **58 mm rolls cut off totals.** The print slip was fixed at 72 mm wide, with no setting for 58 mm paper. | P1 | Fixed: a 58 mm / 80 mm setting, with matching page size and layout |
| 3 | **Printed slip lacked discount, payment method, cash given and change.** On a discounted sale the item lines did not add up to the printed total. | P1 | Fixed: the slip now uses the same totals as the PDF (`thermalReceiptContent`) |
| 4 | **The website and `/docs` claimed hardware support that does not exist:** "routes ESC/POS directly to your paired printer", "Bluetooth printer receipts" on iPhone, and "cash drawer" on Windows. | P1 | Fixed: copy now describes what Sella actually does |
| 5 | **The scanner listener could cut off fast typists.** A person typing two keys within 65 ms had the second key swallowed, and a person typing a code and pressing Enter later was treated as a scan. | P1 | Fixed: held keys are typed back, and Enter only counts when it comes as fast as the scan |
| 6 | **Scanners set to send a Tab suffix were not recognised.** | P2 | Fixed |
| 7 | **UPC-A codes may not be found.** A UPC-A product can come back from cameras and scanners as 13-digit EAN-13 with a leading 0. | P2 | Fixed: both forms are matched |
| 8 | **No camera scanning**, although most Rwandan shops run on a phone alone. | P2 | Added, using the device's built-in barcode reader. Shown only where the device supports it. Physical device NOT TESTED |
| 9 | **No sound feedback.** | P3 | Added: built-in tones with an on/off switch |

**Verdict: READY FOR CONTROLLED BETA** (section J).

---

## B. UI/UX

The screen-by-screen UI and website audit is in `docs/launch-audit-2026-12-10.md`; 16 fixes landed there.

This pass:
- **Sale screen (`/add-debt`):**
  - A camera scan button beside product search. It is 44 px and only shown where supported.
  - Sound on scan, item added, unknown or out-of-stock code, sale saved and sale failed. A visible toast or sheet always goes with each sound.
- **Receipt settings:**
  - A "Printer paper width" choice (58 mm / 80 mm) as a radio group, with 44 px targets.
  - A "Checkout sounds" switch with an accessible name.
- **Camera scanner screen:**
  - Full screen with a framing guide and a live status line.
  - A light (torch) button where the camera has one, and a switch-camera button where there is more than one camera.
  - Clear messages when permission is denied or there is no camera; Escape or Close dismisses it.
- **Responsive sweep:** 14 routes × 10 sizes. Results are in section D.

---

## C. Design system

The tokens are documented in `docs/DESIGN_SYSTEM.md` and in the comment at the top of `src/index.css`. The brand blues were consolidated in the earlier pass.

**Colours**

| Role | HEX | Where defined |
|---|---|---|
| Primary (UI actions) | #2563EB | `--primary` |
| Brand | #1A6FFF | `brand`, `--sella-brand`, `BRAND.colors.blue` |
| Brand deep | #0B3FCC | `brand-deep`, `--sella-brand-deep` |
| Brand strong | #1D4ED8 | `brand-strong`, `--sella-brand-strong` |
| Background | #FAFAFA | `--background` |
| Foreground | #111827 | `--foreground` |
| Muted text | #6B7280 | `--muted-foreground` |
| Border | #E5E7EB | `--border` |
| Destructive | #D32222 | `--destructive` |
| Launch / splash | #000000 | `BRAND.colors.launchBlack` |

**Layout and type**
- Spacing comes from Tailwind's 4 px scale plus `--sella-space-1..6`, `--sella-gutter` and `--sella-card-pad`.
- Type is Inter.
- Every button and input is at least 44 px tall below 768 px.
- Radius is `--radius` plus or minus 2 to 8 px.

No new component library was added.

---

## D. Device compatibility

| Device | Install | Selling, stock, Ideni, offline | Barcode | Printing | Tested |
|---|---|---|---|---|---|
| Android phone / tablet | Google Play (Capacitor AAB), Android 7.0+ (minSdk 24) | Yes | USB or Bluetooth HID scanner (keyboard mode); camera where Android's browser engine has BarcodeDetector | Receipt PDF to the share sheet, then a printer app | Debug build compiles. **Device NOT TESTED in this pass** |
| Android POS terminal (SUNMI, PAX, Newland, Telpo) | Same APK/AAB, or the vendor's app store | Yes (same app) | Built-in scanners in keyboard-wedge mode should work like USB HID; vendor scan-broadcast APIs are not supported | Built-in printer only through the vendor's print service, if it accepts PDFs; vendor SDKs are not integrated | **NOT TESTED** (no hardware) |
| iPhone / iPad | App Store (Capacitor), iOS 15+ | Yes | Bluetooth HID scanners; no camera scanning (WebKit has no BarcodeDetector) | AirPrint through the share sheet | Not in this pass (tested on the owner's iPhone in earlier sessions) |
| Windows | Electron desktop app | Yes | USB HID scanner | System print dialog with any installed printer driver | **NOT TESTED** in this pass |
| macOS | Electron desktop app / browser | Yes | USB HID scanner; camera in Chromium | System print dialog | Browser tested (this pass) |
| Linux | Browser | Yes | USB HID scanner | Browser print dialog | NOT TESTED |
| Web browsers | sella URL / PWA | Yes | HID scanner; camera in Chrome-based browsers | Print dialog with the thermal slip | Chromium tested |

**Screen sizes**

Sizes checked: 360×740, 390×844, 430×932, 600×960, 800×1280 (portrait POS / tablet), 900×1200, 1024×600 (landscape countertop POS), 1280×800, 1440×900 and 1920×1080. Result: 140 checks with **no horizontal overflow, no failed loads and no redirects**. The only elements past the edge were decorative glows (clipped) and the landing-page screenshot carousel (a sideways scroller by design). Screenshots confirmed the sale screen at 1024×600 and the Receipt settings at desktop size. The browser console had no errors.

Earlier pass: 320, 375, 768 and 1280 across 38 routes, with no overflow.

**Orientation:** the Android activity does not lock orientation and handles `orientation|screenSize` changes, so portrait and landscape terminals both work. Landscape was only checked in the browser at 1024×600.

---

## E. Hardware integration

**Status of each capability**

| Capability | Status | Notes |
|---|---|---|
| USB HID (keyboard-wedge) scanner | **Implemented**, logic unit-tested (6 tests); physical device NOT TESTED | `src/hooks/useBarcodeScanner.ts` |
| Bluetooth HID scanner | Implemented (same path as USB); NOT TESTED | Works for scanners paired as a keyboard |
| Bluetooth SPP / vendor scanner protocols | **Not implemented** | Needs a native plugin per protocol |
| Camera scanning | **Implemented**; the "no permission" path was tested in the browser; live camera NOT TESTED | `src/components/sale/CameraScanner.tsx` |
| Barcode lookup | Implemented, unit-tested (4 tests) | `src/lib/barcode.ts` |
| Browser thermal slip (58 / 80 mm) | **Implemented**; slip content and 58 mm layout checked on screen; NOT TESTED on paper | `SaleComplete.tsx`, `index.css` |
| Native print (Android / iOS) | **Implemented** through the share sheet; NOT TESTED on device | `src/lib/sharePdf.ts` |
| ESC/POS raw printing (Bluetooth, USB, network) | **Not implemented** | Website and docs no longer claim it |
| Vendor printer SDKs (SUNMI, PAX and others) | **Not implemented** | Needs a native Capacitor plugin per vendor and the hardware to test on |
| Cash drawer kick | **Not implemented** | The website claim was removed |
| Sound feedback | **Implemented**, unit-tested (3 tests); playback checked in the browser | `src/lib/posSound.ts` |

**USB / Bluetooth scanner listener** (`src/hooks/useBarcodeScanner.ts`)
- It treats keys arriving less than 65 ms apart, followed by Enter or Tab, as a scan.
- Phone-number fields (`type="tel"`, `inputMode="tel"`) are never captured.
- The listener is off while the receipt sheet is open.
- New in this pass:
  - **Keys typed back:** keys held back during a fast burst are typed back into the field if no terminator follows within about 260 ms, so fast typists lose nothing.
  - **Fast Enter only:** Enter (or Tab) only counts as a scan when it comes within 130 ms of the last key.
  - **Tab suffix** is accepted.
  - **Shift** is ignored, since scanners send it before capital letters.
  - **Backspace or arrow keys** end a burst.

**Camera scanning** (`src/components/sale/CameraScanner.tsx`)
- It uses the device's built-in barcode reader (the browser's BarcodeDetector API), with no library and no paid service.
- It looks for EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39 and QR, keeping only the formats the device reports.
  - The test Chromium on macOS reports ean_13, ean_8, upc_e, code_128, code_39 and qr_code, but not upc_a. UPC-A is still found through the EAN-13 form.
- It reads about 7 frames a second to save battery, and stops the camera on close.
- It offers a light (torch) and a camera switch where available.
- Android: `CAMERA` permission added, plus `uses-feature camera required=false`, so phones and terminals without a camera can still install. Capacitor's web view asks for the runtime permission when scanning starts.
- iOS: the button is hidden because WebKit has no BarcodeDetector.
- Whether the Android System WebView offers BarcodeDetector depends on the WebView version and Google Play services. Where it doesn't, the button is hidden. **Needs a real-device check.**

**Printing**
- **Browser and desktop:** the `#sella-thermal-slip` print stylesheet is used.
  - The page size is set at print time from Receipt settings (58 mm, or 76 mm for 80 mm rolls).
  - On 58 mm paper the slip is 48 mm wide, and long rows wrap instead of clipping.
  - The slip has: shop name, address, phone, receipt number and date; the items with price × quantity; item count, subtotal, discount, **TOTAL**, each payment method with its reference, cash given, change, balance due and cashier; plus the RRA block **only when a real VSDC response exists**; and the footer.
- **Android / iOS apps:** the receipt PDF (`receiptPdfBlob`, the same content as the slip) goes to the system share sheet.
- **Not verified:** paper cutting, blank trailing pages and printer-offline states all depend on the printer driver or app.

**Sound** (`src/lib/posSound.ts`)
- **Tones:** five, made with Web Audio — scan tick, item added, two-note success, low two-note error, and alert. Each is 0.35 s or shorter, at 7% volume.
- **Overlap:** a new sound stops the one still ringing, and an identical repeat within 60 ms is dropped.
- **Settings:** on by default, with a switch in Receipt settings.
- **Playback:** only after a tap or a scanner key, and silent when audio is unavailable.
- **Not tested:** playback on a muted phone or on terminal speakers.

---

## F. Google Play readiness

| Item | Status |
|---|---|
| Architecture | Capacitor 8 Android. This is the right choice: it keeps the shared web code and allows native plugins for vendor printers or scanners later. A TWA would block that. |
| Application ID | `com.sella.app` |
| SDK levels | minSdk 24, compileSdk 36, targetSdk 36. Re-check Play's target-API rule at submission time. |
| Version | versionCode 4, versionName 1.2.0. **Raise versionCode to 5 before the next upload.** |
| Signing | Release `signingConfig` reads the gitignored `android/keystore.properties`. The keystore is not in git. |
| AAB | `android/app/build/outputs/bundle/release/app-release.aab` dates from 7 Dec, **before** these changes. Rebuild it with `npx cap sync android` and `./gradlew bundleRelease`, using Android Studio's JDK. |
| Icons and splash | Adaptive icons (`mipmap-anydpi-v26`). The splash is black #000000 via the Android 12 SplashScreen API. |
| Permissions (merged manifest of the built APK) | INTERNET, **CAMERA (new, optional)**, VIBRATE, ACCESS_NETWORK_STATE, POST_NOTIFICATIONS, WAKE_LOCK and C2DM RECEIVE. All but CAMERA come from the Capacitor haptics and push plugins; the Play Console permission list should match. |
| Store listing assets | `store-assets/google-play`: 4 phone screenshots at 1080×1920 and a 1024×500 feature graphic. Listing text is in `docs/release/store-listings`. |
| Privacy policy | Updated to describe camera barcode scanning: frames are read on the device and never saved or uploaded. |
| Data safety | `docs/store/DATA_SAFETY_DRAFT.md`. Camera frames are processed on the device and not collected, so the data-collection answers do not change. The permission list in the Play Console will now show Camera. |
| Account, D-U-N-S, testing track, content rating, production access | **Outside the code; must be done in the Play Console.** New personal developer accounts need a closed test before production access; organisation accounts need verification. Check Google's current rules at submission time. |

---

## G. Security and reliability

- **Payments:**
  - In-shop MTN MoMo, Airtel and bank payments are **recorded by the cashier**, with an optional reference number. Sella does not start or confirm customer MoMo payments at the till. It never shows a MoMo sale as confirmed by a provider.
  - Subscription payments use Paypack and Flutterwave edge functions with webhooks and verification.
  - The test-only `test-payment-confirm` fails closed in production, except for a superadmin. That superadmin exception should be reviewed before launch.
- **Duplicate sales:** `submitLock` and an idempotent `saleKey` guard the save. Split payments and change are calculated in `paySlices.ts` and `money.ts`; the earlier pass tested both.
- **Offline:** sales and payments go to an outbox (`src/db/outbox.ts`) with a pending count in `OfflineBanner` and a conflict review page (`/sync-conflicts`). Queued receipts are marked "Saved offline · will sync".
- **Secrets:** `.env*`, `*.keystore`, `*.jks` and `android/keystore.properties` are gitignored. There are no secrets in tracked files (see `SECURITY_AND_STORE_AUDIT.md`).
- **Tenant isolation:** covered by `scripts/rls-two-shop-matrix.mjs`. It was not re-run in this pass.
- **Accessibility (new UI):**
  - Every control has an accessible name.
  - The camera status line is `aria-live`.
  - The paper-width buttons use `role=radio` with `aria-checked`.
  - Sound is never the only feedback.

---

## H. Files changed in this pass

| File | Why |
|---|---|
| `src/hooks/useBarcodeScanner.ts` | Never lose a fast typist's keys; Enter only counts when fast; Tab suffix; ignore Shift |
| `src/lib/barcode.ts` (new) | Barcode, SKU and id lookup, with UPC-A and EAN-13 treated as the same |
| `src/lib/posSound.ts` (new) | Checkout tones and on/off setting |
| `src/components/sale/CameraScanner.tsx` (new) | Optional camera scanning |
| `src/pages/AddDebt.tsx` | Scan button, camera sheet, shared barcode lookup, sounds |
| `src/components/sale/SaleComplete.tsx` | Native print through the share sheet; 58/80 mm page size; full totals on the slip |
| `src/lib/sharePdf.ts` | `printPdfBlob` uses the share sheet inside the native apps |
| `src/lib/receiptPrefs.ts` | `paperWidth` setting (default 80) |
| `src/pages/ReceiptSettings.tsx` | Paper width choice and checkout sounds switch |
| `src/index.css` | 58 mm slip layout |
| `src/pages/DocumentationPage.tsx` | Printer help now matches what Sella does |
| `src/components/marketing/DownloadCenter.tsx` | Removed the Bluetooth-printer (iOS) and cash-drawer (Windows) claims |
| `src/pages/PrivacyPolicy.tsx` | Camera use for barcode scanning |
| `android/app/src/main/AndroidManifest.xml` | Optional `CAMERA` permission and feature |
| `src/test/barcode-scanner.test.ts`, `src/test/barcode-match.test.ts`, `src/test/pos-sound.test.ts` | 10 new tests |

---

## I. Outstanding (needs hardware, credentials or approval)

1. **Physical testing:**
   - Android phone: camera scan, print through the share sheet, sounds, offline sale then sync.
   - At least one SUNMI or PAX terminal: built-in scanner, built-in printer through the vendor's print service.
   - A USB and a Bluetooth HID scanner.
   - A 58 mm and an 80 mm printer.
2. **Direct printer integration:** direct Bluetooth or built-in printing without an extra app needs a native Capacitor plugin for ESC/POS over Bluetooth, and for each vendor's SDK (SUNMI InnerPrinter, PAX). Choose the target terminals first.
3. **Mobile Money at the till:** this needs provider API access. A Paypack or MTN MoMo collection request would come from the shop's own merchant account, and the sale would only be confirmed by a verified callback.
4. **RRA:** VSDC integration code exists (`supabase/functions/rra-vsdc`, `src/lib/rraVsdc.ts`). Certification needs RRA testing and approval. Sella is **not** RRA-certified, and nothing in the app says it is.
5. **Google Play:**
   - Rebuild and sign the AAB with versionCode 5.
   - In the Play Console: account verification, a closed testing track, content rating, data safety, store listing, and production access.
6. **Earlier pass items still open:** the "umukiliya" / "umukiriya" spelling split; app dark mode; cloud-mode and admin screens not exercised.

---

## J. Verdict: READY FOR CONTROLLED BETA

**Evidence for:**
- Selling, Ideni, split payment, discount and change calculations are correct in browser tests: 30,000 total, 40,000 given, 10,000 change.
- All 476 tests (70 files) pass; typecheck, lint and the production build pass.
- The Android debug build compiles: `assembleDebug` exits 0 and produces a 22 MB `app-debug.apk`.
- Offline queueing exists.
- Website claims now match what is built.

**Why not public launch yet:**
- No physical device, scanner or printer has been tested in this pass.
- Printing on Android depends on a printer app.
- MoMo at the till is recorded by hand, not confirmed by a provider.
- The Play Console steps and RRA certification are still to do.

A beta with a few real shops, each on a known phone or terminal with a known printer, is the right next step.
