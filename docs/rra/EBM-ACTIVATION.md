# RRA EBM activation sheet — SELLA

SELLA is built so that RRA EBM is part of every sale. Each shop has its own RRA
VSDC device. When a shop's device is **active**, the VSDC signs every sale
before a receipt can be printed, shared or sent, and the receipt carries the
RRA tax totals, the SDC information block, the MRC and the official RRA QR code.

When RRA sends the details below, paste them into a message to Claude exactly
as RRA wrote them. Claude applies them; nothing else in the code has to change.

> Never paste the values into a public chat, an email to customers or a Git
> commit. The communication key (cmcKey) is a secret: it is stored only in the
> server table `fiscal_device_secrets`, which no app user can read.

---

## 1. Values to paste (one block per shop / branch)

```text
ENVIRONMENT            = sandbox            # sandbox | production
SHOP (SELLA account)   = +2507XXXXXXXX       # owner phone or shop code SEL-XXXXXX
TAXPAYER TIN           =                     # 9 digits, from RRA
BRANCH ID (bhfId)      = 00                  # 2 digits, from RRA ("00" = head office)
DEVICE SERIAL (dvcSrlNo)=                    # the serial RRA registered for this device
VSDC BASE URL          =                     # address of the VSDC server, e.g. https://vsdc.example.rw:8080
DEFAULT ITEM CLASS     =                     # 10 digits, used for products without their own class
TRADE NAME             =                     # printed at the top of the receipt (max 20 characters)
ADDRESS                =                     # printed under the trade name
TOP MESSAGE            =                     # optional, max 20 characters
BOTTOM MESSAGE         =                     # optional, max 20 characters

# Only if RRA gives them directly (normally SELLA receives them at initialisation):
SDC ID                 =
MRC                    =                     # 11 characters
CMC KEY                =                     # secret
```

## 2. Also needed once (for the CIS itself)

| Item | Where it goes |
|---|---|
| Official RRA logo file (PNG) | `public/rra/rra-logo.png` — printed on every fiscal receipt (CIS spec 7.29) |
| Software-developer ID and certificate number for the MRC | Recorded in `docs/rra/` and the RRA application |
| Confirmation of request headers (tin, bhfId, cmcKey) | `supabase/functions/rra-vsdc/index.ts` → `vsdc()` |
| Confirmation of the QR receipt-number format | `buildFiscalQr()` in `supabase/functions/_shared/rraFiscal.ts` |
| VSDC time-out, if RRA sets one | Edge-function secret `RRA_VSDC_TIMEOUT_MS` (default 15000) |

## 3. What Claude does with the values

1. Apply migration `supabase/migrations/20261209100000_rra_fiscal_core.sql` (once).
2. Deploy the edge function: `supabase functions deploy rra-vsdc`.
3. Register the device for the shop (SQL editor, as the supplier):

   ```sql
   select public.admin_register_fiscal_device(
     p_user_id        => (select user_id from public.profiles where shop_code = 'SEL-XXXXXX'),
     p_tin            => '<TIN>',
     p_bhf_id         => '<bhfId>',
     p_dvc_srl_no     => '<device serial>',
     p_vsdc_base_url  => '<VSDC base URL>',
     p_environment    => 'sandbox',
     p_default_item_class_code => '<10 digits>',
     p_trade_name     => '<trade name>',
     p_address        => '<address>',
     p_top_msg        => '<top message>',
     p_btm_msg        => '<bottom message>'
   );
   ```

4. Initialise it (signed in as the platform admin):
   `POST /functions/v1/rra-vsdc` with `{ "action": "initialize", "user_id": "<shop user id>" }`.
   RRA returns the SDC ID, MRC and communication key; SELLA stores them and sets
   the device to **active**. If RRA supplied these values directly instead, they
   are written to `fiscal_devices` / `fiscal_device_secrets` with the service key.
5. Make a test sale. The receipt shows "Signed by RRA EBM", the SDC block and the
   RRA QR. Check the row in `fiscal_receipts`.
6. For production: repeat steps 3–5 with `p_environment => 'production'` and
   the production VSDC address.

## 4. How it behaves for a shop

| Device state | What the cashier sees |
|---|---|
| Active | After **Confirm payment**: "RRA EBM is signing this sale…", then "Signed by RRA EBM · SDC … · 12/40 NS". Only then can the receipt be printed, sent on WhatsApp or SMS. |
| VSDC error or no answer | "Receipt not issued yet" with RRA's message and **Sign again**. The sale is saved; no receipt is issued until RRA signs it (CIS spec 10). |
| Being activated | Settings → RRA EBM shows "EBM activation in progress for this shop". Pro shops get the EBM 2.1 copy card after each sale. |

## 5. Where everything lives in the code

| Part | File |
|---|---|
| Rules shared by server and app (codes, tax, item codes, saveSales body, QR, receipt labels) | `supabase/functions/_shared/rraFiscal.ts` |
| VSDC bridge (status, fiscalize, copy, refund, training, proforma, Z report, codes, customer, notices, items, imports, purchases, initialise) | `supabase/functions/rra-vsdc/index.ts` |
| X, Z and PLU report figures (shared by server and app) | `supabase/functions/_shared/rraReports.ts` |
| Database (product tax fields, devices, secret key, counters, signed receipts) | `supabase/migrations/20261209100000_rra_fiscal_core.sql` |
| Database (all receipt types, refund log, Z reports, purchases, imports, inbox) | `supabase/migrations/20261211120000_rra_receipt_types_reports.sql` |
| More → RRA EBM (journal, NR, CS/CR, TS/TR, PS, X/Z/PLU, purchases and imports, RRA services, auditor view) | `src/pages/Ebm.tsx`, `src/components/ebm/`, `src/lib/ebmPrint.ts` |
| App client and hooks | `src/lib/rraVsdc.ts`, `src/hooks/useFiscal.ts` |
| Checkout gate and signing panel | `src/components/sale/SaleComplete.tsx`, `src/components/receipt/FiscalSigningPanel.tsx` |
| Receipt layout (PDF, printer animation, print slip) | `src/lib/receiptThermal.ts`, `src/lib/receiptPdf.ts`, `src/components/sale/ReceiptPrinter.tsx` |
| Product tax type, product type, RRA item class | `src/components/inventory/ProductModal.tsx`, `src/lib/productDraft.ts` |
| Settings → RRA EBM | `src/components/receipt/EbmSettingsEditor.tsx` |
| Tests | `src/test/rra-vsdc.test.ts`, `src/test/rra-receipt-types.test.ts` |

## 6. Still to build before the RRA certification test

Built on 11 Dec 2026 and waiting for RRA keys: NR refunds with the refund log,
CS/CR copies, training mode (TS/TR), proforma (PS), X/Z/PLU reports, purchases
and imports, the Codes/Customer/Select Item/Notice APIs, the purchase code on
sales and the read-only auditor view (More → RRA EBM). Still to build:

- Cash deposits and withdrawals (CIS spec 7.12); X and Z reports print the
  opening deposit as 0 until then.
- A service-mode TIN change with a full reset, and manual date and time input
  (CIS spec 7.2).
- Storing an image of each printed receipt (CIS 6.5, 7.14); today any receipt
  is printed again from its stored VSDC data.
- Branch APIs (`/branches/*`), item composition and `/stock/selectStockItems`.
- Re-signing of sales that were saved offline (they are saved and synced; the
  receipt for them must be printed from Sales once signed).
- Apply migration `20261211120000_rra_receipt_types_reports.sql` and deploy
  `rra-vsdc` together with the earlier fiscal migration, when the release is approved.
