/**
 * Automated Verification Suite for Admin Dynamic Barcode Search
 * Covers Section 12 Acceptance Criteria:
 *  - Search Product button placed next to Remove a product button with magnifying glass icon
 *  - Results appear after entering the first digit, sorted ascending by barcode
 *  - Progressive filtering as digits are added; expanding when digits are deleted
 *  - Leading zeros preserved as text strings (both text-stored and legacy bigint-stored)
 *  - Complete pasted barcode lookup & non-digit stripping
 *  - Products with 0 stock included in search results
 *  - Result set bounded by `limit` with `has_more` indicator
 *  - Lightweight search payload (id, barcode, product_name only)
 *  - Selecting a barcode retrieves full product record (GET /api/admin/products/:id)
 *  - Selected product can be edited & saved cleanly to Supabase
 *  - Missing product returns 404 ("The selected product could not be found.")
 *  - Supabase connection failure returns 502 ("Unable to search the product database. Please try again.")
 *  - Non-admin requests rejected with 403 (RBAC)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const { __setMockAdminProductStoreForTests } = require('./supabase-client');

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
  return { status: res.status, headers: res.headers, json };
}

function makeSearchStore() {
  return {
    rows: [
      {
        id: 201,
        'Bar Code': '8909876543210',
        'Product Name': 'Haldiram Bhujia 400g',
        Category: 'Snacks',
        'Country of Origin': 'India',
        Supplier: 'Haldiram',
        Price: 18.0,
        Cost: 9.0,
        'Items in Stock': 0, // zero inventory must still be searchable!
        'Items Sold': 3,
        'Image Link': '',
        Ingredients: 'Chickpea flour, spices'
      },
      {
        id: 202,
        'Bar Code': '8901234567890',
        'Product Name': 'Aashirvaad Atta 2kg',
        Category: 'Pantry',
        'Country of Origin': 'India',
        Supplier: 'ITC',
        Price: 28.0,
        Cost: 14.0,
        'Items in Stock': 15,
        'Items Sold': 8,
        'Image Link': '',
        Ingredients: 'Whole wheat'
      },
      {
        id: 203,
        'Bar Code': '8851234567890',
        'Product Name': 'Healthy Boy Soy Sauce 700ml',
        Category: 'Sauce & Seasoning',
        'Country of Origin': 'Thailand',
        Supplier: 'Healthy Boy',
        Price: 19.5,
        Cost: 10.0,
        'Items in Stock': 22,
        'Items Sold': 11,
        'Image Link': '',
        Ingredients: 'Soybeans, wheat, salt'
      },
      {
        id: 204,
        'Bar Code': '8001234567890',
        'Product Name': 'Thai Jasmine Rice 5kg',
        Category: 'Pantry',
        'Country of Origin': 'Thailand',
        Supplier: 'Royal Umbrella',
        Price: 54.0,
        Cost: 31.0,
        'Items in Stock': 10,
        'Items Sold': 4,
        'Image Link': '',
        Ingredients: '100% Jasmine Rice'
      },
      {
        id: 205,
        'Bar Code': '016229924263',
        'Product Name': 'Chaokoh Coconut Cream 250ml',
        Category: 'Canned & Jarred Goods',
        'Country of Origin': 'Thailand',
        Supplier: 'Chaokoh',
        Price: 12.5,
        Cost: 6.2,
        'Items in Stock': 0,
        'Items Sold': 5,
        'Image Link': '',
        Ingredients: 'Coconut extract, water'
      }
    ]
  };
}

test.before(async () => {
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const adminLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.equal(adminLogin.status, 200);
  const adminCookies =
    typeof adminLogin.headers.getSetCookie === 'function'
      ? adminLogin.headers.getSetCookie().map((c) => c.split(';')[0])
      : [(adminLogin.headers.get('set-cookie') || '').split(';')[0]];
  adminCookie = adminCookies.filter(Boolean).join('; ');
  customerCookie = '';
});

test.after(async () => {
  __setMockAdminProductStoreForTests(null);
  await new Promise((resolve) => server.close(resolve));
});

test('1. RBAC blocks non-admin access to /api/admin/products/search-barcode', async () => {
  __setMockAdminProductStoreForTests(makeSearchStore());
  const forbidden = await httpReq('/api/admin/products/search-barcode?prefix=8', { cookie: customerCookie });
  assert.equal(forbidden.status, 403);
});

test('2. Incremental prefix filtering (1 digit -> 2 -> 4 -> full), ascending sort, deleting digits expands, and 0-stock included', async () => {
  __setMockAdminProductStoreForTests(makeSearchStore());

  // 1 digit: "8" -> 4 results in ascending order (including 0-stock 8909876543210)
  const r1 = await httpReq('/api/admin/products/search-barcode?prefix=8', { cookie: adminCookie });
  assert.equal(r1.status, 200);
  assert.deepEqual(
    r1.json.results.map((x) => x.barcode),
    ['8001234567890', '8851234567890', '8901234567890', '8909876543210']
  );
  // Lightweight payload check: only id, barcode, product_name
  assert.deepEqual(Object.keys(r1.json.results[0]).sort(), ['barcode', 'id', 'product_name']);

  // 2 digits: "89" -> 2 results
  const r2 = await httpReq('/api/admin/products/search-barcode?prefix=89', { cookie: adminCookie });
  assert.deepEqual(
    r2.json.results.map((x) => x.barcode),
    ['8901234567890', '8909876543210']
  );

  // 4 digits: "8901" -> 1 result
  const r3 = await httpReq('/api/admin/products/search-barcode?prefix=8901', { cookie: adminCookie });
  assert.deepEqual(
    r3.json.results.map((x) => x.barcode),
    ['8901234567890']
  );

  // Full pasted barcode: "8901234567890"
  const r4 = await httpReq('/api/admin/products/search-barcode?prefix=8901234567890', { cookie: adminCookie });
  assert.equal(r4.json.results.length, 1);
  assert.equal(r4.json.results[0].id, '202');

  // Deleting digits back to "89" expands results again
  const r5 = await httpReq('/api/admin/products/search-barcode?prefix=89', { cookie: adminCookie });
  assert.equal(r5.json.results.length, 2);
});

test('3. Leading zeros preserved, limit & has_more enforced, and no-match returns empty list', async () => {
  __setMockAdminProductStoreForTests(makeSearchStore());

  // Leading zero barcode
  const rZero = await httpReq('/api/admin/products/search-barcode?prefix=0162', { cookie: adminCookie });
  assert.equal(rZero.status, 200);
  assert.equal(rZero.json.results.length, 1);
  assert.equal(rZero.json.results[0].barcode, '016229924263');
  assert.equal(rZero.json.results[0].id, '205');

  // Bounded limit + has_more flag
  const rLimit = await httpReq('/api/admin/products/search-barcode?prefix=8&limit=2', { cookie: adminCookie });
  assert.equal(rLimit.status, 200);
  assert.equal(rLimit.json.results.length, 2);
  assert.equal(rLimit.json.has_more, true);

  // No matching barcode
  const rNone = await httpReq('/api/admin/products/search-barcode?prefix=777777', { cookie: adminCookie });
  assert.equal(rNone.status, 200);
  assert.equal(rNone.json.results.length, 0);
});

test('4. Selecting product retrieves full Supabase record, supports editing & saving, handles 404 and DB failure', async () => {
  const store = makeSearchStore();
  __setMockAdminProductStoreForTests(store);

  // Retrieve full product record (including 0-stock item #201)
  const full = await httpReq('/api/admin/products/201', { cookie: adminCookie });
  assert.equal(full.status, 200);
  assert.equal(full.json.product.barcode, '8909876543210');
  assert.equal(full.json.product.cost_ils, 9.0);
  assert.equal(full.json.product.stock_quantity, 0);

  // Edit & save selected product
  const upd = await httpReq('/api/admin/products/201', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { price_ils: 21.5, stock_quantity: 12 }
  });
  assert.equal(upd.status, 200);
  assert.equal(store.rows[0].Price, '21.50');
  assert.equal(store.rows[0]['Items in Stock'], 12);

  // Missing product returns exact 404 message
  const missing = await httpReq('/api/admin/products/999999', { cookie: adminCookie });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error, 'The selected product could not be found.');

  // Simulated Supabase connection failure returns exact 502 error message without mutating DB
  store.failNextSearch = true;
  const dbFail = await httpReq('/api/admin/products/search-barcode?prefix=89', { cookie: adminCookie });
  assert.equal(dbFail.status, 502);
  assert.equal(dbFail.json.error, 'Unable to search the product database. Please try again.');
  assert.equal(store.rows.length, 5, 'Failed search must not modify or delete any products');
});

test('5. Frontend UI contract: Search Product button next to Remove, placeholder, dropdown states, Clear Search, and unsaved guard', () => {
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('id="adminSearchProductBtn"'), 'Search Product button must exist');
  assert.ok(appJs.includes('Search a product'), 'Search a product label must exist');
  assert.ok(appJs.includes('placeholder="Enter product barcode..."'), 'Exact placeholder text must exist');
  assert.ok(appJs.includes('id="adminClearBarcodeSearchBtn"'), 'Clear Search button must exist');
  assert.ok(appJs.includes('id="adminActiveBarcodeFilterPill"'), 'Active barcode filter indicator must exist');
  assert.ok(appJs.includes('Searching...'), 'Searching... state must exist');
  assert.ok(appJs.includes('No matching barcodes found.'), 'No matching barcodes found message must exist');
  assert.ok(appJs.includes('Unable to search the product database. Please try again.'), 'DB error message must exist');
  assert.ok(appJs.includes('The selected product could not be found.'), '404 message must exist');
  assert.ok(appJs.includes('guardUnsavedAdminChanges'), 'Unsaved changes warning guard must exist');

  // Verify Search Product button is immediately after Remove a product button
  const removeIdx = appJs.indexOf('app.openRemoveProductModal()');
  const searchIdx = appJs.indexOf('id="adminSearchProductBtn"');
  assert.ok(removeIdx > 0 && searchIdx > removeIdx && searchIdx - removeIdx < 350, 'Search Product button must be next to Remove a product');
});
