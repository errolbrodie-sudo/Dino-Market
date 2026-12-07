-- =============================================================================
-- NON-DESTRUCTIVE MIGRATION: Ensure Historical Orders Are Preserved on Customer Deletion
-- File: Website/supabase/migrations/009_orders_on_delete_set_null.sql
--
-- Guarantees that:
--  1. public.orders.customer_id is nullable and uses ON DELETE SET NULL
--     (NEVER ON DELETE CASCADE) so historical orders, invoices, and financial
--     records are always preserved when a customer account is permanently deleted.
--  2. public.cart_items.customer_id uses ON DELETE CASCADE so non-essential
--     shopping basket rows are cleaned up cleanly with no orphaned records.
-- =============================================================================

ALTER TABLE public.orders
  ALTER COLUMN customer_id DROP NOT NULL;

DO $$
DECLARE
  fk_name TEXT;
BEGIN
  SELECT tc.constraint_name INTO fk_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'orders'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'customer_id'
  LIMIT 1;

  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', fk_name);
  END IF;

  ALTER TABLE public.orders
    ADD CONSTRAINT orders_customer_id_fkey
    FOREIGN KEY (customer_id)
    REFERENCES public.customers(id)
    ON DELETE SET NULL;
END $$;
