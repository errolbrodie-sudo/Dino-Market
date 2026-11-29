/**
 * Unit Tests for Zero-Cost Food Barcode Lookup Pipeline (`barcode-lookup-service.js`)
 * Covers:
 * 1. Open Food Facts hit -> Gemini 2.5 Flash Structured Outputs extraction (`source: "Open Food Facts"`)
 * 2. Open Food Facts miss -> Fallback search (UPCitemdb + Serper.dev) -> Gemini 2.5 Flash (`source: "Web Search Fallback"`)
 * 3. In-memory caching -> second lookup for same barcode makes 0 external API calls
 * 4. Missing GEMINI_API_KEY -> clear actionable 503 error
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  APPROVED_CATEGORIES,
  lookupBarcodeZeroCost,
  clearBarcodeCache
} = require('./barcode-lookup-service');

function mockJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return JSON.stringify(body);
    }
  };
}

test('1. Open Food Facts hit extracts normalized fields via Gemini 2.5 Flash and caches result', async () => {
  clearBarcodeCache();
  const calledUrls = [];

  const mockFetch = async (url) => {
    calledUrls.push(url);
    if (url.includes('world.openfoodfacts.org')) {
      return mockJsonResponse({
        status: 1,
        product: {
          product_name: 'Aashirvaad Shudh Chakki Atta',
          brands: 'Aashirvaad, ITC',
          countries: 'India',
          ingredients_text: '100% Whole Wheat Flour (Atta)',
          categories: 'Flours, Whole wheat flours',
          quantity: '2kg',
          image_front_url: 'https://images.openfoodfacts.org/sample.jpg'
        }
      });
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      return mockJsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    product_name: 'Aashirvaad Shudh Chakki Atta (2kg)',
                    producer: 'Aashirvaad (ITC)',
                    country_of_origin: 'India',
                    ingredients: '100% Whole Wheat Flour (Atta)',
                    category: 'Pantry',
                    source: 'Open Food Facts'
                  })
                }
              ]
            }
          }
        ]
      });
    }
    throw new Error(`Unexpected URL called on OFF hit: ${url}`);
  };

  const env = { GEMINI_API_KEY: 'test-gemini-key', SERPER_API_KEY: 'test-serper-key' };
  const first = await lookupBarcodeZeroCost('8901725100551', { fetchImpl: mockFetch, env });

  assert.equal(first.barcode, '8901725100551');
  assert.equal(first.found, true);
  assert.equal(first.product_name, 'Aashirvaad Shudh Chakki Atta (2kg)');
  assert.equal(first.producer, 'Aashirvaad (ITC)');
  assert.equal(first.country_of_origin, 'India');
  assert.equal(first.ingredients, '100% Whole Wheat Flour (Atta)');
  assert.equal(first.category, 'Pantry');
  assert.equal(first.source, 'Open Food Facts');
  assert.equal(first.cached, false);
  assert.equal(calledUrls.length, 2, 'Should only call Open Food Facts and Gemini');

  // Verify in-memory cache prevents duplicate API calls
  const second = await lookupBarcodeZeroCost('8901725100551', { fetchImpl: mockFetch, env });
  assert.equal(second.cached, true);
  assert.equal(second.product_name, first.product_name);
  assert.equal(calledUrls.length, 2, 'Cached lookup must make 0 additional external calls');
});

test('2. Open Food Facts miss triggers UPCitemdb + Serper.dev fallback and Gemini 2.5 Flash extraction', async () => {
  clearBarcodeCache();
  const calledUrls = [];

  const mockFetch = async (url) => {
    calledUrls.push(url);
    if (url.includes('world.openfoodfacts.org')) {
      return mockJsonResponse({ status: 0, status_verbose: 'product not found' });
    }
    if (url.includes('api.upcitemdb.com')) {
      return mockJsonResponse({ code: 'OK', total: 0, items: [] });
    }
    if (url.includes('google.serper.dev')) {
      return mockJsonResponse({
        organic: [
          {
            title: 'Taste of Asia Rice Stick 10mm 400g',
            snippet: 'Gluten-free rice noodles 10mm. Ingredients: Rice flour, water. Product of Thailand.',
            link: 'https://www.eastwest-stores.co.il/en/product/529-toa-rice-stick-10mm-400g'
          }
        ]
      });
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      return mockJsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    product_name: 'Taste of Asia Rice Stick 10mm (400g)',
                    producer: 'Taste of Asia',
                    country_of_origin: 'Thailand',
                    ingredients: 'Rice flour, water',
                    category: 'Pantry',
                    source: 'Web Search Fallback'
                  })
                }
              ]
            }
          }
        ]
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const env = { GEMINI_API_KEY: 'test-gemini-key', SERPER_API_KEY: 'test-serper-key' };
  const res = await lookupBarcodeZeroCost('7290012911651', { fetchImpl: mockFetch, env });

  assert.equal(res.found, true);
  assert.equal(res.source, 'Web Search Fallback');
  assert.equal(res.product_name, 'Taste of Asia Rice Stick 10mm (400g)');
  assert.equal(res.producer, 'Taste of Asia');
  assert.equal(res.country_of_origin, 'Thailand');
  assert.equal(res.ingredients, 'Rice flour, water');
  assert.ok(APPROVED_CATEGORIES.includes(res.category));
  assert.equal(calledUrls.length, 4, 'Should call OFF, UPCitemdb, Serper.dev, and Gemini');
});

test('3. Missing GEMINI_API_KEY returns clear actionable 503 error', async () => {
  clearBarcodeCache();
  await assert.rejects(
    () => lookupBarcodeZeroCost('8901725100551', { fetchImpl: async () => mockJsonResponse({}), env: {} }),
    (err) => err.statusCode === 503 && err.message.includes('GEMINI_API_KEY')
  );
});
