/**
 * One-time utility: Copy all users from local SQLite (`Website/data/dinu_market.sqlite`)
 * into Supabase `public.users` (after running Website/supabase/migrations/005_users_table.sql).
 *
 * Usage: node Website/scripts/migrate-sqlite-users-to-supabase.js
 */

const { db } = require('../db');
const { getSupabaseClient, isSupabaseConfigured } = require('../supabase-client');
const { SUPABASE_USERS_TABLE } = require('../users-store');

(async () => {
  if (!isSupabaseConfigured() || !(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Website/.env');
    process.exit(1);
  }

  const localUsers = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all();
  console.log(`Found ${localUsers.length} user(s) in local SQLite.`);
  if (localUsers.length === 0) return;

  const client = getSupabaseClient({ useServiceRole: true });
  const rows = localUsers.map((u) => ({
    id: String(u.id),
    email: String(u.email).trim().toLowerCase(),
    password_hash: String(u.password_hash),
    full_name: String(u.full_name || ''),
    phone: String(u.phone || ''),
    role: String(u.role || 'customer'),
    email_verified: Boolean(u.email_verified),
    verification_token: u.verification_code ?? null,
    reset_token: u.reset_token ?? null,
    reset_expires_at: u.reset_expires_at ?? null,
    marketing_opt_in: Boolean(u.marketing_opt_in),
    is_suspended: Boolean(u.is_suspended),
    created_at: u.created_at || new Date().toISOString()
  }));

  const { data, error } = await client
    .from(SUPABASE_USERS_TABLE)
    .upsert(rows, { onConflict: 'email' })
    .select('id, email, role');

  if (error) {
    console.error(`Supabase upsert failed (${error.code}): ${error.message}`);
    console.error('Make sure you have run Website/supabase/migrations/005_users_table.sql in the Supabase SQL Editor first.');
    process.exit(1);
  }

  console.log(`Successfully migrated ${data.length} user(s) to Supabase public.${SUPABASE_USERS_TABLE}:`);
  console.table(data);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
