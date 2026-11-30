-- =============================================================================
-- PROPOSED MIGRATION (REVIEW & RUN IN SUPABASE SQL EDITOR)
-- File: Website/supabase/migrations/004_decimal_price_cost_stock_proposed.sql
-- Purpose:
--   Ensure "Price", "Special Price", and "Cost" in public."Product lists"
--   are stored as NUMERIC(12, 2) (2 decimal places), while "Items in Stock"
--   remains an INTEGER.
-- =============================================================================

ALTER TABLE public."Product lists"
  ALTER COLUMN "Price" TYPE NUMERIC(12, 2) USING ROUND(COALESCE("Price"::numeric, 0), 2),
  ALTER COLUMN "Special Price" TYPE NUMERIC(12, 2) USING CASE WHEN "Special Price" IS NULL THEN NULL ELSE ROUND("Special Price"::numeric, 2) END,
  ALTER COLUMN "Cost" TYPE NUMERIC(12, 2) USING ROUND(COALESCE("Cost"::numeric, 0), 2),
  ALTER COLUMN "Items in Stock" TYPE INTEGER USING ROUND(COALESCE("Items in Stock"::numeric, 0))::integer;

ALTER TABLE public."Product lists"
  ALTER COLUMN "Price" SET DEFAULT 0.00,
  ALTER COLUMN "Cost" SET DEFAULT 0.00,
  ALTER COLUMN "Items in Stock" SET DEFAULT 0;
