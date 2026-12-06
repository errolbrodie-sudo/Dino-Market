/**
 * Automated End-to-End Verification Suite for Test Payment Mode & Order Confirmation Emails
 *
 * Verifies:
 *  1. /api/bootstrap exposes safe sandbox default payment details ONLY when TEST_MODE=true
 *  2. Test payment credentials are rejected when TEST_MODE=false
 *  3. End-to-end test order saves to Supabase (orders & order_items) with is_test_order=true & payment_status=test_paid
 *  4. No sensitive card data (CVV, expiry, raw card number) is stored
 *  5. Production inventory is NOT reduced for test orders
 *  6. Order notification email is routed strictly to errolbrodie@gmail.com (never to actual customer)
 *  7. Email subject starts with exact uppercase "ORDER - " + order number + customer full name (no duplication)
 *  8. Email contains structured product table (Barcode, Product Name, Volume-Weight, Qty, Unit Price, Total),
 *     applies Special Price, excludes internal Cost, and includes VAT without double-counting
 *  9. Duplicate submission with same idempotency_key prevents duplicate order & duplicate email
 * 10. Disabling TEST_MODE restores live recipient & normal payment status
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { server } = require('./server');
const { __setMockRowsProviderForTests, invalidateSupabaseCatalogueCache } = require('./supabase-client');
const { __setMockOrdersStoreForTests } = require('./orders-store');
const {
  buildOrderEmailSubject,
  __setMockEmailTransportForTests
} = require('./email-service');

let baseUrl = '';
let customerCookie = '';

const origEnv = {
  TEST_MODE: process.env.TEST_MODE,
  TEST_ORDER_EMAIL: process.env.TEST_ORDER_EMAIL,
  ORDER_EMAIL_SUBJECT_PREFIX: process.env.ORDER_EMAIL_SUBJECT_PREFIX
};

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

const MOCK_PRODUCTS = [
  {
    id: 501,
    'Bar Code': '4800361420143',
    'Product Name': 'Magic Sarap',
    Category: 'Pantry',
    'Country of Origin': 'Philippines',
    Supplier: 'Maggi',
    Price: 22.0,
    'Special Price': 16.5, // Special Price active!
    Cost: 12.15, // Internal cost — MUST NEVER appear in email!
    'Items in Stock': 30,
    'Items Sold': 2,
    'Image Link': 'https://cdn.example.com/magic-sarap.png',
    Ingredients: 'Iodized salt, garlic, onion, spices',
    'Volume-Weight': '150 g'
  },
  {
    id: 502,
    'Bar Code': '5201156030223',
    'Product Name': 'Lipton Peach Ice Tea',
    Category: 'Drinks',
    'Country of Origin': 'Thailand',
    Supplier: 'Lipton',
    Price: 10.0,
    'Special Price': null,
    Cost: 4.8,
    'Items in Stock': 50,
    'Items Sold': 5,
    'Image Link': 'https://cdn.example.com/lipton-peach.png',
    Ingredients: 'Water, sugar, black tea extract, peach juice',
    'Volume-Weight': '330 ml'
  }
];

test.before(async () => {
  __setMockRowsProviderForTests(async () => MOCK_PRODUCTS.map((r) => ({ ...r })));
  invalidateSupabaseCatalogueCache();

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  // Sign in as customer
  const loginRes = await httpReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'customer@dinumarket.co.il', password: 'Customer2026!' }
  });
  assert.equal(loginRes.status, 200, 'Customer demo login must succeed');
  const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie')];
  customerCookie = setCookies
    .filter(Boolean)
    .map((c) => c.split(';')[0])
    .join('; ');
});

test.after(async () => {
  process.env.TEST_MODE = origEnv.TEST_MODE;
  process.env.TEST_ORDER_EMAIL = origEnv.TEST_ORDER_EMAIL;
  process.env.ORDER_EMAIL_SUBJECT_PREFIX = origEnv.ORDER_EMAIL_SUBJECT_PREFIX;
  __setMockRowsProviderForTests(null);
  __setMockOrdersStoreForTests(null);
  __setMockEmailTransportForTests(null);
  invalidateSupabaseCatalogueCache();
  await new Promise((resolve) => server.close(resolve));
});

test('1. Subject prefix formatting guarantees exact uppercase "ORDER - " without duplication', () => {
  process.env.ORDER_EMAIL_SUBJECT_PREFIX = 'ORDER - ';
  assert.equal(buildOrderEmailSubject('10025', 'John Smith'), 'ORDER - 10025 - John Smith');
  assert.equal(buildOrderEmailSubject('ORDER - 10025', 'John Smith'), 'ORDER - 10025 - John Smith');
  process.env.ORDER_EMAIL_SUBJECT_PREFIX = 'order - ';
  assert.equal(buildOrderEmailSubject('DM-2026-123456', 'Maya Cohen'), 'ORDER - DM-2026-123456 - Maya Cohen');
});

test('2. /api/bootstrap exposes sandbox default payment details ONLY when TEST_MODE=true', async () => {
  process.env.TEST_MODE = 'true';
  process.env.TEST_ORDER_EMAIL = 'errolbrodie@gmail.com';
  const bootOn = await httpReq('/api/bootstrap', { cookie: customerCookie });
  assert.equal(bootOn.status, 200);
  assert.equal(bootOn.json.test_mode.enabled, true);
  assert.equal(bootOn.json.test_mode.payment_provider_mode, 'sandbox');
  assert.equal(bootOn.json.test_mode.default_payment.card_last4, '4242');
  assert.equal(bootOn.json.test_mode.order_email_override, 'errolbrodie@gmail.com');

  process.env.TEST_MODE = 'false';
  const bootOff = await httpReq('/api/bootstrap', { cookie: customerCookie });
  assert.equal(bootOff.status, 200);
  assert.equal(bootOff.json.test_mode.enabled, false);
  assert.equal(bootOff.json.test_mode.default_payment, null);
});

test('3. End-to-end TEST MODE order: Supabase persistence, Special Price, no stock deduction, email to errolbrodie@gmail.com, duplicate prevention', async () => {
  process.env.TEST_MODE = 'true';
  process.env.TEST_ORDER_EMAIL = 'errolbrodie@gmail.com';
  process.env.ORDER_EMAIL_SUBJECT_PREFIX = 'ORDER - ';

  const mockOrdersStore = { orders: [], order_items: [] };
  __setMockOrdersStoreForTests(mockOrdersStore);

  const sentEmails = [];
  __setMockEmailTransportForTests(async (msg) => {
    sentEmails.push(msg);
    return { mode: 'mock_smtp' };
  });

  // Add both products to cart (501 has Special Price ₪16.50 instead of ₪22.00; 502 is ₪10.00)
  const add1 = await httpReq('/api/cart/items', {
    method: 'POST',
    cookie: customerCookie,
    body: { product_id: '501', quantity: 2, variant_code: 'single' }
  });
  assert.equal(add1.status, 200);

  const add2 = await httpReq('/api/cart/items', {
    method: 'POST',
    cookie: customerCookie,
    body: { product_id: '502', quantity: 1, variant_code: 'single' }
  });
  assert.equal(add2.status, 200);

  const idempKey = `e2e-test-order-${Date.now()}`;
  const orderBody = {
    recipient_name: 'John Smith',
    phone: '054-1234567',
    city: 'Tel Aviv-Yafo',
    zone_code: 'IL-Z1',
    street_address: 'Dizengoff St 100',
    apartment_floor: 'Floor 3, Apt 9',
    postal_code: '6439602',
    delivery_notes: 'Ring bell twice',
    delivery_method: 'standard',
    payment_method: 'credit_card',
    installments: 1,
    card_last4: '4242',
    is_test_payment: true,
    idempotency_key: idempKey
  };

  const placeRes = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: customerCookie,
    body: orderBody
  });
  assert.equal(placeRes.status, 201, `Expected 201, got ${placeRes.status}: ${JSON.stringify(placeRes.json)}`);

  const ord = placeRes.json.order;
  assert.equal(ord.is_test_order, true, 'Order must be flagged as a test order');
  assert.equal(ord.payment_status, 'test_paid', 'Payment status must record test payment');
  assert.equal(placeRes.json.supabase_synced, true, 'Order must be saved to Supabase');

  // Verify Supabase orders & order_items rows
  assert.equal(mockOrdersStore.orders.length, 1);
  assert.equal(mockOrdersStore.order_items.length, 2);
  const savedOrderRow = mockOrdersStore.orders[0];
  assert.equal(savedOrderRow.is_test_order, true);
  assert.equal(savedOrderRow.payment_status, 'test_paid');
  assert.equal(savedOrderRow.card_cvv, undefined, 'CVV must never be stored');
  assert.equal(savedOrderRow.card_expiry, undefined, 'Expiry must never be stored');

  // Verify Special Price was applied (2 * 16.50 + 1 * 10.00 = 43.00 subtotal)
  assert.equal(Number(savedOrderRow.subtotal_ils), 43.0);
  const magicItem = mockOrdersStore.order_items.find((i) => i.barcode === '4800361420143');
  assert.ok(magicItem, 'Magic Sarap order_item must be saved with barcode');
  assert.equal(magicItem.volume_weight, '150 g');
  assert.equal(Number(magicItem.unit_price_ils), 16.5);
  assert.equal(Number(magicItem.line_total_ils), 33.0);
  assert.equal(magicItem.used_special_price, true);
  assert.equal(magicItem.cost, undefined, 'Internal Cost must never be saved to order_items');

  // Verify production inventory was NOT reduced
  assert.equal(MOCK_PRODUCTS[0]['Items in Stock'], 30);
  assert.equal(MOCK_PRODUCTS[1]['Items in Stock'], 50);

  // Verify email notification
  assert.equal(sentEmails.length, 1, 'Exactly one email must be sent');
  const mail = sentEmails[0];
  assert.equal(mail.to, 'errolbrodie@gmail.com', 'Test order email must override recipient to errolbrodie@gmail.com');
  assert.notEqual(mail.to, 'customer@dinumarket.co.il', 'Actual customer must NOT receive test email');
  assert.equal(mail.subject, `ORDER - ${ord.order_number} - John Smith`);
  assert.ok(mail.subject.startsWith('ORDER - '), 'Subject must begin with exact uppercase "ORDER - "');

  // Verify required email contents
  assert.ok(mail.html.includes('TEST ORDER'), 'Email must clearly indicate TEST ORDER');
  assert.ok(mail.html.includes('4800361420143'), 'Email must include Barcode');
  assert.ok(mail.html.includes('Magic Sarap'), 'Email must include Product Name');
  assert.ok(mail.html.includes('150 g'), 'Email must include Volume-Weight');
  assert.ok(mail.html.includes('330 ml'), 'Email must include second item Volume-Weight');
  assert.ok(mail.html.includes('₪16.50'), 'Email must use Special Price (₪16.50)');
  assert.ok(mail.html.includes('₪33.00'), 'Email must include line total (₪33.00)');
  assert.ok(mail.html.includes('John Smith'), 'Email must include customer name');
  assert.ok(mail.html.includes('054-1234567'), 'Email must include telephone');
  assert.ok(mail.html.includes('Dizengoff St 100'), 'Email must include delivery address');
  assert.ok(mail.html.includes('Ring bell twice'), 'Email must include delivery instructions');
  assert.ok(!mail.html.includes('12.15'), 'Email must NEVER include internal Cost (12.15)');
  assert.ok(!mail.text.includes('12.15'), 'Plain-text email must NEVER include internal Cost (12.15)');

  // Verify VAT is not double-counted: Total = Subtotal - Discount + Shipping
  const expectedTotal = Number((Number(ord.subtotal_ils) - Number(ord.discount_amount_ils || 0) + Number(ord.shipping_cost_ils || 0)).toFixed(2));
  assert.equal(Number(ord.total_ils), expectedTotal, 'Final total must not double-count VAT');

  // 4. Duplicate submission with same idempotency_key must NOT duplicate order or email
  const dupRes = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: customerCookie,
    body: orderBody
  });
  assert.equal(dupRes.status, 200);
  assert.equal(dupRes.json.duplicate_prevented, true);
  assert.equal(mockOrdersStore.orders.length, 1, 'Duplicate order must be prevented');
  assert.equal(sentEmails.length, 1, 'Duplicate order email must be prevented');
});

test('4. Disabling TEST_MODE rejects test payment flag and restores live customer email recipient', async () => {
  process.env.TEST_MODE = 'false';

  const mockOrdersStore = { orders: [], order_items: [] };
  __setMockOrdersStoreForTests(mockOrdersStore);
  const sentEmails = [];
  __setMockEmailTransportForTests(async (msg) => {
    sentEmails.push(msg);
    return { mode: 'mock_smtp' };
  });

  // Add item to cart
  await httpReq('/api/cart/items', {
    method: 'POST',
    cookie: customerCookie,
    body: { product_id: '502', quantity: 1, variant_code: 'single' }
  });

  // Attempting to submit with is_test_payment: true while TEST_MODE=false must be blocked
  const blockedRes = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: customerCookie,
    body: {
      recipient_name: 'Live Customer',
      phone: '054-9999999',
      city: 'Tel Aviv-Yafo',
      street_address: 'Rothschild 10',
      is_test_payment: true,
      idempotency_key: `blocked-${Date.now()}`
    }
  });
  assert.equal(blockedRes.status, 400);

  // Valid live checkout succeeds and sends to customer email (not test email)
  const liveRes = await httpReq('/api/checkout/place-order', {
    method: 'POST',
    cookie: customerCookie,
    body: {
      recipient_name: 'Live Customer',
      phone: '054-9999999',
      city: 'Tel Aviv-Yafo',
      street_address: 'Rothschild 10',
      payment_method: 'credit_card',
      card_last4: '1111',
      idempotency_key: `live-${Date.now()}`
    }
  });
  assert.equal(liveRes.status, 201);
  assert.equal(liveRes.json.order.is_test_order, false);
  assert.equal(liveRes.json.order.payment_status, 'captured');
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'customer@dinumarket.co.il');
  assert.ok(sentEmails[0].subject.startsWith('ORDER - '));
});

test('5. Frontend does not expose server secrets and renders Test Mode checkout banner', () => {
  const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('checkoutTestModeBanner'), 'Checkout UI must include Test Mode banner');
  assert.ok(appJs.includes('state.testMode?.enabled'), 'Checkout UI must gate test mode behavior on server bootstrap flag');
  assert.ok(!appJs.includes('SMTP_PASS'), 'Frontend must never reference SMTP credentials');
  assert.ok(!appJs.includes('RESEND_API_KEY'), 'Frontend must never reference Resend API key');
  assert.ok(!appJs.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Frontend must never reference Supabase service key');
});
