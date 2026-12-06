-- =============================================================================
-- MIGRATION: Create public.orders and public.order_items tables in Supabase
-- File: Website/supabase/migrations/006_orders_and_order_items.sql
-- Run this in your Supabase SQL Editor so checkout orders (including TEST orders)
-- and individual ordered products are persisted directly in Supabase.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'confirmed',
  payment_status TEXT NOT NULL DEFAULT 'captured',
  payment_method TEXT NOT NULL,
  installments INTEGER NOT NULL DEFAULT 1,
  transaction_ref TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  card_last4 TEXT DEFAULT '',
  tax_invoice_number TEXT NOT NULL,
  zone_code TEXT NOT NULL DEFAULT 'IL-Z1',
  delivery_method TEXT NOT NULL DEFAULT 'standard',
  shipping_address_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  subtotal_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  discount_code TEXT,
  discount_amount_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  shipping_cost_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  vat_included_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  total_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  tracking_number TEXT NOT NULL DEFAULT '',
  carrier_name TEXT NOT NULL DEFAULT '',
  tracking_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_test_order BOOLEAN NOT NULL DEFAULT FALSE,
  confirmation_email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  email_sent_to TEXT DEFAULT '',
  email_subject TEXT DEFAULT '',
  email_delivery_mode TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  product_id TEXT NOT NULL,
  barcode TEXT NOT NULL DEFAULT '',
  product_name TEXT NOT NULL,
  volume_weight TEXT NOT NULL DEFAULT '',
  variant_code TEXT NOT NULL DEFAULT 'single',
  variant_label TEXT NOT NULL DEFAULT 'Single Pack',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_ils NUMERIC(10, 2) NOT NULL CHECK (unit_price_ils >= 0),
  regular_price_ils NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  special_price_ils NUMERIC(10, 2),
  used_special_price BOOLEAN NOT NULL DEFAULT FALSE,
  line_total_ils NUMERIC(10, 2) NOT NULL CHECK (line_total_ils >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_is_test_order ON public.orders (is_test_order);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);

-- Row Level Security: only server-side requests authenticated with
-- SUPABASE_SERVICE_ROLE_KEY can read or write orders and order_items.
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.orders FROM anon, authenticated;
REVOKE ALL ON TABLE public.order_items FROM anon, authenticated;
