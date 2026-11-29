/**
 * DINU MARKET: Zero-Cost Food Barcode Lookup Pipeline
 *
 * Pipeline Order:
 * 1. In-memory cache check (Map) -> avoids burning free-tier quota on repeated barcodes
 * 2. Primary Lookup (Free, No Key): Open Food Facts v2 API
 * 3. Fallback Search (on OFF miss or incomplete record):
 *    a) UPCitemdb free trial endpoint
 *    b) Serper.dev (Google Search free tier) OR Brave Search API (free tier)
 * 4. LLM Extraction & Categorization: Google Gemini 2.5 Flash (`gemini-2.5-flash`)
 *    using Structured Outputs (`responseMimeType: "application/json"` + `responseSchema`)
 */

const APPROVED_CATEGORIES = [
  'Sweets',
  'Snacks',
  'Pantry',
  'Drinks',
  'Canned & Jarred Goods',
  'Sauce & Seasoning',
  'Instant Foods'
];

const barcodeCache = new Map();

function clearBarcodeCache() {
  barcodeCache.clear();
}

function getBarcodeCacheStats() {
  return { size: barcodeCache.size };
}

/**
 * Infer country of origin from GS1 EAN/UPC prefix when not explicitly stated in product data.
 */
function inferCountryFromGs1Prefix(barcode) {
  const digits = String(barcode || '').replace(/\D/g, '');
  if (digits.length < 3) return 'Unknown';
  const p3 = Number(digits.slice(0, 3));
  if (p3 === 890) return 'India';
  if (p3 === 885) return 'Thailand';
  if (p3 === 479) return 'Sri Lanka';
  if (p3 === 480) return 'Philippines';
  if (p3 === 729) return 'Israel';
  if ((p3 >= 450 && p3 <= 459) || (p3 >= 490 && p3 <= 499)) return 'Japan';
  if (p3 === 880) return 'South Korea';
  if (p3 === 888) return 'Singapore';
  if (p3 === 893) return 'Vietnam';
  if (p3 === 899) return 'Indonesia';
  if (p3 === 955) return 'Malaysia';
  if (p3 >= 690 && p3 <= 699) return 'China';
  if (p3 >= 500 && p3 <= 509) return 'United Kingdom';
  if (p3 >= 300 && p3 <= 379) return 'France';
  if (p3 >= 400 && p3 <= 440) return 'Germany';
  if (p3 >= 800 && p3 <= 839) return 'Italy';
  if (p3 >= 840 && p3 <= 849) return 'Spain';
  if (p3 >= 0 && p3 <= 139) return 'United States';
  return 'Unknown';
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Step 1: Primary Lookup — Open Food Facts v2 (Free, No Key)
 */
async function queryOpenFoodFacts(barcode, fetchImpl = fetch) {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`;
  try {
    const resp = await fetchWithTimeout(
      fetchImpl,
      url,
      { headers: { 'User-Agent': 'DinuMarketBarcodeLookup/1.0 (+https://dinumarket.co.il)' } },
      8000
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data || data.status !== 1 || !data.product) return null;

    const p = data.product;
    const productName = String(p.product_name_en || p.product_name || '').trim();
    const brands = String(p.brands || p.brand_owner || '').trim();
    // Strictly use origins / manufacturing_places (NOT `p.countries`, which is where the product is sold)
    const originPlaces = String(p.origins || p.manufacturing_places || '').trim();
    const ingredientsText = String(p.ingredients_text_en || p.ingredients_text || '').trim();
    const categories = String(p.categories || '').trim();
    const imageUrl = String(p.image_front_url || '').trim() || null;

    if (!productName && !brands && !ingredientsText) return null;

    return {
      product_name: productName,
      brands,
      origins: originPlaces,
      ingredients_text: ingredientsText,
      categories,
      quantity: String(p.quantity || '').trim(),
      image_url: imageUrl,
      source_url: `https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`
    };
  } catch (err) {
    console.warn('[Open Food Facts Lookup Warning]:', err.message);
    return null;
  }
}

/**
 * Step 2a: UPCitemdb Free Trial Lookup
 */
async function queryUpcItemDb(barcode, fetchImpl = fetch) {
  const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
  try {
    const resp = await fetchWithTimeout(
      fetchImpl,
      url,
      { headers: { Accept: 'application/json', 'User-Agent': 'DinuMarketBarcodeLookup/1.0' } },
      6500
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const item = Array.isArray(data?.items) ? data.items[0] : null;
    if (!item || !item.title) return null;

    return {
      title: String(item.title || '').trim(),
      brand: String(item.brand || '').trim(),
      category: String(item.category || '').trim(),
      description: String(item.description || '').trim(),
      image_url: Array.isArray(item.images) && item.images[0] ? String(item.images[0]) : null
    };
  } catch (err) {
    console.warn('[UPCitemdb Lookup Warning]:', err.message);
    return null;
  }
}

/**
 * Step 2b: Free-Tier Web Search API (Serper.dev OR Brave Search API)
 * Query: `"{barcode}" product ingredients`, collects top 5 titles, snippets & URLs.
 */
async function queryFreeWebSearch(barcode, { serperKey, braveKey, fetchImpl = fetch }) {
  const query = `"${barcode}" product ingredients`;

  // Option A: Serper.dev (Google Search free tier)
  if (serperKey) {
    try {
      const resp = await fetchWithTimeout(
        fetchImpl,
        'https://google.serper.dev/search',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-KEY': serperKey
          },
          body: JSON.stringify({ q: query, num: 5 })
        },
        9000
      );
      if (resp.ok) {
        const data = await resp.json();
        const organic = Array.isArray(data?.organic) ? data.organic.slice(0, 5) : [];
        if (organic.length > 0) {
          return {
            provider: 'serper',
            results: organic.map((r) => ({
              title: String(r.title || '').trim(),
              snippet: String(r.snippet || '').trim(),
              link: String(r.link || '').trim()
            }))
          };
        }
        // Retry with broader query without "ingredients" if exact quote + ingredients returned 0 hits
        const broadResp = await fetchWithTimeout(
          fetchImpl,
          'https://google.serper.dev/search',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-API-KEY': serperKey
            },
            body: JSON.stringify({ q: `"${barcode}"`, num: 5 })
          },
          9000
        );
        if (broadResp.ok) {
          const broadData = await broadResp.json();
          const broadOrganic = Array.isArray(broadData?.organic) ? broadData.organic.slice(0, 5) : [];
          return {
            provider: 'serper',
            results: broadOrganic.map((r) => ({
              title: String(r.title || '').trim(),
              snippet: String(r.snippet || '').trim(),
              link: String(r.link || '').trim()
            }))
          };
        }
      } else {
        const errTxt = await resp.text().catch(() => '');
        console.warn(`[Serper.dev HTTP ${resp.status}]:`, errTxt.slice(0, 200));
      }
    } catch (err) {
      console.warn('[Serper.dev Lookup Warning]:', err.message);
    }
  }

  // Option B: Brave Search API (free tier)
  if (braveKey) {
    try {
      const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`;
      const resp = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          headers: {
            Accept: 'application/json',
            'X-Subscription-Token': braveKey
          }
        },
        9000
      );
      if (resp.ok) {
        const data = await resp.json();
        const webResults = Array.isArray(data?.web?.results) ? data.web.results.slice(0, 5) : [];
        return {
          provider: 'brave',
          results: webResults.map((r) => ({
            title: String(r.title || '').trim(),
            snippet: String(r.description || '').trim(),
            link: String(r.url || '').trim()
          }))
        };
      }
    } catch (err) {
      console.warn('[Brave Search Lookup Warning]:', err.message);
    }
  }

  return { provider: 'none', results: [], missingKey: !serperKey && !braveKey };
}

function isSafePublicHttpsUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      /^127\./.test(h) ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^169\.254\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetch up to 3 top retailer product pages in parallel and extract concise text windows
 * around "Ingredients" / "רכיבים" so Gemini can populate the Ingredients field accurately
 * even when short search snippets omit the ingredients list.
 */
async function fetchIngredientExcerptsFromUrls(urls = [], fetchImpl = fetch) {
  const safeUrls = urls.filter(isSafePublicHttpsUrl).slice(0, 3);
  if (safeUrls.length === 0) return [];

  const tasks = safeUrls.map(async (url) => {
    try {
      const resp = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml'
          },
          redirect: 'follow'
        },
        4500
      );
      if (!resp.ok) return null;
      const html = await resp.text();
      const plain = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&#x27;/gi, "'")
        .replace(/\s+/g, ' ');

      const ingMatch = plain.match(/(?:ingredients|רכיבים|מרכיבים)\s*[:：\-]?\s*([^]{15,500})/i);
      const originMatch = plain.match(
        /(?:country of origin|product of|made in|origin|ארץ ייצור|ארץ מקור|מיוצר ב|תוצרת)\s*[:：\-]?\s*([^]{2,120})/i
      );
      if (ingMatch || originMatch) {
        return {
          url,
          ingredients_excerpt: ingMatch ? ingMatch[0].slice(0, 480).trim() : null,
          origin_excerpt: originMatch ? originMatch[0].slice(0, 140).trim() : null
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  const settled = await Promise.all(tasks);
  return settled.filter(Boolean);
}

/**
 * Step 3: Gemini Free-Tier Structured Outputs Extraction & Categorization
 * Defaults to `gemini-flash-lite-latest` (with automatic fallback if `GEMINI_MODEL` returns 404/503).
 */
async function extractWithGemini({ barcode, sourceLabel, rawData, geminiKey, geminiModel = 'gemini-3.8-flash', fetchImpl = fetch }) {
  if (!geminiKey) {
    const err = new Error(
      'Missing GEMINI_API_KEY in Website/.env. Please add a free Google AI Studio key (https://aistudio.google.com/apikey).'
    );
    err.statusCode = 503;
    err.code = 'MISSING_GEMINI_API_KEY';
    throw err;
  }

  const gs1Hint = inferCountryFromGs1Prefix(barcode);
  const prompt = `You are a food grocery product extraction and categorization engine.
Analyze the collected raw product data for barcode "${barcode}" and normalize it into the required JSON schema.

Rules:
1. product_name: Clean, readable English product name (include size/weight if present). Use "Unknown" ONLY if no real food product can be identified from the data.
2. producer: Brand or manufacturer name (e.g. "Aashirvaad (ITC)", "Kronenbourg 1664", "Taste of Asia"). Use "Unknown" if unavailable.
3. country_of_origin: Official English name of the country where the product is MANUFACTURED / PRODUCED / ORIGINATES — strictly NOT the country where it is sold or imported!
   - Never assume the country of a retailer's website domain (e.g. a ".co.il" Israeli store selling imported Asian food, or a ".co.uk" UK store selling Indian flour) is the Country of Origin.
   - Check explicit origin text first ("Product of ...", "Made in ...", "Country of Origin", "ארץ ייצור", "תוצרת", "מיוצר ב", or origin paths like "/shop/thailand/"), as well as the authentic origin of the brand/manufacturer.
   - Only use the GS1 barcode prefix hint ("${gs1Hint}") if it reflects the actual manufacturing country (do NOT use "Israel" for imported Asian/international foods merely barcoded by an Israeli importer). Use "Unknown" if the true country of origin cannot be determined.
4. ingredients: Extract the full, clean comma-separated English ingredients list from open_food_facts, web_search_results, or page_ingredient_excerpts (translate from Hebrew/other languages to English if found in page_ingredient_excerpts). Use "Not listed" ONLY if no ingredients appear anywhere in the raw data.
5. category: Must strictly match ONE of these 7 values:
   "Sweets", "Snacks", "Pantry", "Drinks", "Canned & Jarred Goods", "Sauce & Seasoning", "Instant Foods".
6. source: Must be exactly "${sourceLabel}".
7. Ignore unrelated non-food results (such as hardware, door locks, or random number websites) if better food matches exist; if ALL data is unrelated or empty, return product_name: "Unknown", producer: "Unknown", ingredients: "Not listed".

Collected Raw Data:
${JSON.stringify(rawData, null, 2)}`;

  const modelCandidates = Array.from(
    new Set([geminiModel, 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].filter(Boolean))
  );
  let data = null;
  let lastErr = null;

  for (const modelName of modelCandidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const resp = await fetchWithTimeout(
      fetchImpl,
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                product_name: { type: 'STRING' },
                producer: { type: 'STRING' },
                country_of_origin: { type: 'STRING' },
                ingredients: { type: 'STRING' },
                category: {
                  type: 'STRING',
                  enum: APPROVED_CATEGORIES
                },
                source: {
                  type: 'STRING',
                  enum: ['Open Food Facts', 'Web Search Fallback']
                }
              },
              required: ['product_name', 'producer', 'country_of_origin', 'ingredients', 'category', 'source']
            }
          }
        })
      },
      20000
    );

    const rawText = await resp.text();
    let parsedResp = null;
    try {
      parsedResp = JSON.parse(rawText);
    } catch {
      // Non-JSON response
    }

    if (resp.ok) {
      data = parsedResp;
      break;
    }

    const msg = parsedResp?.error?.message || rawText.slice(0, 300) || `Gemini API returned HTTP ${resp.status}`;
    lastErr = new Error(`Gemini API error (HTTP ${resp.status}): ${msg}`);
    lastErr.statusCode = resp.status === 429 ? 429 : 502;
    lastErr.code = parsedResp?.error?.status || 'GEMINI_API_ERROR';

    // Retry next model candidate on 404 (deprecated/unavailable model) or transient 503 (high demand)
    if (resp.status !== 404 && resp.status !== 503) {
      throw lastErr;
    }
  }

  if (!data) {
    throw lastErr || new Error('Gemini API returned no data.');
  }

  const candidateText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let parsed;
  try {
    parsed = JSON.parse(candidateText);
  } catch {
    const start = candidateText.indexOf('{');
    const end = candidateText.lastIndexOf('}');
    if (start >= 0 && end > start) {
      parsed = JSON.parse(candidateText.slice(start, end + 1));
    } else {
      throw new Error('Gemini returned invalid JSON output.');
    }
  }

  return {
    product_name: String(parsed.product_name || 'Unknown').trim() || 'Unknown',
    producer: String(parsed.producer || 'Unknown').trim() || 'Unknown',
    country_of_origin: String(parsed.country_of_origin || gs1Hint || 'Unknown').trim() || 'Unknown',
    ingredients: String(parsed.ingredients || 'Not listed').trim() || 'Not listed',
    category: APPROVED_CATEGORIES.includes(parsed.category) ? parsed.category : 'Pantry',
    source: sourceLabel
  };
}

/**
 * Full Zero-Cost Barcode Lookup Pipeline:
 * Cache -> Open Food Facts -> (Fallback: UPCitemdb + Serper/Brave) -> Gemini 2.5 Flash Structured Outputs
 */
async function lookupBarcodeZeroCost(rawBarcode, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const env = options.env || process.env;
  const bypassCache = Boolean(options.bypassCache);

  const barcode = String(rawBarcode || '').replace(/[\s-]+/g, '').trim();
  if (!/^\d{8,14}$/.test(barcode)) {
    const err = new Error('Please enter a valid 8 to 14 digit food product barcode.');
    err.statusCode = 400;
    err.code = 'INVALID_BARCODE';
    throw err;
  }

  if (!bypassCache && barcodeCache.has(barcode)) {
    return {
      ...barcodeCache.get(barcode),
      cached: true
    };
  }

  const geminiKey = String(env.GEMINI_API_KEY || '').trim();
  const geminiModel = String(env.GEMINI_MODEL || 'gemini-flash-lite-latest').trim();
  const serperKey = String(env.SERPER_API_KEY || '').trim();
  const braveKey = String(env.BRAVE_SEARCH_API_KEY || '').trim();

  if (!geminiKey) {
    const err = new Error(
      'Missing GEMINI_API_KEY in Website/.env. Add a free Google AI Studio key from https://aistudio.google.com/apikey.'
    );
    err.statusCode = 503;
    err.code = 'MISSING_GEMINI_API_KEY';
    throw err;
  }

  // Step 1: Primary Lookup — Open Food Facts (Free, No Key)
  const offData = await queryOpenFoodFacts(barcode, fetchImpl);
  let sourceLabel = 'Open Food Facts';
  let rawData = null;
  let sources = [];
  let imageUrl = offData?.image_url || null;
  let searchWarning = null;

  const offIsComplete = Boolean(offData && offData.product_name && offData.brands && offData.ingredients_text);

  if (offData && offIsComplete) {
    sourceLabel = 'Open Food Facts';
    rawData = { open_food_facts: offData };
    sources = [offData.source_url];
  } else {
    // Step 2: Fallback Search (when status !== 1 OR OFF record is missing/incomplete)
    const upcData = await queryUpcItemDb(barcode, fetchImpl);
    const webSearch = await queryFreeWebSearch(barcode, { serperKey, braveKey, fetchImpl });

    if (webSearch.missingKey && !offData && !upcData) {
      searchWarning =
        'Neither SERPER_API_KEY nor BRAVE_SEARCH_API_KEY is set in Website/.env for web search fallback.';
    }

    if (offData) {
      sourceLabel = 'Open Food Facts';
      sources.push(offData.source_url);
    } else {
      sourceLabel = 'Web Search Fallback';
    }

    for (const r of webSearch.results || []) {
      if (r.link) sources.push(r.link);
    }
    if (!imageUrl && upcData?.image_url) {
      imageUrl = upcData.image_url;
    }

    // If Open Food Facts lacks ingredients OR origin, fetch top retailer pages to extract ingredients & origin statements
    const snippetsMentionIngredients = (webSearch.results || []).some((r) =>
      /(?:ingredients|רכיבים|מרכיבים)\s*[:：]/i.test(`${r.title} ${r.snippet}`)
    );
    const snippetsMentionOrigin = (webSearch.results || []).some((r) =>
      /(?:product of|made in|country of origin|ארץ ייצור|ארץ מקור|מיוצר ב|תוצרת)/i.test(`${r.title} ${r.snippet}`)
    );
    let pageExcerpts = [];
    if (
      ((!offData?.ingredients_text && !snippetsMentionIngredients) || (!offData?.origins && !snippetsMentionOrigin)) &&
      (webSearch.results || []).length > 0
    ) {
      pageExcerpts = await fetchIngredientExcerptsFromUrls(
        webSearch.results.map((r) => r.link),
        fetchImpl
      );
    }

    rawData = {
      open_food_facts: offData || null,
      upcitemdb: upcData || null,
      web_search_provider: webSearch.provider,
      web_search_results: webSearch.results || [],
      page_excerpts: pageExcerpts
    };

    const hasAnyEvidence = Boolean(offData || upcData || (webSearch.results && webSearch.results.length > 0));
    if (!hasAnyEvidence) {
      const notFoundResult = {
        barcode,
        found: false,
        product_name: 'Unknown',
        producer: 'Unknown',
        country_of_origin: inferCountryFromGs1Prefix(barcode),
        ingredients: 'Not listed',
        category: 'Pantry',
        source: 'Web Search Fallback',
        image_url: null,
        sources: [],
        cached: false,
        warning: searchWarning || 'No product listings found for this barcode.'
      };
      return notFoundResult;
    }
  }

  // Step 3: Gemini 2.5 Flash Structured Outputs Extraction & Categorization
  const extracted = await extractWithGemini({
    barcode,
    sourceLabel,
    rawData,
    geminiKey,
    geminiModel,
    fetchImpl
  });

  const isFound = extracted.product_name.toLowerCase() !== 'unknown';
  const result = {
    barcode,
    found: isFound,
    product_name: extracted.product_name,
    producer: extracted.producer,
    country_of_origin: extracted.country_of_origin,
    ingredients: extracted.ingredients,
    category: extracted.category,
    source: extracted.source,
    image_url: imageUrl,
    sources: Array.from(new Set(sources)).slice(0, 6),
    cached: false
  };

  // Step 4: Cache successful responses in memory so repeated lookups consume zero quota
  if (isFound) {
    barcodeCache.set(barcode, { ...result });
  }

  return result;
}

module.exports = {
  APPROVED_CATEGORIES,
  inferCountryFromGs1Prefix,
  lookupBarcodeZeroCost,
  clearBarcodeCache,
  getBarcodeCacheStats
};
