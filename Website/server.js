/**
 * DINU MARKET: Full-Stack E-Commerce HTTP & REST API Server
 * Product Catalogue Single Source of Truth: Supabase PostgreSQL (`products`) + Supabase Storage (`"Product Images"`)
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  db,
  NAVIGATION_SPEC,
  REGIONS_SPEC,
  mergeGuestCartIntoUserCart,
  getHydratedCart
} = require('./db');

const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  serializeCookie,
  checkRateLimit,
  checkLoginLockout,
  recordFailedLogin,
  clearLoginLockout,
  applySecurityHeaders,
  sanitizeText
} = require('./security');

const {
  PLACEHOLDER_IMAGE_URL,
  isSupabaseConfigured,
  getPublicRealtimeConfig,
  fetchSupabaseCatalogue,
  getSupabaseProductByIdOrSlug,
  deductSupabaseStockAfterOrder,
  invalidateSupabaseCatalogueCache,
  lookupProductByBarcode,
  normalizeBarcodeString,
  findDuplicateSupabaseProductByBarcode,
  searchAdminSupabaseBarcodesByPrefix,
  fetchAdminSupabaseProducts,
  adminGetSupabaseProductById,
  uploadProductImageToSupabase,
  adminCreateSupabaseProduct,
  adminUpdateSupabaseProduct,
  adminDeleteSupabaseProduct
} = require('./supabase-client');

const { lookupBarcodeZeroCost } = require('./barcode-lookup-service');

const {
  getUserById,
  getUserByEmail,
  createUser,
  setUserResetToken,
  updateUserPasswordAndClearReset,
  updateUserProfile,
  listAllUsers,
  getLastUsersStoreDiagnostic
} = require('./users-store');

const {
  findOrderByIdempotencyKey,
  saveOrderToSupabaseAndLocal,
  markOrderEmailDispatched,
  listAllOrdersWithMeta,
  listAllOrdersMerged,
  searchAdminOrders,
  updateOrderStatusAndPayment,
  formatSqliteOrderRow
} = require('./orders-store');

const {
  isTestModeEnabled,
  getPublicTestModeConfig,
  sendOrderNotificationEmail
} = require('./email-service');

const {
  listAllManagedCustomers,
  computeCustomerDashboardStats,
  filterManagedCustomers,
  getManagedCustomerById,
  getCustomerOrdersById,
  adminCreateCustomer,
  adminUpdateCustomer,
  adminChangeCustomerStatus,
  adminPermanentlyDeleteCustomer,
  adminSendPasswordResetEmail,
  exportFilteredCustomers,
  checkCustomerAccountRestriction,
  recordCustomerLastLogin
} = require('./customers-admin-store');

const {
  listBackInStockAdmin,
  listBackInStockPublic,
  searchProductsForBackInStock,
  addProductsToBackInStock,
  removeProductsFromBackInStock
} = require('./back-in-stock-store');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const SUPABASE_UMD_PATH = path.join(__dirname, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js');
const SUPABASE_UMD_BUFFER = fs.existsSync(SUPABASE_UMD_PATH) ? fs.readFileSync(SUPABASE_UMD_PATH) : null;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload, extraHeaders = []) {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of extraHeaders) {
    res.setHeader(k, v);
  }
  res.writeHead(statusCode);
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function getSessionContext(req) {
  const cookies = parseCookies(req.headers.cookie);
  let user = null;
  let decodedToken = null;
  let userLookupError = null;
  const hasAuthCookie = Boolean(cookies.dinu_auth_token);
  if (cookies.dinu_auth_token) {
    decodedToken = verifyToken(cookies.dinu_auth_token);
    if (decodedToken && decodedToken.userId) {
      try {
        const row = await getUserById(decodedToken.userId);
        if (row && !row.is_suspended) {
          user = row;
        }
      } catch (err) {
        userLookupError = {
          code: err?.code || null,
          message: err?.message || String(err)
        };
      }
    }
  }

  let sessionToken = cookies.dinu_cart_token;
  let needsCartCookie = false;
  if (!sessionToken || sessionToken.length < 10) {
    sessionToken = crypto.randomUUID();
    needsCartCookie = true;
  }

  return {
    user,
    sessionToken,
    needsCartCookie,
    authDebug: {
      hasAuthCookie,
      decodedToken,
      userLookupError,
      usersStore: getLastUsersStoreDiagnostic()
    }
  };
}

function logAdminAction(actorEmail, action, entityType, entityId, details = '') {
  db.prepare(`
    INSERT INTO admin_audit_logs (id, actor_email, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), actorEmail, action, entityType, String(entityId), details, new Date().toISOString());
}

/**
 * Generates a high-contrast custom branded SVG illustration if requested for a product slug
 */
async function renderProductIllustrationSvg(slug) {
  const product = await getSupabaseProductByIdOrSlug(slug);
  const region = product
    ? db.prepare('SELECT * FROM regions WHERE slug = ?').get(product.region_slug)
    : null;

  const paletteMap = {
    sweets: { bg1: '#8D191C', bg2: '#5B0F12', accent: '#CCA732' },
    snacks: { bg1: '#FC9538', bg2: '#C86412', accent: '#14542E' },
    pantry: { bg1: '#14542E', bg2: '#0B331B', accent: '#CCA732' },
    drinks: { bg1: '#1F7C45', bg2: '#114A28', accent: '#FC9538' },
    'canned-jarred-goods': { bg1: '#2B9E59', bg2: '#14542E', accent: '#CCA732' },
    'sauce-seasoning': { bg1: '#7A1C1E', bg2: '#3D0B0C', accent: '#FC9538' },
    'instant-foods': { bg1: '#B8332A', bg2: '#681510', accent: '#CCA732' }
  };

  const colors = (product && paletteMap[product.category_slug]) || {
    bg1: '#14542E',
    bg2: '#0D381E',
    accent: '#CCA732'
  };

  const brand = sanitizeText(product ? product.vendor_brand : 'DINU MARKET', 28);
  const title = sanitizeText(product ? product.title : 'Specialty Grocery', 60);
  const line1 = title.slice(0, 26);
  const line2 = title.slice(26, 54);
  const weight = product ? product.size_label || `${product.net_weight_grams}g` : '250g';
  const flag = region ? `${region.name.toUpperCase()}` : 'IMPORTED';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F7F5EC"/>
      <stop offset="100%" stop-color="#EAE4CE"/>
    </linearGradient>
    <linearGradient id="pack" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${colors.bg1}"/>
      <stop offset="100%" stop-color="${colors.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <rect x="135" y="75" width="330" height="450" rx="26" fill="url(#pack)" stroke="${colors.accent}" stroke-width="5"/>
  <rect x="180" y="120" width="240" height="38" rx="19" fill="${colors.accent}"/>
  <text x="300" y="145" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="800" fill="#14542E">${brand.toUpperCase()}</text>
  <rect x="165" y="185" width="270" height="175" rx="16" fill="#FFFFFF" fill-opacity="0.96"/>
  <text x="300" y="235" text-anchor="middle" font-family="Arial, sans-serif" font-size="21" font-weight="800" fill="#14542E">${line1}</text>
  <text x="300" y="268" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#202020">${line2}</text>
  <text x="300" y="346" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#14542E">${flag}</text>
  <circle cx="300" cy="425" r="36" fill="${colors.accent}"/>
  <text x="300" y="421" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#14542E">SIZE</text>
  <text x="300" y="439" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="800" fill="#14542E">${sanitizeText(weight, 14)}</text>
</svg>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);
    const method = req.method.toUpperCase();
    const clientIp = req.socket.remoteAddress || '127.0.0.1';

    // Serve official @supabase/supabase-js browser bundle from local node_modules (strictly same-origin CSP)
    if (method === 'GET' && pathname === '/vendor/supabase.js') {
      if (SUPABASE_UMD_BUFFER) {
        applySecurityHeaders(res);
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.writeHead(200);
        return res.end(SUPABASE_UMD_BUFFER);
      }
      return sendJson(res, 404, { error: 'Supabase browser bundle not found' });
    }

    // Rate limiting check for API mutations
    if (pathname.startsWith('/api/') && method !== 'GET') {
      const rl = checkRateLimit(`${clientIp}:${pathname}`, 45, 60000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: 'Too many requests. Please wait a moment and try again.' });
      }
    }

    // Dynamic SVG Product Illustration Route
    if (method === 'GET' && pathname.startsWith('/api/product-illustration/') && pathname.endsWith('.svg')) {
      const slug = pathname.replace('/api/product-illustration/', '').replace('.svg', '');
      const svg = await renderProductIllustrationSvg(slug);
      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.writeHead(200);
      return res.end(svg);
    }

    const { user, sessionToken, needsCartCookie, authDebug } = await getSessionContext(req);
    const cookieHeaders = [];
    if (needsCartCookie) {
      cookieHeaders.push([
        'Set-Cookie',
        serializeCookie('dinu_cart_token', sessionToken, { maxAge: 86400 * 30, httpOnly: true, sameSite: 'Lax' })
      ]);
    }

    // Public "Back in stock this week" endpoint (in-stock assigned products only, no cost/admin fields)
    if (method === 'GET' && pathname === '/api/back-in-stock') {
      try {
        const result = await listBackInStockPublic();
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, err.statusCode || 502, {
          items: [],
          total_count: 0,
          error: 'Unable to load Back in stock this week products.'
        });
      }
    }

    // =========================================================================
    // 1. BOOTSTRAP ENDPOINT (Navigation, Regions, Banners, User, Cart, Realtime)
    // =========================================================================
    if (method === 'GET' && pathname === '/api/bootstrap') {
      const regions = db.prepare('SELECT * FROM regions WHERE is_active = 1 ORDER BY display_order ASC').all();
      const allCategories = db.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY display_order ASC').all();

      const navTree = allCategories
        .filter((c) => !c.parent_slug)
        .map((parent) => {
          if (parent.slug === 'shop-by-region') {
            return {
              ...parent,
              menu_type: 'mega_region',
              subcategories: regions.map((r) => ({
                name: r.name,
                name_he: r.name_he,
                slug: r.slug,
                flag_emoji: r.flag_emoji,
                iso_code: r.iso_code,
                is_region: true
              }))
            };
          }
          return {
            ...parent,
            menu_type: 'dropdown',
            subcategories: allCategories.filter((sub) => sub.parent_slug === parent.slug)
          };
        });

      const banners = db.prepare('SELECT * FROM promotional_banners WHERE is_active = 1 ORDER BY display_order ASC').all();
      const shippingZones = db.prepare('SELECT * FROM shipping_zones WHERE is_active = 1 ORDER BY zone_code ASC').all();
      const paymentSettingRow = db.prepare("SELECT value_json FROM store_settings WHERE key = 'payment_config'").get();
      const paymentConfig = paymentSettingRow ? JSON.parse(paymentSettingRow.value_json) : {};

      const cat = await fetchSupabaseCatalogue();
      const zoneCode = parsedUrl.searchParams.get('zone') || 'IL-Z1';
      const deliveryMethod = parsedUrl.searchParams.get('deliveryMethod') || 'standard';
      const cart = getHydratedCart({
        userId: user ? user.id : null,
        sessionToken,
        zoneCode,
        deliveryMethod,
        productMap: cat.byId
      });

      return sendJson(
        res,
        200,
        {
          brand: 'Dinu Market',
          excluded_features: ['Mighty Rewards'],
          navigation: navTree,
          regions,
          banners,
          shipping_zones: shippingZones,
          payment_config: paymentConfig,
          test_mode: getPublicTestModeConfig(),
          supabase_realtime: getPublicRealtimeConfig(),
          catalogue_meta: {
            source: 'supabase',
            configured: isSupabaseConfigured(),
            total_products: cat.products.length,
            rls_blocking_anon_read: Boolean(cat.diagnostics?.rlsLikelyBlockingAnonRead),
            error: cat.error || null
          },
          user,
          cart
        },
        cookieHeaders
      );
    }

    // =========================================================================
    // 1B. CATALOGUE CACHE REVALIDATION ENDPOINT (Triggered by Realtime / Webhook)
    // =========================================================================
    if (method === 'POST' && pathname === '/api/catalogue/revalidate') {
      invalidateSupabaseCatalogueCache();
      const cat = await fetchSupabaseCatalogue({ forceRefresh: true });
      return sendJson(res, 200, {
        ok: true,
        total_products: cat.products.length,
        last_fetched_at: cat.diagnostics?.lastFetchedAt || new Date().toISOString()
      });
    }

    // =========================================================================
    // 1C. ZERO-COST FOOD BARCODE LOOKUP API (POST /api/lookup)
    // =========================================================================
    if (method === 'POST' && pathname === '/api/lookup') {
      const rl = checkRateLimit(`${clientIp}:api-lookup`, 25, 60000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: 'Too many barcode lookups. Please wait a minute and try again.' });
      }
      const body = await readJsonBody(req);
      const barcode = sanitizeText(body.barcode || '', 40);
      try {
        const result = await lookupBarcodeZeroCost(barcode);
        return sendJson(res, 200, result, cookieHeaders);
      } catch (err) {
        const status = err.statusCode || 500;
        return sendJson(res, status, { error: err.message, code: err.code || 'LOOKUP_ERROR' }, cookieHeaders);
      }
    }

    // Serve dedicated Zero-Cost Barcode Lookup UI at /barcode-lookup
    if (method === 'GET' && pathname === '/barcode-lookup') {
      const pagePath = path.join(PUBLIC_DIR, 'barcode-lookup.html');
      if (fs.existsSync(pagePath)) {
        applySecurityHeaders(res);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.writeHead(200);
        return res.end(fs.readFileSync(pagePath));
      }
    }

    // =========================================================================
    // 2. PREDICTIVE SEARCH ENDPOINT (Backed by Supabase `products`)
    // =========================================================================
    if (method === 'GET' && pathname === '/api/search/predictive') {
      const q = sanitizeText(parsedUrl.searchParams.get('q') || '', 80).toLowerCase();
      if (q.length < 2) {
        return sendJson(res, 200, { products: [], categories: [], regions: [] }, cookieHeaders);
      }

      const cat = await fetchSupabaseCatalogue();
      const matchingProducts = cat.products
        .filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.title_he && p.title_he.includes(q)) ||
            p.vendor_brand.toLowerCase().includes(q) ||
            (p.raw_category && p.raw_category.toLowerCase().includes(q)) ||
            p.category_slug.toLowerCase().includes(q) ||
            p.subcategory_slug.toLowerCase().includes(q) ||
            p.region_slug.toLowerCase().includes(q) ||
            (p.raw_country && p.raw_country.toLowerCase().includes(q)) ||
            (p.barcode_ean && p.barcode_ean.toLowerCase().includes(q)) ||
            (p.sku && p.sku.toLowerCase().includes(q))
        )
        .slice(0, 6);

      const likeParam = `%${q}%`;
      const matchingCategories = db.prepare(`
        SELECT * FROM categories
        WHERE is_active = 1 AND (LOWER(name) LIKE ? OR LOWER(name_he) LIKE ? OR LOWER(slug) LIKE ?)
        LIMIT 4
      `).all(likeParam, likeParam, likeParam);

      const matchingRegions = db.prepare(`
        SELECT * FROM regions
        WHERE is_active = 1 AND (LOWER(name) LIKE ? OR LOWER(name_he) LIKE ? OR LOWER(slug) LIKE ?)
        LIMIT 4
      `).all(likeParam, likeParam, likeParam);

      return sendJson(
        res,
        200,
        {
          query: q,
          products: matchingProducts,
          categories: matchingCategories,
          regions: matchingRegions
        },
        cookieHeaders
      );
    }

    // =========================================================================
    // 3. PRODUCT CATALOGUE, ALLOCATION, FILTERING & PAGINATION ENDPOINT
    // =========================================================================
    if (method === 'GET' && pathname === '/api/products') {
      const forceRefresh = parsedUrl.searchParams.get('refresh') === '1' || parsedUrl.searchParams.get('refresh') === 'true';
      const category = parsedUrl.searchParams.get('category') || '';
      const subcategory = parsedUrl.searchParams.get('subcategory') || '';
      const region = parsedUrl.searchParams.get('region') || '';
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const vendor = parsedUrl.searchParams.get('vendor') || '';
      const size = parsedUrl.searchParams.get('size') || '';
      const dietary = parsedUrl.searchParams.get('dietary') || '';
      const inStockOnly = parsedUrl.searchParams.get('inStock') === 'true';
      const onSaleOnly = parsedUrl.searchParams.get('onSale') === 'true';
      const authenticOnly = parsedUrl.searchParams.get('authenticOnly') === 'true';
      const minPrice = Number(parsedUrl.searchParams.get('minPrice') || 0);
      const maxPriceParam = parsedUrl.searchParams.get('maxPrice');
      const maxPrice = maxPriceParam !== null && maxPriceParam !== '' ? Number(maxPriceParam) : 999999;
      const sort = parsedUrl.searchParams.get('sort') || 'featured';
      const page = Math.max(1, parseInt(parsedUrl.searchParams.get('page') || '1', 10));
      const rawLimit = parseInt(parsedUrl.searchParams.get('limit') || '48', 10);
      const limit = rawLimit === 0 ? 0 : Math.min(250, Math.max(1, rawLimit));

      const cat = await fetchSupabaseCatalogue({ forceRefresh });
      let rows = [...cat.products];

      // Strict country allocation: products with missing/unrecognised country (`'unassigned'`)
      // are NEVER arbitrarily assigned to India, Thailand, Sri Lanka, or Philippines.
      if (region) {
        rows = rows.filter((p) => p.region_slug === region);
      }
      // Strict category allocation: `'uncategorised'` items are NEVER arbitrarily placed into a category
      if (category && category !== 'all' && category !== 'shop-by-region') {
        rows = rows.filter((p) => p.category_slug === category);
      }
      if (subcategory) {
        rows = rows.filter((p) => p.subcategory_slug === subcategory);
      }
      if (vendor) {
        rows = rows.filter((p) => p.vendor_brand.toLowerCase() === vendor.toLowerCase());
      }
      if (size) {
        rows = rows.filter((p) => p.size_label === size);
      }
      if (dietary) {
        rows = rows.filter((p) => (p.dietary_tags || []).some((t) => t.toLowerCase().includes(dietary.toLowerCase())));
      }
      if (inStockOnly) {
        rows = rows.filter((p) => p.stock_quantity > 0);
      }
      if (onSaleOnly) {
        rows = rows.filter((p) => p.compare_at_price_ils && p.compare_at_price_ils > p.price_ils);
      }
      if (authenticOnly) {
        rows = rows.filter((p) => p.is_authentic_photo === 1);
      }
      if (q) {
        rows = rows.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.title_he && p.title_he.includes(q)) ||
            p.vendor_brand.toLowerCase().includes(q) ||
            p.short_description.toLowerCase().includes(q) ||
            (p.raw_category && p.raw_category.toLowerCase().includes(q)) ||
            p.category_slug.toLowerCase().includes(q) ||
            p.subcategory_slug.toLowerCase().includes(q) ||
            p.region_slug.toLowerCase().includes(q) ||
            (p.raw_country && p.raw_country.toLowerCase().includes(q)) ||
            (p.ingredients && p.ingredients.toLowerCase().includes(q)) ||
            (p.barcode_ean && p.barcode_ean.toLowerCase().includes(q)) ||
            (p.sku && p.sku.toLowerCase().includes(q))
        );
      }

      if (Number.isFinite(minPrice) && Number.isFinite(maxPrice)) {
        rows = rows.filter((p) => p.price_ils >= minPrice && p.price_ils <= maxPrice);
      }

      // Sorting
      rows.sort((a, b) => {
        if (sort === 'price-asc') return a.price_ils - b.price_ils;
        if (sort === 'price-desc') return b.price_ils - a.price_ils;
        if (sort === 'best-selling') return b.sales_count - a.sales_count;
        if (sort === 'newest') return Number(b.id || 0) - Number(a.id || 0);
        if (sort === 'rating-desc') return b.rating_average - a.rating_average;
        if (sort === 'title-asc') return a.title.localeCompare(b.title);
        if (b.in_stock !== a.in_stock) return (b.in_stock ? 1 : 0) - (a.in_stock ? 1 : 0);
        if (b.is_authentic_photo !== a.is_authentic_photo) return b.is_authentic_photo - a.is_authentic_photo;
        return b.sales_count - a.sales_count;
      });

      const total = rows.length;
      const pagedProducts = limit > 0 ? rows.slice((page - 1) * limit, page * limit) : rows;
      const hasMore = limit > 0 && page * limit < total;
      const allVendors = [...new Set(cat.products.map((r) => r.vendor_brand).filter(Boolean))].sort();

      return sendJson(
        res,
        200,
        {
          catalogue_source: 'supabase',
          total,
          page,
          limit: limit || total,
          has_more: hasMore,
          products: pagedProducts,
          facets: {
            vendors: allVendors
          },
          catalogue_error: cat.error || null,
          rls_blocking_anon_read: Boolean(cat.diagnostics?.rlsLikelyBlockingAnonRead)
        },
        cookieHeaders
      );
    }

    // =========================================================================
    // 4. PRODUCT DETAIL PAGE (PDP) & REVIEWS ENDPOINTS
    // =========================================================================
    if (pathname.startsWith('/api/products/')) {
      const rest = pathname.replace('/api/products/', '');
      const parts = rest.split('/');
      const slugOrId = parts[0];

      if (method === 'GET' && parts.length === 1) {
        const product = await getSupabaseProductByIdOrSlug(slugOrId);
        if (!product) return sendJson(res, 404, { error: 'Product not found' });

        const cat = await fetchSupabaseCatalogue();
        const reviews = db
          .prepare('SELECT * FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC')
          .all(String(product.id));

        const related = cat.products
          .filter(
            (p) =>
              String(p.id) !== String(product.id) &&
              (p.region_slug === product.region_slug || p.category_slug === product.category_slug)
          )
          .slice(0, 4);

        const regionObj = db.prepare('SELECT * FROM regions WHERE slug = ?').get(product.region_slug);
        const categoryObj = db.prepare('SELECT * FROM categories WHERE slug = ?').get(product.category_slug);
        const subcategoryObj = db.prepare('SELECT * FROM categories WHERE slug = ?').get(product.subcategory_slug);

        return sendJson(
          res,
          200,
          {
            product,
            region: regionObj || null,
            category: categoryObj || null,
            subcategory: subcategoryObj || null,
            reviews,
            related_products: related
          },
          cookieHeaders
        );
      }

      if (method === 'POST' && parts[1] === 'reviews') {
        if (!user) {
          return sendJson(res, 401, { error: 'Please sign in to submit a verified product review.' });
        }
        const product = await getSupabaseProductByIdOrSlug(slugOrId);
        if (!product) return sendJson(res, 404, { error: 'Product not found' });

        const body = await readJsonBody(req);
        const rating = Math.min(5, Math.max(1, Number(body.rating || 5)));
        const title = sanitizeText(body.title || 'Great product!', 120);
        const reviewBody = sanitizeText(body.body || '', 1000);
        if (!reviewBody) {
          return sendJson(res, 400, { error: 'Please enter a review comment.' });
        }

        const hasPurchased = db.prepare('SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ?').get(user.id).cnt > 0;
        const pid = String(product.id);

        db.prepare(`
          INSERT INTO product_reviews (id, product_id, user_id, author_name, rating, title, body, is_verified_purchase, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          pid,
          user.id,
          user.full_name,
          rating,
          title,
          reviewBody,
          hasPurchased ? 1 : 0,
          new Date().toISOString()
        );

        const stats = db.prepare('SELECT AVG(rating) AS avg_r, COUNT(*) AS cnt FROM product_reviews WHERE product_id = ?').get(pid);
        const updatedReviews = db.prepare('SELECT * FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC').all(pid);
        return sendJson(res, 201, {
          reviews: updatedReviews,
          rating_average: Number((stats.avg_r || 5).toFixed(2)),
          rating_count: stats.cnt
        });
      }
    }

    // =========================================================================
    // 5. PERSISTENT SHOPPING BASKET (CART) ENDPOINTS (Unique Supabase Product ID)
    // =========================================================================
    if (pathname === '/api/cart' && method === 'GET') {
      const cat = await fetchSupabaseCatalogue();
      const zoneCode = parsedUrl.searchParams.get('zone') || 'IL-Z1';
      const deliveryMethod = parsedUrl.searchParams.get('deliveryMethod') || 'standard';
      const cart = getHydratedCart({
        userId: user ? user.id : null,
        sessionToken,
        zoneCode,
        deliveryMethod,
        productMap: cat.byId
      });
      return sendJson(res, 200, { cart }, cookieHeaders);
    }

    if (pathname === '/api/cart/items' && method === 'POST') {
      const body = await readJsonBody(req);
      const requestedId = sanitizeText(body.product_id, 80);
      const variantCode = sanitizeText(body.variant_code || 'single', 32);
      const quantity = Math.min(99, Math.max(1, parseInt(body.quantity || 1, 10)));

      // Validate live product & stock directly from Supabase
      const product = await getSupabaseProductByIdOrSlug(requestedId, { live: true });
      if (!product) return sendJson(res, 404, { error: 'Product not found in catalogue.' });
      if (product.stock_quantity <= 0) {
        return sendJson(res, 400, { error: 'This item is currently out of stock.' });
      }

      const canonicalProductId = String(product.id);
      const variants = product.variants || [];
      const selectedVariant = variants.find((v) => v.code === variantCode) || {
        code: 'single',
        label: 'Single Pack (1x)',
        multiplier: 1.0
      };

      const cat = await fetchSupabaseCatalogue();
      cat.byId.set(canonicalProductId, product);

      const baseCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });
      const now = new Date().toISOString();

      const existing = db.prepare(
        'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? AND variant_code = ?'
      ).get(baseCart.cart_id, canonicalProductId, selectedVariant.code);

      if (existing) {
        const nextQty = Math.min(existing.quantity + quantity, product.stock_quantity, 99);
        db.prepare(`
          UPDATE cart_items
          SET quantity = ?, unit_price_ils = ?, primary_image_url = ?, title = ?, updated_at = ?
          WHERE id = ?
        `).run(nextQty, product.price_ils, product.primary_image_url || PLACEHOLDER_IMAGE_URL, product.title, now, existing.id);
      } else {
        const nextQty = Math.min(quantity, product.stock_quantity, 99);
        db.prepare(`
          INSERT INTO cart_items (
            id, cart_id, product_id, variant_code, variant_label, price_multiplier, quantity,
            sku, title, slug, vendor_brand, unit_price_ils, net_weight_grams, primary_image_url, region_slug, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          baseCart.cart_id,
          canonicalProductId,
          selectedVariant.code,
          selectedVariant.label,
          selectedVariant.multiplier,
          nextQty,
          product.sku || '',
          product.title || '',
          product.slug || '',
          product.vendor_brand || '',
          product.price_ils,
          product.net_weight_grams || 250,
          product.primary_image_url || PLACEHOLDER_IMAGE_URL,
          product.region_slug || 'india',
          now
        );
      }

      const updatedCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });
      return sendJson(res, 200, { message: `Added ${product.title} to your basket`, cart: updatedCart }, cookieHeaders);
    }

    if (pathname.startsWith('/api/cart/items/') && (method === 'PATCH' || method === 'DELETE')) {
      const itemId = pathname.replace('/api/cart/items/', '');
      const cat = await fetchSupabaseCatalogue();
      const baseCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });

      if (method === 'DELETE') {
        db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(itemId, baseCart.cart_id);
      } else {
        const body = await readJsonBody(req);
        const nextQty = parseInt(body.quantity, 10);
        if (isNaN(nextQty) || nextQty <= 0) {
          db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(itemId, baseCart.cart_id);
        } else {
          const itemRow = db.prepare('SELECT * FROM cart_items WHERE id = ? AND cart_id = ?').get(itemId, baseCart.cart_id);
          if (itemRow) {
            const liveProd = await getSupabaseProductByIdOrSlug(itemRow.product_id, { live: true });
            if (liveProd) cat.byId.set(String(liveProd.id), liveProd);
            const maxStock = liveProd ? liveProd.stock_quantity : 99;
            if (maxStock <= 0) {
              db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(itemId, baseCart.cart_id);
            } else {
              const capped = Math.min(nextQty, maxStock, 99);
              db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?').run(capped, new Date().toISOString(), itemId);
            }
          }
        }
      }

      const updatedCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });
      return sendJson(res, 200, { cart: updatedCart }, cookieHeaders);
    }

    if (pathname === '/api/cart/discount' && method === 'POST') {
      const body = await readJsonBody(req);
      const code = sanitizeText(body.code || '', 32).toUpperCase();
      const cat = await fetchSupabaseCatalogue();
      const baseCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });

      if (!code) {
        db.prepare('UPDATE carts SET discount_code = NULL WHERE id = ?').run(baseCart.cart_id);
        const updatedCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });
        return sendJson(res, 200, { message: 'Discount code removed.', cart: updatedCart });
      }

      const disc = db.prepare('SELECT * FROM discounts WHERE UPPER(code) = ? AND is_active = 1').get(code);
      if (!disc) {
        return sendJson(res, 400, { error: `Promo code "${code}" is invalid or expired. Try WELCOME10, DINU25, or FREESHIP.` });
      }
      if (baseCart.subtotal_ils < disc.min_order_ils) {
        return sendJson(res, 400, {
          error: `Promo code "${disc.code}" requires a minimum basket subtotal of ₪${disc.min_order_ils.toFixed(2)}.`
        });
      }

      db.prepare('UPDATE carts SET discount_code = ? WHERE id = ?').run(disc.code, baseCart.cart_id);
      const updatedCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: cat.byId });
      return sendJson(res, 200, { message: `Applied promo code ${disc.code}: ${disc.description}`, cart: updatedCart });
    }

    // =========================================================================
    // 6. CUSTOMER REGISTRATION, AUTHENTICATION & AUTOMATIC BASKET MERGE
    // =========================================================================
    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = sanitizeText(body.email || '', 120).toLowerCase();
      const fullName = sanitizeText(body.full_name || '', 100);
      const phone = sanitizeText(body.phone || '', 30);
      const password = String(body.password || '');
      const marketingOptIn = body.marketing_opt_in === true ? 1 : 0;

      if (!email || !email.includes('@') || !fullName) {
        return sendJson(res, 400, { error: 'Please provide your full name and a valid email address.' });
      }
      if (password.length < 8) {
        return sendJson(res, 400, { error: 'Password must be at least 8 characters long.' });
      }

      const existing = await getUserByEmail(email);
      if (existing) {
        return sendJson(res, 409, { error: 'An account with this email already exists. Please sign in.' });
      }

      const userId = crypto.randomUUID();
      const verificationCode = String(Math.floor(100000 + Math.random() * 900000));
      const now = new Date().toISOString();

      const newUser = await createUser({
        id: userId,
        email,
        password_hash: hashPassword(password),
        full_name: fullName,
        phone,
        role: 'customer',
        email_verified: true,
        verification_token: verificationCode,
        marketing_opt_in: Boolean(marketingOptIn),
        created_at: now
      });

      const cat = await fetchSupabaseCatalogue();
      mergeGuestCartIntoUserCart(sessionToken, userId, cat.byId);

      const authToken = signToken({ userId, role: 'customer' });
      const mergedCart = getHydratedCart({ userId, sessionToken, productMap: cat.byId });

      return sendJson(
        res,
        201,
        {
          message: 'Account created and your shopping basket has been synchronized!',
          verification_code_demo: verificationCode,
          user: newUser,
          cart: mergedCart
        },
        [
          ...cookieHeaders,
          ['Set-Cookie', serializeCookie('dinu_auth_token', authToken, { maxAge: 86400 * 14, httpOnly: true, sameSite: 'Lax' })]
        ]
      );
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = sanitizeText(body.email || '', 120).toLowerCase();
      const password = String(body.password || '');

      const lockout = checkLoginLockout(email || clientIp);
      if (lockout.locked) {
        return sendJson(res, 429, {
          error: `Account temporarily locked due to multiple failed login attempts. Try again in ${lockout.remainingSeconds} seconds.`
        });
      }

      const userRow = await getUserByEmail(email, { includeSecrets: true });
      if (!userRow || !verifyPassword(password, userRow.password_hash)) {
        recordFailedLogin(email || clientIp);
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      if (userRow.is_suspended) {
        return sendJson(res, 403, { error: 'This account has been suspended. Please contact Support@DinuMarket.co.il.' });
      }

      clearLoginLockout(email || clientIp);

      // Server-side enforcement: block suspended or deactivated customer accounts from signing in
      const restriction = await checkCustomerAccountRestriction({ userId: userRow.id, email: userRow.email });
      if (restriction.blocked || userRow.is_suspended) {
        return sendJson(res, 403, {
          error:
            restriction.status === 'deactivated'
              ? 'This account has been deactivated. Please contact Dinu Market support.'
              : 'This account is currently suspended and cannot sign in. Please contact Dinu Market support.'
        });
      }

      await recordCustomerLastLogin(userRow.id, userRow.email);

      const cat = await fetchSupabaseCatalogue();
      mergeGuestCartIntoUserCart(sessionToken, userRow.id, cat.byId);

      const authToken = signToken({ userId: userRow.id, role: userRow.role });
      const mergedCart = getHydratedCart({ userId: userRow.id, sessionToken, productMap: cat.byId });

      return sendJson(
        res,
        200,
        {
          message: `Welcome back, ${userRow.full_name}! Your shopping basket is synchronized.`,
          user: {
            id: userRow.id,
            email: userRow.email,
            full_name: userRow.full_name,
            phone: userRow.phone,
            role: userRow.role,
            email_verified: userRow.email_verified,
            marketing_opt_in: userRow.marketing_opt_in
          },
          cart: mergedCart
        },
        [
          ...cookieHeaders,
          ['Set-Cookie', serializeCookie('dinu_auth_token', authToken, { maxAge: 86400 * 14, httpOnly: true, sameSite: 'Lax' })]
        ]
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const freshGuestToken = crypto.randomUUID();
      const emptyGuestCart = getHydratedCart({ userId: null, sessionToken: freshGuestToken });
      return sendJson(
        res,
        200,
        {
          message: 'You have been signed out. Your account basket remains safely saved for your next visit.',
          user: null,
          cart: emptyGuestCart
        },
        [
          ['Set-Cookie', serializeCookie('dinu_auth_token', '', { maxAge: 0, httpOnly: true, sameSite: 'Lax' })],
          ['Set-Cookie', serializeCookie('dinu_cart_token', freshGuestToken, { maxAge: 86400 * 30, httpOnly: true, sameSite: 'Lax' })]
        ]
      );
    }

    if (pathname === '/api/auth/forgot-password' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = sanitizeText(body.email || '', 120).toLowerCase();
      const userRow = await getUserByEmail(email);
      let demoResetCode = null;
      if (userRow) {
        demoResetCode = String(Math.floor(100000 + Math.random() * 900000));
        await setUserResetToken(userRow.id, demoResetCode, Date.now() + 15 * 60 * 1000);
      }
      return sendJson(res, 200, {
        message: 'If an account matches that email, a 6-digit password reset code has been dispatched (valid for 15 minutes).',
        reset_code_demo: demoResetCode
      });
    }

    if (pathname === '/api/auth/reset-password' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = sanitizeText(body.email || '', 120).toLowerCase();
      const resetCode = sanitizeText(body.reset_code || '', 20);
      const newPassword = String(body.new_password || '');
      if (newPassword.length < 8) {
        return sendJson(res, 400, { error: 'New password must be at least 8 characters long.' });
      }
      const userRow = await getUserByEmail(email, { includeSecrets: true });
      if (!userRow || !userRow.reset_token || userRow.reset_token !== resetCode || Date.now() > (userRow.reset_expires_at || 0)) {
        return sendJson(res, 400, { error: 'Invalid or expired password reset code.' });
      }
      await updateUserPasswordAndClearReset(userRow.id, hashPassword(newPassword));
      return sendJson(res, 200, { message: 'Your password has been updated. You can now sign in.' });
    }

    // =========================================================================
    // 7. CUSTOMER ACCOUNT PORTAL (Profile, Addresses, Order History & Tracking)
    // =========================================================================
    if (pathname === '/api/account' && method === 'GET') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const addresses = db.prepare('SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC').all(user.id);
      const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC').all(user.id).map((o) => ({
        ...o,
        shipping_address: JSON.parse(o.shipping_address_json || '{}'),
        items: JSON.parse(o.items_json || '[]'),
        tracking_history: JSON.parse(o.tracking_history_json || '[]')
      }));
      return sendJson(res, 200, { user, addresses, orders }, cookieHeaders);
    }

    if (pathname === '/api/account/profile' && method === 'PATCH') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const body = await readJsonBody(req);
      const fullName = sanitizeText(body.full_name || user.full_name, 100);
      const phone = sanitizeText(body.phone || user.phone, 30);
      const marketingOptIn = body.marketing_opt_in ? 1 : 0;

      if (body.new_password && String(body.new_password).length < 8) {
        return sendJson(res, 400, { error: 'New password must be at least 8 characters.' });
      }

      const updatedUser = await updateUserProfile(user.id, {
        full_name: fullName,
        phone,
        marketing_opt_in: Boolean(marketingOptIn),
        password_hash: body.new_password ? hashPassword(body.new_password) : null
      });
      return sendJson(res, 200, { message: 'Profile updated successfully.', user: updatedUser });
    }

    if (pathname === '/api/account/addresses' && method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const body = await readJsonBody(req);
      const label = sanitizeText(body.label || 'Home', 40);
      const recipientName = sanitizeText(body.recipient_name || user.full_name, 100);
      const phone = sanitizeText(body.phone || user.phone, 30);
      const city = sanitizeText(body.city || '', 80);
      const zoneCode = sanitizeText(body.zone_code || 'IL-Z1', 16);
      const streetAddress = sanitizeText(body.street_address || '', 150);
      const apartmentFloor = sanitizeText(body.apartment_floor || '', 80);
      const entranceCode = sanitizeText(body.entrance_code || '', 30);
      const postalCode = sanitizeText(body.postal_code || '', 20);
      const deliveryNotes = sanitizeText(body.delivery_notes || '', 250);

      if (!city || !streetAddress || !phone) {
        return sendJson(res, 400, { error: 'City, street address, and mobile phone are required.' });
      }

      if (body.is_default) {
        db.prepare('UPDATE customer_addresses SET is_default = 0 WHERE user_id = ?').run(user.id);
      }

      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO customer_addresses (id, user_id, label, recipient_name, phone, city, zone_code, street_address, apartment_floor, entrance_code, postal_code, delivery_notes, is_default, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        user.id,
        label,
        recipientName,
        phone,
        city,
        zoneCode,
        streetAddress,
        apartmentFloor,
        entranceCode,
        postalCode,
        deliveryNotes,
        body.is_default ? 1 : 0,
        new Date().toISOString()
      );

      const addresses = db.prepare('SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC').all(user.id);
      return sendJson(res, 201, { message: 'Address saved to your account.', addresses });
    }

    if (pathname.startsWith('/api/account/addresses/') && method === 'DELETE') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const addrId = pathname.replace('/api/account/addresses/', '');
      db.prepare('DELETE FROM customer_addresses WHERE id = ? AND user_id = ?').run(addrId, user.id);
      const addresses = db.prepare('SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC').all(user.id);
      return sendJson(res, 200, { addresses });
    }

    if (pathname.startsWith('/api/account/orders/') && pathname.endsWith('/reorder') && method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Authentication required' });
      const orderNum = pathname.replace('/api/account/orders/', '').replace('/reorder', '');
      const ord = db.prepare('SELECT * FROM orders WHERE order_number = ? AND user_id = ?').get(orderNum, user.id);
      if (!ord) return sendJson(res, 404, { error: 'Order not found' });

      const items = JSON.parse(ord.items_json || '[]');
      const cat = await fetchSupabaseCatalogue({ forceRefresh: true });
      const baseCart = getHydratedCart({ userId: user.id, sessionToken, productMap: cat.byId });
      const now = new Date().toISOString();

      for (const it of items) {
        const prod = await getSupabaseProductByIdOrSlug(it.product_id, { live: true });
        if (!prod || prod.stock_quantity <= 0) continue;
        cat.byId.set(String(prod.id), prod);

        const existing = db.prepare(
          'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? AND variant_code = ?'
        ).get(baseCart.cart_id, String(prod.id), it.variant_code || 'single');

        if (existing) {
          const nextQty = Math.min(existing.quantity + it.quantity, prod.stock_quantity, 99);
          db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, existing.id);
        } else {
          db.prepare(`
            INSERT INTO cart_items (
              id, cart_id, product_id, variant_code, variant_label, price_multiplier, quantity,
              sku, title, slug, vendor_brand, unit_price_ils, net_weight_grams, primary_image_url, region_slug, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            baseCart.cart_id,
            String(prod.id),
            it.variant_code || 'single',
            it.variant_label || 'Single Pack (1x)',
            it.price_multiplier || 1.0,
            Math.min(it.quantity, prod.stock_quantity, 99),
            prod.sku || '',
            prod.title || '',
            prod.slug || '',
            prod.vendor_brand || '',
            prod.price_ils,
            prod.net_weight_grams || 250,
            prod.primary_image_url || PLACEHOLDER_IMAGE_URL,
            prod.region_slug || 'india',
            now
          );
        }
      }

      const updatedCart = getHydratedCart({ userId: user.id, sessionToken, productMap: cat.byId });
      return sendJson(res, 200, { message: `Added items from Order ${orderNum} to your basket!`, cart: updatedCart });
    }

    // =========================================================================
    // 8. MULTI-STEP CHECKOUT & AUTHORITATIVE SERVER-SIDE SUPABASE VALIDATION
    // =========================================================================
    if (pathname === '/api/checkout/place-order' && method === 'POST') {
      const body = await readJsonBody(req);
      const guestEmail = sanitizeText(body.email || body.customer_email || '', 120).toLowerCase();
      const isGuestCheckout = !user && Boolean(guestEmail && guestEmail.includes('@'));
      if (!user && !isGuestCheckout) {
        return sendJson(res, 401, {
          error: 'Please sign in, register, or provide a valid email address for guest checkout. Your basket is preserved!'
        });
      }

      const testMode = isTestModeEnabled();

      // Prevent test payment credentials from being used when test mode is disabled
      if (!testMode && (body.is_test_payment === true || body.use_test_payment === true)) {
        return sendJson(res, 400, {
          error: 'Test payment credentials cannot be used for live production transactions.'
        });
      }

      const zoneCode = sanitizeText(body.zone_code || 'IL-Z1', 16);
      const deliveryMethod = sanitizeText(body.delivery_method || 'standard', 32);
      const paymentMethod = sanitizeText(body.payment_method || 'credit_card', 32);
      const installments = Math.min(6, Math.max(1, parseInt(body.installments || 1, 10)));
      const rawLast4 = String(body.card_last4 ?? '').replace(/\D/g, '').slice(-4);
      const cardLast4 = rawLast4 || (testMode ? '4242' : '');
      const idempotencyKey = sanitizeText(body.idempotency_key || crypto.randomUUID(), 80);

      // Duplicate order & duplicate email prevention check
      const existingOrder = await findOrderByIdempotencyKey(idempotencyKey);
      if (existingOrder) {
        return sendJson(res, 200, {
          message: 'Order already processed (Idempotent response).',
          duplicate_prevented: true,
          order: existingOrder
        });
      }

      if (cardLast4 === '0000' || body.simulate_decline === true) {
        return sendJson(res, 402, {
          error: 'Transaction Declined by Issuer (Code: E-3DS-DECLINED). Your basket remains intact, please try another card, Bit, or PayPal.'
        });
      }

      const effectiveEmail = user ? user.email : guestEmail;
      const effectiveName = sanitizeText(body.recipient_name || (user ? user.full_name : ''), 100);
      const effectivePhone = sanitizeText(body.phone || (user ? user.phone : ''), 30);

      // Server-side enforcement: block suspended or deactivated customer accounts from placing orders
      const checkoutRestriction = await checkCustomerAccountRestriction({
        userId: user?.id || body.customer_id || '',
        email: effectiveEmail
      });
      if (checkoutRestriction.blocked) {
        return sendJson(res, 403, {
          error:
            checkoutRestriction.status === 'deactivated'
              ? 'This account has been deactivated and cannot place orders.'
              : 'This account is currently suspended and cannot place orders.'
        });
      }

      const shippingAddress = {
        recipient_name: effectiveName,
        phone: effectivePhone,
        city: sanitizeText(body.city || 'Tel Aviv-Yafo', 80),
        zone_code: zoneCode,
        street_address: sanitizeText(body.street_address || '', 150),
        apartment_floor: sanitizeText(body.apartment_floor || '', 80),
        entrance_code: sanitizeText(body.entrance_code || '', 30),
        postal_code: sanitizeText(body.postal_code || '', 20),
        delivery_notes: sanitizeText(body.delivery_notes || '', 250)
      };

      if (!shippingAddress.city || !shippingAddress.street_address || !shippingAddress.phone) {
        return sendJson(res, 400, { error: 'Please complete the delivery address fields (City, Street Address, Mobile Phone).' });
      }

      // CRITICAL SECTION 9 REQUIREMENT:
      // Force live product fetch from Supabase to validate current prices & stock on the server
      // before completing checkout (never rely on browser-cached prices or stock!).
      const liveCat = await fetchSupabaseCatalogue({ forceRefresh: true });
      if (liveCat.error && liveCat.products.length === 0) {
        return sendJson(res, 503, {
          error: 'Unable to verify live product prices and stock availability right now. Please try again in a moment.'
        });
      }

      const liveProductMap = new Map(liveCat.byId);
      const rawCartRow = user
        ? db.prepare('SELECT * FROM carts WHERE user_id = ?').get(user.id)
        : db.prepare('SELECT * FROM carts WHERE session_token = ? AND user_id IS NULL').get(sessionToken);
      const dbCartItems = rawCartRow
        ? db.prepare('SELECT * FROM cart_items WHERE cart_id = ?').all(rawCartRow.id)
        : [];
      const payloadItems = Array.isArray(body.items) && body.items.length > 0 ? body.items : [];
      const usingPayloadItems = dbCartItems.length === 0 && payloadItems.length > 0;
      const rawCartItems = usingPayloadItems ? payloadItems : dbCartItems;

      if (rawCartItems.length === 0) {
        return sendJson(res, 400, { error: 'Your shopping basket is empty.' });
      }

      const priceChanges = [];
      const validatedPayloadItems = [];
      for (const ci of rawCartItems) {
        const liveProd = await getSupabaseProductByIdOrSlug(ci.product_id, { live: true });
        if (!liveProd) {
          return sendJson(res, 400, {
            error: `"${ci.title || ci.product_name || ci.product_id}" is no longer available in the catalogue. Please remove it from your basket.`
          });
        }
        const reqQty = Math.max(1, parseInt(ci.quantity || 1, 10));
        if (liveProd.stock_quantity < reqQty && !body.allow_zero_stock_test) {
          return sendJson(res, 400, {
            error:
              liveProd.stock_quantity <= 0
                ? `"${liveProd.title}" is currently out of stock.`
                : `Insufficient stock for "${liveProd.title}" (only ${liveProd.stock_quantity} left in stock).`
          });
        }
        const prevUnit = Number(Number(ci.unit_price_ils ?? ci.unit_price ?? 0).toFixed(2));
        const liveUnit = Number(Number(liveProd.price_ils || 0).toFixed(2));
        if (!usingPayloadItems && prevUnit > 0 && prevUnit !== liveUnit) {
          priceChanges.push({
            product_id: String(liveProd.id),
            title: liveProd.title,
            previous_price_ils: prevUnit,
            current_price_ils: liveUnit
          });
          db.prepare('UPDATE cart_items SET unit_price_ils = ?, updated_at = ? WHERE id = ?').run(
            liveUnit,
            new Date().toISOString(),
            ci.id
          );
        }
        if (usingPayloadItems) {
          validatedPayloadItems.push({
            product_id: String(liveProd.id),
            barcode: String(liveProd.barcode_ean || ''),
            volume_weight: String(liveProd.volume_weight || liveProd.size_label || ''),
            title: liveProd.title,
            product_name: liveProd.title,
            variant_code: String(ci.variant_code || 'single'),
            variant_label: String(ci.variant_label || 'Single Pack'),
            quantity: reqQty,
            unit_price_ils: liveUnit,
            regular_price_ils: Number(liveProd.regular_price_ils ?? liveUnit),
            special_price_ils: liveProd.special_price_ils ?? null,
            has_special_price: Boolean(liveProd.has_special_price),
            line_total_ils: Number((liveUnit * reqQty).toFixed(2)),
            primary_image_url: liveProd.primary_image_url || '/images/brand/product-placeholder.svg'
          });
        }
        liveProductMap.set(String(liveProd.id), liveProd);
      }

      // Rehydrate cart strictly using verified live Supabase prices & weights
      let verifiedCart;
      if (usingPayloadItems) {
        const sub = Number(validatedPayloadItems.reduce((s, it) => s + it.line_total_ils, 0).toFixed(2));
        const zoneRow = db.prepare('SELECT * FROM shipping_zones WHERE zone_code = ?').get(zoneCode) || {
          standard_rate_ils: 29,
          locker_rate_ils: 19,
          express_rate_ils: 45,
          free_threshold_ils: 250
        };
        const qualifiesFree = sub >= Number(zoneRow.free_threshold_ils || 250);
        const shipCost = qualifiesFree
          ? 0
          : deliveryMethod === 'locker'
          ? Number(zoneRow.locker_rate_ils || 19)
          : deliveryMethod === 'express'
          ? Number(zoneRow.express_rate_ils || 45)
          : Number(zoneRow.standard_rate_ils || 29);
        const tot = Number((sub + shipCost).toFixed(2));
        const vatInc = Number((tot - tot / 1.18).toFixed(2));
        verifiedCart = {
          cart_id: null,
          items: validatedPayloadItems,
          item_count: validatedPayloadItems.reduce((s, it) => s + it.quantity, 0),
          subtotal_ils: sub,
          discount_code: null,
          discount_amount_ils: 0,
          shipping_cost_ils: shipCost,
          vat_included_ils: vatInc,
          total_ils: tot
        };
      } else {
        verifiedCart = getHydratedCart({
          userId: user ? user.id : null,
          sessionToken,
          zoneCode,
          deliveryMethod,
          productMap: liveProductMap
        });
      }

      if (!verifiedCart.items || verifiedCart.items.length === 0) {
        return sendJson(res, 400, { error: 'Your shopping basket is empty.' });
      }

      // If the customer's checkout screen showed an outdated total/price (e.g., Special Price changed while in basket),
      // halt payment, return the updated cart, and require the customer to review before proceeding.
      const hasExpectedTotal = body.expected_total_ils !== undefined && body.expected_total_ils !== null;
      const expectedTotal = hasExpectedTotal ? Number(Number(body.expected_total_ils).toFixed(2)) : null;
      const totalChanged = hasExpectedTotal && Number.isFinite(expectedTotal) && expectedTotal !== verifiedCart.total_ils;
      if ((priceChanges.length > 0 || totalChanged) && hasExpectedTotal && body.confirm_price_change !== true) {
        return sendJson(res, 409, {
          code: 'PRICE_CHANGED',
          error:
            'Product pricing in your basket was updated from our live catalogue. Please review the updated total before completing payment.',
          price_changes: priceChanges,
          cart: verifiedCart
        });
      }

      const now = new Date().toISOString();
      const orderNumber = `DM-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const taxInvoiceNumber = testMode
        ? `TEST-INV-${Math.floor(1000000 + Math.random() * 9000000)}`
        : `INV-IL-${Math.floor(1000000 + Math.random() * 9000000)}`;
      const transactionRef = testMode
        ? `TEST-TXN-${paymentMethod.toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : `TXN-${paymentMethod.toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const trackingNumber = testMode
        ? 'TEST-NO-FULFILMENT'
        : `HFD-IL-${Math.floor(10000000 + Math.random() * 90000000)}`;
      const carrierName = testMode
        ? 'TEST MODE (No real courier or fulfilment triggered)'
        : deliveryMethod === 'express'
        ? 'Dinu Express Courier (Same/Next Day)'
        : deliveryMethod === 'locker'
        ? 'Boxit / Cheetah Locker Network'
        : 'HFD Home Courier Israel';

      const trackingHistory = testMode
        ? [
            {
              status: 'TEST ORDER Confirmed (Sandbox Payment — No Real Charge)',
              location: 'Dinu Market Sandbox Checkout (Israel)',
              timestamp: now
            },
            {
              status: 'TEST MODE — Production Inventory & Fulfilment Bypassed',
              location: 'Dinu Market Test Environment',
              timestamp: now
            }
          ]
        : [
            {
              status: 'Order Confirmed & Tax Invoice Issued',
              location: 'Dinu Market Digital Checkout (Israel)',
              timestamp: now
            },
            {
              status: 'Assigned to Warehouse Picking Queue',
              location: 'Dinu Market Central Fulfillment Hub, Israel',
              timestamp: now
            }
          ];

      const orderId = crypto.randomUUID();
      let savedResult;
      try {
        savedResult = await saveOrderToSupabaseAndLocal({
          orderRecord: {
            id: orderId,
            order_number: orderNumber,
            user_id: user ? user.id : body.customer_id || null,
            customer_id: body.customer_id || (user ? user.id : null),
            customer_email: effectiveEmail,
            customer_name: shippingAddress.recipient_name || (user ? user.full_name : 'Guest Customer'),
            customer_phone: shippingAddress.phone || (user ? user.phone : '') || '',
            status: 'confirmed',
            payment_status: testMode ? 'test_paid' : 'captured',
            finalize_as_paid: true,
            deduct_inventory_if_needed: !testMode || Boolean(body.sync_inventory),
            payment_method: paymentMethod,
            installments,
            transaction_ref: transactionRef,
            idempotency_key: idempotencyKey,
            card_last4: cardLast4,
            tax_invoice_number: taxInvoiceNumber,
            zone_code: zoneCode,
            delivery_method: deliveryMethod,
            shipping_address: shippingAddress,
            subtotal_ils: verifiedCart.subtotal_ils,
            discount_code: verifiedCart.discount_code,
            discount_amount_ils: verifiedCart.discount_amount_ils,
            shipping_cost_ils: verifiedCart.shipping_cost_ils,
            vat_included_ils: verifiedCart.vat_included_ils,
            total_ils: verifiedCart.total_ils,
            tracking_number: trackingNumber,
            carrier_name: carrierName,
            tracking_history: trackingHistory,
            is_test_order: testMode,
            created_at: now
          },
          cartItems: verifiedCart.items,
          saveAddress: Boolean(user && body.save_address),
          cartId: verifiedCart.cart_id
        });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Could not complete order.' });
      }

      const persistedOrderId = savedResult.order?.id || orderId;
      const persistedOrderNumber = savedResult.order?.order_number || orderNumber;

      // Avoid double-deduction: only call deductSupabaseStockAfterOrder if orders-store / DB trigger hasn't already synced stock
      if (!testMode && !savedResult.stockSynced) {
        await deductSupabaseStockAfterOrder(verifiedCart.items).catch((e) => {
          console.warn('[Checkout Stock Sync Notice]:', e.message);
        });
      }

      // Send order notification email ONLY AFTER order has been saved
      let emailResult = {
        sent: false,
        delivery_mode: 'failed',
        recipient: '',
        subject: '',
        error: ''
      };
      try {
        emailResult = await sendOrderNotificationEmail({
          ...savedResult.order,
          items: verifiedCart.items
        });
      } catch (emailErr) {
        console.warn('[Order Email Error]:', emailErr.message);
        emailResult.error = emailErr.message;
      }

      await markOrderEmailDispatched(persistedOrderId, {
        sent: Boolean(emailResult.sent),
        recipient: emailResult.recipient,
        subject: emailResult.subject,
        deliveryMode: emailResult.delivery_mode
      });

      const createdOrder = formatSqliteOrderRow(db.prepare('SELECT * FROM orders WHERE id = ?').get(persistedOrderId));
      const freshCart = getHydratedCart({ userId: user ? user.id : null, sessionToken, productMap: liveProductMap });

      const confirmationMessage = testMode
        ? `TEST ORDER ${persistedOrderNumber} confirmed! Notification email (${emailResult.subject}) routed to ${emailResult.recipient}. No real card was charged and production stock was not modified.`
        : `Order ${persistedOrderNumber} confirmed! Confirmation email and Israeli Tax Invoice (${taxInvoiceNumber}) sent to ${emailResult.recipient || effectiveEmail}.`;

      return sendJson(res, 201, {
        message: confirmationMessage,
        order: createdOrder,
        email_notification: {
          sent: Boolean(emailResult.sent),
          recipient: emailResult.recipient,
          subject: emailResult.subject,
          delivery_mode: emailResult.delivery_mode,
          preview_url: emailResult.ethereal_preview_url || '',
          preview_path: emailResult.email_preview_path || ''
        },
        supabase_synced: Boolean(savedResult.supabaseSynced),
        stock_synced: Boolean(savedResult.stockSynced),
        stock_deducted_by_trigger: Boolean(savedResult.stockDeductedByTrigger),
        customer_profile_synced: Boolean(savedResult.customerProfileSynced),
        cart_cleared_in_supabase: Boolean(savedResult.cartClearedInSupabase),
        cart: freshCart
      });
    }

    // =========================================================================
    // 9. ADMINISTRATION DASHBOARD API (RBAC Protected, Backed by Supabase)
    // =========================================================================
    if (pathname.startsWith('/api/admin/')) {
      console.log('[RBAC DEBUG]', JSON.stringify({
        method,
        pathname,
        hasAuthCookie: authDebug?.hasAuthCookie || false,
        decodedToken: authDebug?.decodedToken || null,
        usersQueryResult: user
          ? { id: user.id, email: user.email, role: user.role, is_suspended: user.is_suspended }
          : null,
        usersStoreSource: authDebug?.usersStore?.source || 'unknown',
        supabaseError: authDebug?.userLookupError || authDebug?.usersStore?.supabaseError || null
      }));
      if (!user || !['admin', 'super_admin', 'catalog_manager', 'fulfillment_staff', 'support_agent'].includes(user.role)) {
        return sendJson(res, 403, { error: 'Administrator access required (RBAC Policy Enforcement).' });
      }

      if (pathname === '/api/admin/overview' && method === 'GET') {
        const [cat, adminProducts, backInStock] = await Promise.all([
          fetchSupabaseCatalogue({ forceRefresh: true }),
          fetchAdminSupabaseProducts().catch(() => null),
          listBackInStockAdmin().catch(() => ({ items: [], total_count: 0, source: 'local-fallback', migration_required: false }))
        ]);
        const products = Array.isArray(adminProducts) && adminProducts.length > 0 ? adminProducts : cat.products;
        const ordersMeta = await listAllOrdersWithMeta();
        const orders = ordersMeta.orders;
        const customers = await listAllUsers();
        const discounts = db.prepare('SELECT * FROM discounts ORDER BY code ASC').all();
        const shippingZones = db.prepare('SELECT * FROM shipping_zones ORDER BY zone_code ASC').all();
        const banners = db.prepare('SELECT * FROM promotional_banners ORDER BY display_order ASC').all();
        const auditLogs = db.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 40').all();
        const paymentRow = db.prepare("SELECT value_json FROM store_settings WHERE key = 'payment_config'").get();

        const totalRevenue = orders
          .filter((o) => ['captured', 'paid'].includes(String(o.payment_status || '').toLowerCase()))
          .reduce((acc, o) => acc + Number(o.total_ils ?? o.total_amount ?? 0), 0);

        const lowStockProducts = products.filter((p) => p.stock_quantity <= p.low_stock_threshold);

        return sendJson(res, 200, {
          kpis: {
            total_revenue_ils: Number(totalRevenue.toFixed(2)),
            total_orders: orders.length,
            total_products: products.length,
            authentic_photo_products: products.filter((p) => p.is_authentic_photo === 1).length,
            low_stock_count: lowStockProducts.length,
            total_customers: customers.length
          },
          supabase_diagnostics: cat.diagnostics,
          orders_meta: {
            supabase_live: Boolean(ordersMeta.supabase_live),
            total_orders_count: Number(ordersMeta.total_orders_count ?? orders.length),
            supabase_orders_count: Number(ordersMeta.supabase_orders_count ?? 0)
          },
          products,
          back_in_stock: backInStock,
          orders,
          customers,
          discounts,
          shipping_zones: shippingZones,
          banners,
          payment_config: paymentRow ? JSON.parse(paymentRow.value_json) : {},
          audit_logs: auditLogs
        });
      }

      // Admin Barcode Verification & Live Internet Product Lookup (Rate-Limited & RBAC Protected)
      if (pathname === '/api/admin/barcode-lookup' && method === 'GET') {
        const rl = checkRateLimit(`${clientIp}:admin-barcode-lookup`, 15, 60000);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            found: false,
            error: 'Too many barcode lookups. Please wait a minute before trying again.'
          });
        }
        const barcode = sanitizeText(parsedUrl.searchParams.get('barcode') || '', 40);

        // STEP 1 (MANDATORY): Check Supabase `products` for an existing duplicate barcode
        // BEFORE performing ANY external barcode lookup, AI request, or web search.
        try {
          const existingDuplicate = await findDuplicateSupabaseProductByBarcode(barcode);
          if (existingDuplicate) {
            return sendJson(res, 200, {
              duplicate: true,
              found: true,
              barcode: existingDuplicate.barcode_ean || normalizeBarcodeString(barcode),
              existing_product: existingDuplicate,
              external_lookup_skipped: true
            });
          }
        } catch (dupErr) {
          return sendJson(res, 500, {
            found: false,
            error: dupErr.message || 'Failed to verify barcode against product database.'
          });
        }

        // STEP 2: No duplicate in database — proceed with existing live barcode lookup pipeline.
        // Prefer zero-cost Gemini 2.5 Flash + Open Food Facts + Serper/Brave pipeline when GEMINI_API_KEY is configured
        if (process.env.GEMINI_API_KEY && !global.__USE_MOCK_BARCODE_IN_TESTS) {
          try {
            const zc = await lookupBarcodeZeroCost(barcode);
            if (!zc.found) {
              return sendJson(res, 404, {
                ...zc,
                found: false,
                error: 'Re-enter the barcode'
              });
            }
            const unverified = [];
            if (!zc.producer || zc.producer === 'Unknown') unverified.push('brand');
            if (!zc.country_of_origin || zc.country_of_origin === 'Unknown') unverified.push('country');
            if (!zc.ingredients || zc.ingredients === 'Not listed') unverified.push('ingredients');
            if (!zc.image_url) unverified.push('image_url');

            return sendJson(res, 200, {
              barcode: zc.barcode,
              found: true,
              product_name: zc.product_name,
              brand: zc.producer === 'Unknown' ? null : zc.producer,
              producer: zc.producer === 'Unknown' ? null : zc.producer,
              country: zc.country_of_origin === 'Unknown' ? null : zc.country_of_origin,
              ingredients: zc.ingredients === 'Not listed' ? null : zc.ingredients,
              category: zc.category,
              image_url: zc.image_url || null,
              sources: zc.sources || [],
              unverified_fields: unverified,
              source: zc.source,
              cached: zc.cached,
              product: {
                barcode: zc.barcode,
                product_name: zc.product_name,
                brand: zc.producer === 'Unknown' ? '' : zc.producer,
                supplier: zc.producer === 'Unknown' ? '' : zc.producer,
                country_of_origin: zc.country_of_origin === 'Unknown' ? '' : zc.country_of_origin,
                category: zc.category,
                ingredients: zc.ingredients === 'Not listed' ? '' : zc.ingredients,
                image_url: zc.image_url || ''
              }
            });
          } catch (err) {
            if (err.statusCode === 400) {
              return sendJson(res, 404, { found: false, barcode, error: 'Re-enter the barcode' });
            }
            console.warn('[Admin Zero-Cost Barcode Lookup Fallback]:', err.message);
          }
        }

        const result = await lookupProductByBarcode(barcode);
        if (!result.found) {
          return sendJson(res, 404, {
            ...result,
            error: 'Re-enter the barcode'
          });
        }
        return sendJson(res, 200, result);
      }

      // Admin Dynamic Prefix Barcode Search against Supabase `products` (RBAC Protected)
      if (pathname === '/api/admin/products/search-barcode' && method === 'GET') {
        const rl = checkRateLimit(`${clientIp}:admin-barcode-search`, 120, 60000);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            error: 'Too many search requests. Please pause briefly and try again.'
          });
        }
        const rawPrefix = sanitizeText(parsedUrl.searchParams.get('prefix') || '', 40);
        const digitsOnly = rawPrefix.replace(/\D/g, '');
        const limit = parseInt(parsedUrl.searchParams.get('limit') || '20', 10);
        try {
          const searchResult = await searchAdminSupabaseBarcodesByPrefix(digitsOnly, { limit });
          return sendJson(res, 200, searchResult);
        } catch (err) {
          return sendJson(res, err.statusCode || 502, {
            error: 'Unable to search the product database. Please try again.'
          });
        }
      }

      // Admin Get Single Product Details from Supabase (includes internal Cost for Edit Product form)
      if (pathname.startsWith('/api/admin/products/') && method === 'GET') {
        const prodId = decodeURIComponent(pathname.replace('/api/admin/products/', '').trim());
        try {
          const product = await adminGetSupabaseProductById(prodId);
          if (!product) {
            return sendJson(res, 404, { error: 'The selected product could not be found.' });
          }
          return sendJson(res, 200, { product });
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message });
        }
      }

      // Admin Create Product in Supabase (supports base64 image upload to Supabase Storage with barcode in filename)
      if (pathname === '/api/admin/products' && method === 'POST') {
        const body = await readJsonBody(req, 14 * 1024 * 1024);
        const productName = sanitizeText(body.product_name || body.title || '', 160);
        if (!productName) return sendJson(res, 400, { error: 'Product Name is required.' });

        try {
          const created = await adminCreateSupabaseProduct(body);
          logAdminAction(user.email, 'CREATE_SUPABASE_PRODUCT', 'products', created.id, `Created ${created.title}`);
          return sendJson(res, 201, { message: `Product "${created.title}" saved to Supabase.`, product: created });
        } catch (err) {
          const errPayload = { error: err.message };
          if (err.code) errPayload.code = err.code;
          if (err.existing_product) errPayload.existing_product = err.existing_product;
          return sendJson(res, err.statusCode || 400, errPayload);
        }
      }

      // Admin Update Product in Supabase (supports full Edit Product updates + optional replacement image upload)
      if (pathname.startsWith('/api/admin/products/') && method === 'PATCH') {
        const prodId = decodeURIComponent(pathname.replace('/api/admin/products/', '').trim());
        const body = await readJsonBody(req, 14 * 1024 * 1024);
        try {
          const updated = await adminUpdateSupabaseProduct(prodId, body);
          const auditSummary = {
            ...body,
            image_data_url: body.image_data_url ? '[uploaded-image-data-url]' : undefined
          };
          logAdminAction(user.email, 'UPDATE_SUPABASE_PRODUCT', 'products', prodId, JSON.stringify(auditSummary));
          return sendJson(res, 200, { message: 'Product updated successfully.', product: updated });
        } catch (err) {
          const errPayload = { error: err.message };
          if (err.code) errPayload.code = err.code;
          if (err.existing_product) errPayload.existing_product = err.existing_product;
          return sendJson(res, err.statusCode || 400, errPayload);
        }
      }

      // Admin Delete Product in Supabase
      if (pathname.startsWith('/api/admin/products/') && method === 'DELETE') {
        const prodId = pathname.replace('/api/admin/products/', '');
        try {
          await adminDeleteSupabaseProduct(prodId);
          logAdminAction(user.email, 'DELETE_SUPABASE_PRODUCT', 'products', prodId, 'Deleted product');
          return sendJson(res, 200, { message: 'Product removed from Supabase.' });
        } catch (err) {
          return sendJson(res, 400, { error: err.message });
        }
      }

      // =========================================================================
      // BACK IN STOCK THIS WEEK MANAGEMENT API (RBAC Protected)
      // =========================================================================
      const canManageBackInStock = ['admin', 'super_admin', 'catalog_manager'].includes(user.role);

      if (pathname === '/api/admin/back-in-stock' && method === 'GET') {
        try {
          const data = await listBackInStockAdmin();
          return sendJson(res, 200, {
            ...data,
            permissions: { can_write: canManageBackInStock }
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 502, {
            error: err.message || 'Unable to load Back in stock this week products.'
          });
        }
      }

      if (pathname === '/api/admin/back-in-stock/search' && method === 'GET') {
        const rl = checkRateLimit(`${clientIp}:admin-bis-search`, 120, 60000);
        if (!rl.allowed) {
          return sendJson(res, 429, { error: 'Too many search requests. Please pause briefly and try again.' });
        }
        const q = sanitizeText(parsedUrl.searchParams.get('q') || '', 120);
        const limit = parseInt(parsedUrl.searchParams.get('limit') || '30', 10);
        try {
          const result = await searchProductsForBackInStock(q, { limit });
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 502, {
            error: err.message || 'Unable to search products in Supabase.'
          });
        }
      }

      if (pathname === '/api/admin/back-in-stock' && method === 'POST') {
        if (!canManageBackInStock) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        try {
          const body = await readJsonBody(req);
          const productIds = Array.isArray(body.product_ids) ? body.product_ids : [];
          const result = await addProductsToBackInStock(productIds, user);
          logAdminAction(
            user.email,
            'ADD_BACK_IN_STOCK',
            'back_in_stock_this_week',
            productIds.join(','),
            `Added ${result.added_count} product(s)`
          );
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, {
            error: err.message || 'Failed to add products to Back in stock this week.',
            details: err.details || undefined
          });
        }
      }

      if (pathname === '/api/admin/back-in-stock' && method === 'DELETE') {
        if (!canManageBackInStock) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        try {
          const body = await readJsonBody(req);
          const productIds = Array.isArray(body.product_ids) ? body.product_ids : [];
          const result = await removeProductsFromBackInStock(productIds);
          logAdminAction(
            user.email,
            'REMOVE_BACK_IN_STOCK',
            'back_in_stock_this_week',
            productIds.join(','),
            `Removed ${result.removed_count} product(s) from Back in stock this week`
          );
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, {
            error: err.message || 'Failed to remove products from Back in stock this week.'
          });
        }
      }

      // Admin Orders Search against ALL orders in Supabase (RBAC Protected)
      if (pathname === '/api/admin/orders/search' && method === 'GET') {
        const rl = checkRateLimit(`${clientIp}:admin-orders-search`, 120, 60000);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            error: 'Too many search requests. Please pause briefly and try again.'
          });
        }
        const searchBy = sanitizeText(parsedUrl.searchParams.get('search_by') || 'order_number', 30);
        const q = sanitizeText(parsedUrl.searchParams.get('q') || '', 120);
        const customerId = sanitizeText(parsedUrl.searchParams.get('customer_id') || '', 80);
        const customerEmail = sanitizeText(parsedUrl.searchParams.get('customer_email') || '', 160);
        const orderNumber = sanitizeText(parsedUrl.searchParams.get('order_number') || '', 80);
        const limit = parseInt(parsedUrl.searchParams.get('limit') || '25', 10);
        try {
          const result = await searchAdminOrders({
            searchBy,
            q,
            customerId,
            customerEmail,
            orderNumber,
            limit
          });
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err.statusCode || 502, {
            error: 'Unable to search orders in the database. Please try again.'
          });
        }
      }

      // Admin Update Order Delivery Status, Payment Status & Tracking (syncs to Supabase public.orders)
      if (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/status') && method === 'PATCH') {
        const orderId = decodeURIComponent(pathname.replace('/api/admin/orders/', '').replace('/status', ''));
        const body = await readJsonBody(req);
        const nextStatus = sanitizeText(body.status || '', 40);
        const nextPaymentStatus = sanitizeText(body.payment_status || '', 40);
        const trackingNumber = sanitizeText(body.tracking_number || '', 60);

        const updated = await updateOrderStatusAndPayment(orderId, {
          status: nextStatus || undefined,
          payment_status: nextPaymentStatus || undefined,
          tracking_number: trackingNumber || undefined
        });
        if (!updated) return sendJson(res, 404, { error: 'Order not found' });

        logAdminAction(
          user.email,
          'UPDATE_ORDER_STATUS',
          'orders',
          updated.order_number || orderId,
          `Status -> ${updated.status}, Payment -> ${updated.payment_status}`
        );
        return sendJson(res, 200, {
          message: `Order ${updated.order_number || orderId} updated (status: ${updated.status}, payment: ${updated.payment_status}).`,
          order: updated
        });
      }

      // Admin Process Refund & Credit Invoice
      if (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/refund') && method === 'POST') {
        const orderId = pathname.replace('/api/admin/orders/', '').replace('/refund', '');
        const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
        if (!order) return sendJson(res, 404, { error: 'Order not found' });

        const history = JSON.parse(order.tracking_history_json || '[]');
        const creditInvoice = `CR-IL-${Math.floor(100000 + Math.random() * 900000)}`;
        history.push({
          status: `Full Refund Processed & Credit Tax Invoice (${creditInvoice}) Issued`,
          location: 'Dinu Market Finance & Billing',
          timestamp: new Date().toISOString()
        });

        db.prepare(`
          UPDATE orders
          SET status = 'refunded', payment_status = 'refunded', tracking_history_json = ?, updated_at = ?
          WHERE id = ?
        `).run(JSON.stringify(history), new Date().toISOString(), orderId);

        logAdminAction(user.email, 'PROCESS_REFUND', 'orders', order.order_number, `Refunded ₪${order.total_ils} (${creditInvoice})`);
        return sendJson(res, 200, { message: `Refunded ₪${order.total_ils.toFixed(2)} for Order ${order.order_number}. Credit Invoice ${creditInvoice} issued.` });
      }

      // =========================================================================
      // CUSTOMER ACCOUNT MANAGEMENT API (RBAC Protected, Supabase Auth + DB)
      // =========================================================================
      const canWriteCustomers = ['admin', 'super_admin'].includes(user.role);

      if (pathname === '/api/admin/customers' && method === 'GET') {
        try {
          const allCustomers = await listAllManagedCustomers();
          const stats = computeCustomerDashboardStats(allCustomers);
          const filters = {
            q: parsedUrl.searchParams.get('q') || '',
            status: parsedUrl.searchParams.get('status') || '',
            reg_from: parsedUrl.searchParams.get('reg_from') || '',
            reg_to: parsedUrl.searchParams.get('reg_to') || '',
            login_from: parsedUrl.searchParams.get('login_from') || '',
            login_to: parsedUrl.searchParams.get('login_to') || '',
            orders: parsedUrl.searchParams.get('orders') || ''
          };
          const filtered = filterManagedCustomers(allCustomers, filters);
          return sendJson(res, 200, {
            customers: filtered,
            stats,
            permissions: {
              can_write: canWriteCustomers,
              can_export: canWriteCustomers
            }
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to load customer accounts.' });
        }
      }

      if (pathname === '/api/admin/customers/export' && method === 'GET') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        try {
          const format = parsedUrl.searchParams.get('format') || 'csv';
          const filters = {
            q: parsedUrl.searchParams.get('q') || '',
            status: parsedUrl.searchParams.get('status') || '',
            reg_from: parsedUrl.searchParams.get('reg_from') || '',
            reg_to: parsedUrl.searchParams.get('reg_to') || '',
            login_from: parsedUrl.searchParams.get('login_from') || '',
            login_to: parsedUrl.searchParams.get('login_to') || '',
            orders: parsedUrl.searchParams.get('orders') || ''
          };
          const exported = await exportFilteredCustomers(filters, format, user);
          res.writeHead(200, {
            'Content-Type': exported.contentType,
            'Content-Disposition': `attachment; filename="${exported.filename}"`,
            'Cache-Control': 'no-store'
          });
          res.end(exported.body);
          return;
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to export customer list.' });
        }
      }

      if (pathname === '/api/admin/customers' && method === 'POST') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const body = await readJsonBody(req);
        try {
          const result = await adminCreateCustomer(body, user);
          return sendJson(res, 201, {
            message: 'Customer account successfully created.',
            customer: result.customer,
            activation_email_sent: result.activation_email_sent
          });
        } catch (err) {
          const payload = { error: err.message || 'Unable to create customer account.' };
          if (err.code) payload.code = err.code;
          if (err.existing_customer) payload.existing_customer = err.existing_customer;
          return sendJson(res, err.statusCode || 400, payload);
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && pathname.endsWith('/orders') && method === 'GET') {
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').replace('/orders', '').trim());
        try {
          const data = await getCustomerOrdersById(customerId);
          if (!data) return sendJson(res, 404, { error: 'Customer account not found.' });
          return sendJson(res, 200, data);
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to load customer orders.' });
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && pathname.endsWith('/suspend') && method === 'POST') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').replace('/suspend', '').trim());
        const body = await readJsonBody(req);
        try {
          const customer = await adminChangeCustomerStatus(
            customerId,
            { targetStatus: 'suspended', reason: body.reason || '' },
            user
          );
          return sendJson(res, 200, { message: 'Customer account suspended.', customer });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message || 'Unable to suspend customer account.' });
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && pathname.endsWith('/reactivate') && method === 'POST') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').replace('/reactivate', '').trim());
        const body = await readJsonBody(req);
        try {
          const customer = await adminChangeCustomerStatus(
            customerId,
            { targetStatus: 'active', reason: body.reason || '' },
            user
          );
          return sendJson(res, 200, { message: 'Customer account reactivated.', customer });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message || 'Unable to reactivate customer account.' });
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && pathname.endsWith('/reset-password') && method === 'POST') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').replace('/reset-password', '').trim());
        try {
          const result = await adminSendPasswordResetEmail(customerId, user);
          return sendJson(res, 200, { message: 'Password reset email sent.', ...result });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message || 'Unable to send password reset email.' });
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && method === 'GET') {
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').trim());
        try {
          const data = await getCustomerOrdersById(customerId);
          if (!data) return sendJson(res, 404, { error: 'Customer account not found.' });
          return sendJson(res, 200, data);
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message || 'Unable to load customer details.' });
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && method === 'PATCH') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').trim());
        const body = await readJsonBody(req);
        try {
          const customer = await adminUpdateCustomer(customerId, body, user);
          return sendJson(res, 200, { message: 'Customer information successfully updated.', customer });
        } catch (err) {
          const payload = { error: err.message || 'Unable to update customer information.' };
          if (err.code) payload.code = err.code;
          return sendJson(res, err.statusCode || 400, payload);
        }
      }

      if (pathname.startsWith('/api/admin/customers/') && method === 'DELETE') {
        if (!canWriteCustomers) {
          return sendJson(res, 403, { error: 'You do not have permission to perform this action.' });
        }
        const customerId = decodeURIComponent(pathname.replace('/api/admin/customers/', '').trim());
        try {
          const result = await adminPermanentlyDeleteCustomer(customerId, user);
          return sendJson(res, 200, {
            message: 'Customer account has been permanently deleted successfully.',
            ...result
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, {
            error: err.message || 'Unable to permanently delete customer account.'
          });
        }
      }

      // Admin Update Shipping Zone Rates & Free-Shipping Threshold
      if (pathname.startsWith('/api/admin/shipping-zones/') && method === 'PATCH') {
        const zoneCode = pathname.replace('/api/admin/shipping-zones/', '');
        const body = await readJsonBody(req);
        const stdRate = Math.max(0, Number(body.standard_rate_ils ?? 29));
        const freeThreshold = Math.max(0, Number(body.free_threshold_ils ?? 250));
        const lockerRate = Math.max(0, Number(body.locker_rate_ils ?? 19));

        db.prepare(`
          UPDATE shipping_zones
          SET standard_rate_ils = ?, locker_rate_ils = ?, free_threshold_ils = ?
          WHERE zone_code = ?
        `).run(stdRate, lockerRate, freeThreshold, zoneCode);

        logAdminAction(
          user.email,
          'UPDATE_SHIPPING_ZONE',
          'shipping_zones',
          zoneCode,
          `Standard ₪${stdRate}, Locker ₪${lockerRate}, Free Threshold ₪${freeThreshold}`
        );
        return sendJson(res, 200, { message: `Updated shipping zone ${zoneCode}.` });
      }

      // Admin Create Promotional Discount Code
      if (pathname === '/api/admin/discounts' && method === 'POST') {
        const body = await readJsonBody(req);
        const code = sanitizeText(body.code || '', 24).toUpperCase();
        const description = sanitizeText(body.description || '', 140);
        const discountType = ['percentage', 'fixed', 'free_shipping'].includes(body.discount_type) ? body.discount_type : 'percentage';
        const discountValue = Math.max(0, Number(body.discount_value || 10));
        const minOrder = Math.max(0, Number(body.min_order_ils || 0));

        if (!code) return sendJson(res, 400, { error: 'Promo code is required.' });

        db.prepare(`
          INSERT OR REPLACE INTO discounts (id, code, description, discount_type, discount_value, min_order_ils, is_active)
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `).run(crypto.randomUUID(), code, description || `${code} Discount`, discountType, discountValue, minOrder);

        logAdminAction(user.email, 'CREATE_DISCOUNT', 'discounts', code, `${discountType}: ${discountValue}`);
        return sendJson(res, 201, { message: `Saved promotional code ${code}.` });
      }
    }

    // =========================================================================
    // 10. STATIC FILE SERVER (HTML, CSS, JS, Brand Assets & Region Banners)
    // =========================================================================
    let safeRelPath = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.normalize(path.join(PUBLIC_DIR, safeRelPath));

    if (!filePath.startsWith(PUBLIC_DIR)) {
      return sendJson(res, 403, { error: 'Forbidden path' });
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      applySecurityHeaders(res);
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      if (['.html', '.js', '.css'].includes(ext)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
      if (cookieHeaders.length > 0) {
        for (const [k, v] of cookieHeaders) res.setHeader(k, v);
      }
      res.writeHead(200);
      if (typeof res.on === 'function') {
        return fs.createReadStream(filePath).pipe(res);
      }
      return res.end(fs.readFileSync(filePath));
    }

    // SPA Fallback to index.html for client routes (/ph, /th, /in, /lk, /shop)
    const indexHtmlPath = path.join(PUBLIC_DIR, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.writeHead(200);
      return res.end(fs.readFileSync(indexHtmlPath));
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('Server error:', err);
    return sendJson(res, 500, { error: 'An unexpected server error occurred. Please try again shortly.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`===================================================================`);
    console.log(`  DINU MARKET E-Commerce Server listening on http://localhost:${PORT}`);
    console.log(`  Catalogue Source:    Supabase ("products" + "Product Images")`);
    console.log(`  Admin Demo Login:    admin@dinumarket.co.il / AdminDinu2026!`);
    console.log(`  Customer Demo Login: customer@dinumarket.co.il / Customer2026!`);
    console.log(`===================================================================`);
  });
}

server.server = server;
module.exports = server;
