# Test results

Date: 27 November 2026  
Staging project: `nyfwfdpmuwlhzjachdyh`  
Evidence file: `simulation-evidence.json`

## Staging simulation

85 of 85 checks passed on the second complete run.

The first run had two bad checks in the harness, not two corrupted ledgers:

- Replaying Aline's first repayment returned the original snapshot (remaining 60,000). The live debt stayed at 0 and still had 4 payments. The harness now reads the live balance.
- Customer index 26 was skipped because sale 026 was reserved for Aline. Sale 051 added that customer. The shop now has 30 customers and 51 orders.

| Check | Result |
|---|---|
| 51 orders through `create_sale_order` | Pass |
| Stock unchanged when sale 001 is submitted again | Pass |
| Aline 80,000 → 60,000 → 45,000 → 20,000 → 0 | Pass |
| Overpayment, zero payment, cross-shop payment, cross-shop sale | Pass |
| Negative stock and zero adjustment | Pass |
| Full return and rejected duplicate return | Pass |
| Partial credit return without a full restock | Pass |
| Cash 375,900 + credit 47,100 = net sales 423,000 | Pass |
| Gross profit 111,150 = net sales 423,000 − cost 311,850 | Pass |
| Control shop and anonymous access | Pass |
| Cashier cannot adjust stock or read the owner profile | Pass |

## Unit tests run with these changes

`vitest` on `whatsappReminder.test.ts`, `reliability.test.ts`, `financial-integrity.test.ts`, and `create-sale-order.test.ts`: 65 tests passed before the extra receipt cases. Re-run the WhatsApp file after the receipt cases were added; see the command log for that run.

## What was not a live test

- The production database
- A real MoMo charge
- A WhatsApp message actually delivered to a handset
- Owner PIN login through the `pin-login` edge function

Anonymous `select` on `sales` fails with `permission denied for function sella_tenant_owner_id`. No rows are returned. That is fail-closed, and it is recorded under SEC-06.
