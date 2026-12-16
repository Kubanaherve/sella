# Rapid POS billing: engineering report (2026-12-15)

Branch `feature/product-polish`. Nothing is committed yet.

## 1. What was built

| Area | Route / file | Summary |
|---|---|---|
| Dashboard till panel | `/dashboard` → `components/pos/PosDashboardPanel.tsx` | Today's sales (total, % against yesterday at the same time, bills, items, average ticket), 2×2 quick actions, recent till bills that open their receipt, and **Start billing** as the primary button. The classic sale form stays one tap below it. |
| Billing screen | `/pos/bill` → `pages/pos/BillingScreen.tsx` | The camera viewfinder takes about 55% of the screen, with reticle, scan line, close, torch and camera switch. Four round buttons: Amount, Add manually, Search, Pause. Below it sit the Latest Scan card and the sticky "View cart" pill (unit count and total). |
| Barcode engine | `services/pos/barcode.worker.ts`, `barcodeScanner.ts`, `lib/pos/scanCodes.ts` | Uses the native BarcodeDetector, or the ZXing WebAssembly decoder in a worker when the browser has none. Reads EAN-13/8, UPC-A/E, Code128, Code39, ITF and QR. EAN/UPC check digits are validated, and a code must appear on 2 frames before it counts. The same item is not added again until it leaves the view. Bluetooth keyboard scanners work through `useBarcodeScanner`, with a configurable prefix and suffix. |
| Visual recognition | `lib/pos/visualDescriptor.ts`, `services/pos/visualRecognition.ts` | Classical image matching (colour histogram, layout, edge texture) of the reticle area against product photos and views learned from verified barcode scans. The default is **suggest only**. Auto-add needs a score above the threshold, a clear lead over the runner-up, and 3 stable frames. It never boxes or names an item without a real match. |
| Cart / checkout | `/pos/cart` → `pages/pos/CartScreen.tsx` | Lines with + / − / remove (stock-limited), and editing of custom-amount lines. Customer selector using the existing customer book; Credit requires a name and phone. Owner-only discount. Inclusive VAT breakdown. Cash (amount given, change, quick notes), Mobile Money (MTN/Airtel, the shop's own QR, transaction ID), Card (approval code) and Credit (part payment and due date). **Save** holds the bill; **Charge** cannot record a sale twice. |
| Saved bills | `/pos/held` → `pages/pos/HeldBills.tsx` | Resume or delete. Resuming first saves the bill currently open. |
| Receipt | `/pos/receipt/:id` → `pages/pos/ReceiptScreen.tsx` | Full invoice with a PAID / PART PAID / UNPAID-CREDIT badge and sync state. **Share** sends a PDF to the native share sheet (download on desktop). **Print** goes to the thermal printer when one is connected, otherwise to the system print or AirPrint sheet. Optional auto-print after Charge. "EBM / WhatsApp" opens the existing sale-complete sheet for RRA signing and WhatsApp. |
| Thermal printing | `lib/pos/escpos.ts`, `services/pos/printer/printerService.ts`, `components/pos/PrinterSheet.tsx`, `BluetoothPrinterPlugin.java` | ESC/POS for 58 and 80 mm rolls: wrapping, bold and size, cut, and native or raster QR. Transports: Android Classic Bluetooth (native plugin, paired list), BLE (Web Bluetooth), and USB/serial (Web Serial; device chooser added in Electron). The printer is remembered and reconnects. "Connected" is shown only after the link actually opens; "Sent to the printer" is shown only after the bytes are written. |
| Money engine | `lib/pos/pricing.ts` | Integer RWF, RRA tax types A–D, VAT included in prices and extracted in centimes. The discount is split by largest remainder. There is one engine for the cart, receipt, PDF and printer. |
| Bill store | `services/pos/posStore.ts`, `billingService.ts`, `contexts/PosContext.tsx` | IndexedDB `sella_pos` stores the active, held and completed bills, written on every change. Invoice numbers have the form `S-YYMMDD-DEVICE-0001` and are allocated inside a transaction. The idempotency key and invoice number are saved **before** the sale is sent and reused on every retry. Queued offline bills are marked synced when their outbox row completes. |
| Google / Apple sign-in | `lib/oauth.ts`, `components/auth/*`, `pages/OAuthCallback.tsx`, `supabase/functions/oauth-complete-shop` | Shown only when switched on per build. On iOS, Google appears only together with Apple. Native apps use the system browser and the `com.sella.app://auth-callback` deep link. A new owner sets shop name, phone and PIN once, and phone + PIN works afterwards. |

## 2. Reused, not duplicated
- The sale is still recorded only by the `createSaleOrder` RPC (cloud) or Dexie (local), and offline sales still go through the existing outbox. There is no second database and no new sync engine.
- Reused: customer book (`useCustomerSuggestions`), receipt PDF (`buildShopReceiptPdf`), share and print (`sharePdfBlob`, `printPdfBlob`), POS sounds, haptics, `SaleComplete` (EBM signing and WhatsApp), entitlement and cashier checks.

## 3. Database migration: **must be applied before the cloud till is used**
`supabase/migrations/20261215100000_pos_custom_lines_card.sql`:
- adds `card` as a payment method;
- allows custom lines (no product, no stock movement);
- uses the till's invoice number when it is well-formed and free, otherwise falls back to `R-…`;
- records `custom_line_count` in the audit log.

RLS is unchanged and the function still checks the tenant (`sella_tenant_owner_id()`), advisory lock, idempotency replay, row locks and the cashier price and discount locks. Until it is applied, the app shows "Server update required…" for card or custom lines. Product-only cash, MoMo and credit sales work either way.

## 4. Dependencies added
- `barcode-detector` 3.2.6 (ZXing wasm 3.1.9). The 958 KB wasm is now in the offline precache.
- `@capacitor/browser` 8.0.5 (system browser for OAuth).
- `npm install` reported existing audit warnings; they have not been reviewed here.

## 5. Tests and results

**Ran and passed**
- `npm test`: 74 files, **539/539** passed. This includes the new `src/test/pos-till.test.ts` (26 tests: money engine, scan gating, ESC/POS bytes, receipt model, Kigali-day metrics, visual decisions, concurrent invoice numbers, single-send charge, retry with the same key and number, credit and short-cash validation, cashier discount lock, hold and resume, OAuth URL parsing).
- `npm run typecheck`, `npm run lint` (0 problems), `npm run build`.
- `scripts/db-pos-test.sh` (all migrations on throwaway Postgres): **16/16**.
- `scripts/db-isolation-test.sh`: **75/75**.
- Android `processDebugMainManifest` + `compileDebugJavaWithJavac`: success.
- Browser preview (local-data mode, phone size):
  - test shop created;
  - Bluetooth-scanner keystrokes added Sugar ×2 and Soap ×1; an unknown code showed a "no product" message with a Search action;
  - a custom amount was added;
  - Soap stopped at its stock of 3;
  - Credit was refused without a customer;
  - a customer was added and a part-paid credit sale charged;
  - the receipt showed `S-261215-M2SE-0001` and PART PAID;
  - stored data matched: Soap 3→0, Sugar 10→8, custom line took no stock, 3 sale rows = 7,400, debt 4,400 under the till invoice number;
  - the PDF was generated;
  - New bill started empty;
  - the dashboard panel showed 7,400 / 1 bill / 6 items.

**Bugs found and fixed during testing**
- The scan gate never re-added the same product after it was lifted away and shown again.
- `/pos` was missing from the guard's signed-in routes, so it was reachable without the PIN gate.
- The worker build format broke the production build.
- The iOS camera permission text did not mention barcode scanning (App Review 5.1.1).

**Not verified (needs real devices or credentials)**
- Camera scanning on a phone (the preview pane blocks the camera), torch, and camera switching.
- Visual recognition accuracy on real products.
- Printing on a physical 58/80 mm printer over Bluetooth Classic, BLE or USB.
- Native share sheet, AirPrint, and the Electron device chooser.
- Google and Apple sign-in end to end (providers not configured yet), and the `oauth-complete-shop` function (Deno is not installed here, so it was not type-checked or run).
- The cloud RPC path against your real Supabase project (migration not applied).
- MTN MoMo and RRA VSDC (waiting for credentials).

## 6. Known limitations, stated plainly
- **Till Mobile Money and card payments are recorded, not verified.** Sella has no merchant API for the shop's own wallet. The cashier confirms the SMS or slip, and the screen says so. The payment QR is the shop's own MoMoPay or Airtel sticker, scanned in POS settings; nothing is generated.
- iOS cannot drive Bluetooth receipt printers directly; it uses AirPrint or the share sheet.
- Visual matching is classical appearance matching, not a trained model. It is reliable for distinctive packaging and weak for look-alike items, which is why it suggests by default.
- Invoice numbers are unique per device and day; the server's unique index is the final guard, and on a clash it falls back to an `R-` number.

## 7. To launch
1. Apply the migration to staging, run `scripts/db-pos-test.sh` against it, then apply it to production.
2. `supabase functions deploy oauth-complete-shop`.
3. Follow `docs/CREDENTIALS_INTAKE.md` when the MTN, RRA, Google and Apple values arrive.
4. Rebuild: `npm run build && npx cap sync`; bump the Android `versionCode`; archive iOS.
5. On a real phone:
   - scan EAN/QR items;
   - pair a printer and print a test page;
   - charge offline, go back online, and confirm the bill turns **synced** and stock moved once.
