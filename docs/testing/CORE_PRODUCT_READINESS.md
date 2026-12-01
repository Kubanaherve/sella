# Core product readiness

Decision: **CORE PRODUCT VALIDATED, SECURITY OR OPERATIONAL GAPS REMAIN.**

This is not a production-launch decision. Authentication, live MoMo, subscriptions, and store review are still open. The shop workflow that was exercised on staging does calculate, save, and isolate correctly.

## A. What was tested

The staging project was restored, then a synthetic hardware shop was run through the real sale, payment, stock, and return functions. Unit tests covered money, discounts, dates, and WhatsApp text. Production was not written to.

## B. Business simulation

- 52 products, 5 suppliers, 3 of them at or under the reorder point
- 30 synthetic customers
- 5 staff: 2 managers and 3 cashiers, signed in with PIN
- 51 completed orders and 62 sale lines
- Aline's 80,000 RWF credit, repaid in four steps to 0
- One full cash return and one partial credit return
- One goods receipt of 10 bags of cement

Details and the shop code are in `BUSINESS_SIMULATION.md`.

## C. Financial reconciliation

| | RWF |
|---|---:|
| Net sales | 423,000 |
| Cash after the cash return | 375,900 |
| Outstanding credit | 47,100 |
| Cost of goods sold | 311,850 |
| Gross profit | 111,150 |

375,900 + 47,100 = 423,000. Gross profit is net sales minus cost.

## D. WhatsApp

Tested: message generation and `wa.me` links for debt reminders, receipts, order updates, and a storefront inquiry. Ten languages include the shop, the customer, the amount, and RWF. One customer's message does not contain another customer's name.

Not tested: handing the link to the operating system, and delivery. There is no WhatsApp Business API configured, so nothing was marked delivered.

## E. Bugs

Fixed: returns that restocked without reversing money, debt reminders without a balance, and the inventory screen calling unsold margin profit.

Still open: anonymous sales queries error instead of returning no rows, recent sale lines omit the basket discount, a 100 percent discount can total 0, payment replays return an old snapshot, owner PIN login is not deployed on staging, and managers are checked out as cashiers.

## F. Pricing

Keep 27,000 and 48,500 RWF for now. Put two cashiers on Normal. Keep a second shop, import, and bulk debt reports on Pro. Do not withhold sales, credit, stock, or receipts. Full reasoning is in `PRICING_ANALYSIS.md`. Prices were not changed.

## G. Security

Passed: a second shop cannot see or sell the demo stock, cannot pay the demo shop's debt, a cashier cannot adjust stock or read the owner profile, and an anonymous caller gets no sales rows.

Needs attention: the anonymous query fails inside a security-definer helper instead of returning an empty set. RLS itself did not leak. Service-role keys stay in `.env.staging`, which is gitignored.

## H. Deferred

Owner PIN login, OTP registration, sandbox MoMo collection, and applying the Normal/Pro migrations. See `DEFERRED_AUTH_PAYMENT_SUBSCRIPTION.md`.

## I. Decision

**CORE PRODUCT VALIDATED, SECURITY OR OPERATIONAL GAPS REMAIN.**

The counter, the credit book, stock, and the totals agree on staging for this shop. The product is not ready to seal authentication, take live payments, or enforce paid plans until the deferred list is done on purpose.
