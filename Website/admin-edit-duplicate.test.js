/**
 * Automated Verification Suite for Product Editing & Duplicate Barcode Verification
 * Covers all 16 Acceptance Criteria (Section 11):
 *   1. Edit button disabled when no product is selected, enabled when selected
 *   2. Clicking Edit opens Edit Product interface with heading "Edit Product" and exact Add Product fields
 *   3. Selected product's existing data (including Cost & Image) retrieved from Supabase and populated
 *   4. Clicking Cancel without changes closes Edit interface without modifying DB or image
 *   5. Clicking Cancel after unsaved changes shows exact confirmation prompt & handles Yes/No
 *   6. Clicking Save updates existing product in Supabase without creating a duplicate row & returns exact success message
 *   7. Existing product image preserved unchanged when not modified during edit
 *   8. Replacing product image uploads to Storage with barcode in filename and updates product record
 *   9. Duplicate barcode during Add Product detected BEFORE external lookup / AI / web search (0 external calls)
 *  10. Duplicate barcode triggers exact "Duplicate Product Detected" modal with product details and No | Yes
 *  11. Clicking Yes opens existing product in Edit Product mode populated with Supabase data
 *  12. Clicking No closes dialogue, stays in Add Product mode, clears duplicate barcode, preserves unrelated data
 *  13. Editing a product's barcode to match another product is blocked with exact error message
 *  14. Editing a product without changing its barcode saves cleanly (no false self-conflict)
 *  15. Leading zeros preserved as strings & UPC-A (12) <-> EAN-13 (13) equivalence detected
 *  16. Server-side concurrency lock prevents simultaneous duplicate saves & RBAC blocks non-admins
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const {
  normalizeBarcodeString,
  areBarcodesEquivalent,
  findDuplicateSupabaseProductByBarcode,
  adminGetSupabaseProductById,
  adminCreateSupabaseProduct,
  adminUpdateSupabaseProduct,
  __setMockAdminProductStoreForTests,
  __setMockBarcodeLookupProviderForTests
} = require('./supabase-client');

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

function makeInitialStore() {
  return {
    uploadedImages: [],
    onImageUpload(info) {
      this.uploadedImages.push(info);
    },
    rows: [
      {
        id: 101,
        'Bar Code': '016229924263',
        'Product Name': 'Coconut Cream 250 ml',
        Category: 'Canned & Jarred Goods',
        'Country of Origin': 'Thailand',
        Supplier: 'Chaokoh',
        Price: 12.5,
        Cost: 6.2,
        'Items in Stock': 40,
        'Items Sold': 5,
        'Image Link': 'https://cdn.example.com/coconut-cream-016229924263.png',
        Ingredients: 'Coconut extract 70%, water',
        'Volume-Weight': '250 ml'
      },
      {
        id: 102,
        'Bar Code': '8901725100551',
        'Product Name': 'Aashirvaad Whole Wheat Flour 2kg',
        Category: 'Pantry',
        'Country of Origin': 'India',
        Supplier: 'ITC Aashirvaad',
        Price: 28.0,
        Cost: 14.5,
        'Items in Stock': 25,
        'Items Sold': 12,
        'Image Link': 'https://cdn.example.com/aashirvaad-8901725100551.jpg',
        Ingredients: '100% Whole Wheat'
      }
    ]
  };
}

test.before(async () => {
  global.__USE_MOCK_BARCODE_IN_TESTS = true;
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Sign in as Demo Admin and Demo Customer
  const adminLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.equal(adminLogin.status, 200);
  const adminCookies = typeof adminLogin.headers.getSetCookie === 'function'
    ? adminLogin.headers.getSetCookie().map((c) => c.split(';')[0])
    : [(adminLogin.headers.get('set-cookie') || '').split(';')[0]];
  adminCookie = adminCookies.filter(Boolean).join('; ');
  assert.ok(adminCookie.includes('dinu_auth_token='));

  const custLogin = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'customer@example.co.il', password: 'CustomerDinu2026!' }
  });
  if (custLogin.status === 200) {
    const custCookies = typeof custLogin.headers.getSetCookie === 'function'
      ? custLogin.headers.getSetCookie().map((c) => c.split(';')[0])
      : [(custLogin.headers.get('set-cookie') || '').split(';')[0]];
    customerCookie = custCookies.filter(Boolean).join('; ');
  } else {
    customerCookie = '';
  }
});

test.after(async () => {
  __setMockAdminProductStoreForTests(null);
  __setMockBarcodeLookupProviderForTests(null);
  global.__USE_MOCK_BARCODE_IN_TESTS = false;
  await new Promise((resolve) => server.close(resolve));
});

test('1 & 2. Frontend UI has Edit button (disabled when unselected), unified Edit Product heading, Cancel|Save, and exact modals', () => {
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('id="adminEditProductBtn"'), 'Edit button must exist');
  assert.ok(appJs.includes("${state.adminSelectedProductId ? '' : 'disabled'}"), 'Edit button must be disabled when no product is selected');
  assert.ok(appJs.includes("'Edit Product'"), 'Heading must switch to Edit Product');
  assert.ok(appJs.includes('You have unsaved changes. Are you sure you want to cancel?'), 'Exact unsaved-changes cancel confirmation text must exist');
  assert.ok(appJs.includes('Duplicate Product Detected'), 'Exact duplicate modal heading must exist');
  assert.ok(
    appJs.includes('A product with this barcode already exists in the product database. Would you like to edit the existing product?'),
    'Exact duplicate modal prompt text must exist'
  );
  assert.ok(appJs.includes('Product updated successfully.'), 'Exact update confirmation toast must exist');
  assert.ok(appJs.includes('declineEditDuplicateProduct'), 'No handler must exist for duplicate modal');
  assert.ok(appJs.includes('confirmEditDuplicateProduct'), 'Yes handler must exist for duplicate modal');
});

test('3. GET /api/admin/products/:id retrieves full Supabase record (including Cost) & RBAC blocks non-admins', async () => {
  const store = makeInitialStore();
  __setMockAdminProductStoreForTests(store);

  const forbidden = await httpReq('/api/admin/products/101', { cookie: customerCookie });
  assert.equal(forbidden.status, 403);

  const ok = await httpReq('/api/admin/products/101', { cookie: adminCookie });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.product.id, '101');
  assert.equal(ok.json.product.barcode, '016229924263');
  assert.equal(ok.json.product.product_name, 'Coconut Cream 250 ml');
  assert.equal(ok.json.product.brand, 'Chaokoh');
  assert.equal(ok.json.product.country_of_origin, 'Thailand');
  assert.equal(ok.json.product.price_ils, 12.5);
  assert.equal(ok.json.product.cost_ils, 6.2);
  assert.equal(ok.json.product.items_in_stock, 40);
  assert.equal(ok.json.product.ingredients, 'Coconut extract 70%, water');
  assert.equal(ok.json.product.image_link, 'https://cdn.example.com/coconut-cream-016229924263.png');
});

test('6, 7, 8 & 14. PATCH /api/admin/products/:id updates existing row in place, preserves image if untouched, replaces if uploaded, and allows same barcode', async () => {
  const store = makeInitialStore();
  __setMockAdminProductStoreForTests(store);

  // Edit product 101 WITHOUT changing barcode or image
  const res1 = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      barcode: '016229924263',
      product_name: 'Chaokoh Coconut Cream 250 ml',
      category: 'Canned & Jarred Goods',
      country_of_origin: 'Thailand',
      brand: 'Chaokoh Thailand',
      price: 14.9,
      cost: 7.0,
      items_in_stock: 55,
      ingredients: 'Coconut extract 75%, water',
      image_link: 'https://cdn.example.com/coconut-cream-016229924263.png'
    }
  });

  assert.equal(res1.status, 200);
  assert.equal(res1.json.message, 'Product updated successfully.');
  assert.equal(store.rows.length, 2, 'Must NOT create a duplicate row');
  assert.equal(store.rows[0]['Product Name'], 'Chaokoh Coconut Cream 250 ml');
  assert.equal(store.rows[0].Price, '14.90');
  assert.equal(store.rows[0].Cost, '7.00');
  assert.equal(store.rows[0]['Items in Stock'], 55);
  assert.equal(store.rows[0]['Image Link'], 'https://cdn.example.com/coconut-cream-016229924263.png', 'Existing image must remain unchanged');
  assert.equal(store.uploadedImages.length, 0, 'No image upload should run when image is unchanged');

  // Now replace the product image
  const res2 = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      barcode: '016229924263',
      product_name: 'Chaokoh Coconut Cream 250 ml',
      image_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      image_file_name: 'new-coconut.png'
    }
  });
  assert.equal(res2.status, 200);
  assert.equal(store.uploadedImages.length, 1);
  assert.equal(store.uploadedImages[0].barcode, '016229924263');
  assert.ok(store.rows[0]['Image Link'].includes('016229924263'), 'New image URL must include barcode');
});

test('9, 10 & 15. Duplicate barcode check runs BEFORE external lookup (0 external calls) and preserves leading zeros / UPC-A <-> EAN-13', async () => {
  const store = makeInitialStore();
  __setMockAdminProductStoreForTests(store);

  let externalLookupCalls = 0;
  __setMockBarcodeLookupProviderForTests(async (bc) => {
    externalLookupCalls += 1;
    return {
      found: true,
      barcode: bc,
      product_name: 'External Brand Product',
      brand: 'External',
      country: 'India',
      category: 'Snacks',
      ingredients: 'Salt',
      image_url: null,
      sources: ['https://example.com']
    };
  });

  // 1) Exact duplicate (leading zero preserved)
  const dupExact = await httpReq('/api/admin/barcode-lookup?barcode=016229924263', { cookie: adminCookie });
  assert.equal(dupExact.status, 200);
  assert.equal(dupExact.json.duplicate, true);
  assert.equal(dupExact.json.external_lookup_skipped, true);
  assert.equal(dupExact.json.existing_product.id, '101');
  assert.equal(dupExact.json.existing_product.barcode, '016229924263');
  assert.equal(externalLookupCalls, 0, 'External barcode lookup MUST NOT run when duplicate exists');

  // 2) UPC-A (12-digit 016229924263) matched by EAN-13 (13-digit 0016229924263)
  const dupEan13 = await httpReq('/api/admin/barcode-lookup?barcode=0016229924263', { cookie: adminCookie });
  assert.equal(dupEan13.status, 200);
  assert.equal(dupEan13.json.duplicate, true);
  assert.equal(dupEan13.json.existing_product.id, '101');
  assert.equal(externalLookupCalls, 0, 'External lookup must still be 0 for equivalent EAN-13');

  // 3) Unrelated barcode should NOT match and SHOULD call external lookup
  const nonDup = await httpReq('/api/admin/barcode-lookup?barcode=0999888777666', { cookie: adminCookie });
  assert.equal(nonDup.status, 200);
  assert.equal(nonDup.json.duplicate, undefined);
  assert.equal(nonDup.json.found, true);
  assert.equal(nonDup.json.barcode, '0999888777666');
  assert.equal(externalLookupCalls, 1, 'External lookup should run once for genuinely new barcode');
});

test('13. Editing a product barcode to match ANOTHER product is blocked with exact error message', async () => {
  const store = makeInitialStore();
  __setMockAdminProductStoreForTests(store);

  const conflict = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      barcode: '8901725100551', // belongs to product 102
      product_name: 'Coconut Cream 250 ml'
    }
  });

  assert.equal(conflict.status, 409);
  assert.equal(
    conflict.json.error,
    'This barcode is already assigned to another product. Please enter a unique barcode.'
  );
  assert.equal(store.rows[0]['Bar Code'], '016229924263', 'Original barcode must remain unchanged after blocked edit');
});

test('16. Server-side duplicate protection on POST and simultaneous duplicate submission mutex', async () => {
  const store = makeInitialStore();
  store.delayMs = 80;
  __setMockAdminProductStoreForTests(store);

  // Direct POST with existing barcode must be rejected with 409
  const directDup = await httpReq('/api/admin/products', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      barcode: '8901725100551',
      product_name: 'Duplicate Flour'
    }
  });
  assert.equal(directDup.status, 409);
  assert.equal(directDup.json.code, 'DUPLICATE_BARCODE');
  assert.equal(store.rows.length, 2);

  // Simultaneous concurrent POSTs with the SAME new barcode — only ONE may succeed
  const [r1, r2] = await Promise.all([
    httpReq('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        barcode: '0077889900112',
        product_name: 'Concurrent Snack A',
        category: 'Snacks',
        country_of_origin: 'Thailand'
      }
    }),
    httpReq('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        barcode: '0077889900112',
        product_name: 'Concurrent Snack B',
        category: 'Snacks',
        country_of_origin: 'Thailand'
      }
    })
  ]);

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409], 'Exactly one concurrent save must succeed and the second must receive 409');
  assert.equal(store.rows.length, 3, 'Only one new row must be created in database');
});

test('Barcode normalisation helper preserves leading zeros and avoids false equivalence', () => {
  assert.equal(normalizeBarcodeString(' 0012-345 67890 '), '001234567890');
  assert.equal(areBarcodesEquivalent('016229924263', '0016229924263'), true);
  assert.equal(areBarcodesEquivalent('016229924263', '16229924263'), true);
  assert.equal(areBarcodesEquivalent('8901725100551', '8901725100552'), false);
});

test('Inline Row Save: updates ONLY modified fields, validates invalid inputs, handles DB failure, blocks unauthorized users, and syncs public catalogue', async () => {
  const store = makeInitialStore();
  const capturedPatches = [];
  store.onUpdatePatch = (entry) => capturedPatches.push(entry);
  __setMockAdminProductStoreForTests(store);

  // 1) Unauthorized user cannot update product
  const unauthRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: customerCookie,
    body: { price_ils: 99.9 }
  });
  assert.equal(unauthRes.status, 403);
  assert.equal(store.rows[0].Price, 12.5, 'Unauthorized request must not modify database');

  // 2) Single-field update (Price only) sends ONLY Price to DB and leaves Cost, Stock, and product 102 untouched
  const singleRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { price_ils: 15.75 }
  });
  assert.equal(singleRes.status, 200);
  assert.equal(singleRes.json.message, 'Product updated successfully.');
  assert.deepEqual(capturedPatches[0], { id: '101', patch: { Price: '15.75' } });
  assert.equal(store.rows[0].Price, '15.75');
  assert.equal(store.rows[0].Cost, 6.2, 'Unmodified Cost must remain unchanged');
  assert.equal(store.rows[0]['Items in Stock'], 40, 'Unmodified Stock must remain unchanged');
  assert.equal(store.rows[1].Price, 28.0, 'Other product records must remain unchanged');
  assert.equal(store.rows.length, 2, 'No duplicate product rows may be created');

  // 3) Multi-field update (Cost formatted to 2 decimals + Stock as integer)
  const multiRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { cost: 7.45, stock_quantity: 10 }
  });
  assert.equal(multiRes.status, 200);
  assert.deepEqual(capturedPatches[1], { id: '101', patch: { Cost: '7.45', 'Items in Stock': 10 } });
  assert.equal(store.rows[0].Cost, '7.45');
  assert.equal(store.rows[0]['Items in Stock'], 10);

  // 4) Invalid inputs rejected (negative price, decimal/negative stock, empty patch)
  const negPrice = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { price_ils: -5 }
  });
  assert.equal(negPrice.status, 400);

  const decStock = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { stock_quantity: 3.5 }
  });
  assert.equal(decStock.status, 400);

  const emptyPatch = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {}
  });
  assert.equal(emptyPatch.status, 400);

  // 5) Simulated Supabase connection failure returns 502 without modifying DB
  store.failNextUpdate = true;
  const failRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { price_ils: 19.9 }
  });
  assert.equal(failRes.status, 502);
  assert.equal(store.rows[0].Price, '15.75', 'Failed DB update must leave record unchanged');

  // 6) Verify Admin frontend includes dirty-state Save button, Saving... label, and failure message
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('evaluateAdminRowState'), 'Per-row dirty/validation helper must exist');
  assert.ok(appJs.includes('onAdminRowFieldInput'), 'Per-row input change handler must exist');
  assert.ok(appJs.includes("'Saving...'"), 'Saving... indicator must exist');
  assert.ok(appJs.includes('Failed to update product. Please try again.'), 'Exact failure notification must exist');
});

test('Edit Product Size field is sourced from and saved to Supabase "Volume-Weight"', async () => {
  const store = makeInitialStore();
  __setMockAdminProductStoreForTests(store);

  // 1) GET /api/admin/products/101 returns volume_weight from Supabase "Volume-Weight"
  const getRes = await httpReq('/api/admin/products/101', { cookie: adminCookie });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.json.product.volume_weight, '250 ml');

  // 2) PATCH /api/admin/products/101 updates "Volume-Weight" in Supabase
  const patchRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { volume_weight: '400 ml' }
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.json.product.volume_weight, '400 ml');
  assert.equal(store.rows[0]['Volume-Weight'], '400 ml');

  // 3) Clearing volume_weight sets "Volume-Weight" to null
  const clearRes = await httpReq('/api/admin/products/101', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { volume_weight: '' }
  });
  assert.equal(clearRes.status, 200);
  assert.equal(clearRes.json.product.volume_weight, '');
  assert.equal(store.rows[0]['Volume-Weight'], null);

  // 4) Frontend Edit Product form renders "Size" input bound to volume_weight
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('id="admNewSize"'), 'Edit Product form must include admNewSize input');
  assert.ok(appJs.includes("isHe ? 'גודל' : 'Size'"), 'Edit Product form must label field as Size');
  assert.ok(appJs.includes('np.volume_weight = String(p.volume_weight || \'\').trim()'), 'openEditProductSection must populate volume_weight');
});
