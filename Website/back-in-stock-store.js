/**
 * DINU MARKET — "Back in stock this week" Association Store
 *
 * Manages product associations in Supabase `public.back_in_stock_this_week`
 * (with local SQLite fallback when offline or before migration 010 is applied).
 *
 * Never duplicates product details (name, price, image, stock, etc.) — always
 * joins dynamically against live `public.products`.
 * Public responses NEVER expose product cost or administrative metadata.
 */

const { db } = require('./db');
const {
  getSupabaseClient,
  isSupabaseConfigured,
  fetchSupabaseCatalogue,
  fetchAdminSupabaseProducts
} = require('./supabase-client');

// Local SQLite fallback table (persists associations if Supabase table is not yet created or offline)
db.exec(`
  CREATE TABLE IF NOT EXISTS back_in_stock_this_week (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL UNIQUE,
    added_at TEXT NOT NULL,
    added_by TEXT NOT NULL DEFAULT '',
    display_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_local_bis_order
    ON back_in_stock_this_week (display_order ASC, added_at DESC);
`);

let mockStoreForTests = null;

function __setMockBackInStockStoreForTests(mockStore) {
  mockStoreForTests = mockStore || null;
}

function getServiceSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) return null;
  return getSupabaseClient({ useServiceRole: true });
}

function isMissingTableError(err) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || '').toUpperCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('back_in_stock_this_week');
}

async function readAssociationRows() {
  if (mockStoreForTests && Array.isArray(mockStoreForTests.rows)) {
    const sorted = [...mockStoreForTests.rows].sort((a, b) => {
      const ordDiff = Number(a.display_order || 0) - Number(b.display_order || 0);
      if (ordDiff !== 0) return ordDiff;
      return String(b.added_at || '').localeCompare(String(a.added_at || ''));
    });
    return { rows: sorted, source: 'supabase', migration_required: false };
  }

  const sb = getServiceSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('back_in_stock_this_week')
        .select('id, product_id, added_at, added_by, display_order')
        .order('display_order', { ascending: true })
        .order('added_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return { rows: data, source: 'supabase', migration_required: false };
      }
      if (isMissingTableError(error)) {
        const localRows = db
          .prepare('SELECT id, product_id, added_at, added_by, display_order FROM back_in_stock_this_week ORDER BY display_order ASC, added_at DESC')
          .all();
        return { rows: localRows, source: 'local-fallback', migration_required: true };
      }
    } catch {
      // fall through to local SQLite fallback
    }
  }

  const localRows = db
    .prepare('SELECT id, product_id, added_at, added_by, display_order FROM back_in_stock_this_week ORDER BY display_order ASC, added_at DESC')
    .all();
  return { rows: localRows, source: 'local-fallback', migration_required: false };
}

async function fetchLiveAdminProducts() {
  try {
    const adminProds = await fetchAdminSupabaseProducts();
    if (Array.isArray(adminProds) && adminProds.length > 0) return adminProds;
  } catch {
    // fallback below
  }
  const cat = await fetchSupabaseCatalogue({ forceRefresh: false });
  return Array.isArray(cat.products) ? cat.products : [];
}

async function fetchLivePublicProducts() {
  const cat = await fetchSupabaseCatalogue({ forceRefresh: false });
  return Array.isArray(cat.products) ? cat.products : [];
}

function buildProductMap(products) {
  const map = new Map();
  for (const p of products || []) {
    if (!p || p.status === 'archived') continue;
    map.set(String(p.id), p);
  }
  return map;
}

/**
 * Admin listing: returns ALL assigned products (including out-of-stock products
 * so administrators can still manage or remove them) joined dynamically with live `public.products`.
 */
async function listBackInStockAdmin() {
  const [assoc, products] = await Promise.all([readAssociationRows(), fetchLiveAdminProducts()]);
  const prodMap = buildProductMap(products);

  const items = [];
  for (const row of assoc.rows) {
    const p = prodMap.get(String(row.product_id));
    if (!p) continue; // product no longer exists in public.products
    const regularPrice =
      p.regular_price_ils !== undefined && p.regular_price_ils !== null
        ? Number(p.regular_price_ils)
        : Number(p.price_ils ?? 0);
    const specialPrice =
      p.special_price_ils !== undefined && p.special_price_ils !== null && Number(p.special_price_ils) > 0
        ? Number(p.special_price_ils)
        : null;
    const costVal =
      p.cost_ils !== undefined && p.cost_ils !== null
        ? Number(p.cost_ils)
        : Number(p.cost ?? 0);
    const stockQty = Math.max(0, parseInt(p.stock_quantity ?? 0, 10) || 0);

    items.push({
      association_id: row.id,
      product_id: String(p.id),
      barcode: String(p.barcode || p.barcode_ean || ''),
      product_name: String(p.product_name || p.title || ''),
      country_of_origin: String(p.country_of_origin || p.raw_country || '—'),
      brand: String(p.brand || p.supplier || ''),
      category: String(p.category || p.raw_category || ''),
      price_ils: regularPrice,
      special_price_ils: specialPrice,
      cost_ils: costVal,
      stock_quantity: stockQty,
      is_out_of_stock: stockQty <= 0,
      image_url: p.image_url || '',
      added_at: row.added_at,
      added_by: row.added_by || '',
      display_order: Number(row.display_order || 0)
    });
  }

  return {
    items,
    total_count: items.length,
    source: assoc.source,
    migration_required: assoc.migration_required
  };
}

/**
 * Customer-facing listing for the landing page "Back in stock this week" section.
 * - Dynamically joins with live `public.products`
 * - Strictly excludes out-of-stock products (stock_quantity <= 0)
 * - NEVER exposes Cost or administrative metadata (added_by)
 */
async function listBackInStockPublic() {
  const [assoc, products] = await Promise.all([readAssociationRows(), fetchLivePublicProducts()]);
  const prodMap = buildProductMap(products);

  const items = [];
  for (const row of assoc.rows) {
    const p = prodMap.get(String(row.product_id));
    if (!p) continue;
    const stockQty = Math.max(0, parseInt(p.stock_quantity ?? 0, 10) || 0);
    if (stockQty <= 0) continue; // Hide out-of-stock products from landing page

    // Defensive clone excluding any cost or admin fields
    const safeProduct = { ...p };
    delete safeProduct.cost;
    delete safeProduct.cost_ils;
    delete safeProduct.added_by;
    safeProduct.back_in_stock_added_at = row.added_at;
    safeProduct.back_in_stock_display_order = Number(row.display_order || 0);
    items.push(safeProduct);
  }

  return {
    items,
    total_count: items.length,
    source: assoc.source
  };
}

/**
 * Search existing Supabase `products` by Barcode or Product Name (case-insensitive),
 * flagging products already assigned to "Back in stock this week" or out of stock.
 */
async function searchProductsForBackInStock(q = '', { limit = 30 } = {}) {
  const query = String(q || '').trim();
  const qLower = query.toLowerCase();
  const maxResults = Math.max(1, Math.min(100, parseInt(limit, 10) || 30));

  const [assoc, products] = await Promise.all([readAssociationRows(), fetchLiveAdminProducts()]);
  const assignedIds = new Set(assoc.rows.map((r) => String(r.product_id)));

  const activeProducts = (products || []).filter((p) => p && p.status !== 'archived');
  const matches = !qLower
    ? activeProducts.slice(0, maxResults)
    : activeProducts
        .filter((p) => {
          const barcode = String(p.barcode || p.barcode_ean || '').toLowerCase();
          const name = String(p.product_name || p.title || '').toLowerCase();
          return barcode.includes(qLower) || name.includes(qLower);
        })
        .slice(0, maxResults);

  const results = matches.map((p) => {
    const regularPrice =
      p.regular_price_ils !== undefined && p.regular_price_ils !== null
        ? Number(p.regular_price_ils)
        : Number(p.price_ils ?? 0);
    const specialPrice =
      p.special_price_ils !== undefined && p.special_price_ils !== null && Number(p.special_price_ils) > 0
        ? Number(p.special_price_ils)
        : null;
    const costVal =
      p.cost_ils !== undefined && p.cost_ils !== null
        ? Number(p.cost_ils)
        : Number(p.cost ?? 0);
    const stockQty = Math.max(0, parseInt(p.stock_quantity ?? 0, 10) || 0);

    return {
      product_id: String(p.id),
      barcode: String(p.barcode || p.barcode_ean || ''),
      product_name: String(p.product_name || p.title || ''),
      country_of_origin: String(p.country_of_origin || p.raw_country || '—'),
      brand: String(p.brand || p.supplier || ''),
      category: String(p.category || p.raw_category || ''),
      price_ils: regularPrice,
      special_price_ils: specialPrice,
      cost_ils: costVal,
      stock_quantity: stockQty,
      already_assigned: assignedIds.has(String(p.id)),
      out_of_stock: stockQty <= 0
    };
  });

  return {
    query,
    results,
    total_matches: results.length
  };
}

/**
 * Add one or more products to "Back in stock this week".
 * Validates existence in `public.products`, stock > 0, and non-duplicate assignment.
 * NEVER modifies `public.products`.
 */
async function addProductsToBackInStock(productIds, adminUser = {}) {
  const rawList = Array.isArray(productIds) ? productIds : [];
  const uniqueIds = Array.from(
    new Set(rawList.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    const err = new Error('Please select at least one product to add.');
    err.statusCode = 400;
    throw err;
  }

  const [assoc, products] = await Promise.all([readAssociationRows(), fetchLiveAdminProducts()]);
  const prodMap = buildProductMap(products);
  const assignedIds = new Set(assoc.rows.map((r) => String(r.product_id)));

  const toInsert = [];
  const errors = [];

  for (const pid of uniqueIds) {
    const prod = prodMap.get(pid);
    if (!prod) {
      errors.push({ product_id: pid, reason: 'not_found', message: `Product #${pid} no longer exists in the catalogue.` });
      continue;
    }
    const name = String(prod.product_name || prod.title || `#${pid}`);
    if (assignedIds.has(pid)) {
      errors.push({ product_id: pid, reason: 'duplicate', message: `"${name}" is already assigned to Back in stock this week.` });
      continue;
    }
    const stockQty = Math.max(0, parseInt(prod.stock_quantity ?? 0, 10) || 0);
    if (stockQty <= 0) {
      errors.push({ product_id: pid, reason: 'out_of_stock', message: `"${name}" is out of stock and cannot be added.` });
      continue;
    }
    toInsert.push({ product_id: pid, product_name: name });
  }

  if (toInsert.length === 0) {
    const err = new Error(errors.map((e) => e.message).join(' ') || 'No eligible products could be added.');
    err.statusCode = 400;
    err.details = errors;
    throw err;
  }

  const now = new Date().toISOString();
  const addedBy = String(adminUser?.email || adminUser?.id || 'admin');
  let maxOrder = assoc.rows.reduce((m, r) => Math.max(m, Number(r.display_order || 0)), 0);

  if (mockStoreForTests && Array.isArray(mockStoreForTests.rows)) {
    for (const item of toInsert) {
      maxOrder += 1;
      mockStoreForTests.rows.push({
        id: mockStoreForTests.rows.length + 1,
        product_id: Number.isInteger(Number(item.product_id)) ? Number(item.product_id) : item.product_id,
        added_at: now,
        added_by: addedBy,
        display_order: maxOrder
      });
    }
  } else {
    const sb = getServiceSupabase();
    let savedToSupabase = false;
    if (sb) {
      const sbPayload = toInsert.map((item, idx) => ({
        product_id: Number(item.product_id),
        added_at: now,
        added_by: addedBy,
        display_order: maxOrder + idx + 1
      }));
      const { error } = await sb.from('back_in_stock_this_week').insert(sbPayload);
      if (!error) {
        savedToSupabase = true;
      } else if (!isMissingTableError(error)) {
        const err = new Error(error.message || 'Failed to save products to Supabase.');
        err.statusCode = 502;
        throw err;
      }
    }

    // Always keep local SQLite fallback synchronized
    const insertStmt = db.prepare(`
      INSERT OR IGNORE INTO back_in_stock_this_week (product_id, added_at, added_by, display_order)
      VALUES (?, ?, ?, ?)
    `);
    for (let i = 0; i < toInsert.length; i++) {
      insertStmt.run(String(toInsert[i].product_id), now, addedBy, maxOrder + i + 1);
    }

    if (!savedToSupabase && sb) {
      // Table migration 010 not yet applied in Supabase; saved to local SQLite fallback
    }
  }

  const refreshed = await listBackInStockAdmin();
  return {
    message: 'Selected products have been successfully added to Back in stock this week.',
    added_count: toInsert.length,
    skipped: errors,
    ...refreshed
  };
}

/**
 * Remove one or more products from "Back in stock this week".
 * Deletes ONLY the association records — NEVER deletes or modifies `public.products`.
 */
async function removeProductsFromBackInStock(productIds) {
  const rawList = Array.isArray(productIds) ? productIds : [];
  const uniqueIds = Array.from(
    new Set(rawList.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    const err = new Error('Please select at least one product to remove.');
    err.statusCode = 400;
    throw err;
  }

  if (mockStoreForTests && Array.isArray(mockStoreForTests.rows)) {
    const removeSet = new Set(uniqueIds);
    mockStoreForTests.rows = mockStoreForTests.rows.filter((r) => !removeSet.has(String(r.product_id)));
  } else {
    const sb = getServiceSupabase();
    if (sb) {
      const numericIds = uniqueIds.map((id) => Number(id)).filter((n) => Number.isFinite(n));
      if (numericIds.length > 0) {
        const { error } = await sb
          .from('back_in_stock_this_week')
          .delete()
          .in('product_id', numericIds);
        if (error && !isMissingTableError(error)) {
          const err = new Error(error.message || 'Failed to remove products from Supabase.');
          err.statusCode = 502;
          throw err;
        }
      }
    }

    const delStmt = db.prepare('DELETE FROM back_in_stock_this_week WHERE product_id = ?');
    for (const pid of uniqueIds) {
      delStmt.run(String(pid));
    }
  }

  const refreshed = await listBackInStockAdmin();
  return {
    message: 'Selected products have been removed from Back in stock this week.',
    removed_count: uniqueIds.length,
    ...refreshed
  };
}

module.exports = {
  listBackInStockAdmin,
  listBackInStockPublic,
  searchProductsForBackInStock,
  addProductsToBackInStock,
  removeProductsFromBackInStock,
  __setMockBackInStockStoreForTests
};
