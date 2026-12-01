# Test cases

Line-by-line staging results, including expected totals and actual balances, are in `simulation-evidence.json`. This file is the catalog. Unit tests live next to the code and are listed in `TEST_RESULTS.md`.

## Staging workflow cases

| ID | What is proved |
|---|---|
| AUTH-01 to AUTH-03 | Demo owner and a second shop can sign in. The hardware shop name and trial subscription are present. |
| INV-01, INV-02 | 52 products and 5 suppliers. |
| INV-NEG, INV-ZERO, INV-RECEIVE | Negative stock and a zero adjustment are rejected. A +10 cement receipt is accepted once. |
| STAFF-01, STAFF-02 | Two managers and three cashiers join or sign in with a PIN. |
| SALE-001 to SALE-051 | Each order is saved with the expected total, amount paid, and balance. |
| SALE-REPLAY | The same sale key does not reduce stock twice. |
| DEBT-00 to DEBT-ALINE-4 | 80,000 RWF credit reaches 0 through four repayments. |
| DEBT-REPLAY | Replaying a repayment does not collect twice. The stored response is the original snapshot. |
| DEBT-OVER, DEBT-ZERO, DEBT-PARTIAL | Overpayment and zero are rejected. A partial payment changes only the remaining balance. |
| RET-01 to RET-03 | Full return restocks and reverses cash once. Partial credit return reduces the balance and does not restock every line. |
| REC-01 to REC-05 | Balances stay inside their totals. Cash plus open credit equals net sales. At least 30 customers, 50 orders, and 5 staff exist. |
| SEC-01 to SEC-06 | Cross-shop sale and payment fail. Cashiers cannot adjust stock or read the owner profile. The other shop cannot see the catalog. Anonymous sales are not returned. |

## Unit cases

| Area | File |
|---|---|
| Checkout totals, stock, and offline queue | `src/test/create-sale-order.test.ts` |
| Discounts, dates, and returns in the ledger | `src/test/reliability.test.ts` |
| Money and payment rules | `src/test/financial-integrity.test.ts` |
| WhatsApp reminder, receipt, and link text | `src/lib/whatsappReminder.test.ts` |

WhatsApp cases cover 10 languages for a debt reminder, a click-to-chat URL that is not opened, order and storefront text, isolation between two customers, and cash, credit, partial, and discounted receipt text.

## Not claimed as passed

- Live MoMo collection
- WhatsApp Business API delivery
- Owner phone-and-PIN login on staging (`pin-login` is not deployed)
- Marketplace and public storefront against staging (those migrations are not applied)
- A click-through of every screen on a phone and a desktop browser
