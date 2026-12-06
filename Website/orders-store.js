/**
 * DINU MARKET — Orders & Order Items Persistence Store
 *
 * Persists orders and individual ordered products to Supabase (`public.orders` and
 * `public.order_items`) when configured and tables exist, while keeping local SQLite
 * synchronized as a fallback so local development and automated tests continue to work
 * seamlessly.
 *
 * Security guarantees:
 * - Never stores raw credit card numbers, CVV codes, or card expiry dates.
 * - Uses SUPABASE_SERVICE_ROLE_KEY exclusively on the server side.
 * - Enforces idempotency_key uniqueness to prevent duplicate orders & emails.
 */

const crypto = require('crypto');
const { db } = require('./db');
const { getSupabaseClient, isSupabaseConfigured } = require('./supabase-client');

let mockOrdersStoreForTests = null;

function __setMockOrdersStoreForTests(mockStore) {
  mockOrdersStoreForTests = mockStore || null;
}

function getServiceSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) return null;
  return getSupabaseClient({ useServiceRole: true });
}

function sanitizeOrderItemForStorage(item, orderId, orderNumber, createdAt) {
  const qty = Math.max(1, parseInt(item.quantity || 1, 10));
  const unitPrice = Number(Number(item.unit_price_ils || 0).toFixed(2));
  const regularPrice = Number(Number(item.regular_price_ils ?? unitPrice).toFixed(2));
  const specialPrice =
    item.special_price_ils !== null && item.special_price_ils !== undefined && Number(item.special_price_ils) > 0
      ? Number(Number(item.special_price_ils).toFixed(2))
      : null;
  const lineTotal = Number(Number(item.line_total_ils ?? unitPrice * qty).toFixed(2));

  // Explicitly exclude internal Cost or sensitive fields
  return {
    id: crypto.randomUUID(),
    order_id: orderId,
    order_number: orderNumber,
    product_id: String(item.product_id || ''),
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
    is_test_order: Boolean(row.is_test_order),
    confirmation_email_sent: Boolean(row.confirmation_email_sent),
    supabase_synced: Boolean(row.supabase_synced),
    shipping_address: shippingAddress,
    items,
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

  const sb = getServiceSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('orders')
        .select('*')
        .eq('idempotency_key', key)
        .maybeSingle();
      if (!error && data) {
        const { data: itemRows } = await sb
          .from('order_items')
          .select('*')
          .eq('order_id', data.id);
        return {
          ...data,
          shipping_address: data.shipping_address_json || {},
          items: Array.isArray(itemRows) ? itemRows : [],
          tracking_history: Array.isArray(data.tracking_history_json) ? data.tracking_history_json : []
        };
      }
    } catch {
      // Ignore network/table fallback errors on lookup
    }
  }

  return null;
}

/**
 * Save order + individual ordered products to Supabase (`orders` & `order_items`)
 * and local SQLite.
 *
 * Returns { order, orderItems, supabaseSynced, supabaseWarning }.
 */
async function saveOrderToSupabaseAndLocal({ orderRecord, cartItems, saveAddress = false, cartId = null }) {
  const now = orderRecord.created_at || new Date().toISOString();
  const orderItems = (cartItems || []).map((item) =>
    sanitizeOrderItemForStorage(item, orderRecord.id, orderRecord.order_number, now)
  );

  // Strip any accidental sensitive payment fields before persistence
  const safeCardLast4 = String(orderRecord.card_last4 || '')
    .replace(/\D/g, '')
    .slice(-4);

  const supabaseOrderRow = {
    id: orderRecord.id,
    order_number: orderRecord.order_number,
    user_id: String(orderRecord.user_id),
    customer_email: orderRecord.customer_email,
    customer_name: orderRecord.customer_name,
    customer_phone: orderRecord.customer_phone || '',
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
    shipping_address_json: orderRecord.shipping_address || {},
    subtotal_ils: Number(Number(orderRecord.subtotal_ils || 0).toFixed(2)),
    discount_code: orderRecord.discount_code || null,
    discount_amount_ils: Number(Number(orderRecord.discount_amount_ils || 0).toFixed(2)),
    shipping_cost_ils: Number(Number(orderRecord.shipping_cost_ils || 0).toFixed(2)),
    vat_included_ils: Number(Number(orderRecord.vat_included_ils || 0).toFixed(2)),
    total_ils: Number(Number(orderRecord.total_ils || 0).toFixed(2)),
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

  let supabaseSynced = false;
  let supabaseWarning = '';

  // 1) Persist to Supabase (or test mock store)
  if (mockOrdersStoreForTests && Array.isArray(mockOrdersStoreForTests.orders)) {
    if (mockOrdersStoreForTests.failNextSave) {
      mockOrdersStoreForTests.failNextSave = false;
      throw new Error('Simulated Supabase order save failure.');
    }
    mockOrdersStoreForTests.orders.push({ ...supabaseOrderRow });
    if (Array.isArray(mockOrdersStoreForTests.order_items)) {
      for (const it of orderItems) {
        mockOrdersStoreForTests.order_items.push({ ...it });
      }
    }
    supabaseSynced = true;
  } else {
    const sb = getServiceSupabase();
    if (sb) {
      try {
        const { error: orderErr } = await sb.from('orders').insert(supabaseOrderRow);
        if (orderErr) {
          supabaseWarning = `Supabase orders insert skipped (${orderErr.message}). Apply Website/supabase/migrations/006_orders_and_order_items.sql in Supabase SQL Editor.`;
          console.warn('[Orders Store]', supabaseWarning);
        } else {
          if (orderItems.length > 0) {
            const { error: itemsErr } = await sb.from('order_items').insert(orderItems);
            if (itemsErr) {
              supabaseWarning = `Supabase order_items insert warning: ${itemsErr.message}`;
              console.warn('[Orders Store]', supabaseWarning);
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
      orderRecord.id,
      orderRecord.order_number,
      String(orderRecord.user_id),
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
      JSON.stringify(orderRecord.shipping_address || {}),
      JSON.stringify(cartItems || []),
      supabaseOrderRow.subtotal_ils,
      supabaseOrderRow.discount_code,
      supabaseOrderRow.discount_amount_ils,
      supabaseOrderRow.shipping_cost_ils,
      supabaseOrderRow.vat_included_ils,
      supabaseOrderRow.total_ils,
      orderRecord.tracking_number,
      orderRecord.carrier_name,
      JSON.stringify(orderRecord.tracking_history || []),
      orderRecord.is_test_order ? 1 : 0,
      supabaseSynced ? 1 : 0,
      now,
      now
    );

    if (saveAddress && orderRecord.shipping_address) {
      const addr = orderRecord.shipping_address;
      db.prepare(`
        INSERT INTO customer_addresses (id, user_id, label, recipient_name, phone, city, zone_code, street_address, apartment_floor, entrance_code, postal_code, delivery_notes, is_default, created_at)
        VALUES (?, ?, 'Saved at Checkout', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        crypto.randomUUID(),
        String(orderRecord.user_id),
        addr.recipient_name || orderRecord.customer_name,
        addr.phone || orderRecord.customer_phone || '',
        addr.city || '',
        orderRecord.zone_code,
        addr.street_address || '',
        addr.apartment_floor || '',
        addr.entrance_code || '',
        addr.postal_code || '',
        addr.delivery_notes || '',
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

  const localOrder = formatSqliteOrderRow(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderRecord.id));
  return {
    order: localOrder,
    orderItems,
    supabaseSynced,
    supabaseWarning
  };
}

/**
 * Mark an order's confirmation email as sent in both local SQLite and Supabase
 * so refreshes or duplicate callbacks never re-send the notification email.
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
    return;
  }

  const sb = getServiceSupabase();
  if (sb) {
    try {
      await sb
        .from('orders')
        .update({
          confirmation_email_sent: Boolean(sent),
          email_sent_to: String(recipient || ''),
          email_subject: String(subject || ''),
          email_delivery_mode: String(deliveryMode || ''),
          updated_at: now
        })
        .eq('id', orderId);
    } catch {
      // Ignore if Supabase orders table has not yet been created
    }
  }
}

module.exports = {
  findOrderByIdempotencyKey,
  saveOrderToSupabaseAndLocal,
  markOrderEmailDispatched,
  sanitizeOrderItemForStorage,
  formatSqliteOrderRow,
  __setMockOrdersStoreForTests
};
