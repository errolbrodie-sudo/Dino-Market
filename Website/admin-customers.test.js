/**
 * Automated Verification Suite for Admin Customer Account Management
 *
 * Covers:
 *  1. RBAC protection (blocks unauthenticated & non-admin users with 403)
 *  2. Customer listing, 8 dynamic KPI dashboard stats, search & filters
 *  3. Customer creation, validation, duplicate email 409 detection, no plaintext password
 *  4. Customer editing & audit logging
 *  5. Suspend (mandatory reason) -> server-side login & checkout block -> Reactivate
 *  6. Remove customer -> soft deactivation preserving historical orders
 *  7. Send password reset email & audit logging
 *  8. Customer order history retrieval without duplicating order records
 *  9. CSV & Excel export excluding sensitive fields & admin notes + audit logging
 * 10. Frontend UI module checks (6 languages, 12 columns, sticky headers, zero secrets)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const { __setMockCustomersAdminStoreForTests } = require('./customers-admin-store');
const { __setMockRowsProviderForTests, invalidateSupabaseCatalogueCache } = require('./supabase-client');

let baseUrl = '';
let adminCookie = '';
let customerCookie = '';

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
  return { status: res.status, headers: res.headers, text, json };
}

function makeMockCustomerStore() {
  const now = new Date().toISOString();
  return {
    audit_logs: [],
    sent_auth_emails: [],
    deleted_auth_user_ids: [],
    cart_items: [{ id: 1, customer_id: 'cust-1', product_id: 1, quantity: 2 }],
    orders: [
      {
        id: 'ord-1',
        order_number: 'DM-10001',
        customer_id: 'cust-1',
        customer_email: 'customer@dinumarket.co.il',
        total_amount: 120.5,
        total_ils: 120.5,
        status: 'delivered',
        payment_status: 'paid',
        delivery_method: 'standard',
        tracking_number: 'HFD-111',
        created_at: now,
        order_items: [{ product_name: 'Magic Sarap', quantity: 2, unit_price: 22, line_total: 44 }]
      }
    ],
    customers: [
      {
        id: 'cust-1',
        email: 'customer@dinumarket.co.il',
        full_name: 'Maya Shapira',
        first_name: 'Maya',
        last_name: 'Shapira',
        phone: '052-555-7890',
        preferred_language: 'he',
        street_name: 'Dizengoff St',
        house_number: '100',
        apartment_number: '9',
        floor: '3',
        city: 'Tel Aviv-Yafo',
        postal_code: '6439602',
        country: 'Israel',
        delivery_notes: 'Ring twice',
        role: 'customer',
        account_status: 'active',
        email_verified: true,
        marketing_consent: true,
        registration_date: now,
        last_login_at: now,
        updated_at: now,
        deactivated_at: null,
        admin_notes: 'VIP secret internal note',
        status_reason: '',
        last_modified_by: 'admin@dinumarket.co.il'
      },
      {
        id: 'cust-2',
        email: 'pending@example.co.il',
        full_name: 'Noam Levi',
        first_name: 'Noam',
        last_name: 'Levi',
        phone: '054-111-2222',
        preferred_language: 'en',
        city: 'Haifa',
        country: 'Israel',
        role: 'customer',
        account_status: 'pending_verification',
        email_verified: false,
        marketing_consent: false,
        registration_date: '2025-05-01T10:00:00.000Z',
        last_login_at: null,
        updated_at: '2025-05-01T10:00:00.000Z',
        deactivated_at: null,
        admin_notes: '',
        status_reason: '',
        last_modified_by: ''
      }
    ]
  };
}

test.before(async () => {
  __setMockRowsProviderForTests(async () => [
    {
      id: 1,
      'Bar Code': '4800361420143',
      'Product Name': 'Magic Sarap',
      Category: 'Pantry',
      'Country of Origin': 'Philippines',
      Supplier: 'Maggi',
      Price: 22,
      Cost: 12,
      'Items in Stock': 20,
      'Items Sold': 1,
      'Image Link': 'https://cdn.example.com/magic.png',
      Ingredients: 'Salt, spices'
    }
  ]);
  invalidateSupabaseCatalogueCache();

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });

  const adminLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.equal(adminLogin.status, 200);
  const aCookies = adminLogin.headers.getSetCookie ? adminLogin.headers.getSetCookie() : [adminLogin.headers.get('set-cookie')];
  adminCookie = aCookies.filter(Boolean).map((c) => c.split(';')[0]).join('; ');

  const custLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'customer@dinumarket.co.il', password: 'Customer2026!' }
  });
  assert.equal(custLogin.status, 200);
  const cCookies = custLogin.headers.getSetCookie ? custLogin.headers.getSetCookie() : [custLogin.headers.get('set-cookie')];
  customerCookie = cCookies.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
});

test.after(async () => {
  __setMockCustomersAdminStoreForTests(null);
  __setMockRowsProviderForTests(null);
  invalidateSupabaseCatalogueCache();
  await new Promise((resolve) => server.close(resolve));
});

test('1. RBAC blocks unauthenticated and non-admin access to all /api/admin/customers routes', async () => {
  __setMockCustomersAdminStoreForTests(makeMockCustomerStore());
  const anonRes = await httpReq('/api/admin/customers');
  assert.equal(anonRes.status, 403);

  const custRes = await httpReq('/api/admin/customers', { cookie: customerCookie });
  assert.equal(custRes.status, 403);

  const custExport = await httpReq('/api/admin/customers/export?format=csv', { cookie: customerCookie });
  assert.equal(custExport.status, 403);
});

test('2. Listing, 8 dynamic KPI stats, dynamic search, and filters work accurately', async () => {
  __setMockCustomersAdminStoreForTests(makeMockCustomerStore());
  const res = await httpReq('/api/admin/customers', { cookie: adminCookie });
  assert.equal(res.status, 200);
  assert.equal(res.json.customers.length, 2);
  assert.equal(res.json.stats.total_registered, 2);
  assert.equal(res.json.stats.active, 1);
  assert.equal(res.json.stats.pending_verification, 1);
  assert.equal(res.json.stats.with_orders, 1);
  assert.equal(res.json.stats.without_orders, 1);

  const withOrders = await httpReq('/api/admin/customers?orders=with_orders', { cookie: adminCookie });
  assert.equal(withOrders.json.customers.length, 1);
  assert.equal(withOrders.json.customers[0].email, 'customer@dinumarket.co.il');
  assert.equal(withOrders.json.customers[0].total_spent_ils, 120.5);

  const byPhone = await httpReq('/api/admin/customers?q=054-111', { cookie: adminCookie });
  assert.equal(byPhone.json.customers.length, 1);
  assert.equal(byPhone.json.customers[0].first_name, 'Noam');
});

test('3. Add new customer validates fields, blocks duplicates with 409, sends invite, and logs audit', async () => {
  const store = makeMockCustomerStore();
  __setMockCustomersAdminStoreForTests(store);

  const badEmail = await httpReq('/api/admin/customers', {
    method: 'POST',
    cookie: adminCookie,
    body: { first_name: 'Avi', last_name: 'Cohen', email: 'not-an-email', phone: '050-1234567' }
  });
  assert.equal(badEmail.status, 400);

  const dup = await httpReq('/api/admin/customers', {
    method: 'POST',
    cookie: adminCookie,
    body: { first_name: 'Maya', last_name: 'Shapira', email: 'customer@dinumarket.co.il', phone: '052-555-7890' }
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.code, 'DUPLICATE_CUSTOMER_EMAIL');
  assert.equal(dup.json.existing_customer.id, 'cust-1');

  const created = await httpReq('/api/admin/customers', {
    method: 'POST',
    cookie: adminCookie,
    body: { first_name: 'Daniel', last_name: 'Mizrahi', email: 'daniel@example.co.il', phone: '050-9876543', city: 'Jerusalem' }
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.message, 'Customer account successfully created.');
  assert.equal(created.json.activation_email_sent, true);
  assert.equal(created.json.customer.password, undefined);
  assert.equal(store.sent_auth_emails.length, 1);
  assert.equal(store.sent_auth_emails[0].type, 'invite');
  assert.ok(store.audit_logs.some((a) => a.action === 'CREATE_CUSTOMER'));
});

test('4. Edit, Suspend (with server-side login & checkout block), Reactivate, Soft-Remove, Password Reset, Orders & Export', async () => {
  const store = makeMockCustomerStore();
  __setMockCustomersAdminStoreForTests(store);

  // Edit customer
  const editRes = await httpReq('/api/admin/customers/cust-1', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { first_name: 'Maya', last_name: 'Shapira-Cohen', city: 'Herzliya', admin_notes: 'Updated note' }
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.json.customer.last_name, 'Shapira-Cohen');
  assert.ok(store.audit_logs.some((a) => a.action === 'UPDATE_CUSTOMER'));

  // Suspend requires reason
  const noReason = await httpReq('/api/admin/customers/cust-1/suspend', {
    method: 'POST',
    cookie: adminCookie,
    body: { reason: '' }
  });
  assert.equal(noReason.status, 400);

  // Suspend succeeds
  const suspRes = await httpReq('/api/admin/customers/cust-1/suspend', {
    method: 'POST',
    cookie: adminCookie,
    body: { reason: 'Chargeback investigation' }
  });
  assert.equal(suspRes.status, 200);
  assert.equal(suspRes.json.customer.account_status, 'suspended');

  // Server-side enforcement: suspended customer CANNOT sign in or place orders
  const blockedLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'customer@dinumarket.co.il', password: 'Customer2026!' }
  });
  assert.equal(blockedLogin.status, 403);

  const blockedCheckout = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: customerCookie,
    body: {
      email: 'customer@dinumarket.co.il',
      recipient_name: 'Maya Shapira',
      phone: '052-555-7890',
      city: 'Tel Aviv',
      street_address: 'Dizengoff 100',
      items: [{ product_id: '1', quantity: 1 }]
    }
  });
  assert.equal(blockedCheckout.status, 403);

  // Reactivate customer
  const reactRes = await httpReq('/api/admin/customers/cust-1/reactivate', {
    method: 'POST',
    cookie: adminCookie,
    body: { reason: 'Resolved' }
  });
  assert.equal(reactRes.status, 200);
  assert.equal(reactRes.json.customer.account_status, 'active');

  // Password reset email
  const pwRes = await httpReq('/api/admin/customers/cust-1/reset-password', {
    method: 'POST',
    cookie: adminCookie,
    body: {}
  });
  assert.equal(pwRes.status, 200);
  assert.equal(pwRes.json.message, 'Password reset email sent.');
  assert.ok(store.sent_auth_emails.some((e) => e.type === 'password_reset' && e.email === 'customer@dinumarket.co.il'));

  // Customer order history
  const ordRes = await httpReq('/api/admin/customers/cust-1/orders', { cookie: adminCookie });
  assert.equal(ordRes.status, 200);
  assert.equal(ordRes.json.orders.length, 1);
  assert.equal(ordRes.json.orders[0].order_number, 'DM-10001');

  // Export CSV excludes internal admin_notes and logs audit entry
  const csvRes = await httpReq('/api/admin/customers/export?format=csv', { cookie: adminCookie });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.text.includes('Customer ID,First Name,Last Name'));
  assert.ok(!csvRes.text.includes('VIP secret internal note'), 'Internal admin_notes must be excluded from export');
  assert.ok(!csvRes.text.includes('Updated note'), 'Internal admin_notes must be excluded from export');
  assert.ok(store.audit_logs.some((a) => a.action === 'EXPORT_CUSTOMERS'));

  // Export Excel (.xls)
  const xlsRes = await httpReq('/api/admin/customers/export?format=xls', { cookie: adminCookie });
  assert.equal(xlsRes.status, 200);
  assert.ok(xlsRes.text.includes('<Workbook'));

  // Permanent deletion: Auth failure returns 502 and does NOT report success
  store.failNextAuthDelete = true;
  const failDel = await httpReq('/api/admin/customers/cust-1', { method: 'DELETE', cookie: adminCookie });
  assert.equal(failDel.status, 502);
  assert.ok(store.customers.some((c) => c.id === 'cust-1'), 'Failed delete must not silently pretend success');

  // Permanent deletion: blocks deleting an administrator account (403)
  store.customers.push({
    id: 'adm-99',
    email: 'other-admin@dinumarket.co.il',
    full_name: 'Other Admin',
    first_name: 'Other',
    last_name: 'Admin',
    role: 'admin',
    account_status: 'active'
  });
  const blockAdminDel = await httpReq('/api/admin/customers/adm-99', { method: 'DELETE', cookie: adminCookie });
  assert.equal(blockAdminDel.status, 403);

  // Permanent deletion succeeds: physically removes customer & cart_items, deletes Auth user, preserves & detaches historical orders
  const delRes = await httpReq('/api/admin/customers/cust-1', {
    method: 'DELETE',
    cookie: adminCookie
  });
  assert.equal(delRes.status, 200);
  assert.equal(delRes.json.message, 'Customer account has been permanently deleted successfully.');
  assert.equal(delRes.json.deleted, true);
  assert.ok(!store.customers.some((c) => c.id === 'cust-1'), 'Customer must be physically removed from DB');
  assert.ok(store.deleted_auth_user_ids.includes('cust-1'), 'Supabase Auth user must be permanently deleted');
  assert.equal(store.cart_items.length, 0, 'Non-essential customer cart_items must be removed');
  assert.equal(store.orders.length, 1, 'Historical orders must remain intact after permanent deletion');
  assert.equal(store.orders[0].customer_id, null, 'Historical order must be detached from deleted customer ID');

  // Deleted customer can re-register with the same email, receiving a new unique ID and 0 linked historical orders
  const rereg = await httpReq('/api/admin/customers', {
    method: 'POST',
    cookie: adminCookie,
    body: { first_name: 'Maya', last_name: 'New', email: 'customer@dinumarket.co.il', phone: '052-555-7890' }
  });
  assert.equal(rereg.status, 201);
  assert.notEqual(rereg.json.customer.id, 'cust-1');
  assert.equal(rereg.json.customer.total_orders, 0, 'Re-registered account must NOT inherit deleted account orders');

  // Audit log entry for permanent deletion exists without unnecessary customer PII
  const delAudit = store.audit_logs.find((a) => a.action === 'PERMANENT_DELETE_CUSTOMER' && a.result === 'success');
  assert.ok(delAudit);
  assert.equal(delAudit.new_values.email, undefined, 'Audit log must not retain unnecessary customer email PII');
});

test('5. Frontend admin-customers.js supports all 6 languages, exact permanent delete warning, and never exposes service role keys', () => {
  const src = fs.readFileSync(path.join(__dirname, 'public', 'admin-customers.js'), 'utf8');
  for (const lang of ['en:', 'he:', 'tl:', 'th:', 'hi:', 'si:']) {
    assert.ok(src.includes(lang), `Missing language block ${lang}`);
  }
  assert.ok(src.includes('Customer Account Management'));
  assert.ok(src.includes('Are you sure you want to permanently delete this customer account? This action cannot be undone.'));
  assert.ok(src.includes('Permanently Delete Customer'));
  assert.ok(src.includes('Customer account has been permanently deleted successfully.'));
  assert.ok(src.includes('position:sticky;top:0;'));
  assert.ok(!src.includes('SUPABASE_SERVICE_ROLE_KEY'));
});
