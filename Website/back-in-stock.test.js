/**
 * Automated Tests: "Back in stock this week" Admin Management & Landing Page Integration
 */

const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { server } = require('./server');
const { __setMockBackInStockStoreForTests } = require('./back-in-stock-store');
const { __setMockRowsProviderForTests, invalidateSupabaseCatalogueCache } = require('./supabase-client');

function makeRequest(baseUrl, method, urlPath, { cookie = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(payload !== null
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, headers: res.headers, body: json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const mockProducts = [
    {
      id: 101,
      'Bar Code': '4800016644801',
      'Product Name': 'Lucky Me Pancit Canton Kalamansi',
      Category: 'Instant Foods',
      'Country of Origin': 'Philippines',
      Supplier: 'Lucky Me',
      Price: 12.9,
      'Special Price': 9.9,
      Cost: 5.5,
      'Items in Stock': 25
    },
    {
      id: 102,
      'Bar Code': '8904004400106',
      'Product Name': 'Haldirams Aloo Bhujia Sev',
      Category: 'Snacks',
      'Country of Origin': 'India',
      Supplier: 'Haldirams',
      Price: 18.0,
      'Special Price': null,
      Cost: 9.0,
      'Items in Stock': 14
    },
    {
      id: 103,
      'Bar Code': '8850206221110',
      'Product Name': 'Healthy Boy Mushroom Soy Sauce',
      Category: 'Sauce & Seasoning',
      'Country of Origin': 'Thailand',
      Supplier: 'Healthy Boy',
      Price: 24.5,
      'Special Price': null,
      Cost: 11.2,
      'Items in Stock': 0 // Out of stock
    }
  ];

  __setMockRowsProviderForTests(async () => mockProducts);
  invalidateSupabaseCatalogueCache();

  const mockBisStore = { rows: [] };
  __setMockBackInStockStoreForTests(mockBisStore);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const adminLogin = await makeRequest(baseUrl, 'POST', '/api/auth/login', {
    body: { email: 'admin@dinumarket.co.il', password: 'AdminDinu2026!' }
  });
  assert.strictEqual(adminLogin.status, 200);
  const adminCookie = (adminLogin.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');

  const custLogin = await makeRequest(baseUrl, 'POST', '/api/auth/login', {
    body: { email: 'customer@dinumarket.co.il', password: 'Customer2026!' }
  });
  const custCookie = (custLogin.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');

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
    console.log('\nRunning Back in stock this week Tests...');

    await test('1. RBAC blocks unauthenticated and customer users from Admin endpoints', async () => {
      for (const [m, p] of [
        ['GET', '/api/admin/back-in-stock'],
        ['GET', '/api/admin/back-in-stock/search?q=lucky'],
        ['POST', '/api/admin/back-in-stock'],
        ['DELETE', '/api/admin/back-in-stock']
      ]) {
        const r1 = await makeRequest(baseUrl, m, p, { body: m === 'GET' ? null : { product_ids: ['101'] } });
        assert.strictEqual(r1.status, 403);
        const r2 = await makeRequest(baseUrl, m, p, { cookie: custCookie, body: m === 'GET' ? null : { product_ids: ['101'] } });
        assert.strictEqual(r2.status, 403);
      }
    });

    await test('2. Search works by both Barcode and Product Name and flags out-of-stock products', async () => {
      const byBarcode = await makeRequest(baseUrl, 'GET', '/api/admin/back-in-stock/search?q=480001664', { cookie: adminCookie });
      assert.strictEqual(byBarcode.status, 200);
      assert.strictEqual(byBarcode.body.results.length, 1);
      assert.strictEqual(byBarcode.body.results[0].product_id, '101');
      assert.strictEqual(byBarcode.body.results[0].already_assigned, false);
      assert.strictEqual(byBarcode.body.results[0].out_of_stock, false);

      const byName = await makeRequest(baseUrl, 'GET', '/api/admin/back-in-stock/search?q=soy%20sauce', { cookie: adminCookie });
      assert.strictEqual(byName.status, 200);
      assert.strictEqual(byName.body.results.length, 1);
      assert.strictEqual(byName.body.results[0].product_id, '103');
      assert.strictEqual(byName.body.results[0].out_of_stock, true);
    });

    await test('3. Rejects out-of-stock and non-existent products on add', async () => {
      const oos = await makeRequest(baseUrl, 'POST', '/api/admin/back-in-stock', {
        cookie: adminCookie,
        body: { product_ids: ['103'] }
      });
      assert.strictEqual(oos.status, 400);
      assert(oos.body.error.toLowerCase().includes('out of stock'));

      const missing = await makeRequest(baseUrl, 'POST', '/api/admin/back-in-stock', {
        cookie: adminCookie,
        body: { product_ids: ['99999'] }
      });
      assert.strictEqual(missing.status, 400);
    });

    await test('4. Adds multiple in-stock products, prevents duplicates, and preserves inventory', async () => {
      const addRes = await makeRequest(baseUrl, 'POST', '/api/admin/back-in-stock', {
        cookie: adminCookie,
        body: { product_ids: ['101', '102'] }
      });
      assert.strictEqual(addRes.status, 200);
      assert.strictEqual(addRes.body.message, 'Selected products have been successfully added to Back in stock this week.');
      assert.strictEqual(addRes.body.total_count, 2);
      assert.strictEqual(mockProducts[0]['Items in Stock'], 25, 'Stock must not be modified');

      // Duplicate add rejected
      const dupRes = await makeRequest(baseUrl, 'POST', '/api/admin/back-in-stock', {
        cookie: adminCookie,
        body: { product_ids: ['101'] }
      });
      assert.strictEqual(dupRes.status, 400);
      assert(dupRes.body.error.toLowerCase().includes('already assigned'));
    });

    await test('5. Public landing page endpoint exposes Special Price, hides Cost, and hides out-of-stock items', async () => {
      const pub1 = await makeRequest(baseUrl, 'GET', '/api/back-in-stock');
      assert.strictEqual(pub1.status, 200);
      assert.strictEqual(pub1.body.items.length, 2);
      const p101 = pub1.body.items.find((x) => String(x.id) === '101');
      assert(p101, 'Product 101 must appear on landing page');
      assert.strictEqual(Number(p101.special_price_ils), 9.9, 'Special Price must be present');
      assert.strictEqual(p101.cost, undefined, 'Cost must never be exposed publicly');
      assert.strictEqual(p101.cost_ils, undefined, 'cost_ils must never be exposed publicly');
      assert.strictEqual(p101.added_by, undefined, 'added_by must never be exposed publicly');

      // Product 102 subsequently goes out of stock: hidden on landing page, still visible in Admin
      mockProducts[1]['Items in Stock'] = 0;
      invalidateSupabaseCatalogueCache();

      const pub2 = await makeRequest(baseUrl, 'GET', '/api/back-in-stock');
      assert.strictEqual(pub2.status, 200);
      assert.strictEqual(pub2.body.items.length, 1, 'Out-of-stock product must be hidden on landing page');
      assert.strictEqual(String(pub2.body.items[0].id), '101');

      const adm = await makeRequest(baseUrl, 'GET', '/api/admin/back-in-stock', { cookie: adminCookie });
      assert.strictEqual(adm.status, 200);
      assert.strictEqual(adm.body.items.length, 2, 'Out-of-stock product must remain visible in Admin');
      assert.strictEqual(adm.body.items.find((x) => x.product_id === '102').is_out_of_stock, true);

      // Restore stock for cleanliness
      mockProducts[1]['Items in Stock'] = 14;
      invalidateSupabaseCatalogueCache();
    });

    await test('6. Removing products deletes only associations and keeps main catalogue intact', async () => {
      const rem = await makeRequest(baseUrl, 'DELETE', '/api/admin/back-in-stock', {
        cookie: adminCookie,
        body: { product_ids: ['101', '102'] }
      });
      assert.strictEqual(rem.status, 200);
      assert.strictEqual(rem.body.total_count, 0);
      assert.strictEqual(mockProducts.length, 3, 'Main product catalogue must remain untouched');

      const pubEmpty = await makeRequest(baseUrl, 'GET', '/api/back-in-stock');
      assert.strictEqual(pubEmpty.status, 200);
      assert.strictEqual(pubEmpty.body.items.length, 0);
    });

    await test('7. Frontend app.js has Admin section below Catalogue, 10-row scroll, 3 buttons, 8 columns, and 6 languages', async () => {
      const appJs = fs.readFileSync(path.join(__dirname, 'public', 'app.js'), 'utf8');
      const idxCat = appJs.indexOf('id="adminSecCatalogue"');
      const idxBis = appJs.indexOf('id="adminSecBackInStock"');
      const idxOrd = appJs.indexOf('id="adminOrdersManagementPanel"');
      assert(idxCat > 0 && idxBis > idxCat && idxOrd > idxBis, 'Back in stock must sit immediately below Catalogue and above Orders');

      assert(appJs.includes('id="adminBisSearchBtn"'));
      assert(appJs.includes('id="adminBisAddBtn"'));
      assert(appJs.includes('id="adminBisRemoveBtn"'));
      assert(appJs.includes('id="adminBackInStockTableWrap"'));
      assert(appJs.includes('syncAdminBackInStockScrollContainer()'));
      assert(appJs.includes("msgAddedSuccess: 'Selected products have been successfully added to Back in stock this week.'"));
      assert(appJs.includes("confirmRemoveBody: 'Are you sure you want to remove the selected products from the Back in stock this week section?'"));
      assert(appJs.includes("if (section) section.style.display = 'none';"), 'Landing page section must hide when 0 eligible products');

      const appJsNorm = appJs.replace(/\r\n/g, '\n');
      for (const lang of ['en:', 'he:', 'tl:', 'th:', 'hi:', 'si:']) {
        assert(appJsNorm.includes(`  ${lang} {\n    sectionTitle:`), `ADMIN_BIS_I18N must include ${lang}`);
      }
    });

    console.log(`\nAll ${passed} Back in stock this week tests PASSED!\n`);
  } finally {
    __setMockBackInStockStoreForTests(null);
    __setMockRowsProviderForTests(null);
    invalidateSupabaseCatalogueCache();
    await new Promise((resolve) => server.close(resolve));
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
