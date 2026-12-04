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
        if (process.env[key] === undefined || (process.env[key] === '' && val !== '')) {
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
  '"Special Price"',
  '"Items in Stock"',
  '"Items Sold"',
  '"Image Link"',
  '"Ingredients"',
  '"Volume-Weight"'
].join(',');

/**
 * Full admin columns (includes internal `"Cost"`).
 * Strictly restricted to RBAC-protected `/api/admin/*` endpoints.
 */
const ADMIN_PRODUCT_COLUMNS = [
  'id',
  '"Bar Code"',
  '"Product Name"',
  '"Category"',
  '"Country of Origin"',
  '"Supplier"',
  '"Price"',
  '"Special Price"',
  '"Cost"',
  '"Items in Stock"',
  '"Items Sold"',
  '"Image Link"',
  '"Ingredients"',
  '"Volume-Weight"'
].join(',');

/**
 * In-flight barcode write mutex to prevent simultaneous duplicate product submissions.
 */
const inFlightBarcodes = new Set();
let mockAdminProductStoreForTests = null;

/**
 * Normalise a barcode strictly as a string, preserving all leading zeros.
 * Strips surrounding whitespace and internal spaces/hyphens only.
 */
function normalizeBarcodeString(rawBarcode) {
  if (rawBarcode === null || rawBarcode === undefined) return '';
  return String(rawBarcode).trim().replace(/[\s-]+/g, '');
}

/**
 * Compute canonical equivalence keys for a barcode string without merging unrelated barcodes:
 * - Exact normalised string (preserves leading zeros)
 * - UPC-A (12 digits) <-> EAN-13 (13 digits with leading '0')
 * - Numeric-column leading-zero equivalence (handles legacy bigint rows in Supabase that stripped leading zeros)
 */
function getEquivalentBarcodeCandidates(rawBarcode) {
  const norm = normalizeBarcodeString(rawBarcode);
  if (!norm) return [];
  const candidates = new Set([norm]);
  if (/^\d+$/.test(norm)) {
    if (norm.length === 12) {
      candidates.add(`0${norm}`);
    } else if (norm.length === 13 && norm.startsWith('0')) {
      candidates.add(norm.slice(1));
    }
    const stripped = norm.replace(/^0+/, '');
    if (stripped && stripped !== norm && norm.length <= 14) {
      candidates.add(stripped);
    }
  }
  return Array.from(candidates);
}

/**
 * Determine whether two barcodes represent the exact same product barcode
 * (exact string match, UPC-A/EAN-13 leading-zero equivalence, or bigint-stripped leading-zero equivalence).
 */
function areBarcodesEquivalent(rawA, rawB) {
  const a = normalizeBarcodeString(rawA);
  const b = normalizeBarcodeString(rawB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    if ((a.length === 12 && b === `0${a}`) || (b.length === 12 && a === `0${b}`)) {
      return true;
    }
    if (a.length <= 14 && b.length <= 14) {
      const sa = a.replace(/^0+/, '');
      const sb = b.replace(/^0+/, '');
      if (sa && sa === sb) return true;
    }
  }
  return false;
}

function acquireBarcodeLock(rawBarcode) {
  const keys = getEquivalentBarcodeCandidates(rawBarcode);
  if (keys.length === 0) return [];
  for (const key of keys) {
    if (inFlightBarcodes.has(key)) {
      const err = new Error('A product with this barcode is already being saved. Please wait and try again.');
      err.statusCode = 409;
      err.code = 'CONCURRENT_DUPLICATE_BARCODE';
      throw err;
    }
  }
  for (const key of keys) {
    inFlightBarcodes.add(key);
  }
  return keys;
}

function releaseBarcodeLock(keys = []) {
  for (const key of keys) {
    inFlightBarcodes.delete(key);
  }
}

function __setMockAdminProductStoreForTests(store) {
  mockAdminProductStoreForTests = store && typeof store === 'object' ? store : null;
  invalidateSupabaseCatalogueCache();
}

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
  if (!cleaned) return NaN;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : NaN;
}

/**
 * Single centralized reusable pricing function (Rules 1 & 2):
 * - If Special Price is a valid positive numerical value (> 0), it overrides regular Price
 *   as the effective selling price.
 * - If Special Price is NULL, empty, zero, negative, or invalid, regular Price is used.
 * - Strikethrough / savings indicators (`compareAtPrice`, `discountPercent`) are ONLY set
 *   when Special Price is strictly lower than regular Price (never misleading when >= regular).
 */
function resolveEffectivePricing(rawRegularPrice, rawSpecialPrice) {
  const parsedReg = parseNumericPrice(rawRegularPrice);
  const regularPrice = Number.isFinite(parsedReg) && parsedReg >= 0 ? Number(parsedReg.toFixed(2)) : 0;

  const parsedSpecial = parseNumericPrice(rawSpecialPrice);
  const hasValidSpecial = Number.isFinite(parsedSpecial) && parsedSpecial > 0;
  const specialPrice = hasValidSpecial ? Number(parsedSpecial.toFixed(2)) : null;

  const effectivePrice = hasValidSpecial ? specialPrice : regularPrice;
  const hasGenuineDiscount = hasValidSpecial && regularPrice > 0 && specialPrice < regularPrice;
  const compareAtPrice = hasGenuineDiscount ? regularPrice : null;
  const discountPercent = hasGenuineDiscount
    ? Math.max(1, Math.round(((regularPrice - specialPrice) / regularPrice) * 100))
    : 0;

  return {
    regularPrice,
    specialPrice,
    hasSpecialPrice: hasValidSpecial,
    effectivePrice,
    compareAtPrice,
    discountPercent
  };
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
  const rawVolumeWeight = row?.['Volume-Weight'] !== null && row?.['Volume-Weight'] !== undefined ? String(row['Volume-Weight']).trim() : '';
  const rawImageLink = row?.['Image Link'];

  const priceIls = parseNumericPrice(row?.['Price']);
  const rawSpecialPrice = row?.['Special Price'] !== undefined ? row['Special Price'] : row?.['Special Price (₪)'];
  const pricing = resolveEffectivePricing(row?.['Price'], rawSpecialPrice);
  const stockQtyRaw = parseNumericPrice(row?.['Items in Stock']);
  const stockQuantity = Number.isFinite(stockQtyRaw) && stockQtyRaw >= 0
    ? Math.round(stockQtyRaw)
    : 0;
  const soldRaw = row?.['Items Sold'];
  const salesCount = soldRaw !== null && soldRaw !== undefined && !Number.isNaN(Number(soldRaw))
    ? Math.max(0, Math.floor(Number(soldRaw)))
    : 0;

  const regionSlug = mapCountryToRegionSlug(rawCountry);
  const { categorySlug, subcategorySlug } = mapCategoryAndSubcategory(rawCategory, rawTitle);
  const { sizeLabel, netWeightGrams, unitMeasureType } = extractSizeAndWeight(rawVolumeWeight || rawTitle);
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

  const safePrice = pricing.effectivePrice;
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
    price_ils: pricing.effectivePrice,
    regular_price_ils: pricing.regularPrice,
    special_price_ils: pricing.specialPrice,
    has_special_price: pricing.hasSpecialPrice,
    price_per_100_ils: pricePer100,
    compare_at_price_ils: pricing.compareAtPrice,
    discount_percent: pricing.discountPercent,
    size_label: rawVolumeWeight || sizeLabel || '',
    volume_weight: rawVolumeWeight,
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
 * Normalize a verified country name returned by live web research or product registries.
 * Strictly NEVER infers country of manufacture from the barcode prefix!
 */
const COUNTRY_ALIAS_MAP = {
  usa: 'United States',
  us: 'United States',
  'united states of america': 'United States',
  'ארצות הברית': 'United States',
  uk: 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  'בריטניה': 'United Kingdom',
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
  prc: 'China',
  'סין': 'China',
  'צרפת': 'France',
  'ישראל': 'Israel',
  'יפן': 'Japan',
  'איטליה': 'Italy',
  'גרמניה': 'Germany',
  'ספרד': 'Spain'
};

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function normalizeCountryNameFromLookup(rawValues) {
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

    // Prefer exact match to one of the 4 core regions if listed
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
  return null;
}

/**
 * Strictly classify a product from barcode lookup into one of the 7 approved Dinu Market categories:
 * Sweets, Snacks, Pantry, Drinks, Canned & Jarred Goods, Sauce & Seasoning, Instant Foods.
 * Returns `null` if no reliable category match exists (never fabricates).
 */
function normalizeCategoryFromLookup(rawCategories, productName = '', ingredients = '') {
  const catParts = String(rawCategories || '')
    .split(',')
    .map((s) => s.replace(/^[a-z]{2}:/i, '').replace(/-/g, ' ').trim())
    .filter(Boolean);

  const combined = `${productName} ${catParts.join(' ')} ${ingredients}`.toLowerCase();
  if (!combined.trim()) return null;

  if (/(instant noodle|cup noodle|ramen|pancit canton|lucky me|mama noodle|yum yum|maggi noodle|ready[- ]to[- ]eat|instant soup|instant meal|hot pot|kottu)/i.test(combined)) {
    return 'Instant Foods';
  }
  if (/(soy sauce|fish sauce|oyster sauce|chili sauce|hot sauce|sriracha|sweet chili|ketchup|vinegar|curry paste|masala|spice|seasoning|condiment|sambol|bagoong|chutney|dipping sauce|dressing|marinade|teriyaki|hoisin|tamarind paste|garlic paste|ginger paste)/i.test(combined)) {
    return 'Sauce & Seasoning';
  }
  if (/(canned|jarred|tinned|\btin\b|\bjar\b|sardine|tuna|corned beef|luncheon meat|pickle|achar|achcharu|macapuno|in syrup|gulab jamun|coconut milk|coconut cream|preserved fruit|bamboo shoot)/i.test(combined)) {
    return 'Canned & Jarred Goods';
  }
  if (/(beverage|drink|beer|wheat beer|biere|lager|ale|wine|cider|\btea\b|chai|coffee|juice|nectar|soda|sparkling|energy drink|coconut water|soy milk|milk drink|milo|nestomalt|horlicks|sharbat|rooh afza|syrup drink|iced tea|water)/i.test(combined)) {
    return 'Drinks';
  }
  if (/(sweet|dessert|candy|candies|chocolate|cookie|biscuit|wafer|cake|mithai|mochi|jelly|jellies|halwa|toffee|fudge|confectionery|marshmallow|pastry|pastries|barfi|laddu|soan papdi)/i.test(combined)) {
    return 'Sweets';
  }
  if (/(snack|chip|crisp|puff|cracker|rusk|toast|cornick|seaweed|namkeen|bhujia|murukku|papad|popcorn|pretzel|roasted nut|peanuts|cashews|trail mix|savory|savoury)/i.test(combined)) {
    return 'Snacks';
  }
  if (/(pantry|rice|basmati|jasmine|noodle|bihon|vermicelli|pasta|flour|mehl|vollkornmehl|atta|besan|suji|sooji|dal|dhal|lentil|legume|pulse|bean|sugar|jaggery|gur|treacle|ghee|butter|cheese|dairy|spread|cooking oil|vegetable oil|coconut oil|baking|grain|oat|cereal)/i.test(combined)) {
    return 'Pantry';
  }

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

  return null;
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

let mockBarcodeLookupProviderForTests = null;

function __setMockBarcodeLookupProviderForTests(fn) {
  mockBarcodeLookupProviderForTests = typeof fn === 'function' ? fn : null;
}

/**
 * Validate an external image URL safely (HTTPS only, blocks SSRF private/loopback hosts,
 * and confirms HTTP 200 with image/* Content-Type).
 */
async function validateExternalImageUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === '::1' ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(parsed.toString(), {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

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

const BARCODE_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'barcode',
    'found',
    'product_name',
    'brand',
    'producer',
    'country',
    'ingredients',
    'category',
    'image_url',
    'sources',
    'unverified_fields'
  ],
  properties: {
    barcode: { type: 'string' },
    found: { type: 'boolean' },
    product_name: { type: ['string', 'null'] },
    brand: { type: ['string', 'null'] },
    producer: { type: ['string', 'null'] },
    country: { type: ['string', 'null'] },
    ingredients: { type: ['string', 'null'] },
    category: {
      type: ['string', 'null'],
      enum: [...APPROVED_CATEGORIES, null]
    },
    image_url: { type: ['string', 'null'] },
    sources: { type: 'array', items: { type: 'string' } },
    unverified_fields: { type: 'array', items: { type: 'string' } }
  }
};

/**
 * Use OpenAI Responses API with GA `web_search` tool + strict `json_schema` Structured Outputs
 * to perform actual live internet research across manufacturer, retailer, supermarket, importer,
 * and barcode database pages.
 */
async function lookupBarcodeWithChatGPT(barcode, externalEvidence = null) {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 0,
      errorCode: 'missing_api_key',
      errorMessage: 'OPENAI_API_KEY is not configured on the server.'
    };
  }

  const model = (process.env.OPENAI_MODEL || 'gpt-4.1-mini').trim();
  const evidenceBlock =
    externalEvidence && (externalEvidence.registryHint || (externalEvidence.webSnippets && externalEvidence.webSnippets.length > 0))
      ? `\nInitial evidence gathered from live public endpoints (verify via web_search and expand from manufacturer/supermarket/retailer sites):\n${JSON.stringify(externalEvidence).slice(0, 3000)}`
      : '';

  const prompt = `Perform live internet research using the web_search tool for retail grocery barcode "${barcode}" (preserve leading zeros).
Search multiple relevant sources: Google-indexed product listings, manufacturer websites, online supermarkets (including Israeli, Indian, Thai, Sri Lankan, Filipino, European, and US retailers), Open Food Facts, and public barcode databases.
Do NOT stop if the product is missing from one barcode database.
Do NOT infer Country of Origin solely from the barcode prefix.
Do NOT fabricate any missing product details, ingredients, countries of origin, or image URLs — return null for any field you cannot verify from live search results and list its field name in "unverified_fields".

If no real product can be verified for barcode "${barcode}", set "found": false and all nullable fields to null.
If verified, assign "category" strictly to one of:
Sweets, Snacks, Pantry, Drinks, Canned & Jarred Goods, Sauce & Seasoning, Instant Foods (or null if uncertain).
Include all supporting source URLs in "sources".${evidenceBlock}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        tools: [{ type: 'web_search', search_context_size: 'medium' }],
        text: {
          format: {
            type: 'json_schema',
            name: 'barcode_product_research',
            strict: true,
            schema: BARCODE_RESPONSE_JSON_SCHEMA
          }
        },
        input: prompt
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    const rawBody = await resp.text();
    let data = null;
    try {
      data = JSON.parse(rawBody);
    } catch {
      // Non-JSON response
    }

    if (!resp.ok) {
      const errCode = data?.error?.code || data?.error?.type || `http_${resp.status}`;
      const errMsg = data?.error?.message || rawBody.slice(0, 300) || `OpenAI API returned HTTP ${resp.status}`;
      console.error(`[OpenAI Responses API Error] HTTP ${resp.status} (${errCode}): ${errMsg}`);
      return {
        ok: false,
        status: resp.status,
        model,
        errorCode: errCode,
        errorMessage: errMsg
      };
    }

    const outputs = Array.isArray(data?.output) ? data.output : [];
    const webSearchCalls = outputs.filter((o) => o.type === 'web_search_call');
    const citationUrls = [];
    let outputText = data?.output_text || '';

    for (const item of outputs) {
      if (item.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (!data?.output_text && c.text) outputText += c.text;
          if (Array.isArray(c.annotations)) {
            for (const ann of c.annotations) {
              if (ann.type === 'url_citation' && ann.url) {
                citationUrls.push(ann.url);
              }
            }
          }
        }
      }
    }

    const parsed = extractJsonObjectFromText(outputText);
    if (!parsed || typeof parsed.found !== 'boolean') {
      return {
        ok: false,
        status: 502,
        model,
        errorCode: 'invalid_structured_output',
        errorMessage: 'OpenAI Responses API returned unparseable JSON.'
      };
    }

    return {
      ok: true,
      status: 200,
      model,
      webSearchExecuted: webSearchCalls.length > 0,
      webSearchCallsCount: webSearchCalls.length,
      usage: data?.usage || null,
      citationUrls,
      parsed
    };
  } catch (err) {
    console.error('[OpenAI Responses API Exception]:', err.message);
    return {
      ok: false,
      status: 0,
      model,
      errorCode: err.name === 'AbortError' ? 'timeout' : 'network_error',
      errorMessage: err.message
    };
  }
}

/**
 * Live public web search via DuckDuckGo HTML endpoint (no API key required)
 * to gather real retailer, supermarket, importer, and manufacturer URLs & snippets for a barcode.
 */
async function searchLiveWebSnippetsForBarcode(barcode) {
  const results = [];
  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(`"${barcode}"`)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(ddgUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html'
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!resp.ok) return results;
    const html = await resp.text();
    const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippets = [];
    let sm;
    while ((sm = snippetRegex.exec(html)) !== null) {
      snippets.push(decodeHtmlEntities(sm[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim());
    }

    let lm;
    let idx = 0;
    while ((lm = linkRegex.exec(html)) !== null && results.length < 6) {
      let href = lm[1].replace(/&amp;/g, '&');
      try {
        const u = new URL(href, 'https://duckduckgo.com');
        const uddg = u.searchParams.get('uddg');
        if (uddg) href = decodeURIComponent(uddg);
      } catch {
        // Keep href as-is
      }
      const title = decodeHtmlEntities(lm[2].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      if (/^https?:\/\//i.test(href) && title) {
        results.push({
          title,
          url: href,
          snippet: snippets[idx] || ''
        });
      }
      idx++;
    }
  } catch (err) {
    console.warn('[Live Web Snippet Search]:', err.message);
  }
  return results;
}

/**
 * Query Open Food Facts & Open Products Facts v2 in parallel for structured grocery data.
 */
async function queryOpenFoodRegistries(barcode) {
  const endpoints = [
    {
      name: 'openfoodfacts',
      api: `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,generic_name,generic_name_en,brands,brand_owner,manufacturer,categories,categories_tags,countries,countries_tags,origins,origins_tags,manufacturing_places,manufacturing_places_tags,ingredients_text,ingredients_text_en,ingredients,quantity,image_front_url`,
      page: `https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`
    },
    {
      name: 'openproductsfacts',
      api: `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,product_name_en,brands,categories,origins,countries,ingredients_text,quantity,image_front_url`,
      page: `https://world.openproductsfacts.org/product/${encodeURIComponent(barcode)}`
    }
  ];

  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      const resp = await fetch(ep.api, {
        headers: { 'User-Agent': 'DinuMarketAdmin/1.0 (+https://dinumarket.co.il)' },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!resp.ok) continue;
      const data = await resp.json();
      if (data && data.status === 1 && data.product) {
        const p = data.product;
        const baseName = String(p.product_name_en || p.product_name || p.generic_name_en || p.generic_name || '').trim();
        const qty = String(p.quantity || '').trim();
        const fullName = baseName
          ? qty && !baseName.toLowerCase().includes(qty.toLowerCase())
            ? `${baseName} (${qty})`
            : baseName
          : null;

        const originCandidates = [
          p.origins,
          Array.isArray(p.origins_tags) ? p.origins_tags.join(', ') : '',
          p.manufacturing_places,
          Array.isArray(p.manufacturing_places_tags) ? p.manufacturing_places_tags.join(', ') : ''
        ];
        const rawCats = [
          p.categories || '',
          Array.isArray(p.categories_tags) ? p.categories_tags.join(', ') : ''
        ]
          .filter(Boolean)
          .join(', ');
        const brand = String(p.brands || '').split(',')[0].trim() || null;
        const producer = String(p.manufacturer || p.brand_owner || '').split(',')[0].trim() || null;
        let ingredients = String(p.ingredients_text_en || p.ingredients_text || '').trim() || null;
        if (!ingredients && Array.isArray(p.ingredients) && p.ingredients.length > 0) {
          ingredients =
            p.ingredients
              .map((ing) => String(ing?.text || '').trim())
              .filter(Boolean)
              .join(', ') || null;
        }

        if (fullName || brand) {
          return {
            sourceName: ep.name,
            sourceUrl: ep.page,
            product_name: fullName,
            brand,
            producer,
            country: normalizeCountryNameFromLookup(originCandidates),
            ingredients,
            category: normalizeCategoryFromLookup(rawCats, fullName || '', ingredients || ''),
            image_url: p.image_front_url || null
          };
        }
      }
    } catch (err) {
      console.warn(`[Barcode Lookup - ${ep.name}]:`, err.message);
    }
  }
  return null;
}

function buildStructuredBarcodeResponse(barcode, fields, meta = {}) {
  const normalized = {
    barcode: String(barcode),
    found: Boolean(fields.found),
    product_name: fields.product_name ? String(fields.product_name).trim() : null,
    brand: fields.brand ? String(fields.brand).trim() : null,
    producer: fields.producer ? String(fields.producer).trim() : null,
    country: fields.country ? String(fields.country).trim() : null,
    ingredients: fields.ingredients ? String(fields.ingredients).trim() : null,
    category: APPROVED_CATEGORIES.includes(fields.category) ? fields.category : null,
    image_url: fields.image_url ? String(fields.image_url).trim() : null,
    sources: Array.from(new Set((fields.sources || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u)))),
    unverified_fields: []
  };

  const trackFields = ['product_name', 'brand', 'producer', 'country', 'ingredients', 'category', 'image_url'];
  const unverifiedSet = new Set(Array.isArray(fields.unverified_fields) ? fields.unverified_fields : []);
  for (const key of trackFields) {
    if (!normalized[key]) unverifiedSet.add(key);
    else unverifiedSet.delete(key);
  }
  normalized.unverified_fields = Array.from(unverifiedSet);

  // Also include backward-compatible `product` object for Admin UI consumers
  return {
    ...normalized,
    live_search_executed: Boolean(meta.liveSearchExecuted),
    search_provider: meta.provider || 'none',
    ai_diagnostics: meta.aiDiagnostics || null,
    product: normalized.found
      ? {
          barcode: normalized.barcode,
          product_name: normalized.product_name || '',
          brand: normalized.brand || normalized.producer || '',
          supplier: normalized.brand || normalized.producer || '',
          producer: normalized.producer || '',
          country_of_origin: normalized.country || '',
          category: normalized.category || '',
          ingredients: normalized.ingredients || '',
          image_url: normalized.image_url || '',
          sources: normalized.sources,
          unverified_fields: normalized.unverified_fields
        }
      : null
  };
}

/**
 * Verify a barcode using live internet research (OpenAI Responses API `web_search` + strict JSON Schema,
 * complemented by Open Food Facts, Open Products Facts, and live web search snippets).
 * Preserves barcodes strictly as strings (including leading zeros) and NEVER fabricates missing fields.
 */
async function lookupProductByBarcode(rawBarcode) {
  const barcode = String(rawBarcode || '').replace(/[\s-]+/g, '').trim();
  if (!/^\d{8,14}$/.test(barcode)) {
    return buildStructuredBarcodeResponse(
      barcode,
      { found: false },
      { provider: 'validation', liveSearchExecuted: false, aiDiagnostics: { errorCode: 'invalid_barcode_format', errorMessage: 'Barcode must be 8 to 14 digits.' } }
    );
  }

  if (mockBarcodeLookupProviderForTests) {
    return mockBarcodeLookupProviderForTests(barcode);
  }

  // Run public registry lookup and live web snippet search in parallel as cross-verification evidence
  const [registryHint, webSnippets] = await Promise.all([
    queryOpenFoodRegistries(barcode),
    searchLiveWebSnippetsForBarcode(barcode)
  ]);

  const livePublicSearchExecuted = Boolean(registryHint || webSnippets.length > 0);

  // 1. Primary: OpenAI Responses API with GA `web_search` tool + strict `json_schema`
  const aiRes = await lookupBarcodeWithChatGPT(barcode, {
    registryHint,
    webSnippets: webSnippets.slice(0, 5)
  });

  if (aiRes && aiRes.ok && aiRes.parsed) {
    const p = aiRes.parsed;
    const combinedSources = [
      ...(Array.isArray(p.sources) ? p.sources : []),
      ...(Array.isArray(aiRes.citationUrls) ? aiRes.citationUrls : []),
      ...(registryHint?.sourceUrl ? [registryHint.sourceUrl] : []),
      ...webSnippets.map((s) => s.url)
    ];

    if (p.found && p.product_name) {
      const candidateImg = p.image_url || registryHint?.image_url || null;
      const validatedImg = candidateImg ? await validateExternalImageUrl(candidateImg) : null;
      const verifiedCategory = APPROVED_CATEGORIES.includes(p.category)
        ? p.category
        : normalizeCategoryFromLookup('', p.product_name, p.ingredients || '');

      return buildStructuredBarcodeResponse(
        barcode,
        {
          found: true,
          product_name: p.product_name,
          brand: p.brand || registryHint?.brand || null,
          producer: p.producer || registryHint?.producer || null,
          country: normalizeCountryNameFromLookup([p.country, registryHint?.country]),
          ingredients: p.ingredients || registryHint?.ingredients || null,
          category: verifiedCategory,
          image_url: validatedImg,
          sources: combinedSources,
          unverified_fields: p.unverified_fields || []
        },
        {
          provider: 'openai_responses_web_search',
          liveSearchExecuted: Boolean(aiRes.webSearchExecuted || livePublicSearchExecuted),
          aiDiagnostics: {
            ok: true,
            model: aiRes.model,
            webSearchCallsCount: aiRes.webSearchCallsCount,
            usage: aiRes.usage
          }
        }
      );
    }

    // OpenAI ran live search and concluded barcode was not found
    if (aiRes.webSearchExecuted && !registryHint && webSnippets.length === 0) {
      return buildStructuredBarcodeResponse(
        barcode,
        { found: false, sources: combinedSources },
        {
          provider: 'openai_responses_web_search',
          liveSearchExecuted: true,
          aiDiagnostics: {
            ok: true,
            model: aiRes.model,
            webSearchCallsCount: aiRes.webSearchCallsCount,
            usage: aiRes.usage
          }
        }
      );
    }
  }

  // 2. Live multi-source fallback when OpenAI is unavailable (e.g. HTTP 429 credit_balance_exhausted)
  const aiDiagnostics = aiRes
    ? {
        ok: false,
        status: aiRes.status,
        model: aiRes.model,
        errorCode: aiRes.errorCode,
        errorMessage: aiRes.errorMessage
      }
    : null;

  if (registryHint || webSnippets.length > 0) {
    const englishWeb = webSnippets.find((s) => /[a-zA-Z]{4,}/.test(s.title)) || webSnippets[0] || null;
    const derivedName =
      (registryHint?.product_name && /[a-zA-Z]{3,}/.test(registryHint.product_name) ? registryHint.product_name : null) ||
      (englishWeb ? englishWeb.title.replace(/\s*[-|•].*$/, '').trim() : null) ||
      registryHint?.product_name ||
      null;

    if (derivedName) {
      const validatedImg = registryHint?.image_url ? await validateExternalImageUrl(registryHint.image_url) : null;
      const snippetText = webSnippets.map((s) => `${s.title} ${s.snippet}`).join(' ');
      const derivedCategory =
        registryHint?.category ||
        normalizeCategoryFromLookup(snippetText, derivedName, registryHint?.ingredients || '');

      return buildStructuredBarcodeResponse(
        barcode,
        {
          found: true,
          product_name: derivedName,
          brand: registryHint?.brand || null,
          producer: registryHint?.producer || null,
          country: registryHint?.country || null,
          ingredients: registryHint?.ingredients || null,
          category: derivedCategory,
          image_url: validatedImg,
          sources: [
            ...(registryHint?.sourceUrl ? [registryHint.sourceUrl] : []),
            ...webSnippets.map((s) => s.url)
          ]
        },
        {
          provider: registryHint ? `${registryHint.sourceName}+live_web` : 'live_web_search',
          liveSearchExecuted: true,
          aiDiagnostics
        }
      );
    }
  }

  return buildStructuredBarcodeResponse(
    barcode,
    { found: false },
    {
      provider: 'none',
      liveSearchExecuted: livePublicSearchExecuted,
      aiDiagnostics
    }
  );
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

  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not loaded on the server. Set SUPABASE_SERVICE_ROLE_KEY in Website/.env (without duplicate empty lines) and restart the server.'
    );
  }
  const writeSb = getSupabaseClient({ useServiceRole: true });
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

async function mapSupabaseAdminRowToEditProduct(row, client = null) {
  const mapped = await mapSupabaseRowToProduct(row, null, client);
  const costRaw = parseNumericPrice(row?.['Cost']);
  return {
    ...mapped,
    barcode: mapped.barcode_ean,
    product_name: String(row?.['Product Name'] ?? mapped.title ?? '').trim(),
    brand: String(row?.['Supplier'] ?? '').trim(),
    supplier: String(row?.['Supplier'] ?? '').trim(),
    category: String(row?.['Category'] ?? '').trim(),
    country_of_origin: String(row?.['Country of Origin'] ?? '').trim(),
    price: mapped.regular_price_ils,
    regular_price_ils: mapped.regular_price_ils,
    special_price_ils: mapped.special_price_ils,
    has_special_price: mapped.has_special_price,
    cost_ils: Number.isFinite(costRaw) && costRaw >= 0 ? costRaw : 0,
    cost: Number.isFinite(costRaw) && costRaw >= 0 ? costRaw : 0,
    items_in_stock: mapped.stock_quantity,
    volume_weight: row?.['Volume-Weight'] !== null && row?.['Volume-Weight'] !== undefined ? String(row['Volume-Weight']).trim() : '',
    image_link: row?.['Image Link'] !== null && row?.['Image Link'] !== undefined ? String(row['Image Link']).trim() : ''
  };
}

/**
 * Fetch all raw admin rows from Supabase `"Product lists"` (or active test store)
 * for authoritative server-side duplicate barcode verification.
 */
async function fetchAllAdminProductRows() {
  if (mockAdminProductStoreForTests && Array.isArray(mockAdminProductStoreForTests.rows)) {
    return { rows: mockAdminProductStoreForTests.rows, client: null };
  }
  if (mockRowsProviderForTests) {
    const rows = await mockRowsProviderForTests();
    return { rows: Array.isArray(rows) ? rows : [], client: null };
  }
  if (!isSupabaseConfigured()) {
    return { rows: [], client: null };
  }

  const client = SUPABASE_SERVICE_ROLE_KEY
    ? getSupabaseClient({ useServiceRole: true })
    : getSupabaseClient();
  const cols = SUPABASE_SERVICE_ROLE_KEY ? ADMIN_PRODUCT_COLUMNS : PUBLIC_PRODUCT_COLUMNS;

  const pageSize = 1000;
  let from = 0;
  let allRows = [];
  while (true) {
    const { data, error } = await client
      .from(SUPABASE_PRODUCTS_TABLE)
      .select(cols)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`Supabase barcode verification query failed: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    allRows = allRows.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return { rows: allRows, client };
}

/**
 * Prefix-based barcode search against Supabase `"Product lists"` for the Admin Dashboard.
 * Retrieves ONLY `id`, `"Bar Code"`, and `"Product Name"` (never full rows or images),
 * preserves leading zeros as strings, sorts ascending, and supports bounded result sets.
 */
async function searchAdminSupabaseBarcodesByPrefix(rawPrefix, { limit = 20 } = {}) {
  const prefix = String(rawPrefix ?? '').replace(/\D/g, '').trim();
  const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 20), 50);

  if (!prefix) {
    return { prefix: '', results: [], total_matches: 0, has_more: false };
  }

  const matchesPrefix = (rowBarcode) => {
    const rawStr = normalizeBarcodeString(rowBarcode);
    if (!rawStr) return false;
    if (rawStr.startsWith(prefix)) return true;
    // Handle legacy numeric/bigint Supabase rows where leading zeros were stripped (e.g. 16229924263 vs 016229924263)
    if (prefix.startsWith('0') && /^\d+$/.test(rawStr) && rawStr.length < 13) {
      const pad12 = rawStr.padStart(12, '0');
      const pad13 = rawStr.padStart(13, '0');
      if (pad12.startsWith(prefix) || pad13.startsWith(prefix)) return true;
    }
    return false;
  };

  const formatAndSlice = (rows) => {
    const matched = [];
    for (const row of rows) {
      if (!matchesPrefix(row?.['Bar Code'])) continue;
      const bcStr = normalizeBarcodeString(row['Bar Code']);
      const displayBarcode =
        prefix.startsWith('0') && !bcStr.startsWith(prefix) && /^\d+$/.test(bcStr) && bcStr.length < 13
          ? (bcStr.padStart(12, '0').startsWith(prefix) ? bcStr.padStart(12, '0') : bcStr.padStart(13, '0'))
          : bcStr;
      matched.push({
        id: String(row?.id ?? row?.Id ?? '').trim(),
        barcode: displayBarcode,
        product_name: String(row?.['Product Name'] ?? '').trim() || `Product #${row?.id ?? ''}`
      });
    }
    matched.sort((a, b) => a.barcode.localeCompare(b.barcode, 'en', { numeric: false }));
    const totalMatches = matched.length;
    return {
      prefix,
      results: matched.slice(0, safeLimit),
      total_matches: totalMatches,
      has_more: totalMatches > safeLimit
    };
  };

  if (mockAdminProductStoreForTests && Array.isArray(mockAdminProductStoreForTests.rows)) {
    if (mockAdminProductStoreForTests.failNextSearch) {
      mockAdminProductStoreForTests.failNextSearch = false;
      const err = new Error('Unable to search the product database. Please try again.');
      err.statusCode = 502;
      throw err;
    }
    return formatAndSlice(mockAdminProductStoreForTests.rows);
  }

  if (mockRowsProviderForTests) {
    const rows = await mockRowsProviderForTests();
    return formatAndSlice(Array.isArray(rows) ? rows : []);
  }

  if (!isSupabaseConfigured()) {
    const err = new Error('Unable to search the product database. Please try again.');
    err.statusCode = 503;
    throw err;
  }

  const client = SUPABASE_SERVICE_ROLE_KEY
    ? getSupabaseClient({ useServiceRole: true })
    : getSupabaseClient();

  const SEARCH_COLS = 'id, "Bar Code", "Product Name"';

  // Primary path: direct PostgreSQL prefix query (uses index when "Bar Code" is TEXT)
  const { data: directData, error: directErr } = await client
    .from(SUPABASE_PRODUCTS_TABLE)
    .select(SEARCH_COLS)
    .ilike('"Bar Code"', `${prefix}%`)
    .order('"Bar Code"', { ascending: true })
    .limit(safeLimit + 1);

  if (!directErr && Array.isArray(directData)) {
    const hasMore = directData.length > safeLimit;
    const sliced = directData.slice(0, safeLimit).map((row) => ({
      id: String(row?.id ?? '').trim(),
      barcode: normalizeBarcodeString(row?.['Bar Code']),
      product_name: String(row?.['Product Name'] ?? '').trim() || `Product #${row?.id ?? ''}`
    }));
    sliced.sort((a, b) => a.barcode.localeCompare(b.barcode, 'en', { numeric: false }));
    return {
      prefix,
      results: sliced,
      total_matches: hasMore ? safeLimit + 1 : sliced.length,
      has_more: hasMore
    };
  }

  // Fallback path when `"Bar Code"` is stored as numeric/bigint in PostgreSQL (PostgREST rejects ILIKE on bigint)
  const isTypeOpError =
    directErr &&
    (directErr.code === '42883' || /operator does not exist|bigint|numeric/i.test(directErr.message || ''));

  if (!isTypeOpError) {
    console.error(`[Supabase Barcode Search Error] code=${directErr?.code || 'ERR'} message=${directErr?.message}`);
    const err = new Error('Unable to search the product database. Please try again.');
    err.statusCode = 502;
    throw err;
  }

  // Fetch ONLY the 3 lightweight columns in pages and filter prefix matches
  const pageSize = 1000;
  let from = 0;
  let lightweightRows = [];
  while (true) {
    const { data, error } = await client
      .from(SUPABASE_PRODUCTS_TABLE)
      .select(SEARCH_COLS)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      console.error(`[Supabase Barcode Search Fallback Error] code=${error.code || 'ERR'} message=${error.message}`);
      const err = new Error('Unable to search the product database. Please try again.');
      err.statusCode = 502;
      throw err;
    }
    if (!data || data.length === 0) break;
    lightweightRows = lightweightRows.concat(data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return formatAndSlice(lightweightRows);
}

/**
 * Fetch all products directly from Supabase `"Product lists"` for the Admin Dashboard
 * (bypasses short-lived public catalogue cache and includes internal `"Cost"`).
 */
async function fetchAdminSupabaseProducts() {
  const { rows, client } = await fetchAllAdminProductRows();
  const products = [];
  for (const row of rows) {
    products.push(await mapSupabaseAdminRowToEditProduct(row, client));
  }
  return products;
}

/**
 * Server-side duplicate barcode check against Supabase `"Product lists"`.
 * Preserves leading zeros as strings and supports UPC-A (12) <-> EAN-13 (13) equivalence.
 * Optionally excludes `excludeProductId` when editing an existing product.
 */
async function findDuplicateSupabaseProductByBarcode(rawBarcode, { excludeProductId = null } = {}) {
  const normalized = normalizeBarcodeString(rawBarcode);
  if (!normalized) return null;

  const { rows, client } = await fetchAllAdminProductRows();
  const excludeStr = excludeProductId !== null && excludeProductId !== undefined ? String(excludeProductId).trim() : null;

  for (const row of rows) {
    const rowId = row?.id ?? row?.Id;
    if (excludeStr !== null && rowId !== undefined && rowId !== null && String(rowId).trim() === excludeStr) {
      continue;
    }
    const rowBarcode = row?.['Bar Code'];
    if (areBarcodesEquivalent(normalized, rowBarcode)) {
      return mapSupabaseAdminRowToEditProduct(row, client);
    }
  }
  return null;
}

/**
 * Retrieve a single product's full admin details (including internal `"Cost"`) from Supabase by ID.
 */
async function adminGetSupabaseProductById(id) {
  const idStr = String(id ?? '').trim();
  if (!idStr) return null;

  if (mockAdminProductStoreForTests && Array.isArray(mockAdminProductStoreForTests.rows)) {
    const found = mockAdminProductStoreForTests.rows.find((r) => String(r?.id ?? r?.Id) === idStr);
    return found ? mapSupabaseAdminRowToEditProduct(found, null) : null;
  }
  if (mockRowsProviderForTests) {
    const rows = await mockRowsProviderForTests();
    const found = (Array.isArray(rows) ? rows : []).find((r) => String(r?.id ?? r?.Id) === idStr);
    return found ? mapSupabaseAdminRowToEditProduct(found, null) : null;
  }

  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const client = SUPABASE_SERVICE_ROLE_KEY
    ? getSupabaseClient({ useServiceRole: true })
    : getSupabaseClient();
  const cols = SUPABASE_SERVICE_ROLE_KEY ? ADMIN_PRODUCT_COLUMNS : PUBLIC_PRODUCT_COLUMNS;
  const idVal = /^\d+$/.test(idStr) ? Number(idStr) : idStr;

  const { data, error } = await client
    .from(SUPABASE_PRODUCTS_TABLE)
    .select(cols)
    .eq('id', idVal)
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase product lookup failed: ${error.message}`);
  }
  if (!data) return null;
  return mapSupabaseAdminRowToEditProduct(data, client);
}

async function adminCreateSupabaseProduct(payload = {}) {
  const barcode = normalizeBarcodeString(payload.barcode || payload.barcode_ean || '');
  const productName = String(payload.product_name || payload.title || '').trim();
  if (!productName) {
    const err = new Error('Product Name is required.');
    err.statusCode = 400;
    throw err;
  }

  const lockKeys = acquireBarcodeLock(barcode);
  try {
    // Authoritative server-side duplicate check immediately before upload/insert
    if (barcode) {
      const existing = await findDuplicateSupabaseProductByBarcode(barcode);
      if (existing) {
        const err = new Error('A product with this barcode already exists in the product database.');
        err.statusCode = 409;
        err.code = 'DUPLICATE_BARCODE';
        err.existing_product = existing;
        throw err;
      }
    }

    const rawCategory = String(payload.category || payload.category_slug || '').trim();
    const categoryLabel = CATEGORY_SLUG_TO_LABEL[rawCategory] || rawCategory || 'Pantry';
    const rawCountry = String(payload.country_of_origin || payload.region_slug || '').trim();
    const countryLabel = REGION_SLUG_TO_COUNTRY_LABEL[rawCountry] || rawCountry || 'India';
    const priceVal = Number(payload.price ?? payload.price_ils ?? 0);
    const costVal =
      payload.cost !== undefined && payload.cost !== '' && payload.cost !== null ? Number(payload.cost) : 0;
    const stockVal = Number(payload.items_in_stock ?? payload.stock_quantity ?? 0);
    const priceFixed = Number.isFinite(priceVal) && priceVal >= 0 ? priceVal.toFixed(2) : '0.00';
    const costFixed = Number.isFinite(costVal) && costVal >= 0 ? costVal.toFixed(2) : '0.00';
    const stockInt = Number.isFinite(stockVal) && stockVal >= 0 ? Math.round(stockVal) : 0;

    let finalImageLink = String(payload.image_link || payload.primary_image_url || '').trim() || null;

    if (mockAdminProductStoreForTests && Array.isArray(mockAdminProductStoreForTests.rows)) {
      if (typeof mockAdminProductStoreForTests.delayMs === 'number' && mockAdminProductStoreForTests.delayMs > 0) {
        await new Promise((r) => setTimeout(r, mockAdminProductStoreForTests.delayMs));
      }
      if (payload.image_data_url) {
        finalImageLink = `https://mock-storage.local/Product%20Images/${encodeURIComponent(productName)}-${encodeURIComponent(barcode || 'img')}.png`;
        if (typeof mockAdminProductStoreForTests.onImageUpload === 'function') {
          mockAdminProductStoreForTests.onImageUpload({ barcode, productName, image_data_url: payload.image_data_url });
        }
      }
      const nextId =
        mockAdminProductStoreForTests.rows.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;
      const newRow = {
        id: nextId,
        'Bar Code': barcode || null,
        'Product Name': productName,
        Category: categoryLabel,
        'Country of Origin': countryLabel,
        Supplier: String(payload.brand || payload.supplier || payload.vendor_brand || 'Dinu Market').trim(),
        Price: priceFixed,
        Cost: costFixed,
        'Items in Stock': stockInt,
        'Items Sold': 0,
        'Image Link': finalImageLink,
        Ingredients: String(payload.ingredients || payload.description || '').trim() || null,
        'Volume-Weight': String(payload.volume_weight ?? payload.size ?? '').trim() || null
      };
      mockAdminProductStoreForTests.rows.push(newRow);
      invalidateSupabaseCatalogueCache();
      return mapSupabaseAdminRowToEditProduct(newRow, null);
    }

    if (!isSupabaseConfigured()) {
      throw new Error('Supabase is not configured.');
    }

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

    if (!SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        'SUPABASE_SERVICE_ROLE_KEY is not loaded on the server. Set SUPABASE_SERVICE_ROLE_KEY in Website/.env (without duplicate empty lines) and restart the server.'
      );
    }
    const writeSb = getSupabaseClient({ useServiceRole: true });

    const insertRow = {
      'Bar Code': barcode || null,
      'Product Name': productName,
      Category: categoryLabel,
      'Country of Origin': countryLabel,
      Supplier: String(payload.brand || payload.supplier || payload.vendor_brand || 'Dinu Market').trim(),
      Price: priceFixed,
      Cost: costFixed,
      'Items in Stock': stockInt,
      'Items Sold': 0,
      'Image Link': finalImageLink,
      Ingredients: String(payload.ingredients || payload.description || '').trim() || null,
      'Volume-Weight': String(payload.volume_weight ?? payload.size ?? '').trim() || null
    };

    let { data, error } = await writeSb
      .from(SUPABASE_PRODUCTS_TABLE)
      .insert(insertRow)
      .select(ADMIN_PRODUCT_COLUMNS)
      .single();

    // Compatibility fallback if `"Items in Stock"` is still integer/bigint in Supabase before running migration 004
    if (error && (error.code === '22P02' || /invalid input syntax for type (integer|bigint)/i.test(error.message || ''))) {
      const retryRow = {
        ...insertRow,
        'Items in Stock': stockInt
      };
      const retry = await writeSb
        .from(SUPABASE_PRODUCTS_TABLE)
        .insert(retryRow)
        .select(ADMIN_PRODUCT_COLUMNS)
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (error.code === '23505' || /duplicate key/i.test(error.message || '')) {
        const dupErr = new Error('A product with this barcode already exists in the product database.');
        dupErr.statusCode = 409;
        dupErr.code = 'DUPLICATE_BARCODE';
        throw dupErr;
      }
      throw new Error(
        `Supabase insert failed: ${error.message}. If RLS is blocking inserts, add SUPABASE_SERVICE_ROLE_KEY in Website/.env.`
      );
    }
    invalidateSupabaseCatalogueCache();
    return mapSupabaseAdminRowToEditProduct(data, writeSb);
  } finally {
    releaseBarcodeLock(lockKeys);
  }
}

async function adminUpdateSupabaseProduct(id, payload = {}) {
  const idStr = String(id ?? '').trim();
  if (!idStr) {
    const err = new Error('Product ID is required.');
    err.statusCode = 400;
    throw err;
  }

  const hasBarcodeUpdate = payload.barcode !== undefined || payload.barcode_ean !== undefined;
  const nextBarcode = hasBarcodeUpdate ? normalizeBarcodeString(payload.barcode ?? payload.barcode_ean ?? '') : '';

  const lockKeys = hasBarcodeUpdate && nextBarcode ? acquireBarcodeLock(nextBarcode) : [];
  try {
    // Load existing record first so we never create a new row and can preserve untouched image/fields
    const existingRecord = await adminGetSupabaseProductById(idStr);
    if (!existingRecord) {
      const err = new Error('Product not found.');
      err.statusCode = 404;
      throw err;
    }

    // Validate barcode uniqueness against all OTHER products (excluding the product being edited)
    if (hasBarcodeUpdate && nextBarcode) {
      const conflict = await findDuplicateSupabaseProductByBarcode(nextBarcode, { excludeProductId: idStr });
      if (conflict) {
        const err = new Error('This barcode is already assigned to another product. Please enter a unique barcode.');
        err.statusCode = 409;
        err.code = 'DUPLICATE_BARCODE';
        err.existing_product = conflict;
        throw err;
      }
    }

    const patch = {};
    if (hasBarcodeUpdate) {
      if (!nextBarcode) {
        const err = new Error('Barcode is required.');
        err.statusCode = 400;
        throw err;
      }
      patch['Bar Code'] = nextBarcode;
    }

    if (payload.product_name !== undefined || payload.title !== undefined) {
      const nextName = String(payload.product_name ?? payload.title ?? '').trim();
      if (!nextName) {
        const err = new Error('Product Name is required.');
        err.statusCode = 400;
        throw err;
      }
      patch['Product Name'] = nextName;
    }

    if (payload.category !== undefined || payload.category_slug !== undefined) {
      const rawCat = String(payload.category ?? payload.category_slug ?? '').trim();
      if (rawCat) {
        patch.Category = CATEGORY_SLUG_TO_LABEL[rawCat] || rawCat;
      }
    }

    if (payload.country_of_origin !== undefined || payload.region_slug !== undefined) {
      const rawCountry = String(payload.country_of_origin ?? payload.region_slug ?? '').trim();
      if (rawCountry) {
        patch['Country of Origin'] = REGION_SLUG_TO_COUNTRY_LABEL[rawCountry] || rawCountry;
      }
    }

    if (payload.brand !== undefined || payload.supplier !== undefined || payload.vendor_brand !== undefined) {
      patch.Supplier = String(payload.brand ?? payload.supplier ?? payload.vendor_brand ?? '').trim();
    }

    if (payload.price !== undefined || payload.price_ils !== undefined) {
      const rawPrice = payload.price ?? payload.price_ils;
      const priceVal = rawPrice === '' || rawPrice === null ? NaN : Number(rawPrice);
      if (!Number.isFinite(priceVal) || priceVal < 0) {
        const err = new Error('Price must be a valid non-negative number.');
        err.statusCode = 400;
        throw err;
      }
      patch.Price = priceVal.toFixed(2);
    }

    if (payload.special_price !== undefined || payload.special_price_ils !== undefined) {
      const rawSp = payload.special_price !== undefined ? payload.special_price : payload.special_price_ils;
      if (rawSp === '' || rawSp === null) {
        patch['Special Price'] = null;
      } else {
        const spVal = Number(rawSp);
        if (!Number.isFinite(spVal) || spVal < 0) {
          const err = new Error('Special Price must be a valid non-negative number.');
          err.statusCode = 400;
          throw err;
        }
        patch['Special Price'] = spVal === 0 ? null : spVal.toFixed(2);
      }
    }

    if (payload.cost !== undefined || payload.cost_ils !== undefined) {
      const rawCost = payload.cost !== undefined ? payload.cost : payload.cost_ils;
      if (rawCost === '' || rawCost === null) {
        patch.Cost = '0.00';
      } else {
        const costVal = Number(rawCost);
        if (!Number.isFinite(costVal) || costVal < 0) {
          const err = new Error('Cost must be a valid non-negative number.');
          err.statusCode = 400;
          throw err;
        }
        patch.Cost = costVal.toFixed(2);
      }
    }

    if (payload.items_in_stock !== undefined || payload.stock_quantity !== undefined) {
      const rawStock = payload.items_in_stock ?? payload.stock_quantity;
      const stockNum = rawStock === '' || rawStock === null ? NaN : Number(rawStock);
      if (!Number.isFinite(stockNum) || !Number.isInteger(stockNum) || stockNum < 0) {
        const err = new Error('Items in stock must be a valid non-negative integer.');
        err.statusCode = 400;
        throw err;
      }
      patch['Items in Stock'] = stockNum;
    }

    if (payload.status === 'archived') {
      patch['Items in Stock'] = 0;
    }

    if (payload.ingredients !== undefined) {
      patch.Ingredients = String(payload.ingredients || '').trim() || null;
    }

    if (payload.volume_weight !== undefined || payload.size !== undefined) {
      const rawVw = payload.volume_weight !== undefined ? payload.volume_weight : payload.size;
      patch['Volume-Weight'] = String(rawVw ?? '').trim() || null;
    }

    // Image handling: replace only when a new file is uploaded, clear only if explicitly removed, otherwise preserve
    const effectiveBarcode = nextBarcode || existingRecord.barcode_ean || idStr;
    const effectiveName = patch['Product Name'] || existingRecord.product_name || existingRecord.title;

    if (mockAdminProductStoreForTests && Array.isArray(mockAdminProductStoreForTests.rows)) {
      if (typeof mockAdminProductStoreForTests.delayMs === 'number' && mockAdminProductStoreForTests.delayMs > 0) {
        await new Promise((r) => setTimeout(r, mockAdminProductStoreForTests.delayMs));
      }
      if (mockAdminProductStoreForTests.failNextUpdate) {
        mockAdminProductStoreForTests.failNextUpdate = false;
        const dbErr = new Error('Simulated Supabase connection failure.');
        dbErr.statusCode = 502;
        throw dbErr;
      }
      if (payload.image_data_url) {
        patch['Image Link'] = `https://mock-storage.local/Product%20Images/${encodeURIComponent(effectiveName)}-${encodeURIComponent(effectiveBarcode)}.png`;
        if (typeof mockAdminProductStoreForTests.onImageUpload === 'function') {
          mockAdminProductStoreForTests.onImageUpload({
            barcode: effectiveBarcode,
            productName: effectiveName,
            image_data_url: payload.image_data_url
          });
        }
      } else if (payload.remove_image === true) {
        patch['Image Link'] = null;
      } else if (payload.image_link !== undefined && String(payload.image_link).trim() !== existingRecord.image_link) {
        patch['Image Link'] = String(payload.image_link).trim() || null;
      }

      if (Object.keys(patch).length === 0) {
        const err = new Error('No modified fields provided to update.');
        err.statusCode = 400;
        throw err;
      }

      const idx = mockAdminProductStoreForTests.rows.findIndex((r) => String(r?.id ?? r?.Id) === idStr);
      if (idx === -1) {
        const err = new Error('Product not found.');
        err.statusCode = 404;
        throw err;
      }
      if (typeof mockAdminProductStoreForTests.onUpdatePatch === 'function') {
        mockAdminProductStoreForTests.onUpdatePatch({ id: idStr, patch: { ...patch } });
      }
      mockAdminProductStoreForTests.rows[idx] = {
        ...mockAdminProductStoreForTests.rows[idx],
        ...patch
      };
      invalidateSupabaseCatalogueCache();
      return mapSupabaseAdminRowToEditProduct(mockAdminProductStoreForTests.rows[idx], null);
    }

    if (!SUPABASE_SERVICE_ROLE_KEY || !isSupabaseConfigured()) {
      const err = new Error(
        'Direct catalogue updates from the website Admin Dashboard require SUPABASE_SERVICE_ROLE_KEY on the server.'
      );
      err.statusCode = 503;
      throw err;
    }

    if (payload.image_data_url) {
      const uploaded = await uploadProductImageToSupabase({
        barcode: effectiveBarcode,
        productName: effectiveName,
        originalFileName: payload.image_file_name || '',
        dataUrl: payload.image_data_url
      });
      patch['Image Link'] = uploaded.publicUrl;
    } else if (payload.remove_image === true) {
      patch['Image Link'] = null;
    } else if (payload.image_link !== undefined && String(payload.image_link).trim() !== existingRecord.image_link) {
      patch['Image Link'] = String(payload.image_link).trim() || null;
    }

    if (Object.keys(patch).length === 0) {
      const err = new Error('No modified fields provided to update.');
      err.statusCode = 400;
      throw err;
    }

    const adminSb = getSupabaseClient({ useServiceRole: true });
    const idVal = /^\d+$/.test(idStr) ? Number(idStr) : idStr;

    let { data, error } = await adminSb
      .from(SUPABASE_PRODUCTS_TABLE)
      .update(patch)
      .eq('id', idVal)
      .select(ADMIN_PRODUCT_COLUMNS)
      .maybeSingle();

    // Compatibility fallback if `"Items in Stock"` is still integer/bigint in Supabase before running migration 004
    if (
      error &&
      patch['Items in Stock'] !== undefined &&
      (error.code === '22P02' || /invalid input syntax for type (integer|bigint)/i.test(error.message || ''))
    ) {
      const retryPatch = {
        ...patch,
        'Items in Stock': Math.round(Number(patch['Items in Stock']))
      };
      const retry = await adminSb
        .from(SUPABASE_PRODUCTS_TABLE)
        .update(retryPatch)
        .eq('id', idVal)
        .select(ADMIN_PRODUCT_COLUMNS)
        .maybeSingle();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (error.code === '23505' || /duplicate key/i.test(error.message || '')) {
        const dupErr = new Error('This barcode is already assigned to another product. Please enter a unique barcode.');
        dupErr.statusCode = 409;
        dupErr.code = 'DUPLICATE_BARCODE';
        throw dupErr;
      }
      console.error(`[Supabase Update Error] productId=${idStr} code=${error.code || 'ERR'} message=${error.message}`);
      const dbErr = new Error(`Failed to update product. Please try again. (${error.message})`);
      dbErr.statusCode = 502;
      throw dbErr;
    }
    invalidateSupabaseCatalogueCache();
    return data ? mapSupabaseAdminRowToEditProduct(data, adminSb) : null;
  } finally {
    releaseBarcodeLock(lockKeys);
  }
}

async function adminDeleteSupabaseProduct(id) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not loaded on the server. Set SUPABASE_SERVICE_ROLE_KEY in Website/.env (without duplicate empty lines) and restart the server.'
    );
  }
  const writeSb = getSupabaseClient({ useServiceRole: true });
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
  resolveEffectivePricing,
  mapSupabaseRowToProduct,
  fetchSupabaseCatalogue,
  getSupabaseProductByIdOrSlug,
  deductSupabaseStockAfterOrder,
  invalidateSupabaseCatalogueCache,
  lookupProductByBarcode,
  normalizeBarcodeString,
  getEquivalentBarcodeCandidates,
  areBarcodesEquivalent,
  findDuplicateSupabaseProductByBarcode,
  searchAdminSupabaseBarcodesByPrefix,
  fetchAdminSupabaseProducts,
  adminGetSupabaseProductById,
  uploadProductImageToSupabase,
  adminCreateSupabaseProduct,
  adminUpdateSupabaseProduct,
  adminDeleteSupabaseProduct,
  __setMockRowsProviderForTests,
  __setMockBarcodeLookupProviderForTests,
  __setMockAdminProductStoreForTests
};
