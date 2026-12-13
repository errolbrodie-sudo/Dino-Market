-- ============================================================================
-- Migration 010: Back in stock this week association table
-- Non-destructive migration. Does NOT rename, delete, or modify existing tables.
-- Stores only product associations; all product details (name, image, prices,
-- stock, etc.) are retrieved dynamically from public.products.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.back_in_stock_this_week (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  added_by TEXT,
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_back_in_stock_display_order
  ON public.back_in_stock_this_week (display_order ASC, added_at DESC);

ALTER TABLE public.back_in_stock_this_week ENABLE ROW LEVEL SECURITY;

-- Public read access for storefront association lookup (no cost or admin data stored here)
DROP POLICY IF EXISTS "Public read back_in_stock_this_week" ON public.back_in_stock_this_week;
CREATE POLICY "Public read back_in_stock_this_week"
  ON public.back_in_stock_this_week
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Administrator-only insert, update, delete policies
DROP POLICY IF EXISTS "Admins insert back_in_stock_this_week" ON public.back_in_stock_this_week;
CREATE POLICY "Admins insert back_in_stock_this_week"
  ON public.back_in_stock_this_week
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.customers c
      WHERE c.id = auth.uid()
        AND LOWER(COALESCE(c.role, '')) IN ('admin', 'super_admin', 'catalog_manager')
    )
  );

DROP POLICY IF EXISTS "Admins update back_in_stock_this_week" ON public.back_in_stock_this_week;
CREATE POLICY "Admins update back_in_stock_this_week"
  ON public.back_in_stock_this_week
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customers c
      WHERE c.id = auth.uid()
        AND LOWER(COALESCE(c.role, '')) IN ('admin', 'super_admin', 'catalog_manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.customers c
      WHERE c.id = auth.uid()
        AND LOWER(COALESCE(c.role, '')) IN ('admin', 'super_admin', 'catalog_manager')
    )
  );

DROP POLICY IF EXISTS "Admins delete back_in_stock_this_week" ON public.back_in_stock_this_week;
CREATE POLICY "Admins delete back_in_stock_this_week"
  ON public.back_in_stock_this_week
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customers c
      WHERE c.id = auth.uid()
        AND LOWER(COALESCE(c.role, '')) IN ('admin', 'super_admin', 'catalog_manager')
    )
  );

GRANT SELECT ON public.back_in_stock_this_week TO anon, authenticated;
GRANT ALL ON public.back_in_stock_this_week TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.back_in_stock_this_week_id_seq TO service_role;

NOTIFY pgrst, 'reload schema';
