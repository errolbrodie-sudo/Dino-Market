-- =============================================================================
-- MIGRATION: Create public.users table in Supabase for Dinu Market Auth & RBAC
-- File: Website/supabase/migrations/005_users_table.sql
-- Run this in your Supabase SQL Editor, then restart the server (or run
-- `node Website/scripts/seed-supabase-users.js`) to seed the default accounts.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent')),
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  verification_token TEXT,
  reset_token TEXT,
  reset_expires_at BIGINT,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Case-insensitive unique email index for fast login & registration checks
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON public.users (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_users_role
  ON public.users (role);

-- Enable Row Level Security with NO public/anon policies:
-- Only server-side requests authenticated with SUPABASE_SERVICE_ROLE_KEY can access public.users.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.users FROM anon, authenticated;
