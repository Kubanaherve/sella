# Staging recovery

Date: 27 November 2026

| Item | Value |
|---|---|
| Project name | sella-staging |
| Project reference | `nyfwfdpmuwlhzjachdyh` |
| Organization | Business (`bpyvxrcptrvsuvsxrpkc`) |
| Region | eu-west-1 |
| Dashboard | https://supabase.com/dashboard/project/nyfwfdpmuwlhzjachdyh |

## Linkage before recovery

- Supabase CLI 2.90.0 is installed and has a saved login for this account.
- `supabase/config.toml` and `supabase/.temp/project-ref` are linked to production project `ixihbqubatyfulnurpco` (Sella). That link was not changed.
- The default `.env` points at production. `.env.staging` points at `nyfwfdpmuwlhzjachdyh`. Production environment variables were not edited.
- No other project was restored, paused, created, or deleted. `Jewerlies Jeanne` and `jewelry-ledger-dev` were visible as paused and were left paused.

## Restoration

The Management API session from the CLI login could list projects and read `sella-staging`.

| Step | Result |
|---|---|
| Status before restore | `INACTIVE` |
| Restore call | `POST /v1/projects/nyfwfdpmuwlhzjachdyh/restore` returned 200 |
| Status while waiting | `COMING_UP`, then `RESTORING` |
| Status after restore | `ACTIVE_HEALTHY` |

No subscription upgrade and no purchase was made.

## Verification after restore

| Check | Result |
|---|---|
| Auth | `ACTIVE_HEALTHY` (GoTrue v2.199.0) |
| REST | `ACTIVE_HEALTHY`. Profiles query with the staging anon key returned an empty list, which was correct for an empty project. |
| Realtime | `ACTIVE_HEALTHY` |
| Storage | `ACTIVE_HEALTHY`. Bucket `receipts` exists and is private. |
| Database | `ACTIVE_HEALTHY` |
| Pooler | `ACTIVE_HEALTHY` |
| Public tables | 23, all with row-level security enabled |
| Policies | 39 |
| Public functions | 28, including `create_sale_order`, `record_payment`, `adjust_inventory`, and `process_sale_return` |
| Applied migrations | 19, from `20261112010000` through `20261119230000` |
| Business rows at restore | 0 profiles, 0 products, 0 clients, 0 sales, 0 debts, 0 payments |

Existing schema, policies, functions, and the receipts bucket were still there. Nothing was reset.

## Schema drift

These repo migrations are not applied on staging, and they were not applied during recovery:

- `20261120150000_universal_trade_catalog.sql`
- `20261120160000_universal_marketplace.sql`
- `20261121120000_normal_pro_plans.sql`
- `20261121143000_subscription_is_pro.sql`

The January 2026 workspace migrations and `20261111000000` / `20261112000000` are also not in the staging history. The running shop schema is the November multi-tenant POS schema.

## Edge functions on staging

Deployed: `owner-reset-cashier-pin`, `lookup-shop-code`, `cashier-join-and-set-pin`, `cashier-pin-login`.

Not deployed: owner `pin-login`, shop registration, WhatsApp OTP, email OTP, and the payment functions. Owner sign-in for this exercise used email and password. Cashier PIN join and login used the deployed functions. No payment function was called.

## Later staging change

After the project was active, migration `20261127140000_sale_return_integrity.sql` was applied to this staging project only. It fixes sale returns. It was not applied to production. See `BUG_TRACKER.md`.

## Outstanding actions

1. Apply the four unapplied product migrations to staging when marketplace and the Normal/Pro flags should be tested there. Do not apply them to production until that rollout is intended.
2. Deploy owner `pin-login` to staging before testing phone-and-PIN owner login there.
3. Keep day-to-day development on `.env.staging` (`vite --mode staging`). The default `.env` is production.
4. The demo shop created after recovery is synthetic. Its sign-in email is `sella.demo.hardware@sella.test`. The password is `DEMO_PASSWORD` in `scripts/testing/run-staging-simulation.mjs`.
