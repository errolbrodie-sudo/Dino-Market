/**
 * DINU MARKET — Server-Side Customer Account Management Store
 *
 * Provides authoritative, RBAC-protected customer account operations backed by:
 *   - Supabase Auth (`supabase.auth.admin`)
 *   - Supabase `public.customers` & `public.users`
 *   - Supabase `public.orders` & `public.order_items` (read-only order history & spend totals)
 *   - Supabase `public.customer_audit_logs` + local SQLite `customer_admin_metadata` / `customer_audit_logs`
 *
 * Security Guarantees:
 * - Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server side.
 * - Never exposes plaintext passwords, password hashes, auth tokens, or payment card details.
 * - Enforces Suspended / Deactivated status on server login and checkout.
 * - Soft-deletes (deactivates) customer accounts by default, preserving all historical orders.
 */

const crypto = require('crypto');
const { db } = require('./db');
const { getSupabaseClient, isSupabaseConfigured } = require('./supabase-client');
const { listAllOrdersMerged, isValidUuid } = require('./orders-store');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+\d][\d\s\-()]{6,20}$/;
const VALID_STATUSES = new Set(['active', 'pending_verification', 'suspended', 'deactivated']);
const VALID_LANGUAGES = new Set(['en', 'he', 'tl', 'th', 'hi', 'si']);
const PROTECTED_ADMIN_ROLES = new Set(['admin', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent']);
const inFlightCustomerDeletions = new Set();

let mockStoreForTests = null;

function __setMockCustomersAdminStoreForTests(store) {
  mockStoreForTests = store || null;
}

// Lazily ensure local SQLite mirror tables exist for extended metadata & audit logs
function ensureLocalTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_admin_metadata (
      customer_id TEXT PRIMARY KEY,
      email TEXT NOT NULL DEFAULT '',
      first_name TEXT DEFAULT '',
      last_name TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      preferred_language TEXT DEFAULT 'en',
      street_name TEXT DEFAULT '',
      house_number TEXT DEFAULT '',
      apartment_number TEXT DEFAULT '',
      floor TEXT DEFAULT '',
      city TEXT DEFAULT '',
      postal_code TEXT DEFAULT '',
      country TEXT DEFAULT 'Israel',
      delivery_notes TEXT DEFAULT '',
      account_status TEXT NOT NULL DEFAULT 'active',
      email_verified INTEGER NOT NULL DEFAULT 1,
      marketing_consent INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT DEFAULT '',
      deactivated_at TEXT DEFAULT '',
      admin_notes TEXT DEFAULT '',
      status_reason TEXT DEFAULT '',
      last_modified_by TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS customer_audit_logs (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      admin_id TEXT NOT NULL,
      admin_email TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      previous_values_json TEXT DEFAULT '{}',
      new_values_json TEXT DEFAULT '{}',
      reason TEXT DEFAULT '',
      result TEXT NOT NULL DEFAULT 'success',
      created_at TEXT NOT NULL
    );
  `);
}

ensureLocalTables();

function getServiceSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) return null;
  return getSupabaseClient({ useServiceRole: true });
}

function splitFullName(fullName = '') {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ');
  if (!clean) return { first_name: '', last_name: '' };
  const idx = clean.indexOf(' ');
  if (idx === -1) return { first_name: clean, last_name: '' };
  return {
    first_name: clean.slice(0, idx).trim(),
    last_name: clean.slice(idx + 1).trim()
  };
}

function composeDefaultAddress(fields = {}) {
  const parts = [
    [fields.street_name, fields.house_number].filter(Boolean).join(' '),
    fields.apartment_number ? `Apt ${fields.apartment_number}` : '',
    fields.floor ? `Floor ${fields.floor}` : ''
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

function sanitizeSafeAuditObj(obj) {
  if (!obj || typeof obj !== 'object') return {};
  const blocked = new Set([
    'password',
    'password_hash',
    'new_password',
    'token',
    'access_token',
    'refresh_token',
    'verification_token',
    'reset_token',
    'card_number',
    'card_cvv',
    'cvv'
  ]);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (blocked.has(k.toLowerCase())) continue;
    out[k] = v;
  }
  return out;
}

async function recordCustomerAuditLog({
  customerId,
  adminUser,
  action,
  previousValues = {},
  newValues = {},
  reason = '',
  result = 'success'
}) {
  const entry = {
    id: crypto.randomUUID(),
    customer_id: String(customerId || 'BULK'),
    admin_id: String(adminUser?.id || 'system'),
    admin_email: String(adminUser?.email || 'system'),
    action: String(action || ''),
    previous_values: sanitizeSafeAuditObj(previousValues),
    new_values: sanitizeSafeAuditObj(newValues),
    reason: String(reason || '').trim(),
    result: String(result || 'success'),
    created_at: new Date().toISOString()
  };

  if (mockStoreForTests && Array.isArray(mockStoreForTests.audit_logs)) {
    mockStoreForTests.audit_logs.unshift(entry);
    return entry;
  }

  try {
    db.prepare(`
      INSERT INTO customer_audit_logs (
        id, customer_id, admin_id, admin_email, action,
        previous_values_json, new_values_json, reason, result, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.id,
      entry.customer_id,
      entry.admin_id,
      entry.admin_email,
      entry.action,
      JSON.stringify(entry.previous_values),
      JSON.stringify(entry.new_values),
      entry.reason,
      entry.result,
      entry.created_at
    );
  } catch {}

  const sb = getServiceSupabase();
  if (sb) {
    try {
      await sb.from('customer_audit_logs').insert({
        id: entry.id,
        customer_id: entry.customer_id,
        admin_id: entry.admin_id,
        admin_email: entry.admin_email,
        action: entry.action,
        previous_values_json: entry.previous_values,
        new_values_json: entry.new_values,
        reason: entry.reason,
        result: entry.result,
        created_at: entry.created_at
      });
    } catch {
      // Table may not exist yet before 008 migration is applied
    }
  }
  return entry;
}

function getLocalMetaMap() {
  const rows = db.prepare('SELECT * FROM customer_admin_metadata').all();
  const byId = new Map();
  const byEmail = new Map();
  for (const r of rows) {
    byId.set(String(r.customer_id), r);
    if (r.email) byEmail.set(String(r.email).toLowerCase(), r);
  }
  return { byId, byEmail };
}

function upsertLocalMeta(record) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO customer_admin_metadata (
      customer_id, email, first_name, last_name, phone, preferred_language,
      street_name, house_number, apartment_number, floor, city, postal_code,
      country, delivery_notes, account_status, email_verified, marketing_consent,
      last_login_at, deactivated_at, admin_notes, status_reason, last_modified_by, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?
    )
    ON CONFLICT(customer_id) DO UPDATE SET
      email = excluded.email,
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      phone = excluded.phone,
      preferred_language = excluded.preferred_language,
      street_name = excluded.street_name,
      house_number = excluded.house_number,
      apartment_number = excluded.apartment_number,
      floor = excluded.floor,
      city = excluded.city,
      postal_code = excluded.postal_code,
      country = excluded.country,
      delivery_notes = excluded.delivery_notes,
      account_status = excluded.account_status,
      email_verified = excluded.email_verified,
      marketing_consent = excluded.marketing_consent,
      last_login_at = COALESCE(NULLIF(excluded.last_login_at, ''), customer_admin_metadata.last_login_at),
      deactivated_at = excluded.deactivated_at,
      admin_notes = excluded.admin_notes,
      status_reason = excluded.status_reason,
      last_modified_by = excluded.last_modified_by,
      updated_at = excluded.updated_at
  `).run(
    String(record.id),
    String(record.email || '').toLowerCase(),
    String(record.first_name || ''),
    String(record.last_name || ''),
    String(record.phone || ''),
    String(record.preferred_language || 'en'),
    String(record.street_name || ''),
    String(record.house_number || ''),
    String(record.apartment_number || ''),
    String(record.floor || ''),
    String(record.city || ''),
    String(record.postal_code || ''),
    String(record.country || 'Israel'),
    String(record.delivery_notes || ''),
    String(record.account_status || 'active'),
    record.email_verified ? 1 : 0,
    record.marketing_consent ? 1 : 0,
    String(record.last_login_at || ''),
    String(record.deactivated_at || ''),
    String(record.admin_notes || ''),
    String(record.status_reason || ''),
    String(record.last_modified_by || ''),
    now
  );
}

/**
 * Checks whether a customer (by ID or email) is currently suspended or deactivated.
 * Used for server-side enforcement on login and checkout.
 */
async function checkCustomerAccountRestriction({ userId = '', email = '' } = {}) {
  const emailLower = String(email || '').trim().toLowerCase();
  const idStr = String(userId || '').trim();

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const found = mockStoreForTests.customers.find(
      (c) => (idStr && String(c.id) === idStr) || (emailLower && String(c.email || '').toLowerCase() === emailLower)
    );
    if (found && ['suspended', 'deactivated'].includes(String(found.account_status || '').toLowerCase())) {
      return {
        blocked: true,
        status: found.account_status,
        reason: found.status_reason || ''
      };
    }
    return { blocked: false, status: found?.account_status || 'active', reason: '' };
  }

  // Check local SQLite metadata first (instant)
  const localRow =
    (idStr && db.prepare('SELECT account_status, status_reason FROM customer_admin_metadata WHERE customer_id = ?').get(idStr)) ||
    (emailLower &&
      db
        .prepare('SELECT account_status, status_reason FROM customer_admin_metadata WHERE LOWER(email) = ?')
        .get(emailLower));

  if (localRow && ['suspended', 'deactivated'].includes(String(localRow.account_status || '').toLowerCase())) {
    return {
      blocked: true,
      status: localRow.account_status,
      reason: localRow.status_reason || ''
    };
  }

  const sb = getServiceSupabase();
  if (sb && (isValidUuid(idStr) || emailLower)) {
    try {
      let query = sb.from('customers').select('id, email, account_status, status_reason');
      query = isValidUuid(idStr) ? query.eq('id', idStr) : query.ilike('email', emailLower);
      const { data, error } = await query.maybeSingle();
      if (!error && data && ['suspended', 'deactivated'].includes(String(data.account_status || '').toLowerCase())) {
        return {
          blocked: true,
          status: data.account_status,
          reason: data.status_reason || ''
        };
      }
    } catch {
      // Ignore if 008 columns haven't been added yet
    }
  }

  return { blocked: false, status: 'active', reason: '' };
}

/**
 * Record a customer's last successful login timestamp.
 */
async function recordCustomerLastLogin(userId, email) {
  const now = new Date().toISOString();
  const idStr = String(userId || '').trim();
  const emailLower = String(email || '').trim().toLowerCase();
  if (!idStr && !emailLower) return;

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const found = mockStoreForTests.customers.find(
      (c) => String(c.id) === idStr || String(c.email || '').toLowerCase() === emailLower
    );
    if (found) found.last_login_at = now;
    return;
  }

  try {
    const existing = db.prepare('SELECT customer_id FROM customer_admin_metadata WHERE customer_id = ?').get(idStr);
    if (existing) {
      db.prepare('UPDATE customer_admin_metadata SET last_login_at = ?, updated_at = ? WHERE customer_id = ?').run(
        now,
        now,
        idStr
      );
    }
  } catch {}

  const sb = getServiceSupabase();
  if (sb && isValidUuid(idStr)) {
    try {
      await sb.from('customers').update({ last_login_at: now, updated_at: now }).eq('id', idStr);
    } catch {}
  }
}

/**
 * Aggregates all customer accounts from Supabase (`auth.users`, `public.customers`, `public.users`)
 * + order totals from `public.orders` (and SQLite fallback) with zero duplicates.
 */
async function listAllManagedCustomers() {
  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const orders = Array.isArray(mockStoreForTests.orders) ? mockStoreForTests.orders : [];
    return mockStoreForTests.customers.map((c) => attachOrderAggregates(c, orders));
  }

  const byEmail = new Map();
  const { byId: localMetaById, byEmail: localMetaByEmail } = getLocalMetaMap();
  const sb = getServiceSupabase();

  let sbCustomers = [];
  let sbUsers = [];
  let sbAuthUsers = [];

  if (sb) {
    const [custRes, usersRes, authRes] = await Promise.all([
      Promise.resolve(sb.from('customers').select('*').order('created_at', { ascending: false })).catch(() => ({ data: [] })),
      Promise.resolve(
        sb
          .from('users')
          .select('id, email, full_name, phone, role, email_verified, marketing_opt_in, is_suspended, created_at')
          .order('created_at', { ascending: false })
      ).catch(() => ({ data: [] })),
      Promise.resolve(sb.auth.admin.listUsers({ page: 1, perPage: 500 })).catch(() => ({ data: { users: [] } }))
    ]);
    sbCustomers = Array.isArray(custRes?.data) ? custRes.data : [];
    sbUsers = Array.isArray(usersRes?.data) ? usersRes.data : [];
    sbAuthUsers = Array.isArray(authRes?.data?.users) ? authRes.data.users : [];
  }

  const localUsers = db
    .prepare('SELECT id, email, full_name, phone, role, email_verified, marketing_opt_in, is_suspended, created_at FROM users ORDER BY created_at DESC')
    .all();

  const authByEmail = new Map(sbAuthUsers.map((u) => [String(u.email || '').toLowerCase(), u]));
  const authById = new Map(sbAuthUsers.map((u) => [String(u.id), u]));

  function mergeCustomer(raw) {
    const email = String(raw.email || '').trim().toLowerCase();
    if (!email) return;
    const authUser = authById.get(String(raw.id)) || authByEmail.get(email) || null;
    const meta = localMetaById.get(String(raw.id)) || localMetaByEmail.get(email) || null;
    const existing = byEmail.get(email) || {};

    const fullName = String(
      raw.full_name ||
        [raw.first_name, raw.last_name].filter(Boolean).join(' ') ||
        authUser?.user_metadata?.full_name ||
        existing.full_name ||
        email.split('@')[0]
    ).trim();
    const split = splitFullName(fullName);

    const firstName = String(raw.first_name || meta?.first_name || existing.first_name || split.first_name).trim();
    const lastName = String(raw.last_name || meta?.last_name || existing.last_name || split.last_name).trim();

    const emailVerified = authUser
      ? Boolean(authUser.email_confirmed_at)
      : raw.email_verified !== undefined && raw.email_verified !== null
      ? Boolean(raw.email_verified)
      : meta && meta.email_verified !== undefined && meta.email_verified !== null
      ? Boolean(meta.email_verified)
      : existing.email_verified !== undefined
      ? Boolean(existing.email_verified)
      : true;

    let accountStatus = String(raw.account_status || meta?.account_status || existing.account_status || '').toLowerCase();
    if (!VALID_STATUSES.has(accountStatus)) {
      if (raw.is_suspended || (authUser?.banned_until && new Date(authUser.banned_until) > new Date())) {
        accountStatus = 'suspended';
      } else if (!emailVerified) {
        accountStatus = 'pending_verification';
      } else {
        accountStatus = 'active';
      }
    } else {
      // Always keep account_status synchronized with email_verified (unless explicitly suspended/deactivated)
      if (!emailVerified && accountStatus === 'active') {
        accountStatus = 'pending_verification';
      } else if (emailVerified && accountStatus === 'pending_verification') {
        accountStatus = 'active';
      }
    }

    const merged = {
      id: String(raw.id || authUser?.id || existing.id || ''),
      email,
      full_name: [firstName, lastName].filter(Boolean).join(' ') || fullName,
      first_name: firstName,
      last_name: lastName,
      phone: String(raw.phone ?? meta?.phone ?? authUser?.user_metadata?.phone ?? existing.phone ?? '').trim(),
      preferred_language: String(raw.preferred_language || meta?.preferred_language || existing.preferred_language || 'en'),
      street_name: String(raw.street_name || meta?.street_name || raw.default_address || existing.street_name || '').trim(),
      house_number: String(raw.house_number || meta?.house_number || existing.house_number || '').trim(),
      apartment_number: String(raw.apartment_number || meta?.apartment_number || existing.apartment_number || '').trim(),
      floor: String(raw.floor || meta?.floor || existing.floor || '').trim(),
      default_address: String(
        raw.default_address || composeDefaultAddress(meta || raw) || existing.default_address || ''
      ).trim(),
      city: String(raw.city ?? meta?.city ?? existing.city ?? '').trim(),
      postal_code: String(raw.postal_code ?? meta?.postal_code ?? existing.postal_code ?? '').trim(),
      country: String(raw.country || meta?.country || existing.country || 'Israel').trim(),
      delivery_notes: String(raw.delivery_notes ?? meta?.delivery_notes ?? existing.delivery_notes ?? '').trim(),
      role: String(raw.role || existing.role || 'customer'),
      account_status: accountStatus,
      email_verified: emailVerified,
      marketing_consent: Boolean(
        raw.marketing_consent ?? raw.marketing_opt_in ?? meta?.marketing_consent ?? existing.marketing_consent ?? false
      ),
      registration_date: raw.created_at || authUser?.created_at || existing.registration_date || new Date().toISOString(),
      last_login_at: raw.last_login_at || authUser?.last_sign_in_at || meta?.last_login_at || existing.last_login_at || null,
      updated_at: raw.updated_at || meta?.updated_at || existing.updated_at || raw.created_at || new Date().toISOString(),
      deactivated_at: raw.deactivated_at || meta?.deactivated_at || existing.deactivated_at || null,
      admin_notes: String(raw.admin_notes ?? meta?.admin_notes ?? existing.admin_notes ?? ''),
      status_reason: String(raw.status_reason ?? meta?.status_reason ?? existing.status_reason ?? ''),
      last_modified_by: String(raw.last_modified_by ?? meta?.last_modified_by ?? existing.last_modified_by ?? ''),
      has_supabase_auth: Boolean(authUser)
    };

    byEmail.set(email, merged);
  }

  // Merge in priority order so public.customers / auth.users override legacy fallbacks
  for (const u of localUsers) mergeCustomer(u);
  for (const u of sbUsers) mergeCustomer(u);
  for (const au of sbAuthUsers) {
    mergeCustomer({
      id: au.id,
      email: au.email,
      full_name: au.user_metadata?.full_name || '',
      first_name: au.user_metadata?.first_name || '',
      last_name: au.user_metadata?.last_name || '',
      phone: au.user_metadata?.phone || '',
      email_verified: Boolean(au.email_confirmed_at),
      created_at: au.created_at,
      last_login_at: au.last_sign_in_at
    });
  }
  for (const c of sbCustomers) mergeCustomer(c);

  const allOrders = await listAllOrdersMerged();
  const list = Array.from(byEmail.values()).map((c) => attachOrderAggregates(c, allOrders));
  list.sort((a, b) => String(b.registration_date || '').localeCompare(String(a.registration_date || '')));
  return list;
}

function attachOrderAggregates(customer, allOrders = []) {
  const cid = String(customer.id || '');
  const cEmail = String(customer.email || '').toLowerCase();
  const custOrders = allOrders.filter((o) => {
    const oCustId = o.customer_id ? String(o.customer_id) : '';
    const oUserId = o.user_id ? String(o.user_id) : '';
    // Never link historical orders detached from a deleted account to a new account
    if (oUserId === 'deleted-account' || o.customer_deleted === true) return false;
    if (cid && (oCustId === cid || oUserId === cid)) return true;
    // Only fall back to email match if the order was not explicitly detached
    if (!oCustId && !oUserId && cEmail && String(o.customer_email || '').toLowerCase() === cEmail) return true;
    return false;
  });

  const completedOrders = custOrders.filter((o) => {
    const st = String(o.status || '').toLowerCase();
    const ps = String(o.payment_status || '').toLowerCase();
    return !['cancelled', 'refunded'].includes(st) && ['paid', 'captured', 'test_paid'].includes(ps);
  });

  const totalSpent = Number(
    completedOrders.reduce((sum, o) => sum + Number(o.total_amount ?? o.total_ils ?? 0), 0).toFixed(2)
  );
  const mostRecent = custOrders.length > 0 ? custOrders[0].created_at : null;

  return {
    ...customer,
    total_orders: custOrders.length,
    completed_orders: completedOrders.length,
    total_spent_ils: totalSpent,
    most_recent_order_date: mostRecent
  };
}

function computeCustomerDashboardStats(customers = []) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const stats = {
    total_registered: customers.length,
    active: 0,
    suspended: 0,
    deactivated: 0,
    pending_verification: 0,
    new_this_month: 0,
    with_orders: 0,
    without_orders: 0
  };

  for (const c of customers) {
    const st = String(c.account_status || 'active').toLowerCase();
    if (st === 'active') stats.active += 1;
    else if (st === 'suspended') stats.suspended += 1;
    else if (st === 'deactivated') stats.deactivated += 1;
    else if (st === 'pending_verification') stats.pending_verification += 1;

    if (String(c.registration_date || '') >= monthStart) {
      stats.new_this_month += 1;
    }
    if (Number(c.total_orders || 0) > 0) stats.with_orders += 1;
    else stats.without_orders += 1;
  }

  return stats;
}

function filterManagedCustomers(customers = [], filters = {}) {
  const q = String(filters.q || '').trim().toLowerCase();
  const status = String(filters.status || '').trim().toLowerCase();
  const regFrom = String(filters.reg_from || '').trim();
  const regTo = String(filters.reg_to || '').trim();
  const loginFrom = String(filters.login_from || '').trim();
  const loginTo = String(filters.login_to || '').trim();
  const ordersFilter = String(filters.orders || '').trim().toLowerCase(); // 'with_orders' | 'without_orders'

  return customers.filter((c) => {
    if (q) {
      const hay = [c.id, c.first_name, c.last_name, c.full_name, c.email, c.phone]
        .map((v) => String(v || '').toLowerCase())
        .join(' ');
      if (!hay.includes(q)) return false;
    }
    if (status && status !== 'all' && String(c.account_status || '').toLowerCase() !== status) {
      return false;
    }
    if (regFrom && String(c.registration_date || '').slice(0, 10) < regFrom) {
      return false;
    }
    if (regTo && String(c.registration_date || '').slice(0, 10) > regTo) {
      return false;
    }
    if (loginFrom) {
      const loginDate = String(c.last_login_at || '').slice(0, 10);
      if (!loginDate || loginDate < loginFrom) return false;
    }
    if (loginTo) {
      const loginDate = String(c.last_login_at || '').slice(0, 10);
      if (!loginDate || loginDate > loginTo) return false;
    }
    if (ordersFilter === 'with_orders' && Number(c.total_orders || 0) <= 0) return false;
    if (ordersFilter === 'without_orders' && Number(c.total_orders || 0) > 0) return false;
    return true;
  });
}

async function getManagedCustomerById(customerId) {
  const idStr = String(customerId || '').trim();
  if (!idStr) return null;
  const all = await listAllManagedCustomers();
  return all.find((c) => String(c.id) === idStr) || null;
}

async function getCustomerOrdersById(customerId) {
  const customer = await getManagedCustomerById(customerId);
  if (!customer) return null;

  const allOrders =
    mockStoreForTests && Array.isArray(mockStoreForTests.orders)
      ? mockStoreForTests.orders
      : await listAllOrdersMerged();

  const cid = String(customer.id || '');
  const cEmail = String(customer.email || '').toLowerCase();
  const orders = allOrders.filter(
    (o) =>
      (cid && (String(o.customer_id || '') === cid || String(o.user_id || '') === cid)) ||
      (cEmail && String(o.customer_email || '').toLowerCase() === cEmail)
  );
  return { customer, orders };
}

/**
 * Create a new customer securely via Supabase Auth (invite/setup email, NEVER plaintext passwords)
 * and upsert profile in public.customers.
 */
async function adminCreateCustomer(payload = {}, adminUser = {}) {
  const firstName = String(payload.first_name || '').trim();
  const lastName = String(payload.last_name || '').trim();
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || String(payload.full_name || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const phone = String(payload.phone || '').trim();
  const preferredLanguage = VALID_LANGUAGES.has(String(payload.preferred_language || 'en').toLowerCase())
    ? String(payload.preferred_language || 'en').toLowerCase()
    : 'en';

  if (!firstName || !lastName) {
    const err = new Error('First name and last name are required.');
    err.statusCode = 400;
    throw err;
  }
  if (!email || !EMAIL_RE.test(email)) {
    const err = new Error('Please enter a valid email address.');
    err.statusCode = 400;
    throw err;
  }
  if (!phone || !PHONE_RE.test(phone)) {
    const err = new Error('Please enter a valid telephone number.');
    err.statusCode = 400;
    throw err;
  }

  // Duplicate email check
  const all = await listAllManagedCustomers();
  const existing = all.find((c) => String(c.email || '').toLowerCase() === email);
  if (existing) {
    const err = new Error('Customer email address already registered.');
    err.statusCode = 409;
    err.code = 'DUPLICATE_CUSTOMER_EMAIL';
    err.existing_customer = existing;
    throw err;
  }

  const now = new Date().toISOString();
  const streetName = String(payload.street_name || '').trim();
  const houseNumber = String(payload.house_number || '').trim();
  const apartmentNumber = String(payload.apartment_number || '').trim();
  const floor = String(payload.floor || '').trim();
  const city = String(payload.city || '').trim();
  const postalCode = String(payload.postal_code || '').trim();
  const country = String(payload.country || 'Israel').trim() || 'Israel';
  const deliveryNotes = String(payload.delivery_notes || '').trim();
  const defaultAddress = composeDefaultAddress({ street_name: streetName, house_number: houseNumber, apartment_number: apartmentNumber, floor }) || String(payload.default_address || '').trim();
  const marketingConsent = Boolean(payload.marketing_consent);
  const adminNotes = String(payload.admin_notes || '').trim();

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const newId = crypto.randomUUID();
    const created = {
      id: newId,
      email,
      full_name: fullName,
      first_name: firstName,
      last_name: lastName,
      phone,
      preferred_language: preferredLanguage,
      street_name: streetName,
      house_number: houseNumber,
      apartment_number: apartmentNumber,
      floor,
      default_address: defaultAddress,
      city,
      postal_code: postalCode,
      country,
      delivery_notes: deliveryNotes,
      role: 'customer',
      account_status: 'pending_verification',
      email_verified: false,
      marketing_consent: marketingConsent,
      registration_date: now,
      last_login_at: null,
      updated_at: now,
      deactivated_at: null,
      admin_notes: adminNotes,
      status_reason: '',
      last_modified_by: String(adminUser?.email || 'admin'),
      has_supabase_auth: true
    };
    mockStoreForTests.customers.unshift(created);
    if (Array.isArray(mockStoreForTests.sent_auth_emails)) {
      mockStoreForTests.sent_auth_emails.push({ type: 'invite', email, customer_id: newId });
    }
    await recordCustomerAuditLog({
      customerId: newId,
      adminUser,
      action: 'CREATE_CUSTOMER',
      newValues: { email, full_name: fullName, phone, account_status: 'pending_verification' }
    });
    return {
      customer: attachOrderAggregates(created, mockStoreForTests.orders || []),
      activation_email_sent: true
    };
  }

  const sb = getServiceSupabase();
  if (!sb) {
    const err = new Error('Supabase service role key is required on the server to create customer accounts.');
    err.statusCode = 503;
    throw err;
  }

  // Create/invite user via Supabase Authentication (never generates plaintext passwords)
  let authUserId = '';
  let activationEmailSent = false;

  const inviteRes = await sb.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: fullName,
      first_name: firstName,
      last_name: lastName,
      phone,
      preferred_language: preferredLanguage
    }
  });

  if (!inviteRes.error && inviteRes.data?.user?.id) {
    authUserId = inviteRes.data.user.id;
    activationEmailSent = true;
  } else {
    // Fallback: create unconfirmed auth user without distributing plaintext password
    const createRes = await sb.auth.admin.createUser({
      email,
      email_confirm: false,
      user_metadata: {
        full_name: fullName,
        first_name: firstName,
        last_name: lastName,
        phone,
        preferred_language: preferredLanguage
      }
    });
    if (createRes.error || !createRes.data?.user?.id) {
      const err = new Error(`Unable to create customer account in Supabase Auth: ${createRes.error?.message || inviteRes.error?.message || 'Unknown error'}`);
      err.statusCode = 400;
      throw err;
    }
    authUserId = createRes.data.user.id;
  }

  // Upsert core profile in public.customers
  const baseCustomerRow = {
    id: authUserId,
    full_name: fullName,
    email,
    phone,
    default_address: defaultAddress || null,
    city: city || null,
    postal_code: postalCode || null,
    delivery_notes: deliveryNotes || null,
    role: 'customer',
    updated_at: now
  };

  const extendedCustomerRow = {
    ...baseCustomerRow,
    first_name: firstName,
    last_name: lastName,
    preferred_language: preferredLanguage,
    street_name: streetName,
    house_number: houseNumber,
    apartment_number: apartmentNumber,
    floor,
    country,
    account_status: 'pending_verification',
    email_verified: false,
    marketing_consent: marketingConsent,
    admin_notes: adminNotes,
    status_reason: '',
    last_modified_by: String(adminUser?.email || 'admin')
  };

  let { error: custErr } = await sb.from('customers').upsert(extendedCustomerRow, { onConflict: 'id' });
  if (custErr) {
    // Graceful fallback if 008 migration columns haven't been applied yet
    const fallbackRes = await sb.from('customers').upsert(baseCustomerRow, { onConflict: 'id' });
    if (fallbackRes.error) {
      const err = new Error(`Unable to save customer profile in Supabase: ${fallbackRes.error.message}`);
      err.statusCode = 400;
      throw err;
    }
  }

  upsertLocalMeta({
    id: authUserId,
    email,
    first_name: firstName,
    last_name: lastName,
    phone,
    preferred_language: preferredLanguage,
    street_name: streetName,
    house_number: houseNumber,
    apartment_number: apartmentNumber,
    floor,
    city,
    postal_code: postalCode,
    country,
    delivery_notes: deliveryNotes,
    account_status: 'pending_verification',
    email_verified: false,
    marketing_consent: marketingConsent,
    last_login_at: '',
    deactivated_at: '',
    admin_notes: adminNotes,
    status_reason: '',
    last_modified_by: String(adminUser?.email || 'admin')
  });

  await recordCustomerAuditLog({
    customerId: authUserId,
    adminUser,
    action: 'CREATE_CUSTOMER',
    newValues: { email, full_name: fullName, phone, account_status: 'pending_verification' }
  });

  const customer = await getManagedCustomerById(authUserId);
  return { customer, activation_email_sent: activationEmailSent };
}

/**
 * Update a customer's personal, delivery address, account, and administrative details.
 */
async function adminUpdateCustomer(customerId, payload = {}, adminUser = {}) {
  const existing = await getManagedCustomerById(customerId);
  if (!existing) {
    const err = new Error('Customer account not found.');
    err.statusCode = 404;
    throw err;
  }

  const firstName = String(payload.first_name ?? existing.first_name ?? '').trim();
  const lastName = String(payload.last_name ?? existing.last_name ?? '').trim();
  const fullName = [firstName, lastName].filter(Boolean).join(' ') || existing.full_name;
  const email = String(payload.email ?? existing.email ?? '').trim().toLowerCase();
  const phone = String(payload.phone ?? existing.phone ?? '').trim();

  if (!firstName || !lastName) {
    const err = new Error('First name and last name are required.');
    err.statusCode = 400;
    throw err;
  }
  if (!email || !EMAIL_RE.test(email)) {
    const err = new Error('Please enter a valid email address.');
    err.statusCode = 400;
    throw err;
  }
  if (phone && !PHONE_RE.test(phone)) {
    const err = new Error('Please enter a valid telephone number.');
    err.statusCode = 400;
    throw err;
  }

  // Prevent email collision with another customer
  if (email !== existing.email.toLowerCase()) {
    const all = await listAllManagedCustomers();
    const conflict = all.find((c) => String(c.id) !== String(existing.id) && String(c.email || '').toLowerCase() === email);
    if (conflict) {
      const err = new Error('Customer email address already registered.');
      err.statusCode = 409;
      err.code = 'DUPLICATE_CUSTOMER_EMAIL';
      throw err;
    }
  }

  const nextStatus = VALID_STATUSES.has(String(payload.account_status || existing.account_status).toLowerCase())
    ? String(payload.account_status || existing.account_status).toLowerCase()
    : existing.account_status;
  const nextReason = String(payload.status_reason ?? existing.status_reason ?? '').trim();
  if (
    ['suspended', 'deactivated'].includes(nextStatus) &&
    nextStatus !== existing.account_status &&
    !nextReason
  ) {
    const err = new Error('A reason is required when suspending or deactivating an account.');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    email,
    phone,
    preferred_language: VALID_LANGUAGES.has(String(payload.preferred_language || existing.preferred_language).toLowerCase())
      ? String(payload.preferred_language || existing.preferred_language).toLowerCase()
      : 'en',
    street_name: String(payload.street_name ?? existing.street_name ?? '').trim(),
    house_number: String(payload.house_number ?? existing.house_number ?? '').trim(),
    apartment_number: String(payload.apartment_number ?? existing.apartment_number ?? '').trim(),
    floor: String(payload.floor ?? existing.floor ?? '').trim(),
    city: String(payload.city ?? existing.city ?? '').trim(),
    postal_code: String(payload.postal_code ?? existing.postal_code ?? '').trim(),
    country: String(payload.country ?? existing.country ?? 'Israel').trim() || 'Israel',
    delivery_notes: String(payload.delivery_notes ?? existing.delivery_notes ?? '').trim(),
    account_status: nextStatus,
    email_verified: payload.email_verified !== undefined ? Boolean(payload.email_verified) : existing.email_verified,
    marketing_consent: payload.marketing_consent !== undefined ? Boolean(payload.marketing_consent) : existing.marketing_consent,
    admin_notes: String(payload.admin_notes ?? existing.admin_notes ?? ''),
    status_reason: nextReason,
    deactivated_at:
      nextStatus === 'deactivated'
        ? existing.deactivated_at || now
        : nextStatus === 'active'
        ? null
        : existing.deactivated_at,
    last_modified_by: String(adminUser?.email || 'admin'),
    updated_at: now
  };
  updated.default_address = composeDefaultAddress(updated) || existing.default_address || '';

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const idx = mockStoreForTests.customers.findIndex((c) => String(c.id) === String(existing.id));
    if (idx >= 0) mockStoreForTests.customers[idx] = { ...updated };
    await recordCustomerAuditLog({
      customerId: existing.id,
      adminUser,
      action: 'UPDATE_CUSTOMER',
      previousValues: { full_name: existing.full_name, email: existing.email, phone: existing.phone, account_status: existing.account_status },
      newValues: { full_name: updated.full_name, email: updated.email, phone: updated.phone, account_status: updated.account_status },
      reason: nextReason
    });
    return attachOrderAggregates(updated, mockStoreForTests.orders || []);
  }

  const sb = getServiceSupabase();
  if (sb && isValidUuid(existing.id)) {
    // Update public.customers
    const basePatch = {
      full_name: updated.full_name,
      email: updated.email,
      phone: updated.phone || null,
      default_address: updated.default_address || null,
      city: updated.city || null,
      postal_code: updated.postal_code || null,
      delivery_notes: updated.delivery_notes || null,
      updated_at: now
    };
    const extPatch = {
      ...basePatch,
      first_name: updated.first_name,
      last_name: updated.last_name,
      preferred_language: updated.preferred_language,
      street_name: updated.street_name,
      house_number: updated.house_number,
      apartment_number: updated.apartment_number,
      floor: updated.floor,
      country: updated.country,
      account_status: updated.account_status,
      email_verified: updated.email_verified,
      marketing_consent: updated.marketing_consent,
      deactivated_at: updated.deactivated_at,
      admin_notes: updated.admin_notes,
      status_reason: updated.status_reason,
      last_modified_by: updated.last_modified_by
    };

    const { error: extErr } = await sb.from('customers').update(extPatch).eq('id', existing.id);
    if (extErr) {
      await Promise.resolve(sb.from('customers').update(basePatch).eq('id', existing.id)).catch(() => {});
    }

    // Sync public.users if the customer also exists there
    await Promise.resolve(
      sb
        .from('users')
        .update({
          full_name: updated.full_name,
          email: updated.email,
          phone: updated.phone,
          is_suspended: ['suspended', 'deactivated'].includes(updated.account_status),
          marketing_opt_in: updated.marketing_consent
        })
        .eq('id', existing.id)
    ).catch(() => {});

    // Sync Supabase Auth ban state if status changed
    if (existing.has_supabase_auth) {
      const authPatch = {
        email: updated.email,
        user_metadata: {
          full_name: updated.full_name,
          first_name: updated.first_name,
          last_name: updated.last_name,
          phone: updated.phone,
          preferred_language: updated.preferred_language
        }
      };
      if (['suspended', 'deactivated'].includes(updated.account_status)) {
        authPatch.ban_duration = '876000h';
      } else if (updated.account_status === 'active') {
        authPatch.ban_duration = 'none';
      }
      await sb.auth.admin.updateUserById(existing.id, authPatch).catch(() => {});
    }
  }

  // Sync local SQLite users + metadata
  try {
    db.prepare('UPDATE users SET full_name = ?, phone = ?, is_suspended = ?, marketing_opt_in = ? WHERE id = ?').run(
      updated.full_name,
      updated.phone,
      ['suspended', 'deactivated'].includes(updated.account_status) ? 1 : 0,
      updated.marketing_consent ? 1 : 0,
      existing.id
    );
  } catch {}
  upsertLocalMeta(updated);

  await recordCustomerAuditLog({
    customerId: existing.id,
    adminUser,
    action: 'UPDATE_CUSTOMER',
    previousValues: {
      full_name: existing.full_name,
      email: existing.email,
      phone: existing.phone,
      city: existing.city,
      account_status: existing.account_status
    },
    newValues: {
      full_name: updated.full_name,
      email: updated.email,
      phone: updated.phone,
      city: updated.city,
      account_status: updated.account_status
    },
    reason: nextReason
  });

  return (await getManagedCustomerById(existing.id)) || updated;
}

/**
 * Suspend, Reactivate, or Deactivate (Soft-Delete) a customer account.
 * Requires a non-empty reason when suspending or deactivating.
 * Preserves all historical orders and revokes active auth sessions where supported.
 */
async function adminChangeCustomerStatus(customerId, { targetStatus, reason = '' }, adminUser = {}) {
  const normalizedTarget = String(targetStatus || '').trim().toLowerCase();
  if (!VALID_STATUSES.has(normalizedTarget)) {
    const err = new Error('Invalid target account status.');
    err.statusCode = 400;
    throw err;
  }

  const existing = await getManagedCustomerById(customerId);
  if (!existing) {
    const err = new Error('Customer account not found.');
    err.statusCode = 404;
    throw err;
  }

  const cleanReason = String(reason || '').trim();
  if (['suspended', 'deactivated'].includes(normalizedTarget) && !cleanReason) {
    const err = new Error('Please enter a reason for suspending or deactivating this customer account.');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date().toISOString();
  const prevStatus = existing.account_status;
  const updated = {
    ...existing,
    account_status: normalizedTarget,
    status_reason: normalizedTarget === 'active' ? '' : cleanReason,
    deactivated_at: normalizedTarget === 'deactivated' ? now : normalizedTarget === 'active' ? null : existing.deactivated_at,
    last_modified_by: String(adminUser?.email || 'admin'),
    updated_at: now
  };

  const actionName =
    normalizedTarget === 'suspended'
      ? 'SUSPEND_CUSTOMER'
      : normalizedTarget === 'deactivated'
      ? 'DEACTIVATE_CUSTOMER'
      : 'REACTIVATE_CUSTOMER';

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    const idx = mockStoreForTests.customers.findIndex((c) => String(c.id) === String(existing.id));
    if (idx >= 0) mockStoreForTests.customers[idx] = { ...updated };
    await recordCustomerAuditLog({
      customerId: existing.id,
      adminUser,
      action: actionName,
      previousValues: { account_status: prevStatus },
      newValues: { account_status: normalizedTarget },
      reason: cleanReason
    });
    return attachOrderAggregates(updated, mockStoreForTests.orders || []);
  }

  const sb = getServiceSupabase();
  const isBlocked = ['suspended', 'deactivated'].includes(normalizedTarget);

  if (sb && isValidUuid(existing.id)) {
    await Promise.resolve(
      sb
        .from('customers')
        .update({
          account_status: normalizedTarget,
          status_reason: updated.status_reason,
          deactivated_at: updated.deactivated_at,
          last_modified_by: updated.last_modified_by,
          updated_at: now
        })
        .eq('id', existing.id)
    ).catch(() => {});

    await Promise.resolve(
      sb
        .from('users')
        .update({ is_suspended: isBlocked })
        .eq('id', existing.id)
    ).catch(() => {});

    if (existing.has_supabase_auth) {
      await sb.auth.admin
        .updateUserById(existing.id, { ban_duration: isBlocked ? '876000h' : 'none' })
        .catch(() => {});
      if (isBlocked && typeof sb.auth.admin.signOut === 'function') {
        await sb.auth.admin.signOut(existing.id).catch(() => {});
      }
    }
  }

  try {
    db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(isBlocked ? 1 : 0, existing.id);
  } catch {}
  upsertLocalMeta(updated);

  await recordCustomerAuditLog({
    customerId: existing.id,
    adminUser,
    action: actionName,
    previousValues: { account_status: prevStatus },
    newValues: { account_status: normalizedTarget },
    reason: cleanReason
  });

  return (await getManagedCustomerById(existing.id)) || updated;
}

/**
 * Sends a secure Supabase Authentication password recovery link to the customer's registered email.
 * Never exposes passwords or recovery tokens to administrators.
 */
async function adminSendPasswordResetEmail(customerId, adminUser = {}) {
  const existing = await getManagedCustomerById(customerId);
  if (!existing) {
    const err = new Error('Customer account not found.');
    err.statusCode = 404;
    throw err;
  }

  if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
    if (Array.isArray(mockStoreForTests.sent_auth_emails)) {
      mockStoreForTests.sent_auth_emails.push({
        type: 'password_reset',
        email: existing.email,
        customer_id: existing.id
      });
    }
    await recordCustomerAuditLog({
      customerId: existing.id,
      adminUser,
      action: 'SEND_PASSWORD_RESET',
      newValues: { email: existing.email },
      result: 'success'
    });
    return { sent: true, email: existing.email };
  }

  const sb = getServiceSupabase();
  if (!sb) {
    const err = new Error('Supabase is not configured on the server.');
    err.statusCode = 503;
    throw err;
  }

  const { error } = await sb.auth.resetPasswordForEmail(existing.email);
  if (error) {
    await recordCustomerAuditLog({
      customerId: existing.id,
      adminUser,
      action: 'SEND_PASSWORD_RESET',
      newValues: { email: existing.email },
      reason: error.message,
      result: 'failed'
    });
    const err = new Error(`Failed to send password reset email: ${error.message}`);
    err.statusCode = 400;
    throw err;
  }

  await recordCustomerAuditLog({
    customerId: existing.id,
    adminUser,
    action: 'SEND_PASSWORD_RESET',
    newValues: { email: existing.email },
    result: 'success'
  });

  return { sent: true, email: existing.email };
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeXmlCell(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates CSV or Excel (.xls SpreadsheetML) export for the filtered customer list.
 * Strictly excludes passwords, tokens, card info, and internal admin_notes.
 */
async function exportFilteredCustomers(filters = {}, format = 'csv', adminUser = {}) {
  const all = await listAllManagedCustomers();
  const filtered = filterManagedCustomers(all, filters);

  const headers = [
    'Customer ID',
    'First Name',
    'Last Name',
    'Email Address',
    'Telephone',
    'City',
    'Country',
    'Preferred Language',
    'Registration Date',
    'Last Login',
    'Total Orders',
    'Total Spent (ILS)',
    'Account Status',
    'Marketing Consent'
  ];

  const rows = filtered.map((c) => [
    c.id,
    c.first_name,
    c.last_name,
    c.email,
    c.phone,
    c.city,
    c.country || 'Israel',
    c.preferred_language || 'en',
    c.registration_date || '',
    c.last_login_at || '',
    c.total_orders || 0,
    Number(c.total_spent_ils || 0).toFixed(2),
    c.account_status || 'active',
    c.marketing_consent ? 'Yes' : 'No'
  ]);

  await recordCustomerAuditLog({
    customerId: 'EXPORT',
    adminUser,
    action: 'EXPORT_CUSTOMERS',
    newValues: { format: String(format || 'csv').toLowerCase(), exported_count: filtered.length, filters },
    result: 'success'
  });

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (String(format || '').toLowerCase() === 'excel' || String(format || '').toLowerCase() === 'xls') {
    const headerRow = `<Row>${headers.map((h) => `<Cell><Data ss:Type="String">${escapeXmlCell(h)}</Data></Cell>`).join('')}</Row>`;
    const dataRows = rows
      .map(
        (r) =>
          `<Row>${r
            .map((cell, idx) => {
              const isNum = idx === 10 || idx === 11;
              return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXmlCell(cell)}</Data></Cell>`;
            })
            .join('')}</Row>`
      )
      .join('');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Customers">
    <Table>${headerRow}${dataRows}</Table>
  </Worksheet>
</Workbook>`;
    return {
      contentType: 'application/vnd.ms-excel; charset=utf-8',
      filename: `dinu-market-customers-${dateStamp}.xls`,
      body: xml,
      count: filtered.length
    };
  }

  const csvBody =
    '\uFEFF' +
    [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');

  return {
    contentType: 'text/csv; charset=utf-8',
    filename: `dinu-market-customers-${dateStamp}.csv`,
    body: csvBody,
    count: filtered.length
  };
}

/**
 * Permanently deletes a customer account from:
 *  - Supabase `public.cart_items` (non-essential shopping basket)
 *  - Supabase `public.customers` & `public.users` (physical row deletion, NOT soft delete)
 *  - Supabase Authentication (`supabase.auth.admin.deleteUser` + session revocation)
 *  - Local SQLite non-essential records (`customer_addresses`, `carts`, `cart_items`, `customer_admin_metadata`, `users`)
 *
 * Preserves all historical orders, invoices, and financial records by detaching `customer_id = NULL`
 * (never cascade-deleting orders or order_items).
 * Blocks deletion of administrator accounts and prevents duplicate concurrent deletions.
 */
async function adminPermanentlyDeleteCustomer(customerId, adminUser = {}) {
  const idStr = String(customerId || '').trim();
  if (!idStr) {
    const err = new Error('A valid Customer ID is required.');
    err.statusCode = 400;
    throw err;
  }

  if (inFlightCustomerDeletions.has(idStr)) {
    const err = new Error('Deletion is already in progress for this customer account.');
    err.statusCode = 409;
    throw err;
  }

  inFlightCustomerDeletions.add(idStr);
  try {
    const existing = await getManagedCustomerById(idStr);
    if (!existing) {
      const err = new Error('Customer account not found.');
      err.statusCode = 404;
      throw err;
    }

    // Security: Prevent accidental deletion of administrator accounts or self-deletion
    if (
      PROTECTED_ADMIN_ROLES.has(String(existing.role || '').toLowerCase()) ||
      String(existing.id) === String(adminUser?.id || '')
    ) {
      const err = new Error('Administrator accounts cannot be permanently deleted.');
      err.statusCode = 403;
      throw err;
    }

    // Mock store path for deterministic automated tests
    if (mockStoreForTests && Array.isArray(mockStoreForTests.customers)) {
      if (mockStoreForTests.failNextAuthDelete) {
        mockStoreForTests.failNextAuthDelete = false;
        await recordCustomerAuditLog({
          customerId: existing.id,
          adminUser,
          action: 'PERMANENT_DELETE_CUSTOMER',
          previousValues: { role: existing.role, account_status: existing.account_status },
          newValues: { permanently_deleted: false },
          reason: 'Simulated Supabase Auth deletion failure',
          result: 'failed'
        });
        const err = new Error('Failed to delete customer from Supabase Authentication. Customer account was not fully removed.');
        err.statusCode = 502;
        throw err;
      }

      // Preserve historical orders by detaching customer_id (never delete historical orders!)
      if (Array.isArray(mockStoreForTests.orders)) {
        for (const o of mockStoreForTests.orders) {
          if (String(o.customer_id || '') === String(existing.id) || String(o.user_id || '') === String(existing.id)) {
            o.customer_id = null;
            o.user_id = 'deleted-account';
            o.customer_deleted = true;
          }
        }
      }
      // Remove non-essential cart items
      if (Array.isArray(mockStoreForTests.cart_items)) {
        mockStoreForTests.cart_items = mockStoreForTests.cart_items.filter(
          (ci) => String(ci.customer_id || '') !== String(existing.id)
        );
      }
      // Physically remove customer record
      mockStoreForTests.customers = mockStoreForTests.customers.filter((c) => String(c.id) !== String(existing.id));
      if (Array.isArray(mockStoreForTests.deleted_auth_user_ids)) {
        mockStoreForTests.deleted_auth_user_ids.push(existing.id);
      }

      // Record PII-minimised audit log
      await recordCustomerAuditLog({
        customerId: existing.id,
        adminUser,
        action: 'PERMANENT_DELETE_CUSTOMER',
        previousValues: { role: existing.role, account_status: existing.account_status },
        newValues: { permanently_deleted: true, historical_orders_preserved: true },
        result: 'success'
      });

      return {
        deleted: true,
        customer_id: existing.id,
        db_deleted: true,
        auth_deleted: true
      };
    }

    const sb = getServiceSupabase();
    if (!sb) {
      const err = new Error('Supabase service role key is required on the server to permanently delete customer accounts.');
      err.statusCode = 503;
      throw err;
    }

    let dbDeleted = false;
    let authDeleted = !existing.has_supabase_auth;

    // 1. Detach historical orders in Supabase (preserve all financial records; prevent FK block)
    if (isValidUuid(existing.id)) {
      const { error: detachErr } = await sb
        .from('orders')
        .update({ customer_id: null, updated_at: new Date().toISOString() })
        .eq('customer_id', existing.id);
      if (detachErr) {
        throw new Error(`Unable to detach historical orders before customer deletion: ${detachErr.message}`);
      }

      // 2. Delete non-essential shopping basket items in Supabase public.cart_items
      const { error: cartErr } = await sb.from('cart_items').delete().eq('customer_id', existing.id);
      if (cartErr) {
        throw new Error(`Unable to remove customer cart items: ${cartErr.message}`);
      }

      // 3. Permanently delete from public.customers and public.users
      const { error: custDelErr } = await sb.from('customers').delete().eq('id', existing.id);
      if (custDelErr) {
        throw new Error(`Unable to delete customer record from Supabase database: ${custDelErr.message}`);
      }

      await Promise.resolve(sb.from('users').delete().eq('id', existing.id)).catch(() => {});
      dbDeleted = true;

      // 4. Revoke sessions & permanently delete Supabase Auth user (with 1x retry)
      if (existing.has_supabase_auth) {
        if (typeof sb.auth.admin.signOut === 'function') {
          await Promise.resolve(sb.auth.admin.signOut(existing.id)).catch(() => {});
        }
        let lastAuthErr = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          const { error: authDelErr } = await sb.auth.admin.deleteUser(existing.id);
          if (!authDelErr || /user not found/i.test(authDelErr.message || '')) {
            authDeleted = true;
            lastAuthErr = null;
            break;
          }
          lastAuthErr = authDelErr;
        }
        if (!authDeleted) {
          await recordCustomerAuditLog({
            customerId: existing.id,
            adminUser,
            action: 'PERMANENT_DELETE_CUSTOMER',
            previousValues: { role: existing.role, account_status: existing.account_status },
            newValues: { db_deleted: dbDeleted, auth_deleted: false },
            reason: lastAuthErr?.message || 'Supabase Auth deleteUser failed',
            result: 'partial_failure'
          });
          const err = new Error(
            `Customer database record was removed, but Supabase Authentication deletion failed: ${lastAuthErr?.message || 'Unknown error'}. Please retry.`
          );
          err.statusCode = 502;
          throw err;
        }
      }
    } else {
      dbDeleted = true;
    }

    // 5. Remove non-essential local SQLite records & detach local orders
    db.exec('BEGIN IMMEDIATE TRANSACTION;');
    try {
      db.prepare("UPDATE orders SET user_id = 'deleted-account' WHERE user_id = ?").run(existing.id);
      db.prepare('DELETE FROM customer_addresses WHERE user_id = ?').run(existing.id);
      const userCarts = db.prepare('SELECT id FROM carts WHERE user_id = ?').all(existing.id);
      for (const c of userCarts) {
        db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(c.id);
      }
      db.prepare('DELETE FROM carts WHERE user_id = ?').run(existing.id);
      db.prepare('DELETE FROM customer_admin_metadata WHERE customer_id = ?').run(existing.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
      db.exec('COMMIT;');
    } catch (sqlErr) {
      db.exec('ROLLBACK;');
      console.warn('[Customers Store] Local SQLite cleanup warning:', sqlErr.message);
    }

    // 6. Record PII-minimised administrative audit log (no personal details retained)
    await recordCustomerAuditLog({
      customerId: existing.id,
      adminUser,
      action: 'PERMANENT_DELETE_CUSTOMER',
      previousValues: { role: existing.role, account_status: existing.account_status },
      newValues: { permanently_deleted: true, historical_orders_preserved: true },
      result: 'success'
    });

    return {
      deleted: true,
      customer_id: existing.id,
      db_deleted: dbDeleted,
      auth_deleted: authDeleted
    };
  } finally {
    inFlightCustomerDeletions.delete(idStr);
  }
}

module.exports = {
  listAllManagedCustomers,
  computeCustomerDashboardStats,
  filterManagedCustomers,
  getManagedCustomerById,
  getCustomerOrdersById,
  adminCreateCustomer,
  adminUpdateCustomer,
  adminChangeCustomerStatus,
  adminPermanentlyDeleteCustomer,
  adminSendPasswordResetEmail,
  exportFilteredCustomers,
  checkCustomerAccountRestriction,
  recordCustomerLastLogin,
  recordCustomerAuditLog,
  __setMockCustomersAdminStoreForTests
};
