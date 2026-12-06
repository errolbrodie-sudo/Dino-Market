-- ============================================================================
-- DINU MARKET — SUPABASE RLS POLICIES, COLUMN GRANTS & INDEXES FOR `products`
-- Run this script in the Supabase Dashboard -> SQL Editor for project:
-- https://altzvjhhuetgswrigrdy.supabase.co
--
-- IMPORTANT: Does NOT rename, drop, or alter any existing columns or data.
-- Restores safe read-only SELECT access for anon/authenticated (excluding "Cost"),
-- enforces admin-only writes, adds indexes, and enables Supabase Realtime.
-- ============================================================================

-- 1. Enable Row Level Security on public.products (idempotent)
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

-- 2. Grant read-only SELECT access ONLY on public storefront columns
--    (explicitly EXCLUDING internal "Cost" column for defense-in-depth)
REVOKE ALL ON public.products FROM anon, authenticated;

GRANT SELECT (
  id,
  "Bar Code",
  "Product Name",
  "Category",
  "Country of Origin",
  "Supplier",
  "Price",
  "Special Price",
  "Items in Stock",
  "Items Sold",
  "Image Link",
  "Ingredients",
  "Volume-Weight"
) ON public.products TO anon, authenticated;

DROP POLICY IF EXISTS "Public read-only access to products" ON public.products;
CREATE POLICY "Public read-only access to products"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 3. Restrict INSERT, UPDATE, DELETE on public.products strictly to authenticated admins
--    (service_role bypasses RLS automatically; unauthenticated visitors have ZERO write grants)
DROP POLICY IF EXISTS "Admins manage products" ON public.products;
CREATE POLICY "Admins manage products"
  ON public.products
  FOR ALL
  TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin'));

-- 4. Indexes for Fast Country, Category & Barcode Lookups
CREATE INDEX IF NOT EXISTS idx_products_country
  ON public.products ("Country of Origin");

CREATE INDEX IF NOT EXISTS idx_products_category
  ON public.products ("Category");

CREATE INDEX IF NOT EXISTS idx_products_barcode
  ON public.products ("Bar Code");

-- 5. Enable Supabase Realtime notifications on public.products so open browser tabs
--    auto-refresh when products, prices, or stock change in Supabase
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'products'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
  END IF;
END $$;
