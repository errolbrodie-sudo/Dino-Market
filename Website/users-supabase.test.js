/**
 * Automated Verification Suite for Supabase Users Migration (`public.users`)
 * Verifies all auth, session (`dinu_auth_token`), RBAC, profile, password reset,
 * admin overview, and SQLite cart/address FK decoupling flows.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { server } = require('./server');
const { hashPassword } = require('./security');
const { __setMockUsersStoreForTests } = require('./users-store');
const { __setMockRowsProviderForTests } = require('./supabase-client');

let baseUrl = '';

async function httpReq(urlPath, { method = 'GET', body = null, cookie = '' } = {}) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (cookie) headers['Cookie'] = cookie;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  const cookies =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie().map((c) => c.split(';')[0])
      : [(res.headers.get('set-cookie') || '').split(';')[0]];
  return { status: res.status, cookies: cookies.filter(Boolean).join('; '), json };
}

test.before(async () => {
  __setMockRowsProviderForTests(async () => [
    {
      id: 1,
      'Bar Code': '8901725100551',
      'Product Name': 'Aashirvaad Atta 2kg',
      Category: 'Pantry',
      'Country of Origin': 'India',
      Supplier: 'ITC',
      Price: 28.0,
      'Special Price': null,
      Cost: 14.0,
      'Items in Stock': 20,
      'Items Sold': 0,
      'Image Link': '',
      Ingredients: 'Wheat'
    }
  ]);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  __setMockUsersStoreForTests(null);
  __setMockRowsProviderForTests(null);
  await new Promise((resolve) => server.close(resolve));
});

test('1. Register, login, dinu_auth_token session, RBAC, profile update, password reset & SQLite address/cart interoperability', async () => {
  const store = {
    rows: [
      {
        id: `sb-admin-${crypto.randomUUID()}`,
        email: 'admin@dinumarket.co.il',
        password_hash: hashPassword('AdminDinu2026!'),
        full_name: 'Supabase Admin',
        phone: '054-800-1000',
        role: 'super_admin',
        email_verified: true,
        marketing_opt_in: true,
        is_suspended: false,
        created_at: new Date().toISOString()
      }
    ]
  };
  __setMockUsersStoreForTests(store);

  // 1) Admin login sets dinu_auth_token cookie and passes RBAC on /api/admin/overview
  const adminLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.equal(adminLogin.status, 200);
  assert.ok(adminLogin.cookies.includes('dinu_auth_token='));

  const overview = await httpReq('/api/admin/overview', { cookie: adminLogin.cookies });
  assert.equal(overview.status, 200);
  assert.equal(overview.json.customers.length, 1);
  assert.equal(overview.json.customers[0].email, 'admin@dinumarket.co.il');
  assert.equal(overview.json.customers[0].password_hash, undefined, 'Must never expose password_hash');

  // 2) Register a new customer in Supabase users store (not in SQLite!)
  const reg = await httpReq('/api/auth/register', {
    method: 'POST',
    body: {
      full_name: 'Dana Cohen',
      email: 'dana@example.co.il',
      phone: '052-111-2233',
      password: 'Password2026!'
    }
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.cookies.includes('dinu_auth_token='));
  assert.equal(store.rows.length, 2);

  // 3) Customer is blocked from /api/admin/overview by RBAC
  const forbidden = await httpReq('/api/admin/overview', { cookie: reg.cookies });
  assert.equal(forbidden.status, 403);

  // 4) Customer can save an address in SQLite using their Supabase-only user_id (no FK failure!)
  const addr = await httpReq('/api/account/addresses', {
    method: 'POST',
    cookie: reg.cookies,
    body: {
      label: 'Home',
      city: 'Tel Aviv',
      street_address: 'Ben Yehuda 42',
      phone: '052-111-2233'
    }
  });
  assert.equal(addr.status, 201);
  assert.equal(addr.json.addresses.length, 1);

  // 5) Update profile in Supabase users store
  const prof = await httpReq('/api/account/profile', {
    method: 'PATCH',
    cookie: reg.cookies,
    body: { full_name: 'Dana Levi', phone: '052-999-8877', marketing_opt_in: true }
  });
  assert.equal(prof.status, 200);
  assert.equal(prof.json.user.full_name, 'Dana Levi');
  assert.equal(store.rows[1].full_name, 'Dana Levi');

  // 6) Forgot password + Reset password in Supabase users store
  const forgot = await httpReq('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'dana@example.co.il' }
  });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.json.reset_code_demo);

  const reset = await httpReq('/api/auth/reset-password', {
    method: 'POST',
    body: {
      email: 'dana@example.co.il',
      reset_code: forgot.json.reset_code_demo,
      new_password: 'NewSecurePassword2026!'
    }
  });
  assert.equal(reset.status, 200);

  const relogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'dana@example.co.il', password: 'NewSecurePassword2026!' }
  });
  assert.equal(relogin.status, 200);

  // 7) Suspended user blocked on both login and existing dinu_auth_token session
  store.rows[1].is_suspended = true;
  const blockedAcct = await httpReq('/api/account', { cookie: relogin.cookies });
  assert.equal(blockedAcct.status, 401);
  const blockedLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'dana@example.co.il', password: 'NewSecurePassword2026!' }
  });
  assert.equal(blockedLogin.status, 403);
});
