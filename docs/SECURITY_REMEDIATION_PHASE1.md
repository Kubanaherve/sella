# Phase 1 security remediation (local prep only)

This document lists what was prepared in the repository and what **you** must run on staging/production. Nothing here applies SQL to a remote Supabase project automatically.

## Root cause summary

1. **Profiles world-readable:** `20261120160000_universal_marketplace.sql` added `profiles_marketplace_browse USING (true)`. That migration was applied to production (commit `b65529a`); the fix file was never committed or applied.
2. **Derived Auth passwords:** Owner and cashier Supabase Auth passwords were `sella_<pin>_<last4>` / `sella_staff_<pin>_<last4>`, brute-forceable via `/auth/v1/token?grant_type=password`, bypassing edge PIN lockouts.
3. **Over-broad RPC grants:** Several security-definer functions remained callable by `anon` on production.

## Apply order (staging first, then production — your approval)

Run in the Supabase SQL editor or CLI **per environment**, in this order:

| Order | Migration file | Purpose |
|------:|----------------|---------|
| 1 | `20261127140000_sale_return_integrity.sql` | Return / restock integrity (non-security but paired with POS) |
| 2 | `20261130150100_sale_quantity_integrity.sql` | Reject fractional sale quantities |
| 3 | `20261130150000_tenant_isolation_marketplace.sql` | **Close profile leak; marketplace RPCs** |
| 4 | `20261201100000_lock_internal_functions.sql` | Revoke anon EXECUTE on internal RPCs |
| 5 | `20261201110000_pin_credentials.sql` | Server-side PIN + random Auth passwords |

**Hard gate:** Deploy updated edge functions **only after** step 5 succeeds on that environment. New login code calls `sella_check_pin` / `sella_issue_login_password`.

## After SQL — deploy edge functions

Redeploy at minimum: `pin-login`, `register-shop`, `reset-pin`, `update-pin`, `verify-whatsapp-otp`, `cashier-pin-login`, `cashier-join-and-set-pin`, `owner-reset-cashier-pin`, `lookup-shop-code`, `verify-email-otp`, `delete-account`, `subscription-expiry-reminders`.

## Secrets (Supabase dashboard)

- Set `CRON_SECRET` for `subscription-expiry-reminders` (function now **fails closed** if unset).
- Keep `ENABLE_REVIEWER_BYPASS=false` in production.

## Verification queries (read-only)

```sql
select tablename, policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles','inventory_items','marketplace_orders','marketplace_order_items');
```

Expect **no** `profiles_marketplace_browse` policy; anon `SELECT` on `profiles` should return zero rows.

```sql
select proname, proacl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and proname in ('check_auth_rate_limit','sella_check_pin','list_marketplace_catalog');
```

## Local verification (no remote)

```bash
scripts/security/local-db.sh
```

Uses throwaway local Postgres only.

## Manual follow-up (post-cutover)

- Owners/cashiers who never log in after cutover may still have legacy derived Auth hashes until `sella_check_pin` converts them on first successful login.
- Optional later ops step: force-rotate Auth passwords for dormant accounts (document in runbook; not automated in repo).