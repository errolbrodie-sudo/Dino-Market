-- =============================================================================
-- PROPOSED MIGRATION (DO NOT AUTO-APPLY — REVIEW & RUN MANUALLY IN SUPABASE SQL EDITOR)
-- File: Website/supabase/migrations/003_unique_barcode_constraint_proposed.sql
-- Purpose:
--   1. Verify whether any duplicate barcodes exist in public."Product lists".
--   2. Optionally migrate "Bar Code" to TEXT so leading zeros (e.g., 016229924263)
--      are preserved at the database level.
--   3. Enforce database-level barcode uniqueness via a partial unique index on
--      non-empty trimmed barcodes (allowing NULL/empty barcodes if ever needed).
-- =============================================================================

-- Step 1: Audit query — run this first to confirm 0 duplicates exist
-- (Verified on 2026-11-29: 13 total rows, 0 exact or canonical duplicates)
SELECT
  BTRIM("Bar Code"::text) AS normalized_barcode,
  COUNT(*) AS duplicate_count,
  ARRAY_AGG(id ORDER BY id) AS product_ids
FROM public."Product lists"
WHERE "Bar Code" IS NOT NULL
  AND BTRIM("Bar Code"::text) <> ''
GROUP BY BTRIM("Bar Code"::text)
HAVING COUNT(*) > 1;

-- Step 2 (Recommended): Convert "Bar Code" from numeric/bigint to TEXT so leading zeros
-- are preserved natively in PostgreSQL (uncomment when ready to apply):
-- ALTER TABLE public."Product lists"
--   ALTER COLUMN "Bar Code" TYPE TEXT USING BTRIM("Bar Code"::text);

-- Step 3: Enforce uniqueness across all non-empty barcodes (safe to run even if column stays numeric)
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_lists_barcode_unique
  ON public."Product lists" ((NULLIF(BTRIM("Bar Code"::text), '')))
  WHERE "Bar Code" IS NOT NULL AND BTRIM("Bar Code"::text) <> '';
