# Business simulation

Shop: **SELLA DEMO HARDWARE & GENERAL STORE**  
Shop code: `SEL-4A9CAY`  
Owner email: `sella.demo.hardware@sella.test`  
Project: `nyfwfdpmuwlhzjachdyh`  
Run: 27 November 2026, recorded in `simulation-evidence.json`

The owner is Mukamana Grace. Staff are two managers (Uwimana Diane, Habimana Eric) and three cashiers (Ingabire Claudine, Ndayisaba Patrick, Uwase Chantal). A second shop, **SELLA ISOLATION CONTROL SHOP**, exists only to try to read and write the demo shop's data.

## Catalog

52 products across construction, hardware, electrical, household, food, personal care, and general merchandise. Costs sit below selling prices. Units include bag, piece, meter, kg, bottle, bucket, box, roll, pair, tin, and pack.

Five suppliers, stored on the product because the schema has no supplier ledger:

- CIMERWA Trade Desk
- Nyamirambo Hardware Wholesale
- Kigali Electrical Supply
- Kimironko Foods Depot
- Remera General Distributors

Nails, the wheelbarrow, and roofing nails start at or under their reorder point and were not sold. Other products were given enough stock to cover the sales. Cement then received 10 extra bags through `adjust_inventory`.

Quantities are whole units. The checkout rejects fractions because the stock column is an integer and flooring a typed fraction would undercharge.

## People

30 synthetic customers, including Mukamana Aline. No real phone numbers were used.

## Sales

51 orders were completed through `create_sale_order` (50 in the planned mix, plus one cash sale so the skipped customer index still exists). They produced 62 sale lines because some baskets have two products.

| Kind | Orders |
|---|---:|
| Cash | 15 |
| MoMo bookkeeping | 10 |
| Credit | 10 |
| Mixed cash and MoMo | 5 |
| Discounted | 3 |
| Single small item | 2 |
| Cashier-rung | 5 |

Cashiers rang sales 046–050 with their own sessions. The database stored their user id on those lines. Repeating sale 001 with the same idempotency key left stock unchanged (37 before and after).

One discounted basket was cheaper than the 1,000 RWF discount, so the charge became 0 RWF. The server capped the discount at the merchandise total and accepted the order.

## Credit

Mukamana Aline took goods worth 80,000 RWF on 22 November 2026 and then paid 20,000, 15,000, 25,000, and 20,000 RWF. The live balance after each step was 60,000, 45,000, 20,000, and 0. Replaying the first 20,000 RWF payment returned the original snapshot (remaining 60,000) and left the live balance at 0, with 4 payments on that debt.

Other checks: a payment above the balance is rejected, a zero payment is rejected, and a 1,000 RWF partial payment reduces only that debt.

## Returns

- A 500 RWF cash sale was fully returned. Stock went back and 500 RWF was recorded as cash reversed. A second return of the same sale was rejected.
- A 1,000 RWF return against an open credit reduced the balance and did not restock the whole basket.

## Money after those operations

| Measure | RWF |
|---|---:|
| Gross line sales | 427,500 |
| Discounts | 3,000 |
| Returns | 1,500 |
| Net sales | 423,000 |
| Cash collected after the cash return | 375,900 |
| Outstanding credit | 47,100 |
| Cost of goods sold, after the restocked return | 311,850 |
| Gross profit | 111,150 |

Cash collected plus outstanding credit equals net sales: 375,900 + 47,100 = 423,000.

Gross profit is net sales minus cost. It is not the selling price and it is not cash in the drawer.

## Isolation

The control shop cannot see `SDH-` products, cannot sell the demo shop's cement, and cannot post a payment against a demo debt. An anonymous request cannot read sales. A cashier cannot adjust stock and cannot read the owner profile.
