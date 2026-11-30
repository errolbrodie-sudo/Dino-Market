/**
 * Automated Verification Suite for Special Price Column & Special Pricing Logic
 * Covers Section 12 Acceptance Criteria:
 *  - Exact 9 Admin table columns in exact order (Special Price immediately after Price (₪))
 *  - Centralized resolveEffectivePricing() rules (NULL, empty, 0, negative, invalid, < regular, == regular, > regular)
 *  - Customer-facing /api/products exposes Special Price override + compare_at_price_ils only for genuine discounts
 *  - Shopping basket & checkout use Special Price for unit price, quantity subtotals, VAT, delivery, and order total
 *  - Server-side price revalidation notifies customer (409 PRICE_CHANGED) when Special Price changes while in basket
 *  - Completed order prices remain immutable even after Special Price is later removed from Supabase
 *  - Admin PATCH updates "Special Price" without overwriting regular "Price" or "Cost"
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const {
  resolveEffectivePricing,
  __setMockRowsProviderForTests,
  __setMockAdminProductStoreForTests,
  invalidateSupabaseCatalogueCache
} = require('./supabase-client');

let baseUrl = '';
let adminCookie = '';
let shopperCookie = '';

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
  return { status: res.status, headers: res.headers, cookies: cookies.filter(Boolean), json };
}

function mergeCookies(existing, incomingList) {
  const map = new Map();
  for (const part of String(existing || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) map.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
  }
  for (const c of incomingList || []) {
    const eq = c.indexOf('=');
    if (eq > 0) map.set(c.slice(0, eq), c.slice(eq + 1));
  }
  return Array.from(map.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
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
  adminCookie = mergeCookies('', adminLogin.cookies);

  const shopperEmail = `sp.shopper.${Date.now()}@dinumarket.co.il`;
  const reg = await httpReq('/api/auth/register', {
    method: 'POST',
    body: {
      full_name: 'Special Price Tester',
      email: shopperEmail,
      phone: '054-555-0199',
      password: 'TestPassword2026!'
    }
  });
  assert.equal(reg.status, 201);
  shopperCookie = mergeCookies('', reg.cookies);
});

test.after(async () => {
  __setMockRowsProviderForTests(null);
  __setMockAdminProductStoreForTests(null);
  await new Promise((resolve) => server.close(resolve));
});

test('1. Centralized resolveEffectivePricing handles all Section 5 & 6 pricing rules', () => {
  // Valid lower Special Price -> overrides regular, shows strikethrough & savings
  const p1 = resolveEffectivePricing(25.0, 19.9);
  assert.equal(p1.effectivePrice, 19.9);
  assert.equal(p1.regularPrice, 25.0);
  assert.equal(p1.specialPrice, 19.9);
  assert.equal(p1.compareAtPrice, 25.0);
  assert.equal(p1.discountPercent, 20);

  const p2 = resolveEffectivePricing(50.0, 39.9);
  assert.equal(p2.effectivePrice, 39.9);
  assert.equal(p2.compareAtPrice, 50.0);

  // NULL, empty, zero, negative, invalid -> use regular Price, no strikethrough
  for (const invalidVal of [null, undefined, '', '   ', 0, '0.00', -5, '-12.50', 'abc']) {
    const r = resolveEffectivePricing(30.0, invalidVal);
    assert.equal(r.effectivePrice, 30.0, `Expected regular price for special="${invalidVal}"`);
    assert.equal(r.hasSpecialPrice, false);
    assert.equal(r.specialPrice, null);
    assert.equal(r.compareAtPrice, null);
    assert.equal(r.discountPercent, 0);
  }

  // Special Price equal to regular -> uses Special Price, NO misleading savings/strikethrough
  const eq = resolveEffectivePricing(25.0, 25.0);
  assert.equal(eq.effectivePrice, 25.0);
  assert.equal(eq.hasSpecialPrice, true);
  assert.equal(eq.compareAtPrice, null);
  assert.equal(eq.discountPercent, 0);

  // Special Price higher than regular -> uses Special Price, NO misleading savings/strikethrough
  const hi = resolveEffectivePricing(25.0, 29.5);
  assert.equal(hi.effectivePrice, 29.5);
  assert.equal(hi.hasSpecialPrice, true);
  assert.equal(hi.compareAtPrice, null);
  assert.equal(hi.discountPercent, 0);
});

test('2. Admin UI has exact 9 columns in order with Special Price immediately after Price (₪) and dash placeholder', () => {
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  const theadStart = appJs.indexOf('<th>${isHe ? \'ברקוד\' : \'Barcode\'}</th>');
  const theadEnd = appJs.indexOf('</thead>', theadStart);
  assert.ok(theadStart > 0 && theadEnd > theadStart);
  const theadHtml = appJs.slice(theadStart, theadEnd);

  const orderedLabels = [
    'Barcode',
    'Product Name',
    'Country of Origin',
    'Price (₪)',
    'Special Price (₪)',
    'Cost (₪)',
    'Items in Stock',
    'Actions'
  ];
  let lastIdx = -1;
  for (const lbl of orderedLabels) {
    const idx = theadHtml.indexOf(lbl);
    assert.ok(idx > lastIdx, `Column "${lbl}" must appear in exact order`);
    lastIdx = idx;
  }
  assert.ok(appJs.includes('placeholder="—"'), 'NULL/empty Special Price must show dash (—)');
});

test('3. End-to-end Basket, Checkout, Price-Change 409 Notification, Immutable Completed Order & Admin Update', async () => {
  const liveRows = [
    {
      id: 301,
      'Bar Code': '8850206010028',
      'Product Name': 'Healthy Boy Mushroom Soy Sauce 700 ml',
      Category: 'Sauce & Seasoning',
      'Country of Origin': 'Thailand',
      Supplier: 'Healthy Boy',
      Price: 25.0,
      'Special Price': 19.9,
      Cost: 11.5,
      'Items in Stock': 30,
      'Items Sold': 0,
      'Image Link': '',
      Ingredients: 'Soybeans, mushroom'
    }
  ];

  __setMockRowsProviderForTests(async () => liveRows);
  __setMockAdminProductStoreForTests({ rows: liveRows });

  // 1) Public catalogue serves Special Price as selling price & regular as compare_at_price
  const catRes = await httpReq('/api/products?limit=0&refresh=1');
  assert.equal(catRes.status, 200);
  const prod = catRes.json.products[0];
  assert.equal(prod.price_ils, 19.9);
  assert.equal(prod.regular_price_ils, 25.0);
  assert.equal(prod.special_price_ils, 19.9);
  assert.equal(prod.compare_at_price_ils, 25.0);

  // 2) Add quantity 3 to basket -> subtotal = 3 * 19.90 = 59.70
  const addRes = await httpReq('/api/cart/items', {
    method: 'POST',
    cookie: shopperCookie,
    body: { product_id: '301', variant_code: 'single', quantity: 3 }
  });
  assert.equal(addRes.status, 200);
  assert.equal(addRes.json.cart.subtotal_ils, 59.7);
  const originalTotal = addRes.json.cart.total_ils;

  // 3) Admin changes Special Price from 19.90 -> 17.50 while item is in shopper's basket!
  const adminPatch = await httpReq('/api/admin/products/301', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { special_price_ils: '17.50' }
  });
  assert.equal(adminPatch.status, 200);
  assert.equal(liveRows[0].Price, 25.0, 'Regular Price must NOT be overwritten');
  assert.equal(liveRows[0].Cost, 11.5, 'Cost must NOT be modified');
  assert.equal(liveRows[0]['Special Price'], '17.50');
  invalidateSupabaseCatalogueCache();

  // 4) Shopper attempts checkout with old expected_total_ils -> server returns 409 PRICE_CHANGED!
  const staleCheckout = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: shopperCookie,
    body: {
      zone_code: 'IL-Z1',
      delivery_method: 'standard',
      payment_method: 'bit',
      city: 'Tel Aviv',
      street_address: 'Rothschild 10',
      phone: '054-555-0199',
      expected_total_ils: originalTotal,
      idempotency_key: `sp-stale-${Date.now()}`
    }
  });
  assert.equal(staleCheckout.status, 409);
  assert.equal(staleCheckout.json.code, 'PRICE_CHANGED');
  assert.equal(staleCheckout.json.cart.subtotal_ils, 52.5); // 3 * 17.50
  assert.equal(staleCheckout.json.price_changes[0].previous_price_ils, 19.9);
  assert.equal(staleCheckout.json.price_changes[0].current_price_ils, 17.5);

  // 5) Shopper reviews updated total (52.50 + shipping) and submits checkout -> 201 Created!
  const updatedTotal = staleCheckout.json.cart.total_ils;
  const okCheckout = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: shopperCookie,
    body: {
      zone_code: 'IL-Z1',
      delivery_method: 'standard',
      payment_method: 'bit',
      city: 'Tel Aviv',
      street_address: 'Rothschild 10',
      phone: '054-555-0199',
      expected_total_ils: updatedTotal,
      idempotency_key: `sp-ok-${Date.now()}`
    }
  });
  assert.equal(okCheckout.status, 201);
  assert.equal(okCheckout.json.order.subtotal_ils, 52.5);
  assert.equal(okCheckout.json.order.total_ils, updatedTotal);
  const completedOrderNumber = okCheckout.json.order.order_number;

  // 6) Remove Special Price from Supabase -> product reverts to regular Price (25.00), completed order remains 52.50!
  const clearSpecial = await httpReq('/api/admin/products/301', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { special_price_ils: null }
  });
  assert.equal(clearSpecial.status, 200);
  assert.equal(liveRows[0]['Special Price'], null);
  invalidateSupabaseCatalogueCache();

  const revertedCat = await httpReq('/api/products?limit=0&refresh=1');
  assert.equal(revertedCat.json.products[0].price_ils, 25.0);
  assert.equal(revertedCat.json.products[0].compare_at_price_ils, null);

  // Verify completed order price was NOT retrospectively altered
  const acct = await httpReq('/api/account', { cookie: shopperCookie });
  const savedOrder = acct.json.orders.find((o) => o.order_number === completedOrderNumber);
  assert.ok(savedOrder);
  assert.equal(savedOrder.subtotal_ils, 52.5, 'Completed order price must remain unchanged');
});
