/**
 * DINU MARKET — Orders, Order Items, Customers & Cart Persistence Store
 *
 * Integrates directly with the live Supabase PostgreSQL tables:
 *   - public.customers   (id, full_name, email, phone, default_address, city, postal_code, delivery_notes, role)
 *   - public.orders      (id, order_number, customer_id, customer_name, customer_email, customer_phone,
 *                         delivery_address, city, delivery_notes, status, payment_method, payment_status,
 *                         subtotal, delivery_fee, total_amount, stock_deducted, created_at, updated_at)
 *   - public.order_items (id, order_id, product_id, barcode, product_name, quantity, unit_price, line_total, created_at)
 *   - public.cart_items  (id, customer_id, product_id, quantity, updated_at)
 *
 * Keeps local SQLite synchronized as a fallback so local development and automated tests continue to work seamlessly.
 * Never stores raw credit card numbers, CVV codes, or card expiry dates.
 */

const crypto = require('crypto');
const { db } = require('./db');
const {
  getSupabaseClient,
  isSupabaseConfigured,
  invalidateSupabaseCatalogueCache,
  deductSupabaseStockAfterOrder
} = require('./supabase-client');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let mockOrdersStoreForTests = null;

function __setMockOrdersStoreForTests(mockStore) {
  mockOrdersStoreForTests = mockStore || null;
}

function getServiceSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) return null;
  return getSupabaseClient({ useServiceRole: true });
}

function isValidUuid(val) {
  return UUID_RE.test(String(val || '').trim());
}

function normalizePaymentMethodForDb(method) {
  const m = String(method || 'card').trim().toLowerCase();
  if (m === 'credit_card') return 'card';
  return m || 'card';
}

function formatDeliveryAddressString(addr = {}) {
  if (typeof addr === 'string') return addr.trim();
  const parts = [
    [addr.street_address, addr.building_number].filter(Boolean).join(' '),
    addr.apartment_floor || '',
    addr.entrance_code ? `Code: ${addr.entrance_code}` : '',
    addr.postal_code || ''
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

function sanitizeOrderItemForStorage(item, orderId, orderNumber, createdAt) {
  const qty = Math.max(1, parseInt(item.quantity || 1, 10));
  const unitPrice = Number(Number(item.unit_price_ils ?? item.unit_price ?? 0).toFixed(2));
  const regularPrice = Number(Number(item.regular_price_ils ?? unitPrice).toFixed(2));
  const specialPrice =
    item.special_price_ils !== null && item.special_price_ils !== undefined && Number(item.special_price_ils) > 0
      ? Number(Number(item.special_price_ils).toFixed(2))
      : null;
  const lineTotal = Number(Number(item.line_total_ils ?? item.line_total ?? unitPrice * qty).toFixed(2));
  const numericProdId = Number(item.product_id);

  // Explicitly exclude internal Cost or sensitive fields
  return {
    id: crypto.randomUUID(),
    order_id: orderId,
    order_number: orderNumber,
    product_id: Number.isInteger(numericProdId) && numericProdId > 0 ? numericProdId : String(item.product_id || ''),
    barcode: String(item.barcode || item.barcode_ean || '').trim(),
    product_name: String(item.title || item.product_name || '').trim(),
    volume_weight: String(item.volume_weight || item.size_label || '').trim(),
    variant_code: String(item.variant_code || 'single'),
    variant_label: String(item.variant_label || 'Single Pack'),
    quantity: qty,
    unit_price_ils: unitPrice,
    regular_price_ils: regularPrice,
    special_price_ils: specialPrice,
    used_special_price: Boolean(item.has_special_price && specialPrice !== null),
    line_total_ils: lineTotal,
    created_at: createdAt
  };
}

function formatSupabaseOrderRow(row) {
  if (!row) return null;
  const rawItems = Array.isArray(row.order_items) ? row.order_items : Array.isArray(row.items) ? row.items : [];
  const items = rawItems.map((it) => {
    const qty = Math.max(1, parseInt(it.quantity || 1, 10));
    const unitPrice = Number(it.unit_price ?? it.unit_price_ils ?? 0);
    const lineTotal = Number(it.line_total ?? it.line_total_ils ?? Number((unitPrice * qty).toFixed(2)));
    return {
      id: it.id,
      product_id: String(it.product_id ?? ''),
      barcode: String(it.barcode || ''),
      title: String(it.product_name || it.title || ''),
      product_name: String(it.product_name || it.title || ''),
      quantity: qty,
      unit_price: unitPrice,
      unit_price_ils: unitPrice,
      line_total: lineTotal,
      line_total_ils: lineTotal,
      variant_code: 'single',
      variant_label: 'Single Pack'
    };
  });

  const totalNum = Number(row.total_amount ?? row.total_ils ?? 0);
  const subtotalNum = Number(row.subtotal ?? row.subtotal_ils ?? 0);
  const deliveryFeeNum = Number(row.delivery_fee ?? row.shipping_cost_ils ?? 0);
  const vatIncluded = Number((totalNum - totalNum / 1.18).toFixed(2));

  return {
    id: String(row.id),
    order_number: String(row.order_number || ''),
    customer_id: row.customer_id || null,
    user_id: row.customer_id || null,
    customer_name: String(row.customer_name || ''),
    customer_email: String(row.customer_email || ''),
    customer_phone: String(row.customer_phone || ''),
    delivery_address: String(row.delivery_address || ''),
    city: String(row.city || ''),
    delivery_notes: String(row.delivery_notes || ''),
    shipping_address: {
      recipient_name: String(row.customer_name || ''),
      phone: String(row.customer_phone || ''),
      street_address: String(row.delivery_address || ''),
      city: String(row.city || ''),
      delivery_notes: String(row.delivery_notes || '')
    },
    status: String(row.status || 'pending'),
    payment_method: String(row.payment_method || 'card'),
    payment_status: String(row.payment_status || 'unpaid'),
    subtotal: subtotalNum,
    subtotal_ils: subtotalNum,
    delivery_fee: deliveryFeeNum,
    shipping_cost_ils: deliveryFeeNum,
    vat_included_ils: vatIncluded,
    total_amount: totalNum,
    total_ils: totalNum,
    stock_deducted: Boolean(row.stock_deducted),
    items,
    order_items: items,
    tracking_number: String(row.tracking_number || row.order_number || ''),
    carrier_name: String(row.carrier_name || 'Dinu Market Delivery (Israel)'),
    tax_invoice_number: String(row.tax_invoice_number || row.order_number || ''),
    tracking_history: Array.isArray(row.tracking_history)
      ? row.tracking_history
      : [
          {
            status: `Status: ${String(row.status || 'pending').replace(/_/g, ' ').toUpperCase()}`,
            location: 'Dinu Market Israel',
            timestamp: row.updated_at || row.created_at
          }
        ],
    created_at: row.created_at,
    updated_at: row.updated_at || row.created_at,
    source: 'supabase'
  };
}

function formatSqliteOrderRow(row) {
  if (!row) return null;
  let shippingAddress = {};
  let items = [];
  let trackingHistory = [];
  try {
    shippingAddress = JSON.parse(row.shipping_address_json || '{}');
  } catch {}
  try {
    items = JSON.parse(row.items_json || '[]');
  } catch {}
  try {
    trackingHistory = JSON.parse(row.tracking_history_json || '[]');
  } catch {}

  return {
    ...row,
    subtotal: Number(row.subtotal_ils ?? 0),
    delivery_fee: Number(row.shipping_cost_ils ?? 0),
    total_amount: Number(row.total_ils ?? 0),
    is_test_order: Boolean(row.is_test_order),
    confirmation_email_sent: Boolean(row.confirmation_email_sent),
    supabase_synced: Boolean(row.supabase_synced),
    shipping_address: shippingAddress,
    items,
    order_items: items,
    tracking_history: trackingHistory
  };
}

async function findOrderByIdempotencyKey(idempotencyKey) {
  const key = String(idempotencyKey || '').trim();
  if (!key) return null;

  if (mockOrdersStoreForTests && Array.isArray(mockOrdersStoreForTests.orders)) {
    const found = mockOrdersStoreForTests.orders.find((o) => o.idempotency_key === key);
    if (found) {
      const items = (mockOrdersStoreForTests.order_items || []).filter((it) => it.order_id === found.id);
      return {
        ...found,
        shipping_address: found.shipping_address_json || {},
        items: found.items || items,
        tracking_history: found.tracking_history_json || []
      };
    }
  }

  const localRow = db.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(key);
  if (localRow) {
    return formatSqliteOrderRow(localRow);
  }

  return null;
}

/**
 * Save order + individual ordered products to live Supabase (`public.orders` & `public.order_items`)
 * and local SQLite.
 *
 * Uses the exact live Supabase schema:
 *   public.orders: customer_id, customer_name, customer_email, customer_phone,
 *                  delivery_address, city, delivery_notes, payment_method,
 *                  subtotal, delivery_fee, total_amount, status, payment_status
 *   public.order_items: order_id, product_id, barcode, product_name, quantity, unit_price
 */
async function saveOrderToSupabaseAndLocal({ orderRecord, cartItems, saveAddress = false, cartId = null }) {
  const now = orderRecord.created_at || new Date().toISOString();
  const safeCardLast4 = String(orderRecord.card_last4 || '')
    .replace(/\D/g, '')
    .slice(-4);

  const addr = orderRecord.shipping_address || {};
  const deliveryAddressStr = formatDeliveryAddressString(addr) || String(orderRecord.delivery_address || 'Israel');
  const cityStr = String(addr.city || orderRecord.city || '').trim();
  const deliveryNotesStr = String(addr.delivery_notes || orderRecord.delivery_notes || '').trim();

  let effectiveOrderId = orderRecord.id || crypto.randomUUID();
  let effectiveOrderNumber = orderRecord.order_number;
  let supabaseSynced = false;
  let stockDeductedByTrigger = false;
  let stockSynced = false;
  let customerProfileSynced = false;
  let cartClearedInSupabase = false;
  let supabaseWarning = '';

  const subtotalNum = Number(Number(orderRecord.subtotal_ils ?? orderRecord.subtotal ?? 0).toFixed(2));
  const deliveryFeeNum = Number(Number(orderRecord.shipping_cost_ils ?? orderRecord.delivery_fee ?? 0).toFixed(2));
  const totalNum = Number(Number(orderRecord.total_ils ?? orderRecord.total_amount ?? 0).toFixed(2));
  const vatIncludedNum = Number(Number(orderRecord.vat_included_ils ?? (totalNum - totalNum / 1.18)).toFixed(2));

  // 1) Persist to Supabase (or mock store for tests)
  if (mockOrdersStoreForTests && Array.isArray(mockOrdersStoreForTests.orders)) {
    if (mockOrdersStoreForTests.failNextSave) {
      mockOrdersStoreForTests.failNextSave = false;
      throw new Error('Simulated Supabase order save failure.');
    }
    const mockOrderItems = (cartItems || []).map((item) =>
      sanitizeOrderItemForStorage(item, effectiveOrderId, effectiveOrderNumber, now)
    );
    const mockRow = {
      id: effectiveOrderId,
      order_number: effectiveOrderNumber,
      user_id: orderRecord.user_id ? String(orderRecord.user_id) : null,
      customer_id: isValidUuid(orderRecord.customer_id) ? orderRecord.customer_id : null,
      customer_email: orderRecord.customer_email,
      customer_name: orderRecord.customer_name,
      customer_phone: orderRecord.customer_phone || '',
      delivery_address: deliveryAddressStr,
      city: cityStr,
      delivery_notes: deliveryNotesStr,
      status: orderRecord.status,
      payment_status: orderRecord.payment_status,
      payment_method: orderRecord.payment_method,
      installments: Number(orderRecord.installments || 1),
      transaction_ref: orderRecord.transaction_ref,
      idempotency_key: orderRecord.idempotency_key,
      card_last4: safeCardLast4,
      tax_invoice_number: orderRecord.tax_invoice_number,
      zone_code: orderRecord.zone_code,
      delivery_method: orderRecord.delivery_method,
      shipping_address_json: addr,
      subtotal: subtotalNum,
      subtotal_ils: subtotalNum,
      discount_code: orderRecord.discount_code || null,
      discount_amount_ils: Number(Number(orderRecord.discount_amount_ils || 0).toFixed(2)),
      delivery_fee: deliveryFeeNum,
      shipping_cost_ils: deliveryFeeNum,
      vat_included_ils: vatIncludedNum,
      total_amount: totalNum,
      total_ils: totalNum,
      tracking_number: orderRecord.tracking_number,
      carrier_name: orderRecord.carrier_name,
      tracking_history_json: orderRecord.tracking_history || [],
      is_test_order: Boolean(orderRecord.is_test_order),
      confirmation_email_sent: false,
      email_sent_to: '',
      email_subject: '',
      email_delivery_mode: '',
      created_at: now,
      updated_at: now
    };
    mockOrdersStoreForTests.orders.push(mockRow);
    if (Array.isArray(mockOrdersStoreForTests.order_items)) {
      for (const it of mockOrderItems) {
        mockOrdersStoreForTests.order_items.push({ ...it });
      }
    }
    supabaseSynced = true;
  } else {
    const sb = getServiceSupabase();
    if (sb) {
      try {
        // Step 1: Insert into live public.orders as pending/unpaid first so Postgres generates id + order_number (DM-10001)
        const supabaseCustomerId =
          isValidUuid(orderRecord.customer_id) ? orderRecord.customer_id : null;

        const insertOrderPayload = {
          customer_id: supabaseCustomerId,
          customer_name: String(orderRecord.customer_name || 'Customer').trim(),
          customer_email: String(orderRecord.customer_email || '').trim(),
          customer_phone: String(orderRecord.customer_phone || '').trim() || 'N/A',
          delivery_address: deliveryAddressStr,
          city: cityStr || null,
          delivery_notes: deliveryNotesStr || null,
          payment_method: normalizePaymentMethodForDb(orderRecord.payment_method),
          subtotal: subtotalNum,
          delivery_fee: deliveryFeeNum,
          total_amount: totalNum,
          status: 'pending',
          payment_status: 'unpaid'
        };

        const { data: insertedOrder, error: orderErr } = await sb
          .from('orders')
          .insert(insertOrderPayload)
          .select('*')
          .single();

        if (orderErr) {
          supabaseWarning = `Supabase orders insert skipped (${orderErr.message}).`;
          console.warn('[Orders Store]', supabaseWarning);
        } else if (insertedOrder) {
          effectiveOrderId = String(insertedOrder.id);
          effectiveOrderNumber = String(insertedOrder.order_number || effectiveOrderNumber);

          // Step 2: Insert all purchased line items into public.order_items BEFORE marking order paid
          //         so trg_orders_sync_inventory sees every line item when it fires!
          const sbOrderItems = (cartItems || []).map((item) => {
            const numericProdId = Number(item.product_id);
            const qty = Math.max(1, parseInt(item.quantity || 1, 10));
            const unitPrice = Number(Number(item.unit_price_ils ?? item.unit_price ?? 0).toFixed(2));
            return {
              order_id: effectiveOrderId,
              product_id: Number.isInteger(numericProdId) && numericProdId > 0 ? numericProdId : null,
              barcode: String(item.barcode || item.barcode_ean || '').trim() || null,
              product_name: String(item.title || item.product_name || 'Product').trim(),
              quantity: qty,
              unit_price: unitPrice
            };
          });

          if (sbOrderItems.length > 0) {
            const { error: itemsErr } = await sb.from('order_items').insert(sbOrderItems);
            if (itemsErr) {
              supabaseWarning = `Supabase order_items insert warning: ${itemsErr.message}`;
              console.warn('[Orders Store]', supabaseWarning);
            }
          }

          // Step 3: Finalize order to status='paid', payment_status='paid' (triggers trg_orders_sync_inventory)
          if (orderRecord.finalize_as_paid !== false) {
            const { data: finalizedOrder, error: finErr } = await sb
              .from('orders')
              .update({
                status: 'paid',
                payment_status: 'paid',
                updated_at: new Date().toISOString()
              })
              .eq('id', effectiveOrderId)
              .select('*')
              .single();

            if (!finErr && finalizedOrder) {
              stockDeductedByTrigger = Boolean(finalizedOrder.stock_deducted);
              if (stockDeductedByTrigger) {
                stockSynced = true;
                invalidateSupabaseCatalogueCache();
              } else if (orderRecord.deduct_inventory_if_needed !== false) {
                // Fallback: trigger did not mark stock_deducted, so update public.products safely once
                const dedRes = await deductSupabaseStockAfterOrder(cartItems).catch((e) => ({
                  updated: false,
                  reason: e.message
                }));
                if (dedRes?.updated) {
                  stockSynced = true;
                  await sb
                    .from('orders')
                    .update({ stock_deducted: true, updated_at: new Date().toISOString() })
                    .eq('id', effectiveOrderId);
                }
              }
            }
          }

          // Step 4: If logged in (valid UUID customer_id), update public.customers profile & clear public.cart_items
          if (supabaseCustomerId) {
            try {
              const { data: existingCust } = await sb
                .from('customers')
                .select('id, phone, default_address, city, postal_code, delivery_notes')
                .eq('id', supabaseCustomerId)
                .maybeSingle();

              if (existingCust) {
                const custPatch = { updated_at: new Date().toISOString() };
                if (orderRecord.customer_phone && orderRecord.customer_phone !== existingCust.phone) {
                  custPatch.phone = String(orderRecord.customer_phone).trim();
                }
                if (deliveryAddressStr && deliveryAddressStr !== existingCust.default_address) {
                  custPatch.default_address = deliveryAddressStr;
                }
                if (cityStr && cityStr !== existingCust.city) {
                  custPatch.city = cityStr;
                }
                if (addr.postal_code && String(addr.postal_code).trim() !== existingCust.postal_code) {
                  custPatch.postal_code = String(addr.postal_code).trim();
                }
                if (deliveryNotesStr && deliveryNotesStr !== existingCust.delivery_notes) {
                  custPatch.delivery_notes = deliveryNotesStr;
                }
                if (Object.keys(custPatch).length > 1) {
                  const { error: custErr } = await sb
                    .from('customers')
                    .update(custPatch)
                    .eq('id', supabaseCustomerId);
                  if (!custErr) customerProfileSynced = true;
                }
              }
            } catch (custSyncErr) {
              console.warn('[Orders Store] Customer profile sync warning:', custSyncErr.message);
            }

            try {
              const { error: cartDelErr } = await sb
                .from('cart_items')
                .delete()
                .eq('customer_id', supabaseCustomerId);
              if (!cartDelErr) cartClearedInSupabase = true;
            } catch (cartSyncErr) {
              console.warn('[Orders Store] Supabase cart clear warning:', cartSyncErr.message);
            }
          }

          supabaseSynced = true;
        }
      } catch (err) {
        supabaseWarning = `Supabase orders unavailable (${err.message}). Saved to local SQLite fallback.`;
        console.warn('[Orders Store]', supabaseWarning);
      }
    }
  }

  const orderItems = (cartItems || []).map((item) =>
    sanitizeOrderItemForStorage(item, effectiveOrderId, effectiveOrderNumber, now)
  );

  // 2) Persist to local SQLite transaction (and clear cart + optionally save address)
  db.exec('BEGIN IMMEDIATE TRANSACTION;');
  try {
    db.prepare(`
      INSERT INTO orders (
        id, order_number, user_id, customer_email, customer_name, customer_phone,
        status, payment_status, payment_method, installments, transaction_ref, idempotency_key,
        card_last4, tax_invoice_number, zone_code, delivery_method,
        shipping_address_json, items_json, subtotal_ils, discount_code, discount_amount_ils,
        shipping_cost_ils, vat_included_ils, total_ils, tracking_number, carrier_name,
        tracking_history_json, confirmation_email_sent, is_test_order,
        email_sent_to, email_subject, email_delivery_mode, supabase_synced,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, 0, ?,
        '', '', '', ?,
        ?, ?
      )
    `).run(
      effectiveOrderId,
      effectiveOrderNumber,
      String(orderRecord.user_id || 'guest'),
      orderRecord.customer_email,
      orderRecord.customer_name,
      orderRecord.customer_phone || '',
      orderRecord.status,
      orderRecord.payment_status,
      orderRecord.payment_method,
      Number(orderRecord.installments || 1),
      orderRecord.transaction_ref,
      orderRecord.idempotency_key,
      safeCardLast4,
      orderRecord.tax_invoice_number,
      orderRecord.zone_code,
      orderRecord.delivery_method,
      JSON.stringify(addr),
      JSON.stringify(cartItems || []),
      subtotalNum,
      orderRecord.discount_code || null,
      Number(Number(orderRecord.discount_amount_ils || 0).toFixed(2)),
      deliveryFeeNum,
      vatIncludedNum,
      totalNum,
      orderRecord.tracking_number,
      orderRecord.carrier_name,
      JSON.stringify(orderRecord.tracking_history || []),
      orderRecord.is_test_order ? 1 : 0,
      supabaseSynced ? 1 : 0,
      now,
      now
    );

    if (saveAddress && orderRecord.user_id && addr.street_address) {
      db.prepare(`
        INSERT INTO customer_addresses (id, user_id, label, recipient_name, phone, city, zone_code, street_address, apartment_floor, entrance_code, postal_code, delivery_notes, is_default, created_at)
        VALUES (?, ?, 'Saved at Checkout', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        crypto.randomUUID(),
        String(orderRecord.user_id),
        addr.recipient_name || orderRecord.customer_name,
        addr.phone || orderRecord.customer_phone || '',
        cityStr,
        orderRecord.zone_code,
        addr.street_address || '',
        addr.apartment_floor || '',
        addr.entrance_code || '',
        addr.postal_code || '',
        deliveryNotesStr,
        now
      );
    }

    if (cartId) {
      db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
      db.prepare('UPDATE carts SET discount_code = NULL, updated_at = ? WHERE id = ?').run(now, cartId);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const localOrder = formatSqliteOrderRow(db.prepare('SELECT * FROM orders WHERE id = ?').get(effectiveOrderId));
  return {
    order: localOrder,
    orderItems,
    supabaseSynced,
    stockDeductedByTrigger,
    stockSynced,
    customerProfileSynced,
    cartClearedInSupabase,
    supabaseWarning
  };
}

/**
 * Mark an order's confirmation email as sent in local SQLite (and mock store in tests).
 */
async function markOrderEmailDispatched(orderId, { sent, recipient, subject, deliveryMode }) {
  const now = new Date().toISOString();
  const sentFlag = sent ? 1 : 0;

  db.prepare(`
    UPDATE orders
    SET confirmation_email_sent = ?, email_sent_to = ?, email_subject = ?, email_delivery_mode = ?, updated_at = ?
    WHERE id = ?
  `).run(sentFlag, String(recipient || ''), String(subject || ''), String(deliveryMode || ''), now, orderId);

  if (mockOrdersStoreForTests && Array.isArray(mockOrdersStoreForTests.orders)) {
    const idx = mockOrdersStoreForTests.orders.findIndex((o) => o.id === orderId);
    if (idx >= 0) {
      mockOrdersStoreForTests.orders[idx] = {
        ...mockOrdersStoreForTests.orders[idx],
        confirmation_email_sent: Boolean(sent),
        email_sent_to: String(recipient || ''),
        email_subject: String(subject || ''),
        email_delivery_mode: String(deliveryMode || ''),
        updated_at: now
      };
    }
  }
}

/**
 * Fetch all orders from Supabase `public.orders` joined with `public.order_items`,
 * merged with any local-only SQLite fallback orders (deduplicated by order_number),
 * together with live-connection metadata and the authoritative total count.
 */
async function listAllOrdersWithMeta() {
  if (mockOrdersStoreForTests && Array.isArray(mockOrdersStoreForTests.orders)) {
    const itemsByOrder = new Map();
    for (const it of mockOrdersStoreForTests.order_items || []) {
      const oid = String(it.order_id || '');
      if (!itemsByOrder.has(oid)) itemsByOrder.set(oid, []);
      itemsByOrder.get(oid).push(it);
    }
    const mockFormatted = mockOrdersStoreForTests.orders
      .map((o) =>
        formatSupabaseOrderRow({
          ...o,
          order_items: Array.isArray(o.order_items)
            ? o.order_items
            : Array.isArray(o.items)
              ? o.items
              : itemsByOrder.get(String(o.id)) || []
        })
      )
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const isLive = mockOrdersStoreForTests.supabaseLive !== false;
    return {
      orders: mockFormatted,
      supabase_live: isLive,
      total_orders_count: mockFormatted.length,
      supabase_orders_count: isLive ? mockFormatted.length : 0,
      source: isLive ? 'supabase' : 'local'
    };
  }

  const localOrders = db
    .prepare('SELECT * FROM orders ORDER BY created_at DESC')
    .all()
    .map(formatSqliteOrderRow);

  const sb = getServiceSupabase();
  if (!sb) {
    return {
      orders: localOrders,
      supabase_live: false,
      total_orders_count: localOrders.length,
      supabase_orders_count: 0,
      source: 'local'
    };
  }

  try {
    const { data, error } = await sb
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false })
      .range(0, 4999);

    if (error || !Array.isArray(data)) {
      return {
        orders: localOrders,
        supabase_live: false,
        total_orders_count: localOrders.length,
        supabase_orders_count: 0,
        source: 'local'
      };
    }

    const sbFormatted = data.map(formatSupabaseOrderRow);
    const seenIds = new Set(sbFormatted.map((o) => String(o.id)));
    const seenNums = new Set(sbFormatted.map((o) => String(o.order_number)));

    const merged = [...sbFormatted];
    for (const loc of localOrders) {
      if (!seenIds.has(String(loc.id)) && !seenNums.has(String(loc.order_number))) {
        merged.push(loc);
      }
    }
    merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return {
      orders: merged,
      supabase_live: true,
      total_orders_count: merged.length,
      supabase_orders_count: sbFormatted.length,
      source: 'supabase'
    };
  } catch {
    return {
      orders: localOrders,
      supabase_live: false,
      total_orders_count: localOrders.length,
      supabase_orders_count: 0,
      source: 'local'
    };
  }
}

async function listAllOrdersMerged() {
  const meta = await listAllOrdersWithMeta();
  return meta.orders;
}

/**
 * Search ALL orders stored in Supabase (never limited to 10 visible rows)
 * by Order # or by Customer name (first, last, or full name — case-insensitive),
 * returning both matching orders and auto-suggest dropdown items.
 */
async function searchAdminOrders({
  searchBy = 'order_number',
  q = '',
  customerId = '',
  customerEmail = '',
  orderNumber = '',
  limit = 25
} = {}) {
  const mode = String(searchBy || 'order_number').trim().toLowerCase() === 'customer' ? 'customer' : 'order_number';
  const query = String(q || '').trim();
  const qLower = query.toLowerCase();
  const exactOrderNum = String(orderNumber || '').trim();
  const exactCustomerId = String(customerId || '').trim();
  const exactCustomerEmail = String(customerEmail || '').trim().toLowerCase();
  const maxSuggestions = Math.max(1, Math.min(100, parseInt(limit, 10) || 25));

  const meta = await listAllOrdersWithMeta();
  const allOrders = meta.orders || [];

  let matchingOrders = [];
  let suggestions = [];

  if (exactOrderNum) {
    const targetLower = exactOrderNum.toLowerCase();
    matchingOrders = allOrders.filter(
      (o) => String(o.order_number || '').trim().toLowerCase() === targetLower
    );
    suggestions = matchingOrders.slice(0, maxSuggestions).map((o) => ({
      order_id: o.id,
      order_number: o.order_number,
      customer_id: o.customer_id || null,
      customer_name: o.customer_name || '',
      customer_email: o.customer_email || '',
      total_amount: Number(o.total_amount ?? o.total_ils ?? 0),
      status: o.status || 'pending',
      created_at: o.created_at || ''
    }));
  } else if (exactCustomerId || exactCustomerEmail) {
    matchingOrders = allOrders.filter((o) => {
      if (exactCustomerId) {
        return String(o.customer_id || '').trim() === exactCustomerId;
      }
      return String(o.customer_email || '').trim().toLowerCase() === exactCustomerEmail;
    });
  } else if (mode === 'order_number') {
    matchingOrders = !qLower
      ? allOrders
      : allOrders.filter((o) => String(o.order_number || '').toLowerCase().includes(qLower));

    suggestions = matchingOrders.slice(0, maxSuggestions).map((o) => ({
      order_id: o.id,
      order_number: o.order_number,
      customer_id: o.customer_id || null,
      customer_name: o.customer_name || '',
      customer_email: o.customer_email || '',
      total_amount: Number(o.total_amount ?? o.total_ils ?? 0),
      status: o.status || 'pending',
      created_at: o.created_at || ''
    }));
  } else {
    // Customer search: case-insensitive match on first name, last name, or full name
    const tokens = qLower.split(/\s+/).filter(Boolean);
    matchingOrders = !qLower
      ? allOrders
      : allOrders.filter((o) => {
          const fullName = String(o.customer_name || '').trim().toLowerCase();
          if (!fullName) return false;
          if (fullName.includes(qLower)) return true;
          const nameParts = fullName.split(/\s+/).filter(Boolean);
          return tokens.every((tok) => nameParts.some((part) => part.includes(tok)));
        });

    // Aggregate distinct customers (by unique customer_id when available, else guest email)
    const customerMap = new Map();
    for (const o of matchingOrders) {
      const cid = o.customer_id ? String(o.customer_id).trim() : '';
      const email = String(o.customer_email || '').trim();
      const name = String(o.customer_name || '').trim();
      const key = cid ? `id:${cid}` : `guest:${email.toLowerCase() || name.toLowerCase()}`;
      if (!customerMap.has(key)) {
        customerMap.set(key, {
          key,
          customer_id: cid || null,
          customer_name: name || email || 'Guest Customer',
          customer_email: email,
          order_count: 0
        });
      }
      customerMap.get(key).order_count += 1;
    }

    const distinctCustomers = Array.from(customerMap.values());
    // Count how many distinct customers share the exact same normalized name
    const nameCounts = new Map();
    for (const c of distinctCustomers) {
      const normName = String(c.customer_name || '').trim().toLowerCase();
      nameCounts.set(normName, (nameCounts.get(normName) || 0) + 1);
    }

    suggestions = distinctCustomers
      .sort((a, b) => a.customer_name.localeCompare(b.customer_name))
      .slice(0, maxSuggestions)
      .map((c) => ({
        ...c,
        has_duplicate_name: (nameCounts.get(String(c.customer_name || '').trim().toLowerCase()) || 0) > 1
      }));
  }

  return {
    search_by: mode,
    query,
    orders: matchingOrders,
    total_matches: matchingOrders.length,
    total_orders_count: meta.total_orders_count,
    supabase_live: meta.supabase_live,
    suggestions
  };
}

/**
 * Update order status and/or payment_status in Supabase `public.orders` (which automatically
 * triggers the DB stock deduction on `public.products` when marked paid!) and local SQLite.
 */
async function updateOrderStatusAndPayment(orderId, { status, payment_status, tracking_number } = {}) {
  const idStr = String(orderId || '').trim();
  const now = new Date().toISOString();
  let updatedSupabaseOrder = null;

  const sb = getServiceSupabase();
  if (sb && isValidUuid(idStr)) {
    const patch = { updated_at: now };
    if (status) patch.status = String(status).trim().toLowerCase();
    if (payment_status) patch.payment_status = String(payment_status).trim().toLowerCase();

    try {
      const { data, error } = await sb
        .from('orders')
        .update(patch)
        .eq('id', idStr)
        .select('*, order_items(*)')
        .maybeSingle();

      if (!error && data) {
        updatedSupabaseOrder = formatSupabaseOrderRow(data);
        // Refresh catalogue cache because Supabase trigger may have deducted stock on public.products
        invalidateSupabaseCatalogueCache();
      }
    } catch (err) {
      console.warn('[Orders Store] Supabase order update warning:', err.message);
    }
  }

  // Also update local SQLite if the order exists there
  const localOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(idStr);
  if (localOrder) {
    const history = JSON.parse(localOrder.tracking_history_json || '[]');
    history.push({
      status: `Order Updated: ${String(status || localOrder.status).toUpperCase()}${payment_status ? ` | Payment: ${String(payment_status).toUpperCase()}` : ''}`,
      location: 'Dinu Market Fulfillment / Courier Hub, Israel',
      timestamp: now
    });
    db.prepare(`
      UPDATE orders
      SET status = COALESCE(NULLIF(?, ''), status),
          payment_status = COALESCE(NULLIF(?, ''), payment_status),
          tracking_number = COALESCE(NULLIF(?, ''), tracking_number),
          tracking_history_json = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      status ? String(status).trim() : '',
      payment_status ? String(payment_status).trim() : '',
      tracking_number ? String(tracking_number).trim() : '',
      JSON.stringify(history),
      now,
      idStr
    );
  }

  if (updatedSupabaseOrder) return updatedSupabaseOrder;
  if (localOrder) return formatSqliteOrderRow(db.prepare('SELECT * FROM orders WHERE id = ?').get(idStr));
  return null;
}

module.exports = {
  findOrderByIdempotencyKey,
  saveOrderToSupabaseAndLocal,
  markOrderEmailDispatched,
  listAllOrdersWithMeta,
  listAllOrdersMerged,
  searchAdminOrders,
  updateOrderStatusAndPayment,
  sanitizeOrderItemForStorage,
  formatSupabaseOrderRow,
  formatSqliteOrderRow,
  isValidUuid,
  __setMockOrdersStoreForTests
};
