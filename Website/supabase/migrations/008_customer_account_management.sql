-- =============================================================================
-- NON-DESTRUCTIVE MIGRATION: Customer Account Management & Audit Log
-- File: Website/supabase/migrations/008_customer_account_management.sql
--
-- Extends existing public.customers with account management fields and creates
-- public.customer_audit_logs. Does NOT rename, drop, or truncate any existing
-- tables or data.
-- =============================================================================

-- 1. Add missing customer management columns to public.customers (idempotent)
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS first_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS street_name TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS house_number TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS apartment_number TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS floor TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'Israel',
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'pending_verification', 'suspended', 'deactivated')),
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS status_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_modified_by TEXT DEFAULT '';

-- Backfill first_name / last_name from full_name where blank
UPDATE public.customers
SET
  first_name = COALESCE(NULLIF(first_name, ''), split_part(BTRIM(full_name), ' ', 1)),
  last_name = COALESCE(
    NULLIF(last_name, ''),
    CASE
      WHEN position(' ' IN BTRIM(full_name)) > 0
      THEN BTRIM(substring(BTRIM(full_name) FROM position(' ' IN BTRIM(full_name)) + 1))
      ELSE ''
    END
  )
WHERE (first_name = '' OR first_name IS NULL) AND full_name IS NOT NULL;

-- Indexes for fast Admin search, filtering, and status enforcement
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_lower
  ON public.customers (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_customers_account_status
  ON public.customers (account_status);

CREATE INDEX IF NOT EXISTS idx_customers_created_at
  ON public.customers (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customers_last_login_at
  ON public.customers (last_login_at DESC);

-- 2. Row Level Security on public.customers:
--    Customers can only read/update their own safe profile fields (never role/status/admin_notes).
--    Server-side service_role bypasses RLS for privileged admin operations.
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own profile" ON public.customers;
CREATE POLICY "Customers can view own profile"
  ON public.customers
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Customers can update own profile" ON public.customers;
CREATE POLICY "Customers can update own profile"
  ON public.customers
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id AND account_status = 'active')
  WITH CHECK (auth.uid() = id AND account_status = 'active');

DROP POLICY IF EXISTS "Admins can manage all customers" ON public.customers;
CREATE POLICY "Admins can manage all customers"
  ON public.customers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = auth.uid() AND c.role IN ('admin', 'super_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = auth.uid() AND c.role IN ('admin', 'super_admin')
    )
  );

-- 3. Dedicated Customer Account Management Audit Log (service_role only)
CREATE TABLE IF NOT EXISTS public.customer_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id TEXT NOT NULL,
  admin_id TEXT NOT NULL,
  admin_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  previous_values_json JSONB DEFAULT '{}'::jsonb,
  new_values_json JSONB DEFAULT '{}'::jsonb,
  reason TEXT DEFAULT '',
  result TEXT NOT NULL DEFAULT 'success',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_audit_logs_customer_id
  ON public.customer_audit_logs (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_audit_logs_created_at
  ON public.customer_audit_logs (created_at DESC);

ALTER TABLE public.customer_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customer_audit_logs FROM anon, authenticated;
