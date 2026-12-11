-- Rollback for 20261209100000_rra_fiscal_core.sql
-- WARNING: signed fiscal receipts are legal records. Export public.fiscal_receipts
-- before running this anywhere real; this script is for development databases.

DROP FUNCTION IF EXISTS public.admin_register_fiscal_device(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP TRIGGER IF EXISTS fiscal_receipts_immutable ON public.fiscal_receipts;
DROP FUNCTION IF EXISTS public.fiscal_receipts_immutable();
DROP TABLE IF EXISTS public.fiscal_receipts;
DROP FUNCTION IF EXISTS public.raise_fiscal_counter(UUID, TEXT, BIGINT);
DROP FUNCTION IF EXISTS public.next_fiscal_counter(UUID, TEXT);
DROP TABLE IF EXISTS public.fiscal_counters;
DROP TABLE IF EXISTS public.fiscal_device_secrets;
DROP TABLE IF EXISTS public.fiscal_devices;

DROP TRIGGER IF EXISTS inventory_items_rra_guard ON public.inventory_items;
DROP FUNCTION IF EXISTS public.inventory_items_rra_guard();
DROP INDEX IF EXISTS public.inventory_items_rra_item_code_uidx;
ALTER TABLE public.inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_rra_tax_type_chk,
  DROP CONSTRAINT IF EXISTS inventory_items_rra_product_type_chk,
  DROP CONSTRAINT IF EXISTS inventory_items_rra_item_class_chk,
  DROP COLUMN IF EXISTS rra_tax_type,
  DROP COLUMN IF EXISTS rra_product_type,
  DROP COLUMN IF EXISTS rra_item_class_code,
  DROP COLUMN IF EXISTS rra_pkg_unit,
  DROP COLUMN IF EXISTS rra_qty_unit,
  DROP COLUMN IF EXISTS rra_origin_country,
  DROP COLUMN IF EXISTS rra_item_code,
  DROP COLUMN IF EXISTS rra_registered_at;

NOTIFY pgrst, 'reload schema';
