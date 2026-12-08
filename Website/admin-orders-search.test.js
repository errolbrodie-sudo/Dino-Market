/**
 * Automated Tests: Admin Page Product & Order Management Enhancements
 *
 * Covers:
 *  1. Dynamic total orders count & Supabase Live indicator in GET /api/admin/overview
 *  2. GET /api/admin/orders/search RBAC enforcement (403 for unauthenticated/non-admin)
 *  3. Searching ALL orders in Supabase (beyond 10 visible rows — tested with 15 orders)
 *  4. Partial and complete Order # search + exact selection
 *  5. Case-insensitive Customer search (first name, last name, full name)
 *  6. Duplicate customer name disambiguation via registered email & unique customer_id filtering
 *  7. Empty-match handling ("No matching orders found.")
 *  8. Offline/non-Supabase fallback omits "— Supabase Live"
 *  9. Frontend 10-row vertical scroll, sticky headers, fixed buttons, RTL support, and 6-language i18n
 */

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const { __setMockOrdersStoreForTests } = require('./orders-store');
const { __setMockRowsProviderForTests, invalidateSupabaseCatalogueCache } = require('./supabase-client');

function makeRequest(baseUrl, method, urlPath, { cookie = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const req = require('node:http').request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode, headers: res.headers, body: json, raw });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function build15MockOrders() {
  const orders = [];
  const baseTs = Date.parse('2026-12-01T10:00:00Z');
  const customers = [
    { id: '11111111-1111-4111-8111-111111111111', name: 'David Cohen', email: 'david.cohen.telaviv@example.com' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'David Cohen', email: 'david.cohen.haifa@example.com' },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Maria Santos', email: 'maria.santos@example.com' },
    { id: '44444444-4444-4444-8444-444444444444', name: 'Priya Nair', email: 'priya.nair@example.com' },
    { id: '55555555-5555-4555-8555-555555555555', name: 'Somchai Prasert', email: 'somchai.p@example.com' }
  ];

  for (let i = 1; i <= 15; i++) {
    const cust = i === 15
      ? customers[4] // 15th (oldest) order is beyond the 10-row visible window
      : i <= 3
        ? customers[0] // 3 orders for David Cohen #1
        : i <= 5
          ? customers[1] // 2 orders for David Cohen #2
          : customers[(i % 2) + 2];

    orders.push({
      id: `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`,
      order_number: `DM-${20000 + i}`,
      customer_id: cust.id,
      customer_name: cust.name,
      customer_email: cust.email,
      customer_phone: `054-000-${String(1000 + i)}`,
      delivery_address: `Herzl St ${i}`,
      city: 'Tel Aviv',
      status: 'paid',
      payment_method: 'card',
      payment_status: 'paid',
      subtotal: 50 + i * 5,
      delivery_fee: 0,
      total_amount: 50 + i * 5,
      stock_deducted: true,
      order_items: [
        {
          id: `item-${i}`,
          product_id: 1,
          barcode: '4800016644801',
          product_name: `Test Product ${i}`,
          quantity: 1,
          unit_price: 50 + i * 5,
          line_total: 50 + i * 5
        }
      ],
      created_at: new Date(baseTs + i * 3600 * 1000).toISOString(),
      updated_at: new Date(baseTs + i * 3600 * 1000).toISOString()
    });
  }
  return orders;
}

async function runTests() {
  __setMockRowsProviderForTests(async () => [
    {
      id: 1,
      'Bar Code': '4800016644801',
      'Product Name': 'Test Product 1',
      Category: 'Snacks',
      'Country of Origin': 'Philippines',
      Supplier: 'Test Brand',
      Price: 15.0,
      'Special Price': null,
      Cost: 8.0,
      'Items in Stock': 20
    }
  ]);
  invalidateSupabaseCatalogueCache();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const adminLogin = await makeRequest(baseUrl, 'POST', '/api/auth/login', {
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.strictEqual(adminLogin.status, 200, 'Admin login must succeed');
  const aSetCookie = adminLogin.headers['set-cookie'] || [];
  const adminCookie = (Array.isArray(aSetCookie) ? aSetCookie : [aSetCookie])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .join('; ');

  const custLogin = await makeRequest(baseUrl, 'POST', '/api/auth/login', {
    body: { email: 'customer@dinumarket.co.il', password: 'Customer2026!' }
  });
  const cSetCookie = custLogin.headers['set-cookie'] || [];
  const customerCookie = (Array.isArray(cSetCookie) ? cSetCookie : [cSetCookie])
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .join('; ');

  let passed = 0;
  async function test(name, fn) {
    try {
      await fn();
      console.log(`  PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  FAIL: ${name}`);
      throw err;
    }
  }

  try {
    console.log('\nRunning Admin Orders & Catalogue Management Tests...');

    const mockOrders = build15MockOrders();
    __setMockOrdersStoreForTests({ orders: mockOrders, order_items: [], supabaseLive: true });

    await test('1. RBAC blocks unauthenticated and customer access to /api/admin/orders/search', async () => {
      const unauth = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=order_number&q=DM-20001');
      assert.strictEqual(unauth.status, 403);
      if (customerCookie) {
        const custRes = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=order_number&q=DM-20001', {
          cookie: customerCookie
        });
        assert.strictEqual(custRes.status, 403);
      }
    });

    await test('2. GET /api/admin/overview returns dynamic total_orders_count (15) and supabase_live=true', async () => {
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/overview', { cookie: adminCookie });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.orders.length, 15, 'Should return ALL 15 orders (never limited to 10)');
      assert.strictEqual(res.body.orders_meta.total_orders_count, 15);
      assert.strictEqual(res.body.orders_meta.supabase_live, true);
    });

    await test('3. Partial Order # search finds orders beyond the 10-row visible window', async () => {
      // DM-20001 is the oldest order (index 14 in newest-first order, outside the top 10 visible rows)
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=order_number&q=20001', {
        cookie: adminCookie
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.total_orders_count, 15, 'Total orders count must remain 15');
      assert.strictEqual(res.body.orders.length, 1);
      assert.strictEqual(res.body.orders[0].order_number, 'DM-20001');
      assert.strictEqual(res.body.suggestions.length, 1);
      assert.strictEqual(res.body.suggestions[0].order_number, 'DM-20001');
    });

    await test('4. Exact Order # selection returns that exact order', async () => {
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=order_number&order_number=DM-20015', {
        cookie: adminCookie
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.orders.length, 1);
      assert.strictEqual(res.body.orders[0].order_number, 'DM-20015');
      assert.strictEqual(res.body.orders[0].customer_name, 'Somchai Prasert');
    });

    await test('5. Case-insensitive Customer search matches first name, last name, and full name', async () => {
      const byFirst = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=customer&q=SOMCHAI', {
        cookie: adminCookie
      });
      assert.strictEqual(byFirst.status, 200);
      assert.strictEqual(byFirst.body.suggestions.length, 1);
      assert.strictEqual(byFirst.body.suggestions[0].customer_name, 'Somchai Prasert');

      const byLast = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=customer&q=prasert', {
        cookie: adminCookie
      });
      assert.strictEqual(byLast.status, 200);
      assert.strictEqual(byLast.body.suggestions.length, 1);
      assert.strictEqual(byLast.body.suggestions[0].customer_name, 'Somchai Prasert');

      const byFull = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=customer&q=maria%20santos', {
        cookie: adminCookie
      });
      assert.strictEqual(byFull.status, 200);
      assert.strictEqual(byFull.body.suggestions.length, 1);
      assert.strictEqual(byFull.body.suggestions[0].customer_email, 'maria.santos@example.com');
    });

    await test('6. Duplicate customer names are distinguished by email & unique customer_id', async () => {
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=customer&q=david%20cohen', {
        cookie: adminCookie
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.suggestions.length, 2, 'Two distinct David Cohens must be returned');
      assert(res.body.suggestions.every((s) => s.has_duplicate_name === true), 'has_duplicate_name must be true');
      const emails = res.body.suggestions.map((s) => s.customer_email).sort();
      assert.deepStrictEqual(emails, ['david.cohen.haifa@example.com', 'david.cohen.telaviv@example.com']);

      // Selecting David Cohen #1 by customer_id returns ONLY his 3 orders (not David Cohen #2's 2 orders)
      const cust1 = await makeRequest(
        baseUrl,
        'GET',
        '/api/admin/orders/search?search_by=customer&customer_id=11111111-1111-4111-8111-111111111111',
        { cookie: adminCookie }
      );
      assert.strictEqual(cust1.status, 200);
      assert.strictEqual(cust1.body.orders.length, 3);
      assert(cust1.body.orders.every((o) => o.customer_email === 'david.cohen.telaviv@example.com'));
    });

    await test('7. Non-matching search returns 0 orders and 0 suggestions cleanly', async () => {
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/orders/search?search_by=order_number&q=DM-999999', {
        cookie: adminCookie
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.orders.length, 0);
      assert.strictEqual(res.body.suggestions.length, 0);
      assert.strictEqual(res.body.total_orders_count, 15);
    });

    await test('8. Offline/non-Supabase mode sets supabase_live=false so UI omits "— Supabase Live"', async () => {
      __setMockOrdersStoreForTests({ orders: mockOrders.slice(0, 4), order_items: [], supabaseLive: false });
      const res = await makeRequest(baseUrl, 'GET', '/api/admin/overview', { cookie: adminCookie });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.orders_meta.supabase_live, false);
      assert.strictEqual(res.body.orders_meta.total_orders_count, 4);
    });

    await test('9. Frontend app.js & styles.css implement 10-row scroll, sticky headers, Search an order, and 6 languages', async () => {
      const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
      const stylesCss = fs.readFileSync(path.join(__dirname, 'public', 'styles.css'), 'utf8');

      // Catalogue & Orders 10-row scroll containers & sync helpers
      assert(appJs.includes('id="adminCatalogueTableWrap"'), 'Catalogue scroll wrapper must exist');
      assert(appJs.includes('syncAdminCatalogueScrollContainer()'), 'Catalogue 10-row scroll sync must exist');
      assert(appJs.includes('id="adminOrdersTableWrap"'), 'Orders scroll wrapper must exist');
      assert(appJs.includes('syncAdminOrdersScrollContainer()'), 'Orders 10-row scroll sync must exist');
      assert(appJs.includes("displayedOrders.length <= 10 ? 'no-vscroll' : ''"), 'Orders hides vertical scrollbar when <= 10 rows');

      // Orders Search UI elements & exact empty-match string
      assert(appJs.includes('id="adminSearchOrderBtn"'), 'Search an order button must exist');
      assert(appJs.includes('id="adminOrderSearchBy"'), 'Search By selector must exist');
      assert(appJs.includes('id="adminOrderSearchInput"'), 'Order search input must exist');
      assert(appJs.includes('id="adminOrderSearchDropdown"'), 'Order search auto-suggest dropdown must exist');
      assert(appJs.includes('id="adminClearOrderSearchBtn"'), 'Clear Search button must exist');
      assert(appJs.includes('id="adminCancelOrderSearchBtn"'), 'Cancel button must exist');
      assert(appJs.includes('id="adminOrdersResultsCounter"'), 'Separate matching results counter must exist');
      assert(appJs.includes("noMatchingOrders: 'No matching orders found.'"), 'Exact English empty-match text must be present');

      // Heading renders clean "Orders Management" (localized via tao('headingTitle')) without order count or Supabase Live suffix
      assert(appJs.includes('id="adminOrdersManagementHeading"'), 'Orders Management heading must exist');
      assert(appJs.includes("const ordersHeadingText = tao('headingTitle');"), 'Heading must render tao("headingTitle")');
      assert(!appJs.includes('Orders Management (38 Orders'), 'Must not hard-code 38 orders');

      // All 6 supported languages present in ADMIN_ORDERS_I18N
      const appJsNorm = appJs.replace(/\r\n/g, '\n');
      for (const lang of ['en:', 'he:', 'tl:', 'th:', 'hi:', 'si:']) {
        assert(appJsNorm.includes(`  ${lang} {\n    headingTitle:`), `ADMIN_ORDERS_I18N must include ${lang}`);
      }

      // Sticky headers & RTL-safe alignment in styles.css
      assert(stylesCss.includes('.admin-catalogue-table thead th'), 'Sticky table header rule must exist');
      assert(stylesCss.includes('position: sticky;'), 'Sticky positioning must be present');
      assert(stylesCss.includes('text-align: start;'), 'RTL-friendly start alignment must be present');
      assert(stylesCss.includes('.admin-catalogue-scroll-wrap.no-vscroll'), 'No-vscroll class for <=10 rows must exist');
    });

    console.log(`\nAll ${passed} Admin Orders & Catalogue Management tests PASSED!\n`);
  } finally {
    __setMockOrdersStoreForTests(null);
    __setMockRowsProviderForTests(null);
    invalidateSupabaseCatalogueCache();
    await new Promise((resolve) => server.close(resolve));
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
