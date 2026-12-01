# Pricing analysis

This is a recommendation. Live prices in `src/lib/planCatalog.ts` were not changed.

Current published prices:

| Plan | Month | Year |
|---|---:|---:|
| Normal | 27,000 RWF | 270,000 RWF |
| Pro | 48,500 RWF | 485,000 RWF |

The year is ten months, so two months are free. A 7-day trial already exists and currently has the Pro cashier allowance in code. Staging does not yet have the Normal/Pro flag migrations.

## How a shop actually uses Sella

The demo hardware shop needed, on a normal day: products, a sale, a split payment, a credit book, a repayment, a receipt, a WhatsApp reminder, and a number for cash versus what is still owed. Those are the product. A plan that turns any of them off will feel broken, not premium.

## Feature placement

| Feature | Normal | Pro | Reason |
|---|---|---|---|
| Sales, cash, and split tender | Yes | Yes | This is the counter. Restricting it pushes people back to a notebook. |
| Credit (Ideni), partial payments, balances | Yes | Yes | Credit is why many shops would pay at all. |
| Stock, low-stock alert, stock receipt | Yes | Yes | A sale that does not move stock is not a shop system. |
| Receipts and WhatsApp click-to-chat | Yes | Yes | Customers already ask for this on the spot. The message is cheap to generate. |
| Basic daily cash and credit totals | Yes | Yes | The owner has to trust the day. |
| 1 shop | Yes | Yes | One location is the normal Kigali shop. |
| Cashiers | 2 | 5 | One cashier besides the owner is a small shop. Three to five is a busier counter. The current Normal limit of 1 cashier is tight: the demo shop hired three. |
| Extra shops | No | Up to 3 | A second branch is a real step up in operations and support. |
| Product and customer import | No | Yes | Useful once, and it creates support load when the file is wrong. |
| Debt PDF packs and the shop assistant | No | Yes | Helpful, not required to take money today. |
| Desktop command search | No | Yes | Most first customers will be on a phone. |
| Multi-branch stock transfer | No | Later | Not built as a transfer ledger yet. Do not sell it. |
| WhatsApp Business API broadcasts | No | Add-on | Delivery, templates, and Meta fees are a different cost. |
| Live MoMo collection and settlement | No | Add-on or included later | Provider fees and support are not a screen. |
| Accountant export, audit pack, API | No | Enterprise later | Few shops will pay for this in year one. |

## What should never be shut off to force an upgrade

- Recording a sale
- Seeing today's cash and today's credit
- The customer's outstanding balance
- A receipt
- A one-to-one WhatsApp reminder or receipt link
- The owner's own data if the subscription lapses (read-only is already the right idea)

## What can justify Pro

- More than two cashiers
- A second or third shop
- Importing an existing stock list
- A written debt report the owner can send or print in bulk
- The in-app assistant

## Prices

27,000 RWF a month is plausible for a shop whose credit book and stock are worth more than that in a single missed debt. 48,500 RWF needs a visible difference. With the table above, Pro is "more people and more than one shop", which a busy hardware shop can understand. It is not "the cheap plan hides the total".

Keep the annual price at ten months. Shops that can pay once will churn less.

Do not raise either price until a few shops have used Normal for a month and said what they would pay not to lose.

## Risks

- Normal with only one cashier will feel punishing to any shop that already has a helper. They will share a PIN or leave.
- Pro that is only a higher cashier count will feel thin to a single-location shop that does not need five people. Import, reports, and a second shop are the difference they can see.
- Gating credit, stock, or receipts will train merchants to keep a paper book beside Sella.

## Rough revenue, if the prices stay

These are illustrations, not a forecast.

| Mix after 200 paying shops | Monthly |
|---|---:|
| 160 Normal, 40 Pro | 6,260,000 RWF |
| 120 Normal, 80 Pro | 7,120,000 RWF |

A 10 percent monthly cancel rate wipes the gain from pushing people onto Pro. Retention matters more than the upgrade.

## Interviews to run before changing the price

1. How many people stand at the counter on a Saturday?
2. Would you pay 27,000 if credit and stock are included and a second cashier is included?
3. What would a second shop be worth, separately from a nicer report?
4. Do you want Sella to collect MoMo, or only to record that the customer paid?
5. What would make you stop paying after the trial?
