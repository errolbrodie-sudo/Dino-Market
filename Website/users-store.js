/**
 * DINU MARKET: Supabase Users Repository (`public.users`)
 *
 * Replaces local SQLite `users` queries with Supabase PostgreSQL while keeping
 * the existing `dinu_auth_token` HMAC cookie authentication and RBAC unchanged.
 *
 * Security:
 *  - Always uses server-side `SUPABASE_SERVICE_ROLE_KEY` (never anon key).
 *  - Public user projections strictly omit `password_hash`, `reset_token`, `verification_token`.
 *  - Falls back cleanly to local SQLite `users` ONLY when Supabase `public.users`
 *    is unreachable or not yet created (e.g., offline sandbox tests or before running
 *    `Website/supabase/migrations/005_users_table.sql`).
 */

const crypto = require('node:crypto');
const { db } = require('./db');
const { hashPassword } = require('./security');
const { isSupabaseConfigured, getSupabaseClient } = require('./supabase-client');

const SUPABASE_USERS_TABLE = (process.env.SUPABASE_USERS_TABLE || 'users').trim();
const PUBLIC_USER_COLS = 'id, email, full_name, phone, role, email_verified, marketing_opt_in, is_suspended, created_at';
const FULL_USER_COLS =
  'id, email, password_hash, full_name, phone, role, email_verified, verification_token, reset_token, reset_expires_at, marketing_opt_in, is_suspended, created_at';

let mockUsersStoreForTests = null;
let supabaseUsersAvailability = null; // null = unknown, true = ready, false = unavailable/missing
let supabaseUsersSeeded = false;
let fallbackWarned = false;
let lastUsersStoreDiagnostic = { source: 'none', supabaseError: null };

function getLastUsersStoreDiagnostic() {
  return { ...lastUsersStoreDiagnostic };
}

function __setMockUsersStoreForTests(store) {
  mockUsersStoreForTests = store && typeof store === 'object' ? store : null;
  supabaseUsersAvailability = null;
  supabaseUsersSeeded = false;
}

function normalizeUserRow(row, { includeSecrets = false } = {}) {
  if (!row) return null;
  const base = {
    id: String(row.id),
    email: String(row.email || '').trim().toLowerCase(),
    full_name: String(row.full_name || ''),
    phone: String(row.phone || ''),
    role: String(row.role || 'customer'),
    email_verified: row.email_verified ? 1 : 0,
    marketing_opt_in: row.marketing_opt_in ? 1 : 0,
    is_suspended: row.is_suspended ? 1 : 0,
    created_at: row.created_at || new Date().toISOString()
  };
  if (includeSecrets) {
    base.password_hash = row.password_hash || '';
    base.verification_token = row.verification_token ?? null;
    base.reset_token = row.reset_token ?? null;
    base.reset_expires_at = row.reset_expires_at !== null && row.reset_expires_at !== undefined ? Number(row.reset_expires_at) : null;
  }
  return base;
}

function hasServiceRoleConfig() {
  return Boolean(isSupabaseConfigured() && (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
}

function isMissingTableOrNetworkError(error) {
  if (!error) return false;
  const msg = String(error.message || '');
  const code = String(error.code || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /could not find the table|relation .* does not exist|fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(msg)
  );
}

function warnFallbackOnce(reason) {
  if (fallbackWarned) return;
  fallbackWarned = true;
  console.warn(
    `[Users Store] Supabase "${SUPABASE_USERS_TABLE}" unavailable (${reason}). Using local SQLite fallback until Website/supabase/migrations/005_users_table.sql is applied.`
  );
}

async function ensureSupabaseUsersSeeded(client) {
  if (supabaseUsersSeeded) return;
  const { count, error } = await client
    .from(SUPABASE_USERS_TABLE)
    .select('id', { count: 'exact', head: true });

  if (error) {
    throw error;
  }
  supabaseUsersAvailability = true;

  if (count === 0) {
    const now = new Date().toISOString();
    const seedRows = [
      {
        id: crypto.randomUUID(),
        email: 'admin@dinumarket.co.il',
        password_hash: hashPassword('AdminDinu2026!'),
        full_name: 'Dinu Market Administrator',
        phone: '054-800-1000',
        role: 'super_admin',
        email_verified: true,
        marketing_opt_in: true,
        is_suspended: false,
        created_at: now
      },
      {
        id: crypto.randomUUID(),
        email: 'customer@dinumarket.co.il',
        password_hash: hashPassword('Customer2026!'),
        full_name: 'Maya Shapira',
        phone: '052-555-7890',
        role: 'customer',
        email_verified: true,
        marketing_opt_in: true,
        is_suspended: false,
        created_at: now
      }
    ];
    const { error: seedErr } = await client.from(SUPABASE_USERS_TABLE).insert(seedRows);
    if (seedErr && seedErr.code !== '23505') {
      console.warn('[Users Store] Seed warning:', seedErr.message);
    }
  }
  supabaseUsersSeeded = true;
}

async function withSupabaseUsers(supabaseOp, sqliteFallbackOp) {
  if (mockUsersStoreForTests) {
    lastUsersStoreDiagnostic = { source: 'mock', supabaseError: null };
    return supabaseOp(null, mockUsersStoreForTests);
  }
  if (!hasServiceRoleConfig() || supabaseUsersAvailability === false) {
    lastUsersStoreDiagnostic = {
      source: 'sqlite-fallback',
      supabaseError: !hasServiceRoleConfig()
        ? { code: 'NO_SERVICE_ROLE_KEY', message: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured' }
        : lastUsersStoreDiagnostic.supabaseError
    };
    return sqliteFallbackOp();
  }
  try {
    const client = getSupabaseClient({ useServiceRole: true });
    await ensureSupabaseUsersSeeded(client);
    const result = await supabaseOp(client, null);
    lastUsersStoreDiagnostic = { source: 'supabase', supabaseError: null };
    return result;
  } catch (err) {
    const errSummary = {
      code: err?.code || null,
      message: err?.message || String(err),
      details: err?.details || null,
      hint: err?.hint || null
    };
    lastUsersStoreDiagnostic = { source: 'sqlite-fallback', supabaseError: errSummary };
    if (isMissingTableOrNetworkError(err)) {
      supabaseUsersAvailability = false;
      warnFallbackOnce(err.code || err.message);
      return sqliteFallbackOp();
    }
    throw err;
  }
}

async function getUserById(userId, { includeSecrets = false } = {}) {
  const idStr = String(userId || '').trim();
  if (!idStr) return null;

  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const found = (mockStore.rows || []).find((r) => String(r.id) === idStr);
        return normalizeUserRow(found, { includeSecrets });
      }
      const { data, error } = await client
        .from(SUPABASE_USERS_TABLE)
        .select(includeSecrets ? FULL_USER_COLS : PUBLIC_USER_COLS)
        .eq('id', idStr)
        .maybeSingle();
      if (error) throw error;
      return normalizeUserRow(data, { includeSecrets });
    },
    () => {
      const cols = includeSecrets ? '*' : PUBLIC_USER_COLS;
      const row = db.prepare(`SELECT ${cols} FROM users WHERE id = ?`).get(idStr);
      return normalizeUserRow(row, { includeSecrets });
    }
  );
}

async function getUserByEmail(rawEmail, { includeSecrets = false } = {}) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return null;

  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const found = (mockStore.rows || []).find((r) => String(r.email || '').trim().toLowerCase() === email);
        return normalizeUserRow(found, { includeSecrets });
      }
      const { data, error } = await client
        .from(SUPABASE_USERS_TABLE)
        .select(includeSecrets ? FULL_USER_COLS : PUBLIC_USER_COLS)
        .ilike('email', email)
        .maybeSingle();
      if (error) throw error;
      return normalizeUserRow(data, { includeSecrets });
    },
    () => {
      const cols = includeSecrets ? '*' : PUBLIC_USER_COLS;
      const row = db.prepare(`SELECT ${cols} FROM users WHERE LOWER(email) = ?`).get(email);
      return normalizeUserRow(row, { includeSecrets });
    }
  );
}

async function createUser({
  id = crypto.randomUUID(),
  email,
  password_hash,
  full_name,
  phone = '',
  role = 'customer',
  email_verified = true,
  verification_token = null,
  marketing_opt_in = false,
  created_at = new Date().toISOString()
}) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rowToInsert = {
    id: String(id),
    email: cleanEmail,
    password_hash: String(password_hash),
    full_name: String(full_name || ''),
    phone: String(phone || ''),
    role: String(role || 'customer'),
    email_verified: Boolean(email_verified),
    verification_token: verification_token ?? null,
    reset_token: null,
    reset_expires_at: null,
    marketing_opt_in: Boolean(marketing_opt_in),
    is_suspended: false,
    created_at
  };

  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const exists = (mockStore.rows || []).some((r) => String(r.email || '').toLowerCase() === cleanEmail);
        if (exists) {
          const err = new Error('An account with this email already exists.');
          err.statusCode = 409;
          throw err;
        }
        mockStore.rows.push(rowToInsert);
        return normalizeUserRow(rowToInsert, { includeSecrets: false });
      }
      const { data, error } = await client
        .from(SUPABASE_USERS_TABLE)
        .insert(rowToInsert)
        .select(PUBLIC_USER_COLS)
        .single();
      if (error) {
        if (error.code === '23505') {
          const dupErr = new Error('An account with this email already exists.');
          dupErr.statusCode = 409;
          throw dupErr;
        }
        throw error;
      }
      return normalizeUserRow(data, { includeSecrets: false });
    },
    () => {
      db.prepare(`
        INSERT INTO users (id, email, password_hash, full_name, phone, role, email_verified, verification_code, marketing_opt_in, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rowToInsert.id,
        rowToInsert.email,
        rowToInsert.password_hash,
        rowToInsert.full_name,
        rowToInsert.phone,
        rowToInsert.role,
        rowToInsert.email_verified ? 1 : 0,
        rowToInsert.verification_token,
        rowToInsert.marketing_opt_in ? 1 : 0,
        rowToInsert.created_at
      );
      const row = db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(rowToInsert.id);
      return normalizeUserRow(row, { includeSecrets: false });
    }
  );
}

async function setUserResetToken(userId, resetToken, resetExpiresAt) {
  const idStr = String(userId || '').trim();
  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const found = (mockStore.rows || []).find((r) => String(r.id) === idStr);
        if (found) {
          found.reset_token = resetToken;
          found.reset_expires_at = resetExpiresAt;
        }
        return true;
      }
      const { error } = await client
        .from(SUPABASE_USERS_TABLE)
        .update({ reset_token: resetToken, reset_expires_at: resetExpiresAt })
        .eq('id', idStr);
      if (error) throw error;
      return true;
    },
    () => {
      db.prepare('UPDATE users SET reset_token = ?, reset_expires_at = ? WHERE id = ?').run(
        resetToken,
        resetExpiresAt,
        idStr
      );
      return true;
    }
  );
}

async function updateUserPasswordAndClearReset(userId, newPasswordHash) {
  const idStr = String(userId || '').trim();
  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const found = (mockStore.rows || []).find((r) => String(r.id) === idStr);
        if (found) {
          found.password_hash = newPasswordHash;
          found.reset_token = null;
          found.reset_expires_at = null;
        }
        return true;
      }
      const { error } = await client
        .from(SUPABASE_USERS_TABLE)
        .update({ password_hash: newPasswordHash, reset_token: null, reset_expires_at: null })
        .eq('id', idStr);
      if (error) throw error;
      return true;
    },
    () => {
      db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires_at = NULL WHERE id = ?').run(
        newPasswordHash,
        idStr
      );
      return true;
    }
  );
}

async function updateUserProfile(userId, { full_name, phone, marketing_opt_in, password_hash = null }) {
  const idStr = String(userId || '').trim();
  const patch = {
    full_name: String(full_name || ''),
    phone: String(phone || ''),
    marketing_opt_in: Boolean(marketing_opt_in)
  };
  if (password_hash) {
    patch.password_hash = String(password_hash);
  }

  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        const found = (mockStore.rows || []).find((r) => String(r.id) === idStr);
        if (!found) return null;
        Object.assign(found, patch);
        return normalizeUserRow(found, { includeSecrets: false });
      }
      const { data, error } = await client
        .from(SUPABASE_USERS_TABLE)
        .update(patch)
        .eq('id', idStr)
        .select(PUBLIC_USER_COLS)
        .maybeSingle();
      if (error) throw error;
      return normalizeUserRow(data, { includeSecrets: false });
    },
    () => {
      db.prepare('UPDATE users SET full_name = ?, phone = ?, marketing_opt_in = ? WHERE id = ?').run(
        patch.full_name,
        patch.phone,
        patch.marketing_opt_in ? 1 : 0,
        idStr
      );
      if (patch.password_hash) {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(patch.password_hash, idStr);
      }
      const row = db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`).get(idStr);
      return normalizeUserRow(row, { includeSecrets: false });
    }
  );
}

async function listAllUsers() {
  return withSupabaseUsers(
    async (client, mockStore) => {
      if (mockStore) {
        return [...(mockStore.rows || [])]
          .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
          .map((r) => normalizeUserRow(r, { includeSecrets: false }));
      }
      const { data, error } = await client
        .from(SUPABASE_USERS_TABLE)
        .select(PUBLIC_USER_COLS)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map((r) => normalizeUserRow(r, { includeSecrets: false }));
    },
    () => {
      const rows = db.prepare(`SELECT ${PUBLIC_USER_COLS} FROM users ORDER BY created_at DESC`).all();
      return rows.map((r) => normalizeUserRow(r, { includeSecrets: false }));
    }
  );
}

module.exports = {
  SUPABASE_USERS_TABLE,
  getUserById,
  getUserByEmail,
  createUser,
  setUserResetToken,
  updateUserPasswordAndClearReset,
  updateUserProfile,
  listAllUsers,
  getLastUsersStoreDiagnostic,
  __setMockUsersStoreForTests
};
