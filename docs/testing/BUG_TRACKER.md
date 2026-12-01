# Bug tracker

## Fixed in this phase

| ID | Severity | Problem | Fix | Check |
|---|---|---|---|---|
| BUG-01 | Critical | `process_sale_return` put every item back in stock, left the charge and the cash untouched, and a second call restocked the basket again. | `supabase/migrations/20261127140000_sale_return_integrity.sql`, applied to staging only. A return cannot exceed the sale. Cash handed back is stored in `cash_reversed`. The basket is restocked once, and only when the whole charge has been reversed. Reports subtract returns from net sales and cash reversals from money collected. | RET-01, RET-02, RET-03, REC-03 |
| BUG-02 | Medium | Debt WhatsApp text named the shop and the pay number, and omitted the customer and the outstanding balance. | `debtWhatsAppMessage` now includes the customer, the balance, and `RWF`. The debts screen and the reminder flow pass those fields. | `src/lib/whatsappReminder.test.ts` |
| BUG-03 | Medium | The inventory hero called unsold retail-minus-cost "Inyungu", which reads as profit already earned. | The card now shows purchase cost and "Margin ku stock". | Inventory screen copy |

## Open

| ID | Severity | Problem | Notes |
|---|---|---|---|
| BUG-04 | Low | Anonymous reads of `sales` raise `permission denied for function sella_tenant_owner_id` instead of an empty list. | No rows leak. The policy should still execute for the `anon` role, or the client should treat this error as empty. |
| BUG-05 | Medium | Recent sale rows show `sale_price × quantity` and do not show the basket discount. The discount is stored on the debt. Dashboard net sales do subtract it, which is why REC-03 balances. | A grouped receipt total would match what the customer was charged. |
| BUG-06 | Low | A discount equal to the basket total is saved as a 0 RWF sale. | Seen on `sella-demo-sale-041`. Decide whether a comp sale should require a reason. |
| BUG-07 | Low | An idempotent payment replay returns the snapshot from the original call, not today's balance. | The ledger does not double-charge. A client that displays the replay as the current balance would be stale. |
| BUG-08 | Medium | Owner phone-and-PIN login cannot be exercised on staging. | `pin-login` is not deployed there. Email login and cashier PIN login work. |
| BUG-09 | Low | Managers are stored as managers and then treated as cashiers at checkout: no discount and no backdated sale. | The RPC sets `v_cashier` for every user who is not the owner. |

## Not a defect

- Whole-unit quantities. Fractional kg or metres would be floored by the database, so the app rejects them.
- Suppliers are a text field on the product. There is no supplier invoice ledger.
- MoMo in this phase is a payment method on the sale, not a collection.
