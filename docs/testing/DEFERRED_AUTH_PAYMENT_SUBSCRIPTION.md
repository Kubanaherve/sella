# Deferred: authentication, MoMo Pay, and subscriptions

These were inspected and then left for the next phase. No live charge was made. No plan price was edited. No merchant subscription was activated or cancelled.

## Authentication

What works now:

- Email and password sign-in against staging GoTrue for the demo owner and the control shop.
- Cashier join and cashier PIN login through the edge functions that are deployed on staging.
- New owners receive a profile, a shop code, and a 7-day trial from `handle_new_user_saas`.
- Cashiers do not get a shop profile. They cannot read the owner profile.

What is not done:

- Owner `pin-login` is not deployed on staging, so the phone-and-PIN screen cannot complete there.
- Registration OTP functions (`send-whatsapp-otp`, `verify-whatsapp-otp`, email OTP) are not deployed on staging.
- This phase did not redesign sessions, PIN storage, or the login screens.

## MoMo Pay

What works now:

- A sale can record method `momo` or a split of cash and MoMo.
- The reference is stored. Reuse of a MoMo reference on another debt in the same shop is rejected by `record_payment`.
- Those rows are bookkeeping. The simulation used references prefixed with `DEMO-`.

What is not done:

- No call to MTN MoMo, Paypack, or Flutterwave.
- No payment was marked as confirmed by a provider.
- Staging does not have the payment edge functions deployed, and they should not be deployed until the payment phase uses test credentials on purpose.

## Subscriptions

What works now:

- A new shop gets `trialing` and can write during the trial. The demo sales depended on that.
- Prices in code remain Normal 27,000 / 270,000 and Pro 48,500 / 485,000 RWF.
- The app already gates product import, customer import, and Ask the Shop behind Pro.
- Expired shops are meant to keep read access and lose writes. That path was not the focus of the shop simulation.

What is not done:

- Staging is missing `20261121120000_normal_pro_plans.sql` and `20261121143000_subscription_is_pro.sql`, so the plan flag on staging is still the earlier trial tier.
- No new restriction was added that would lock the demo users out.
- The recommendation for what belongs on Normal versus Pro is in `PRICING_ANALYSIS.md`. It is not enforced.

## Next phase, in order

1. Deploy and test owner PIN login on staging, including rate limits and a wrong PIN.
2. Apply the plan migrations on staging and confirm a Normal shop and a Pro shop see the intended screens.
3. Only then connect a sandbox MoMo or Paypack collection, with test numbers, and keep provider confirmation separate from a manually recorded MoMo sale.
