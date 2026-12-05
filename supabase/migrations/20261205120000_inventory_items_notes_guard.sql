-- Some live projects were created from a slim inventory_items shape that
-- never got `notes` (and related optional catalog fields). PostgREST then
-- rejects inserts with PGRST204. Ensure the columns exist.

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS date_bought DATE,
  ADD COLUMN IF NOT EXISTS variant_label TEXT,
  ADD COLUMN IF NOT EXISTS min_order_qty NUMERIC,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS supplier TEXT,
  ADD COLUMN IF NOT EXISTS min_quantity NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS sku TEXT,
  ADD COLUMN IF NOT EXISTS barcode TEXT,
  ADD COLUMN IF NOT EXISTS unit TEXT DEFAULT 'pcs';

NOTIFY pgrst, 'reload schema';
