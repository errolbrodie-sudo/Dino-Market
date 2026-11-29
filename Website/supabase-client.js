/**
 * DINU MARKET: Official Supabase Database & Storage Integration Layer
 *
 * Connects to the existing Supabase project (`Product lists` table & `Product Images` bucket)
 * using the official `@supabase/supabase-js` client.
 *
 * Security & Architectural Guarantees:
 * - Never exposes `SUPABASE_SERVICE_ROLE_KEY` or internal `"Cost"` column to public clients.
 * - Preserves exact Supabase column spelling, capitalisation, and spacing (`"Image Link"`, etc.).
 * - Resolves full URLs, bucket+object paths, relative paths, and bare filenames with spaces/special chars.
 * - Allocates products strictly to India, Thailand, Sri Lanka, or Philippines; flags unrecognised values.
 * - Validates live prices and stock directly from Supabase before completing checkout.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

/**
 * Load `.env` files for local development without overriding existing environment variables
 * (compatible with both local Node.js execution and Vercel Serverless Environment Variables).
 */
function loadLocalEnvFiles() {
  const candidates = [
    path.join(__dirname, '.env'),
    path.join(__dirname, '.env.local'),
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '..', '.env.local')
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable local env files
    }
  }
}

loadLocalEnvFiles();

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_PUBLISHABLE_KEY = (
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  ''
).trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_PRODUCTS_TABLE = (process.env.SUPABASE_PRODUCTS_TABLE || 'Product lists').trim();
const SUPABASE_STORAGE_BUCKET = (process.env.SUPABASE_STORAGE_BUCKET || 'Product Images').trim();
const SUPABASE_BUCKET_PUBLIC = String(process.env.SUPABASE_BUCKET_PUBLIC || 'true').toLowerCase() !== 'false';

const PLACEHOLDER_IMAGE_URL = '/images/brand/product-placeholder.svg';

/**
 * Public columns retrieved for the storefront catalogue.
 * Strictly excludes internal `"Cost"` column to protect wholesale margin data.
 */
const PUBLIC_PRODUCT_COLUMNS = [
  'id',
  '"Bar Code"',
  '"Product Name"',
  '"Category"',
  '"Country of Origin"',
  '"Supplier"',
  '"Price"',
  '"Items in Stock"',
  '"Items Sold"',
  '"Image Link"',
  '"Ingredients"'
].join(',');

let publicSupabaseClient = null;
let serviceSupabaseClient = null;

function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

function getSupabaseClient({ useServiceRole = false } = {}) {
  if (!isSupabaseConfigured()) return null;

  if (useServiceRole && SUPABASE_SERVICE_ROLE_KEY) {
    if (!serviceSupabaseClient) {
      serviceSupabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
    }
    return serviceSupabaseClient;
  }

  if (!publicSupabaseClient) {
    publicSupabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return publicSupabaseClient;
}

/**
 * Safe public configuration for browser Realtime subscriptions (NEVER includes service-role key).
 */
function getPublicRealtimeConfig() {
  if (!isSupabaseConfigured()) return null;
  return {
    url: SUPABASE_URL,
    publishableKey: SUPABASE_PUBLISHABLE_KEY,
    table: SUPABASE_PRODUCTS_TABLE,
    bucket: SUPABASE_STORAGE_BUCKET,
    placeholderImageUrl: PLACEHOLDER_IMAGE_URL
  };
}

/**
 * Normalize URL encoding without double-encoding existing `%XX` sequences,
 * preserving spaces (`%20`), parentheses, and special characters in filenames.
 */
function normalizeEncodedUrl(rawUrl) {
  try {
    const decoded = decodeURI(rawUrl);
    return encodeURI(decoded);
  } catch {
    return rawUrl.replace(/ /g, '%20');
  }
}

/**
 * Signed URL cache for private buckets (if `SUPABASE_BUCKET_PUBLIC=false`).
 */
const signedUrlCache = new Map();

/**
 * Resolve the `"Image Link"` column from `Product lists` into a valid, safe image URL:
 * 1. Complete HTTP(S) Supabase Storage or external public URL -> normalized & used directly.
 * 2. Storage API path (`/storage/v1/object/public/<bucket>/<path>`) -> resolved cleanly.
 * 3. `<bucket>/<objectPath>` reference (including `"Product Imags/..."` typo normalization) -> `getPublicUrl()`.
 * 4. Relative storage object path or bare filename -> `getPublicUrl()` on `SUPABASE_STORAGE_BUCKET`.
 * 5. Missing / empty / invalid -> `PLACEHOLDER_IMAGE_URL` + flagged in diagnostics.
 */
async function resolveSupabaseImageLink(rawImageLink, { client = null } = {}) {
  if (rawImageLink === null || rawImageLink === undefined) {
    return { url: PLACEHOLDER_IMAGE_URL, isPlaceholder: true, reason: 'Missing "Image Link" value' };
  }

  const trimmed = String(rawImageLink).trim();
  if (!trimmed) {
    return { url: PLACEHOLDER_IMAGE_URL, isPlaceholder: true, reason: 'Empty "Image Link" value' };
  }

  // Case 1: Local relative storefront asset (if legacy local fallback)
  if (trimmed.startsWith('images/') || trimmed.startsWith('/images/')) {
    return { url: trimmed.startsWith('/') ? trimmed : `/${trimmed}`, isPlaceholder: false, reason: null };
  }

  // Case 2: Complete HTTP(S) URL
  if (/^https?:\/\//i.test(trimmed)) {
    // Fix common bucket typo `/Product Imags/` or `/Product%20Imags/` in full URLs if present
    const fixedBucketUrl = trimmed
      .replace(/\/storage\/v1\/object\/public\/Product(%20|\s)Imags\//i, '/storage/v1/object/public/Product%20Images/');
    return {
      url: normalizeEncodedUrl(fixedBucketUrl),
      isPlaceholder: false,
      reason: null
    };
  }

  const sb = client || getSupabaseClient();
  if (!sb) {
    return { url: PLACEHOLDER_IMAGE_URL, isPlaceholder: true, reason: 'Supabase client not configured' };
  }

  // Strip leading slashes and `/storage/v1/object/public/` if stored as partial API path
  let cleanPath = trimmed
    .replace(/^\/+/, '')
    .replace(/^storage\/v1\/object\/(?:public|sign)\//i, '');

  let targetBucket = SUPABASE_STORAGE_BUCKET;

  // Detect `<bucket>/<objectPath>` prefix (handling both `Product Images` and `Product Imags`)
  const knownBuckets = [SUPABASE_STORAGE_BUCKET, 'Product Images', 'Product Imags'];
  for (const bName of knownBuckets) {
    const encodedB = encodeURIComponent(bName);
    if (cleanPath.toLowerCase().startsWith(`${bName.toLowerCase()}/`)) {
      cleanPath = cleanPath.slice(bName.length + 1);
      targetBucket = SUPABASE_STORAGE_BUCKET;
      break;
    }
    if (cleanPath.toLowerCase().startsWith(`${encodedB.toLowerCase()}/`)) {
      cleanPath = cleanPath.slice(encodedB.length + 1);
      targetBucket = SUPABASE_STORAGE_BUCKET;
      break;
    }
  }

  // Decode any pre-encoded `%20` before passing to `getPublicUrl` so the SDK encodes once cleanly
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    // Keep as-is if not URI-encoded
  }
  cleanPath = cleanPath.replace(/^\/+/, '');

  if (!cleanPath) {
    return { url: PLACEHOLDER_IMAGE_URL, isPlaceholder: true, reason: 'Empty object path after parsing "Image Link"' };
  }

  // Private bucket mode: server-side signed URL with safe expiration cache
  if (!SUPABASE_BUCKET_PUBLIC) {
    const cacheKey = `${targetBucket}:${cleanPath}`;
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return { url: cached.url, isPlaceholder: false, reason: null };
    }
    const adminSb = getSupabaseClient({ useServiceRole: true });
    const { data, error } = await adminSb.storage.from(targetBucket).createSignedUrl(cleanPath, 3600);
    if (error || !data?.signedUrl) {
      return {
        url: PLACEHOLDER_IMAGE_URL,
        isPlaceholder: true,
        reason: `Signed URL generation failed: ${error?.message || 'unknown error'}`
      };
    }
    signedUrlCache.set(cacheKey, { url: data.signedUrl, expiresAt: Date.now() + 3500_000 });
    return { url: data.signedUrl, isPlaceholder: false, reason: null };
  }

  // Public bucket mode: official Supabase Storage `getPublicUrl()`
  const { data } = sb.storage.from(targetBucket).getPublicUrl(cleanPath);
  if (!data?.publicUrl) {
    return { url: PLACEHOLDER_IMAGE_URL, isPlaceholder: true, reason: 'Could not construct public Storage URL' };
  }

  return { url: data.publicUrl, isPlaceholder: false, reason: null };
}

/**
 * Strictly map `"Country of Origin"` to one of the 4 supported country pages:
 * `'india'`, `'thailand'`, `'sri-lanka'`, `'philippines'`.
 * Never arbitrarily assigns unknown countries — returns `null` so caller flags it!
 */
function mapCountryToRegionSlug(rawCountry) {
  if (!rawCountry) return null;
  const norm = String(rawCountry).trim().toLowerCase();
  if (!norm) return null;

  if (['india', 'in', 'indian', 'bharat', 'הודו'].includes(norm)) return 'india';
  if (['thailand', 'th', 'thai', 'siam', 'תאילנד'].includes(norm)) return 'thailand';
  if (['sri lanka', 'sri-lanka', 'srilanka', 'lk', 'ceylon', 'sri lankan', 'סרי לנקה'].includes(norm)) return 'sri-lanka';
  if (['philippines', 'the philippines', 'philippine', 'ph', 'filipino', 'pilipinas', 'פיליפינים', 'הפיליפינים'].includes(norm)) {
    return 'philippines';
  }
  return null;
}

/**
 * Map `"Category"` (and product name hints for subcategory) to the website's 7 active category slugs:
 * `sweets`, `snacks`, `pantry`, `drinks`, `canned-jarred-goods`, `sauce-seasoning`, `instant-foods`.
 * Returns `null` if missing or unrecognised so it can be flagged rather than arbitrarily assigned.
 */
function mapCategoryAndSubcategory(rawCategory, productTitle = '') {
  if (!rawCategory) return { categorySlug: null, subcategorySlug: 'general' };
  const c = String(rawCategory).trim().toLowerCase();
  if (!c) return { categorySlug: null, subcategorySlug: 'general' };
  const t = String(productTitle || '').toLowerCase();

  if (/(sweet|dessert|candy|candies|chocolate|cookie|biscuit|cake|mithai|mochi|jelly|jellies|halwa|jamun|confectionery)/i.test(c)) {
    let sub = 'cookies';
    if (/chocolate|choc/i.test(c + ' ' + t)) sub = 'chocolates';
    else if (/candy|toffee/i.test(c + ' ' + t)) sub = 'candy';
    else if (/jelly|pudding/i.test(c + ' ' + t)) sub = 'jelly';
    else if (/mochi/i.test(c + ' ' + t)) sub = 'mochi';
    else if (/cake|fudge|bar/i.test(c + ' ' + t)) sub = 'cakes';
    return { categorySlug: 'sweets', subcategorySlug: sub };
  }

  if (/(snack|chip|crisp|puff|cracker|rusk|toast|nut|seed|cornick|seaweed|namkeen|bhujia|murukku|papad)/i.test(c)) {
    let sub = 'chips-crisps-puffs';
    if (/cracker|rusk|toast|bun|skyflakes|fita/i.test(c + ' ' + t)) sub = 'crackers-buns';
    else if (/seaweed|fish|shrimp|prawn|squid|bento/i.test(c + ' ' + t)) sub = 'seafood-snacks';
    else if (/nut|seed|cornick|peanut|cashew|dal/i.test(c + ' ' + t)) sub = 'nuts-seeds';
    return { categorySlug: 'snacks', subcategorySlug: sub };
  }

  if (/(drink|beverage|tea|coffee|juice|nectar|soda|water|milk drink|malt|milo|nestomalt)/i.test(c)) {
    let sub = 'juice';
    if (/coffee|nescafe|kopiko/i.test(c + ' ' + t)) sub = 'coffee';
    else if (/tea|chai|dilmah|zesta|watawala/i.test(c + ' ' + t)) sub = 'tea';
    else if (/milk|soy|milo|bear brand|nestomalt/i.test(c + ' ' + t)) sub = 'soy-milk';
    else if (/soda|sparkling|energy|carabao/i.test(c + ' ' + t)) sub = 'soda';
    return { categorySlug: 'drinks', subcategorySlug: sub };
  }

  if (/(canned|jarred|tin|tinned|preserve|pickle|achar|achcharu|sardine|tuna|corned beef|macapuno|coconut milk)/i.test(c)) {
    let sub = 'canned-jarred-vegetables';
    if (/tuna|sardine|meat|beef|chicken|fish|luncheon|tocino|longganisa/i.test(c + ' ' + t)) sub = 'canned-jarred-meats';
    else if (/fruit|macapuno|jamun|syrup|mango|jackfruit|lychee/i.test(c + ' ' + t)) sub = 'canned-jarred-fruits';
    return { categorySlug: 'canned-jarred-goods', subcategorySlug: sub };
  }

  if (/(sauce|seasoning|spice|masala|curry|paste|condiment|vinegar|ketchup|soy|bagoong|sambol|oil|herb|chili|chilli|marinade)/i.test(c)) {
    let sub = 'spices-seasonings';
    if (/soy sauce|toyo|mushroom soy/i.test(c + ' ' + t)) sub = 'soy-sauces';
    else if (/vinegar|suka/i.test(c + ' ' + t)) sub = 'vinegars';
    else if (/ketchup|banana sauce/i.test(c + ' ' + t)) sub = 'ketchups';
    else if (/hot sauce|sriracha|chili oil/i.test(c + ' ' + t)) sub = 'hot-sauces';
    else if (/dressing|mayo/i.test(c + ' ' + t)) sub = 'dressings';
    else if (/dipping|sweet chili|bagoong|fish sauce|oyster/i.test(c + ' ' + t)) sub = 'dipping-sauces';
    return { categorySlug: 'sauce-seasoning', subcategorySlug: sub };
  }

  if (/(instant|ramen|ready[- ]to[- ]eat|cup noodle|mama|lucky me|yum yum|kottu|soup)/i.test(c)) {
    let sub = 'instant-noodles-ramen';
    if (/soup/i.test(c + ' ' + t)) sub = 'soups';
    else if (/meal|hot pot|ready/i.test(c + ' ' + t)) sub = 'hot-pot-meals';
    return { categorySlug: 'instant-foods', subcategorySlug: sub };
  }

  if (/(pantry|staple|grain|rice|noodle|bihon|canton|vermicelli|pasta|flour|atta|besan|suji|sooji|dal|dhal|lentil|legume|pulse|bean|sugar|jaggery|gur|treacle|ghee|butter|cheese|dairy|spread|baking|cooking)/i.test(c)) {
    let sub = 'rice';
    if (/noodle|bihon|canton|vermicelli|rice paper/i.test(c + ' ' + t)) sub = 'noodles';
    else if (/flour|atta|besan|suji|sooji|hopper/i.test(c + ' ' + t)) sub = 'flour';
    else if (/sugar|jaggery|gur|treacle|honey|palm sugar/i.test(c + ' ' + t)) sub = 'sugar';
    else if (/cheese|ghee|paneer|butter|spread|eden/i.test(c + ' ' + t)) sub = 'spreads-dairy';
    return { categorySlug: 'pantry', subcategorySlug: sub };
  }

  return { categorySlug: null, subcategorySlug: 'general' };
}

/**
 * Parse size/weight/volume from `"Product Name"` (e.g., `(700 ml)`, `(250g)`, `5 kg`, `32 oz (907 g)`).
 */
function extractSizeAndWeight(productName) {
  const name = String(productName || '');

  // Match explicit grams or kg or ml or L
  const kgMatch = name.match(/(\d+(?:\.\d+)?)\s*(?:kg|ק״ג|ק"ג)\b/i);
  if (kgMatch) {
    const val = parseFloat(kgMatch[1]);
    return {
      sizeLabel: `${kgMatch[1]} kg`,
      netWeightGrams: Math.max(1, Math.round(val * 1000)),
      unitMeasureType: '100g'
    };
  }

  const lMatch = name.match(/(\d+(?:\.\d+)?)\s*(?:l|liter|litre|ליטר)\b/i);
  if (lMatch) {
    const val = parseFloat(lMatch[1]);
    return {
      sizeLabel: `${lMatch[1]} L`,
      netWeightGrams: Math.max(1, Math.round(val * 1000)),
      unitMeasureType: '100ml'
    };
  }

  const mlMatch = name.match(/(\d+(?:\.\d+)?)\s*(?:ml|מ״ל|מ"ל)\b/i);
  if (mlMatch) {
    const val = parseFloat(mlMatch[1]);
    return {
      sizeLabel: `${Math.round(val)} ml`,
      netWeightGrams: Math.max(1, Math.round(val)),
      unitMeasureType: '100ml'
    };
  }

  const gMatch = name.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams|גרם)\b/i);
  if (gMatch) {
    const val = parseFloat(gMatch[1]);
    return {
      sizeLabel: `${Math.round(val)}g`,
      netWeightGrams: Math.max(1, Math.round(val)),
      unitMeasureType: '100g'
    };
  }

  const ozMatch = name.match(/(\d+(?:\.\d+)?)\s*oz\b/i);
  if (ozMatch) {
    const val = parseFloat(ozMatch[1]);
    return {
      sizeLabel: `${ozMatch[1]} oz`,
      netWeightGrams: Math.max(1, Math.round(val * 28.35)),
      unitMeasureType: '100g'
    };
  }

  return {
    sizeLabel: '',
    netWeightGrams: 250,
    unitMeasureType: '100g'
  };
}

function parseNumericPrice(rawPrice) {
  if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) return Number(rawPrice.toFixed(2));
  if (rawPrice === null || rawPrice === undefined) return NaN;
  const cleaned = String(rawPrice).replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : NaN;
}

function slugifyProduct(title, id) {
  const base = String(title || 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'item'}-${String(id)}`;
}

/**
 * Transform a raw Supabase `"Product lists"` row into the normalized Dinu Market catalogue object.
 */
async function mapSupabaseRowToProduct(row, diagnostics = null, client = null) {
  const rawId = row?.id ?? row?.Id;
  const id = rawId !== undefined && rawId !== null ? String(rawId).trim() : '';
  const rawTitle = String(row?.['Product Name'] ?? '').trim();
  const rawBarcode = row?.['Bar Code'] !== null && row?.['Bar Code'] !== undefined ? String(row['Bar Code']).trim() : '';
  const rawCategory = row?.['Category'] !== null && row?.['Category'] !== undefined ? String(row['Category']).trim() : '';
  const rawCountry = row?.['Country of Origin'] !== null && row?.['Country of Origin'] !== undefined ? String(row['Country of Origin']).trim() : '';
  const rawSupplier = row?.['Supplier'] !== null && row?.['Supplier'] !== undefined ? String(row['Supplier']).trim() : '';
  const rawIngredients = row?.['Ingredients'] !== null && row?.['Ingredients'] !== undefined ? String(row['Ingredients']).trim() : '';
  const rawImageLink = row?.['Image Link'];

  const priceIls = parseNumericPrice(row?.['Price']);
  const stockQtyRaw = row?.['Items in Stock'];
  const stockQuantity = stockQtyRaw !== null && stockQtyRaw !== undefined && !Number.isNaN(Number(stockQtyRaw))
    ? Math.max(0, Math.floor(Number(stockQtyRaw)))
    : 0;
  const soldRaw = row?.['Items Sold'];
  const salesCount = soldRaw !== null && soldRaw !== undefined && !Number.isNaN(Number(soldRaw))
    ? Math.max(0, Math.floor(Number(soldRaw)))
    : 0;

  const regionSlug = mapCountryToRegionSlug(rawCountry);
  const { categorySlug, subcategorySlug } = mapCategoryAndSubcategory(rawCategory, rawTitle);
  const { sizeLabel, netWeightGrams, unitMeasureType } = extractSizeAndWeight(rawTitle);
  const imageResolved = await resolveSupabaseImageLink(rawImageLink, { client });

  const missingFields = [];
  if (!rawTitle) missingFields.push('Product Name');
  if (!Number.isFinite(priceIls) || priceIls < 0) missingFields.push('Price');
  if (!rawSupplier) missingFields.push('Supplier');
  if (!rawIngredients) missingFields.push('Ingredients');
  if (!rawBarcode) missingFields.push('Bar Code');

  if (diagnostics) {
    if (!regionSlug) {
      diagnostics.unrecognisedCountryProducts.push({
        id,
        title: rawTitle || `(Row ${id})`,
        rawCountry: rawCountry || null
      });
    }
    if (!categorySlug) {
      diagnostics.unrecognisedCategoryProducts.push({
        id,
        title: rawTitle || `(Row ${id})`,
        rawCategory: rawCategory || null
      });
    }
    if (imageResolved.isPlaceholder) {
      diagnostics.missingImageProducts.push({
        id,
        title: rawTitle || `(Row ${id})`,
        rawImageLink: rawImageLink ?? null,
        reason: imageResolved.reason
      });
    } else {
      diagnostics.resolvedImagesCount += 1;
    }
    if (missingFields.length > 0) {
      diagnostics.incompleteProducts.push({
        id,
        title: rawTitle || `(Row ${id})`,
        missingFields
      });
    }
  }

  const safePrice = Number.isFinite(priceIls) && priceIls >= 0 ? priceIls : 0;
  const weightRatio = netWeightGrams > 0 ? 100 / netWeightGrams : 1;
  const pricePer100 = Number((safePrice * weightRatio).toFixed(2));
  const title = rawTitle || `Product #${id}`;
  const vendorBrand = rawSupplier || 'Dinu Market';
  const originLabel = rawCountry || 'Imported';
  const categoryLabel = rawCategory || 'Specialty Grocery';

  const generatedDescription = rawIngredients
    ? `${title} — authentic ${originLabel} ${categoryLabel.toLowerCase()} supplied by ${vendorBrand}. Ingredients: ${rawIngredients}`
    : `${title} — authentic ${originLabel} ${categoryLabel.toLowerCase()} stocked in Israel and delivered nationwide by Dinu Market.`;

  return {
    id,
    supabase_id: rawId,
    sku: rawBarcode ? `SB-${rawBarcode}` : `SB-${id}`,
    barcode_ean: rawBarcode,
    title,
    title_he: '',
    slug: slugifyProduct(title, id),
    vendor_brand: vendorBrand,
    category_slug: categorySlug || 'uncategorised',
    subcategory_slug: subcategorySlug,
    raw_category: rawCategory,
    region_slug: regionSlug || 'unassigned',
    raw_country: rawCountry,
    short_description: `${title} (${originLabel})`,
    description: generatedDescription,
    ingredients: rawIngredients,
    allergens: [],
    dietary_tags: [],
    red_labels: [],
    nutrition: {},
    i18n: {
      en: { title, description: generatedDescription }
    },
    storage_instructions: 'Store in a cool, dry place away from direct sunlight.',
    importer_israel: rawSupplier || 'Dinu Market Imports, Israel',
    price_ils: safePrice,
    price_per_100_ils: pricePer100,
    compare_at_price_ils: null,
    discount_percent: 0,
    size_label: sizeLabel || `${netWeightGrams}${unitMeasureType === '100ml' ? ' ml' : 'g'}`,
    net_weight_grams: netWeightGrams,
    unit_measure_type: unitMeasureType,
    stock_quantity: stockQuantity,
    in_stock: stockQuantity > 0,
    low_stock_threshold: 8,
    primary_image_url: imageResolved.url,
    secondary_image_url: '',
    raw_image_link: rawImageLink ?? '',
    has_placeholder_image: imageResolved.isPlaceholder,
    variants: [
      { code: 'single', label: 'Single Pack (1x)', multiplier: 1.0 },
      { code: 'bundle3', label: 'Value 3-Pack (Save 6%)', multiplier: 2.82 },
      { code: 'case6', label: 'Pantry Case of 6 (Save 12%)', multiplier: 5.28 }
    ],
    rating_average: 4.9,
    rating_count: 1,
    sales_count: salesCount,
    is_authentic_photo: imageResolved.isPlaceholder ? 0 : 1,
    is_featured: 1,
    is_new_arrival: true,
    is_active: 1,
    status: 'active',
    source: 'supabase'
  };
}

/**
 * Short-lived catalogue cache (8 seconds TTL) so database changes in Supabase
 * appear automatically without redeploying, while protecting Supabase from burst traffic.
 */
const CACHE_TTL_MS = 8_000;
let catalogueCache = {
  fetchedAt: 0,
  products: [],
  byId: new Map(),
  bySlug: new Map(),
  diagnostics: null,
  error: null
};

let mockRowsProviderForTests = null;

function __setMockRowsProviderForTests(fn) {
  mockRowsProviderForTests = typeof fn === 'function' ? fn : null;
  catalogueCache = {
    fetchedAt: 0,
    products: [],
    byId: new Map(),
    bySlug: new Map(),
    diagnostics: null,
    error: null
  };
}

function invalidateSupabaseCatalogueCache() {
  catalogueCache.fetchedAt = 0;
}

/**
 * Fetch all rows from Supabase `"Product lists"` using paginated `range()` queries
 * (supports catalogues > 1,000 items cleanly), deduplicate by unique `id`, and map fields.
 */
async function fetchSupabaseCatalogue({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && catalogueCache.fetchedAt > 0 && now - catalogueCache.fetchedAt < CACHE_TTL_MS) {
    return catalogueCache;
  }

  const diagnostics = {
    configured: isSupabaseConfigured(),
    table: SUPABASE_PRODUCTS_TABLE,
    bucket: SUPABASE_STORAGE_BUCKET,
    totalRowsRetrieved: 0,
    uniqueProductsMapped: 0,
    eligibleAssignableProducts: 0,
    resolvedImagesCount: 0,
    missingImageProducts: [],
    unrecognisedCountryProducts: [],
    unrecognisedCategoryProducts: [],
    incompleteProducts: [],
    rlsLikelyBlockingAnonRead: false,
    lastFetchedAt: new Date().toISOString(),
    error: null
  };

  if (!isSupabaseConfigured()) {
    diagnostics.error = 'Supabase environment variables (SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY) are not configured.';
    return {
      fetchedAt: now,
      products: [],
      byId: new Map(),
      bySlug: new Map(),
      diagnostics,
      error: diagnostics.error
    };
  }

  // Prefer service role on server ONLY if explicitly provided; otherwise use publishable/anon key (respecting RLS)
  const sb = getSupabaseClient({ useServiceRole: Boolean(SUPABASE_SERVICE_ROLE_KEY) });

  try {
    let allRows = [];
    if (mockRowsProviderForTests) {
      allRows = await mockRowsProviderForTests();
    } else {
      const pageSize = 500;
      let from = 0;

      while (true) {
        const { data, error } = await sb
          .from(SUPABASE_PRODUCTS_TABLE)
          .select(PUBLIC_PRODUCT_COLUMNS)
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) {
          throw new Error(`Supabase query failed (${error.code || 'ERR'}): ${error.message}`);
        }

        if (!data || data.length === 0) break;
        allRows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
    }

    diagnostics.totalRowsRetrieved = allRows.length;
    if (allRows.length === 0 && !SUPABASE_SERVICE_ROLE_KEY) {
      diagnostics.rlsLikelyBlockingAnonRead = true;
    }

    // Deduplicate strictly by unique database `id`
    const byId = new Map();
    const bySlug = new Map();

    for (const row of allRows) {
      const rawId = row?.id ?? row?.Id;
      if (rawId === null || rawId === undefined || String(rawId).trim() === '') continue;
      const keyId = String(rawId).trim();
      if (byId.has(keyId)) continue;

      const mapped = await mapSupabaseRowToProduct(row, diagnostics, sb);
      byId.set(keyId, mapped);
      bySlug.set(mapped.slug, mapped);
    }

    const products = Array.from(byId.values());
    diagnostics.uniqueProductsMapped = products.length;
    diagnostics.eligibleAssignableProducts = products.filter(
      (p) => p.region_slug !== 'unassigned' && p.category_slug !== 'uncategorised'
    ).length;

    catalogueCache = {
      fetchedAt: Date.now(),
      products,
      byId,
      bySlug,
      diagnostics,
      error: null
    };

    return catalogueCache;
  } catch (err) {
    // Log safely without leaking keys
    console.error('[Supabase Catalogue Error]:', err.message);
    diagnostics.error = 'Product catalogue is temporarily unable to reach the database. Please try again shortly.';

    // Serve last-known good cache if available during transient network hiccup
    if (catalogueCache.products.length > 0) {
      return {
        ...catalogueCache,
        diagnostics: { ...catalogueCache.diagnostics, staleCacheServed: true, error: diagnostics.error },
        error: diagnostics.error
      };
    }

    return {
      fetchedAt: 0,
      products: [],
      byId: new Map(),
      bySlug: new Map(),
      diagnostics,
      error: diagnostics.error
    };
  }
}

/**
 * Retrieve a single live product directly from Supabase (bypassing cache when `live=true`)
 * for authoritative server-side basket & checkout price/stock validation.
 */
async function getSupabaseProductByIdOrSlug(idOrSlug, { live = false } = {}) {
  const key = String(idOrSlug || '').trim();
  if (!key) return null;

  if (live && isSupabaseConfigured() && !mockRowsProviderForTests) {
    const sb = getSupabaseClient({ useServiceRole: Boolean(SUPABASE_SERVICE_ROLE_KEY) });
    // If numeric or exact ID match, query directly by `id`
    if (/^\d+$/.test(key) || /^[0-9a-f-]{36}$/i.test(key)) {
      const idVal = /^\d+$/.test(key) ? Number(key) : key;
      const { data, error } = await sb
        .from(SUPABASE_PRODUCTS_TABLE)
        .select(PUBLIC_PRODUCT_COLUMNS)
        .eq('id', idVal)
        .maybeSingle();

      if (!error && data) {
        return mapSupabaseRowToProduct(data, null, sb);
      }
    }
  }

  const cat = await fetchSupabaseCatalogue({ forceRefresh: live });
  return cat.byId.get(key) || cat.bySlug.get(key) || null;
}

/**
 * Attempt to decrement stock & increment sold count in Supabase after order capture
 * when `SUPABASE_SERVICE_ROLE_KEY` is configured on the server.
 */
async function deductSupabaseStockAfterOrder(orderItems = []) {
  if (!SUPABASE_SERVICE_ROLE_KEY || !isSupabaseConfigured()) {
    return { updated: false, reason: 'No SUPABASE_SERVICE_ROLE_KEY configured; read-only publishable key active.' };
  }
  const adminSb = getSupabaseClient({ useServiceRole: true });
  for (const item of orderItems) {
    const idVal = /^\d+$/.test(String(item.product_id)) ? Number(item.product_id) : item.product_id;
    const { data: current } = await adminSb
      .from(SUPABASE_PRODUCTS_TABLE)
      .select('id, "Items in Stock", "Items Sold"')
      .eq('id', idVal)
      .maybeSingle();

    if (current) {
      const nextStock = Math.max(0, Number(current['Items in Stock'] || 0) - Number(item.quantity || 0));
      const nextSold = Math.max(0, Number(current['Items Sold'] || 0) + Number(item.quantity || 0));
      await adminSb
        .from(SUPABASE_PRODUCTS_TABLE)
        .update({ 'Items in Stock': nextStock, 'Items Sold': nextSold })
        .eq('id', idVal);
    }
  }
  invalidateSupabaseCatalogueCache();
  return { updated: true };
}

const REGION_SLUG_TO_COUNTRY_LABEL = {
  india: 'India',
  thailand: 'Thailand',
  'sri-lanka': 'Sri Lanka',
  philippines: 'Philippines'
};

const CATEGORY_SLUG_TO_LABEL = {
  sweets: 'Sweets',
  snacks: 'Snacks',
  pantry: 'Pantry',
  drinks: 'Drinks',
  'canned-jarred-goods': 'Canned & Jarred Goods',
  'sauce-seasoning': 'Sauce & Seasoning',
  'instant-foods': 'Instant Foods'
};

/**
 * Derive a likely country of origin from a GS1 EAN-13 prefix when a barcode database
 * does not explicitly list an origin country.
 */
function inferCountryFromGs1Prefix(barcode) {
  const digits = String(barcode || '').replace(/\D/g, '');
  if (digits.length < 3) return '';
  const p3 = Number(digits.slice(0, 3));
  if (p3 === 890) return 'India';
  if (p3 === 885) return 'Thailand';
  if (p3 === 479) return 'Sri Lanka';
  if (p3 === 480) return 'Philippines';
  if (p3 === 729) return 'Israel';
  if (p3 >= 450 && p3 <= 459) return 'Japan';
  if (p3 >= 490 && p3 <= 499) return 'Japan';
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
  return '';
}

const COUNTRY_ALIAS_MAP = {
  usa: 'United States',
  us: 'United States',
  'united states of america': 'United States',
  uk: 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  'republic of korea': 'South Korea',
  korea: 'South Korea',
  'viet nam': 'Vietnam',
  uae: 'United Arab Emirates',
  'czech republic': 'Czechia',
  'russian federation': 'Russia',
  holland: 'Netherlands',
  'the netherlands': 'Netherlands',
  'the philippines': 'Philippines',
  'peoples republic of china': 'China',
  prc: 'China'
};

function normalizeCountryNameFromLookup(rawValues, barcode) {
  const candidates = Array.isArray(rawValues) ? rawValues : [rawValues];
  for (const val of candidates) {
    const raw = String(val || '').trim();
    if (!raw) continue;
    const segments = raw
      .split(',')
      .map((s) =>
        s
          .replace(/^[a-z]{2}:/i, '')
          .replace(/-/g, ' ')
          .trim()
      )
      .filter(Boolean);

    // Prefer exact match to one of the 4 core regions if listed anywhere in origins/countries
    for (const seg of segments) {
      const mappedRegion = mapCountryToRegionSlug(seg);
      if (mappedRegion && REGION_SLUG_TO_COUNTRY_LABEL[mappedRegion]) {
        return REGION_SLUG_TO_COUNTRY_LABEL[mappedRegion];
      }
    }

    if (segments.length > 0) {
      const first = segments[0];
      const alias = COUNTRY_ALIAS_MAP[first.toLowerCase()];
      if (alias) return alias;
      if (first.length >= 2) {
        return first.replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
  }
  return inferCountryFromGs1Prefix(barcode);
}

/**
 * Strictly classify a product from barcode lookup into one of the 7 Dinu Market categories:
 * Sweets, Snacks, Pantry, Drinks, Canned & Jarred Goods, Sauce & Seasoning, Instant Foods.
 */
function normalizeCategoryFromLookup(rawCategories, productName = '', ingredients = '') {
  const catParts = String(rawCategories || '')
    .split(',')
    .map((s) => s.replace(/^[a-z]{2}:/i, '').replace(/-/g, ' ').trim())
    .filter(Boolean);

  // Check product name & specific tags first so specific items (e.g. instant noodles, soy sauce, canned fruit) win over broad tags
  const combined = `${productName} ${catParts.join(' ')} ${ingredients}`.toLowerCase();

  if (/(instant noodle|cup noodle|ramen|pancit canton|lucky me|mama noodle|yum yum|maggi noodle|ready[- ]to[- ]eat|instant soup|instant meal|hot pot|kottu)/i.test(combined)) {
    return 'Instant Foods';
  }
  if (/(soy sauce|fish sauce|oyster sauce|chili sauce|hot sauce|sriracha|sweet chili|ketchup|vinegar|curry paste|masala|spice|seasoning|condiment|sambol|bagoong|chutney|dipping sauce|dressing|marinade|teriyaki|hoisin|tamarind paste|garlic paste|ginger paste)/i.test(combined)) {
    return 'Sauce & Seasoning';
  }
  if (/(canned|jarred|tinned|\btin\b|\bjar\b|sardine|tuna|corned beef|luncheon meat|pickle|achar|achcharu|macapuno|in syrup|gulab jamun|coconut milk|coconut cream|preserved fruit|bamboo shoot)/i.test(combined)) {
    return 'Canned & Jarred Goods';
  }
  if (/(beverage|drink|\btea\b|chai|coffee|juice|nectar|soda|sparkling|energy drink|coconut water|soy milk|milk drink|milo|nestomalt|horlicks|sharbat|rooh afza|syrup drink|iced tea)/i.test(combined)) {
    return 'Drinks';
  }
  if (/(sweet|dessert|candy|candies|chocolate|cookie|biscuit|wafer|cake|mithai|mochi|jelly|jellies|halwa|toffee|fudge|confectionery|marshmallow|pastry|pastries|barfi|laddu|soan papdi)/i.test(combined)) {
    return 'Sweets';
  }
  if (/(snack|chip|crisp|puff|cracker|rusk|toast|cornick|seaweed|namkeen|bhujia|murukku|papad|popcorn|pretzel|roasted nut|peanuts|cashews|trail mix|savory|savoury)/i.test(combined)) {
    return 'Snacks';
  }
  if (/(pantry|rice|basmati|jasmine|noodle|bihon|vermicelli|pasta|flour|atta|besan|suji|sooji|dal|dhal|lentil|legume|pulse|bean|sugar|jaggery|gur|treacle|ghee|butter|cheese|dairy|spread|cooking oil|vegetable oil|coconut oil|baking|grain|oat|cereal)/i.test(combined)) {
    return 'Pantry';
  }

  // Secondary pass through individual category tokens via mapCategoryAndSubcategory
  for (const part of catParts) {
    const mapped = mapCategoryAndSubcategory(part, productName);
    if (mapped.categorySlug && CATEGORY_SLUG_TO_LABEL[mapped.categorySlug]) {
      return CATEGORY_SLUG_TO_LABEL[mapped.categorySlug];
    }
  }
  const byName = mapCategoryAndSubcategory(productName, productName);
  if (byName.categorySlug && CATEGORY_SLUG_TO_LABEL[byName.categorySlug]) {
    return CATEGORY_SLUG_TO_LABEL[byName.categorySlug];
  }

  return 'Pantry';
}

let mockBarcodeLookupProviderForTests = null;

function __setMockBarcodeLookupProviderForTests(fn) {
  mockBarcodeLookupProviderForTests = typeof fn === 'function' ? fn : null;
}

const APPROVED_CATEGORIES = [
  'Sweets',
  'Snacks',
  'Pantry',
  'Drinks',
  'Canned & Jarred Goods',
  'Sauce & Seasoning',
  'Instant Foods'
];

function extractJsonObjectFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Use OpenAI (ChatGPT) with live web search (Responses API) or JSON Chat Completions
 * to verify a barcode and extract Product Name, Brand/Producer, Country of Origin,
 * Ingredients, and Category from the 7 approved Dinu Market categories.
 */
async function lookupBarcodeWithChatGPT(barcode, externalHint = null) {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return null;

  const model = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  const hintBlock = externalHint
    ? `\nReference data retrieved from public barcode registries (verify and enrich if incomplete):\n${JSON.stringify(externalHint)}`
    : '';

  const prompt = `You are a grocery product barcode verification assistant for DINU MARKET.
Verify whether barcode "${barcode}" belongs to a real retail grocery product.${hintBlock}

If the barcode is invalid, fabricated, or cannot be verified as a real product, respond ONLY with:
{"verified": false}

If verified, respond ONLY with a single valid JSON object (no markdown fences) containing:
{
  "verified": true,
  "product_name": "Full product name including size/weight if known",
  "brand": "Producer or brand name",
  "country_of_origin": "Official English country name (e.g. India, Thailand, Sri Lanka, Philippines, Japan, etc.)",
  "ingredients": "Full ingredients list as a comma-separated string, or empty string if unavailable",
  "category": "EXACTLY one of: Sweets | Snacks | Pantry | Drinks | Canned & Jarred Goods | Sauce & Seasoning | Instant Foods"
}`;

  // Attempt 1: OpenAI Responses API with live web_search_preview so ChatGPT can verify any barcode live
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        tools: [{ type: 'web_search_preview' }],
        input: prompt
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      let outputText = data.output_text || '';
      if (!outputText && Array.isArray(data.output)) {
        for (const item of data.output) {
          if (item.type === 'message' && Array.isArray(item.content)) {
            for (const c of item.content) {
              if (c.text) outputText += c.text;
            }
          }
        }
      }
      const parsed = extractJsonObjectFromText(outputText);
      if (parsed && typeof parsed.verified === 'boolean') {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[ChatGPT Responses API Barcode Lookup]:', err.message);
  }

  // Attempt 2: Fallback to OpenAI Chat Completions API (structured json_object)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: 'You verify grocery barcodes and return strict JSON only.'
          },
          { role: 'user', content: prompt }
        ]
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      const content = data?.choices?.[0]?.message?.content || '';
      const parsed = extractJsonObjectFromText(content);
      if (parsed && typeof parsed.verified === 'boolean') {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[ChatGPT Chat Completions Barcode Lookup]:', err.message);
  }

  return null;
}

/**
 * Verify a barcode using ChatGPT (when OPENAI_API_KEY is configured) alongside Open Food Facts,
 * UPCItemDB, and existing Supabase `"Product lists"` records, returning normalized Product Name,
 * Brand/Producer, Country of Origin, Ingredients, and one of the 7 approved categories.
 */
async function lookupProductByBarcode(rawBarcode) {
  const barcode = String(rawBarcode || '').replace(/[\s-]+/g, '').trim();
  if (!/^\d{8,14}$/.test(barcode)) {
    return { found: false, barcode, reason: 'Invalid barcode format' };
  }

  if (mockBarcodeLookupProviderForTests) {
    return mockBarcodeLookupProviderForTests(barcode);
  }

  let registryProduct = null;
  let registrySource = '';

  // 1. Gather public barcode registry data (Open Food Facts v2)
  try {
    const offUrl = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,generic_name,generic_name_en,brands,brand_owner,manufacturer,categories,categories_tags,countries,countries_tags,origins,origins_tags,manufacturing_places,manufacturing_places_tags,ingredients_text,ingredients_text_en,ingredients,quantity`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(offUrl, {
      headers: { 'User-Agent': 'DinuMarketAdmin/1.0 (+https://dinumarket.co.il)' },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = await resp.json();
      if (data && data.status === 1 && data.product) {
        const p = data.product;
        const baseName = String(p.product_name_en || p.product_name || p.generic_name_en || p.generic_name || '').trim();
        const qty = String(p.quantity || '').trim();
        const fullName = baseName
          ? qty && !baseName.toLowerCase().includes(qty.toLowerCase())
            ? `${baseName} (${qty})`
            : baseName
          : '';
        if (fullName) {
          const originCandidates = [
            p.origins,
            Array.isArray(p.origins_tags) ? p.origins_tags.join(', ') : '',
            p.manufacturing_places,
            Array.isArray(p.manufacturing_places_tags) ? p.manufacturing_places_tags.join(', ') : '',
            p.countries,
            Array.isArray(p.countries_tags) ? p.countries_tags.join(', ') : ''
          ];
          const rawCats = [
            p.categories || '',
            Array.isArray(p.categories_tags) ? p.categories_tags.join(', ') : ''
          ]
            .filter(Boolean)
            .join(', ');
          const brand = String(p.brands || p.brand_owner || p.manufacturer || '')
            .split(',')[0]
            .trim();
          let ingredients = String(p.ingredients_text_en || p.ingredients_text || '').trim();
          if (!ingredients && Array.isArray(p.ingredients) && p.ingredients.length > 0) {
            ingredients = p.ingredients
              .map((ing) => String(ing?.text || '').trim())
              .filter(Boolean)
              .join(', ');
          }

          registrySource = 'openfoodfacts';
          registryProduct = {
            barcode,
            product_name: fullName,
            category: normalizeCategoryFromLookup(rawCats, fullName, ingredients),
            country_of_origin: normalizeCountryNameFromLookup(originCandidates, barcode),
            brand,
            supplier: brand,
            ingredients
          };
        }
      }
    }
  } catch (err) {
    console.warn('[Barcode Lookup - OpenFoodFacts]:', err.message);
  }

  // 2. Fallback / Enrichment: UPCItemDB public trial endpoint
  if (!registryProduct || !registryProduct.brand) {
    try {
      const upcUrl = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(upcUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'DinuMarketAdmin/1.0' },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json();
        const item = Array.isArray(data?.items) ? data.items[0] : null;
        if (item && item.title) {
          if (!registryProduct) {
            const title = String(item.title).trim();
            const desc = String(item.description || '').trim();
            const brand = String(item.brand || '').trim();
            registrySource = 'upcitemdb';
            registryProduct = {
              barcode,
              product_name: title,
              category: normalizeCategoryFromLookup(item.category || '', title, desc),
              country_of_origin: normalizeCountryNameFromLookup('', barcode),
              brand,
              supplier: brand,
              ingredients: desc
            };
          } else {
            if (!registryProduct.brand && item.brand) {
              registryProduct.brand = String(item.brand).trim();
              registryProduct.supplier = registryProduct.brand;
            }
            if (!registryProduct.ingredients && item.description) {
              registryProduct.ingredients = String(item.description).trim();
            }
          }
        }
      }
    } catch (err) {
      console.warn('[Barcode Lookup - UPCItemDB]:', err.message);
    }
  }

  // 3. Primary ChatGPT Verification & Enrichment (when OPENAI_API_KEY is configured)
  const chatGptResult = await lookupBarcodeWithChatGPT(barcode, registryProduct);
  if (chatGptResult) {
    if (!chatGptResult.verified || !chatGptResult.product_name) {
      // If ChatGPT explicitly says unverified and no registry record exists, reject barcode
      if (!registryProduct) {
        return { found: false, barcode, source: 'chatgpt', reason: 'Barcode could not be verified by ChatGPT' };
      }
    } else {
      const gptName = String(chatGptResult.product_name || registryProduct?.product_name || '').trim();
      const gptBrand = String(chatGptResult.brand || chatGptResult.producer || registryProduct?.brand || '').trim();
      const gptIngredients = String(chatGptResult.ingredients || registryProduct?.ingredients || '').trim();
      const gptCountry = normalizeCountryNameFromLookup(
        [chatGptResult.country_of_origin, registryProduct?.country_of_origin],
        barcode
      );
      const rawGptCat = String(chatGptResult.category || '').trim();
      const gptCategory = APPROVED_CATEGORIES.includes(rawGptCat)
        ? rawGptCat
        : normalizeCategoryFromLookup(rawGptCat, gptName, gptIngredients);

      return {
        found: true,
        source: 'chatgpt',
        barcode,
        product: {
          barcode,
          product_name: gptName,
          category: gptCategory,
          country_of_origin: gptCountry,
          brand: gptBrand,
          supplier: gptBrand,
          ingredients: gptIngredients
        }
      };
    }
  }

  if (registryProduct) {
    return {
      found: true,
      source: registrySource,
      barcode,
      product: registryProduct
    };
  }

  // 4. Fallback: Existing Supabase `"Product lists"` catalogue match by `"Bar Code"`
  try {
    const cat = await fetchSupabaseCatalogue();
    const existing = cat.products.find((p) => String(p.barcode_ean || '').replace(/[\s-]+/g, '') === barcode);
    if (existing) {
      return {
        found: true,
        source: 'supabase',
        barcode,
        product: {
          barcode,
          product_name: existing.title,
          category: normalizeCategoryFromLookup(existing.raw_category || existing.category_slug, existing.title, existing.ingredients),
          country_of_origin: normalizeCountryNameFromLookup(
            existing.raw_country || REGION_SLUG_TO_COUNTRY_LABEL[existing.region_slug] || '',
            barcode
          ),
          brand: existing.vendor_brand || '',
          supplier: existing.vendor_brand || '',
          ingredients: existing.ingredients || ''
        }
      };
    }
  } catch {
    // Ignore local catalogue fallback errors
  }

  return { found: false, barcode, reason: 'Barcode not found in product databases' };
}

/**
 * Upload a product image (from base64 data URL or raw Buffer) to Supabase Storage bucket `"Product Images"`
 * using a filename that includes the product's barcode, and return its public URL.
 */
async function uploadProductImageToSupabase({ barcode, productName = '', originalFileName = '', dataUrl = '' }) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const cleanBarcode = String(barcode || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanBarcode) {
    throw new Error('Barcode is required for image upload filename.');
  }

  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image upload payload. Please upload a valid PNG, JPEG, or WebP image.');
  }

  const mimeType = match[1].toLowerCase();
  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif'
  };
  const ext = extMap[mimeType] || 'png';
  const fileBuffer = Buffer.from(match[2], 'base64');
  if (fileBuffer.length === 0 || fileBuffer.length > 10 * 1024 * 1024) {
    throw new Error('Image size must be between 1 byte and 10 MB.');
  }

  // Build clean filename that ALWAYS includes the barcode
  const rawBase = String(productName || path.parse(originalFileName || 'product').name || 'product')
    .replace(/[^a-zA-Z0-9\s()-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

  const objectFileName = rawBase ? `${rawBase} - ${cleanBarcode}.${ext}` : `product-${cleanBarcode}.${ext}`;

  const writeSb = getSupabaseClient({ useServiceRole: Boolean(SUPABASE_SERVICE_ROLE_KEY) });
  const { error: uploadErr } = await writeSb.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .upload(objectFileName, fileBuffer, {
      contentType: mimeType,
      upsert: true
    });

  if (uploadErr) {
    throw new Error(
      `Supabase Storage upload failed: ${uploadErr.message}. Ensure SUPABASE_SERVICE_ROLE_KEY is configured in Website/.env or Storage upload policies are enabled for "${SUPABASE_STORAGE_BUCKET}".`
    );
  }

  const { data: pubData } = writeSb.storage.from(SUPABASE_STORAGE_BUCKET).getPublicUrl(objectFileName);
  return {
    fileName: objectFileName,
    publicUrl: pubData?.publicUrl || ''
  };
}

async function adminCreateSupabaseProduct(payload = {}) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const barcode = String(payload.barcode || payload.barcode_ean || '').replace(/[\s-]+/g, '').trim();
  const productName = String(payload.product_name || payload.title || '').trim();
  if (!productName) {
    throw new Error('Product Name is required.');
  }

  let finalImageLink = String(payload.image_link || payload.primary_image_url || '').trim() || null;

  // If an image file (dataUrl) was submitted with the form, upload it to Supabase Storage first
  if (payload.image_data_url) {
    const uploaded = await uploadProductImageToSupabase({
      barcode: barcode || String(Date.now()),
      productName,
      originalFileName: payload.image_file_name || '',
      dataUrl: payload.image_data_url
    });
    finalImageLink = uploaded.publicUrl;
  }

  const writeSb = getSupabaseClient({ useServiceRole: Boolean(SUPABASE_SERVICE_ROLE_KEY) });
  const rawCategory = String(payload.category || payload.category_slug || '').trim();
  const categoryLabel = CATEGORY_SLUG_TO_LABEL[rawCategory] || rawCategory || 'Pantry';
  const rawCountry = String(payload.country_of_origin || payload.region_slug || '').trim();
  const countryLabel = REGION_SLUG_TO_COUNTRY_LABEL[rawCountry] || rawCountry || 'India';
  const priceVal = Number(payload.price ?? payload.price_ils ?? 0);
  const costVal =
    payload.cost !== undefined && payload.cost !== '' && payload.cost !== null ? Number(payload.cost) : null;
  const stockVal = Math.max(0, parseInt(payload.items_in_stock ?? payload.stock_quantity ?? 0, 10));

  const insertRow = {
    'Bar Code': barcode || null,
    'Product Name': productName,
    Category: categoryLabel,
    'Country of Origin': countryLabel,
    Supplier: String(payload.brand || payload.supplier || payload.vendor_brand || 'Dinu Market').trim(),
    Price: Number.isFinite(priceVal) ? Number(priceVal.toFixed(2)) : 0,
    Cost: costVal !== null && Number.isFinite(costVal) ? Number(costVal.toFixed(2)) : null,
    'Items in Stock': Number.isFinite(stockVal) ? stockVal : 0,
    'Items Sold': 0,
    'Image Link': finalImageLink,
    Ingredients: String(payload.ingredients || payload.description || '').trim() || null
  };

  const { data, error } = await writeSb
    .from(SUPABASE_PRODUCTS_TABLE)
    .insert(insertRow)
    .select(PUBLIC_PRODUCT_COLUMNS)
    .single();

  if (error) {
    throw new Error(
      `Supabase insert failed: ${error.message}. If RLS is blocking inserts, add SUPABASE_SERVICE_ROLE_KEY in Website/.env.`
    );
  }
  invalidateSupabaseCatalogueCache();
  return mapSupabaseRowToProduct(data, null, writeSb);
}

async function adminUpdateSupabaseProduct(id, payload = {}) {
  if (!SUPABASE_SERVICE_ROLE_KEY || !isSupabaseConfigured()) {
    throw new Error(
      'Direct catalogue updates from the website Admin Dashboard require SUPABASE_SERVICE_ROLE_KEY on the server. Edit rows directly in Supabase "Product lists" or set SUPABASE_SERVICE_ROLE_KEY.'
    );
  }
  const adminSb = getSupabaseClient({ useServiceRole: true });
  const idVal = /^\d+$/.test(String(id)) ? Number(id) : id;
  const patch = {};
  if (payload.title !== undefined) patch['Product Name'] = payload.title;
  if (payload.price_ils !== undefined) patch['Price'] = Math.max(0, Number(payload.price_ils));
  if (payload.stock_quantity !== undefined) patch['Items in Stock'] = Math.max(0, parseInt(payload.stock_quantity, 10));
  if (payload.status === 'archived') patch['Items in Stock'] = 0;

  const { data, error } = await adminSb
    .from(SUPABASE_PRODUCTS_TABLE)
    .update(patch)
    .eq('id', idVal)
    .select(PUBLIC_PRODUCT_COLUMNS)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase update failed: ${error.message}`);
  }
  invalidateSupabaseCatalogueCache();
  return data ? mapSupabaseRowToProduct(data, null, adminSb) : null;
}

async function adminDeleteSupabaseProduct(id) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }
  const writeSb = getSupabaseClient({ useServiceRole: Boolean(SUPABASE_SERVICE_ROLE_KEY) });
  const idVal = /^\d+$/.test(String(id)) ? Number(id) : id;
  const { error } = await writeSb.from(SUPABASE_PRODUCTS_TABLE).delete().eq('id', idVal);
  if (error) {
    throw new Error(
      `Supabase delete failed: ${error.message}. If RLS is blocking deletes, add SUPABASE_SERVICE_ROLE_KEY in Website/.env.`
    );
  }
  invalidateSupabaseCatalogueCache();
  return true;
}

module.exports = {
  SUPABASE_URL,
  SUPABASE_PRODUCTS_TABLE,
  SUPABASE_STORAGE_BUCKET,
  PUBLIC_PRODUCT_COLUMNS,
  PLACEHOLDER_IMAGE_URL,
  isSupabaseConfigured,
  getSupabaseClient,
  getPublicRealtimeConfig,
  resolveSupabaseImageLink,
  mapCountryToRegionSlug,
  mapCategoryAndSubcategory,
  extractSizeAndWeight,
  mapSupabaseRowToProduct,
  fetchSupabaseCatalogue,
  getSupabaseProductByIdOrSlug,
  deductSupabaseStockAfterOrder,
  invalidateSupabaseCatalogueCache,
  lookupProductByBarcode,
  uploadProductImageToSupabase,
  adminCreateSupabaseProduct,
  adminUpdateSupabaseProduct,
  adminDeleteSupabaseProduct,
  __setMockRowsProviderForTests,
  __setMockBarcodeLookupProviderForTests
};
