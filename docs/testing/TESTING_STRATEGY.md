# Testing strategy

Sella is tested as the system a Kigali shop actually runs: stock, checkout, credit, cash, and reports must agree.

## Environments

| Surface | How it is used |
|---|---|
| Unit tests (`vitest`) | Money, reports, WhatsApp text, checkout rules. No network. |
| Staging `nyfwfdpmuwlhzjachdyh` | Live Postgres RPCs with the demo shop's own login. |
| Production `ixihbqubatyfulnurpco` | Not used. The CLI link and the default `.env` still point there. |

Start the app against staging with `npx vite --mode staging`. Do not change `.env` to reach staging.

## What "a sale" means

A completed sale is a call to `create_sale_order` as a signed-in owner or cashier. The script does not insert sale rows. The same rule is used for repayments (`record_payment`), stock adjustments (`adjust_inventory`), and returns (`process_sale_return`).

MoMo rows use payment method `momo` and a `DEMO-` reference. They are bookkeeping. No MoMo, Paypack, or Flutterwave endpoint is called.

## Repeatability

`scripts/testing/run-staging-simulation.mjs` is safe to run again.

- Products are inserted only when the `SDH-` SKU is missing. Quantities are not reset.
- Sales and repayments use stable idempotency keys.
- The cement receipt and the two returns are skipped when their audit or refund rows already exist.
- Every demo person, phone, and supplier is synthetic. Phones are in the reserved `+250700000xxx` range.

## Evidence

- Machine-readable staging results: `docs/testing/simulation-evidence.json`
- Narrative: `TEST_RESULTS.md`, `BUSINESS_SIMULATION.md`, `BUG_TRACKER.md`

## Out of this phase

Authentication redesign, live MoMo Pay, and subscription enforcement. Those are listed in `DEFERRED_AUTH_PAYMENT_SUBSCRIPTION.md`.
