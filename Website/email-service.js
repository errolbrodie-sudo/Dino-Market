/**
 * DINU MARKET — Order Notification Email Service & Test Mode Configuration
 *
 * Supports:
 * 1. Configurable TEST_MODE via server-side environment variables:
 *      TEST_MODE=true
 *      TEST_ORDER_EMAIL=errolbrodie@gmail.com
 *      ORDER_EMAIL_SUBJECT_PREFIX="ORDER - "
 * 2. Live email delivery via:
 *      - Resend HTTP API (RESEND_API_KEY + EMAIL_FROM)
 *      - Pure-Node SMTP over TLS/STARTTLS (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM)
 *      - Local Outbox preview fallback (Website/data/sent_emails/) when no live SMTP/API credentials are configured
 * 3. Strict security & privacy:
 *      - Never exposes credentials to client-side code
 *      - Never includes internal product Cost or sensitive payment card details in emails
 *      - In test mode, strictly overrides recipient to TEST_ORDER_EMAIL so actual customers are never emailed
 */

const fs = require('fs');
const path = require('path');
const net = require('net');
const tls = require('tls');

let mockEmailTransportForTests = null;

function __setMockEmailTransportForTests(fn) {
  mockEmailTransportForTests = typeof fn === 'function' ? fn : null;
}

function isTestModeEnabled() {
  return String(process.env.TEST_MODE || '').trim().toLowerCase() === 'true';
}

function getTestOrderEmail() {
  return String(process.env.TEST_ORDER_EMAIL || 'errolbrodie@gmail.com').trim();
}

/**
 * Returns the exact uppercase prefix "ORDER - " (preserving spaces before and after the hyphen).
 */
function getOrderEmailSubjectPrefix() {
  const raw = String(process.env.ORDER_EMAIL_SUBJECT_PREFIX || 'ORDER - ').replace(/^["']|["']$/g, '');
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed === 'ORDER -' || trimmed === 'ORDER-') {
    return 'ORDER - ';
  }
  return trimmed.endsWith('-') ? `${trimmed} ` : `${trimmed} `;
}

/**
 * Builds the exact order notification subject line:
 *   ORDER - <orderNumber> - <customerFullName>
 * Guarantees uppercase prefix, exact spaces around hyphen, and no prefix duplication.
 */
function buildOrderEmailSubject(orderNumber, customerFullName) {
  const prefix = getOrderEmailSubjectPrefix(); // "ORDER - "
  const cleanOrderNum = String(orderNumber || '')
    .trim()
    .replace(/^ORDER\s*-\s*/i, '');
  const cleanName = String(customerFullName || 'Customer').trim() || 'Customer';
  return `${prefix}${cleanOrderNum} - ${cleanName}`;
}

/**
 * Resolves the authoritative recipient email address.
 * In test mode, ALWAYS overrides the customer email with TEST_ORDER_EMAIL
 * so actual customers never receive test order notifications.
 */
function resolveOrderEmailRecipient(customerEmail, isTestOrder = false) {
  if (isTestModeEnabled() || isTestOrder) {
    return getTestOrderEmail();
  }
  return String(customerEmail || '').trim();
}

/**
 * Returns ONLY safe, non-sensitive test mode metadata for `/api/bootstrap`.
 * Never includes SMTP passwords, API keys, or service role keys.
 */
function getPublicTestModeConfig() {
  if (!isTestModeEnabled()) {
    return {
      enabled: false,
      payment_provider_mode: 'live',
      default_payment: null
    };
  }
  return {
    enabled: true,
    payment_provider_mode: 'sandbox',
    order_email_override: getTestOrderEmail(),
    default_payment: {
      payment_method: 'credit_card',
      cardholder_name: 'Test Customer',
      card_number_masked: '4242 •••• •••• 4242',
      card_last4: '4242',
      card_expiry: '12/29',
      card_cvv: '123',
      installments: 1
    }
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIls(amount) {
  const num = Number(amount || 0);
  return `₪${Number.isFinite(num) ? num.toFixed(2) : '0.00'}`;
}

function formatDeliveryAddress(addr = {}) {
  const parts = [
    [addr.street_address, addr.building_number].filter(Boolean).join(' '),
    addr.apartment_floor ? `Apt/Floor: ${addr.apartment_floor}` : '',
    addr.entrance_code ? `Entrance Code: ${addr.entrance_code}` : '',
    [addr.city, addr.postal_code].filter(Boolean).join(' '),
    addr.zone_code ? `Zone: ${addr.zone_code}` : '',
    'Israel'
  ].filter(Boolean);
  return parts.join(', ');
}

function formatPaymentMethodLabel(method, cardLast4) {
  const map = {
    credit_card: 'Credit / Debit Card (Sandbox)',
    bit: 'Bit (Israel)',
    apple_pay: 'Apple Pay',
    google_pay: 'Google Pay',
    paypal: 'PayPal Express'
  };
  const base = map[String(method || '').toLowerCase()] || String(method || 'Card').toUpperCase();
  const cleanLast4 = String(cardLast4 || '').replace(/\D/g, '').slice(-4);
  return cleanLast4 ? `${base} (•••• ${cleanLast4})` : base;
}

/**
 * Generates the structured HTML and plain-text order notification email.
 * Explicitly excludes internal Cost and sensitive card data.
 */
function buildOrderNotificationEmail(order) {
  const isTest = Boolean(order.is_test_order);
  const addr = order.shipping_address || {};
  const customerName = String(order.customer_name || addr.recipient_name || 'Customer').trim();
  const customerEmail = String(order.customer_email || '').trim();
  const customerPhone = String(order.customer_phone || addr.phone || '').trim();
  const deliveryAddress = formatDeliveryAddress(addr);
  const deliveryNotes = String(addr.delivery_notes || '').trim();
  const orderDate = order.created_at
    ? new Date(order.created_at).toLocaleString('en-IL', { timeZone: 'Asia/Jerusalem', hour12: false })
    : new Date().toISOString();

  const subject = buildOrderEmailSubject(order.order_number, customerName);
  const to = resolveOrderEmailRecipient(customerEmail, isTest);
  const paymentMethodDisplay = formatPaymentMethodLabel(order.payment_method, order.card_last4);
  const items = Array.isArray(order.items) ? order.items : [];

  const productRowsHtml = items
    .map((it) => {
      const barcode = String(it.barcode || it.barcode_ean || '—').trim() || '—';
      const name = String(it.product_name || it.title || '').trim();
      const volumeWeight = String(it.volume_weight || it.size_label || '—').trim() || '—';
      const qty = Math.max(1, parseInt(it.quantity || 1, 10));
      const unitPrice = Number(it.unit_price_ils || 0);
      const lineTotal = Number(it.line_total_ils ?? unitPrice * qty);
      const specialTag = it.has_special_price || it.used_special_price
        ? ' <span style="display:inline-block;background:#FFF1F0;color:#C81E1E;font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px;">Special Price</span>'
        : '';

      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;font-family:monospace;font-size:13px;">${escapeHtml(barcode)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;font-weight:600;color:#111827;">${escapeHtml(name)}${specialTag}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;color:#374151;">${escapeHtml(volumeWeight)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;text-align:center;">${qty}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;text-align:right;white-space:nowrap;">${formatIls(unitPrice)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #E5E7EB;text-align:right;font-weight:700;white-space:nowrap;">${formatIls(lineTotal)}</td>
        </tr>
      `;
    })
    .join('');

  const productRowsText = items
    .map((it) => {
      const barcode = String(it.barcode || it.barcode_ean || '—').trim() || '—';
      const name = String(it.product_name || it.title || '').trim();
      const volumeWeight = String(it.volume_weight || it.size_label || '—').trim() || '—';
      const qty = Math.max(1, parseInt(it.quantity || 1, 10));
      const unitPrice = Number(it.unit_price_ils || 0);
      const lineTotal = Number(it.line_total_ils ?? unitPrice * qty);
      const specialNote = it.has_special_price || it.used_special_price ? ' [Special Price]' : '';
      return `| ${barcode} | ${name}${specialNote} | ${volumeWeight} | ${qty} | ${formatIls(unitPrice)} | ${formatIls(lineTotal)} |`;
    })
    .join('\n');

  const discountRowHtml =
    Number(order.discount_amount_ils || 0) > 0
      ? `<tr>
           <td style="padding:6px 0;color:#B91C1C;">Discounts${order.discount_code ? ` (${escapeHtml(order.discount_code)})` : ''}:</td>
           <td style="padding:6px 0;text-align:right;color:#B91C1C;font-weight:600;">-${formatIls(order.discount_amount_ils)}</td>
         </tr>`
      : '';

  const testBannerHtml = isTest
    ? `<div style="background:#FEF3C7;border:2px solid #D97706;color:#92400E;padding:14px 16px;border-radius:8px;margin-bottom:20px;font-weight:700;">
         ⚠️ TEST ORDER — SANDBOX MODE<br/>
         <span style="font-weight:400;font-size:13px;">This is a simulated test order. No actual financial transaction occurred, no real payment card was charged, production inventory was not deducted, and no real delivery was triggered.</span>
       </div>`
    : '';

  const testPaymentConfirmationHtml = isTest
    ? `<div style="margin-top:14px;padding:12px 14px;background:#ECFDF5;border:1px solid #10B981;border-radius:8px;color:#065F46;font-size:13px;">
         <strong>Test Payment Confirmation:</strong> Simulated sandbox payment approved (${escapeHtml(order.transaction_ref || '')}). No actual funds were charged.
       </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background:#F9FAFB;font-family:Arial,Helvetica,sans-serif;color:#1F2937;">
  <div style="max-width:760px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;">
    <div style="background:#14542E;color:#FFFFFF;padding:20px 24px;">
      <div style="font-size:20px;font-weight:800;letter-spacing:0.3px;">DINU MARKET — Order Notification</div>
      <div style="font-size:13px;opacity:0.9;margin-top:4px;">${escapeHtml(subject)}</div>
    </div>

    <div style="padding:24px;">
      ${testBannerHtml}

      <h3 style="margin:0 0 10px;color:#14542E;border-bottom:2px solid #E5E7EB;padding-bottom:6px;">Order Information</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
        <tr><td style="padding:4px 0;width:190px;color:#6B7280;">Order Number:</td><td style="padding:4px 0;font-weight:700;">${escapeHtml(order.order_number)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Order Date &amp; Time:</td><td style="padding:4px 0;">${escapeHtml(orderDate)} (Israel Time)</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Order Status:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(order.status)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Payment Status:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(order.payment_status)}${isTest ? ' (TEST PAYMENT)' : ''}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Payment Method:</td><td style="padding:4px 0;">${escapeHtml(paymentMethodDisplay)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Order Type:</td><td style="padding:4px 0;font-weight:700;color:${isTest ? '#B45309' : '#14542E'};">${isTest ? 'TEST ORDER' : 'LIVE ORDER'}</td></tr>
      </table>

      <h3 style="margin:0 0 10px;color:#14542E;border-bottom:2px solid #E5E7EB;padding-bottom:6px;">Customer Information</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
        <tr><td style="padding:4px 0;width:190px;color:#6B7280;">Full Name:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(customerName)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Email Address:</td><td style="padding:4px 0;">${escapeHtml(customerEmail)}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Telephone Number:</td><td style="padding:4px 0;">${escapeHtml(customerPhone || '—')}</td></tr>
        <tr><td style="padding:4px 0;color:#6B7280;">Delivery Address:</td><td style="padding:4px 0;">${escapeHtml(deliveryAddress)}</td></tr>
        ${deliveryNotes ? `<tr><td style="padding:4px 0;color:#6B7280;">Delivery Instructions:</td><td style="padding:4px 0;">${escapeHtml(deliveryNotes)}</td></tr>` : ''}
      </table>

      <h3 style="margin:0 0 10px;color:#14542E;border-bottom:2px solid #E5E7EB;padding-bottom:6px;">Ordered Products</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13.5px;margin-bottom:20px;">
        <thead>
          <tr style="background:#F3F4F6;text-align:left;">
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;">Barcode</th>
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;">Product Name</th>
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;">Volume-Weight</th>
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;text-align:center;">Quantity</th>
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;text-align:right;">Unit Price (₪)</th>
            <th style="padding:10px 8px;border-bottom:2px solid #D1D5DB;text-align:right;">Total (₪)</th>
          </tr>
        </thead>
        <tbody>
          ${productRowsHtml}
        </tbody>
      </table>

      <h3 style="margin:0 0 10px;color:#14542E;border-bottom:2px solid #E5E7EB;padding-bottom:6px;">Order Financial Summary</h3>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr>
          <td style="padding:6px 0;color:#4B5563;">Product Subtotal:</td>
          <td style="padding:6px 0;text-align:right;font-weight:600;">${formatIls(order.subtotal_ils)}</td>
        </tr>
        ${discountRowHtml}
        <tr>
          <td style="padding:6px 0;color:#4B5563;">Delivery Charges (${escapeHtml(String(order.delivery_method || 'standard').toUpperCase())}):</td>
          <td style="padding:6px 0;text-align:right;font-weight:600;">${Number(order.shipping_cost_ils || 0) === 0 ? 'FREE (₪0.00)' : formatIls(order.shipping_cost_ils)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#6B7280;font-size:13px;">VAT (18% Israeli VAT — already included in prices, not added twice):</td>
          <td style="padding:6px 0;text-align:right;color:#6B7280;font-size:13px;">${formatIls(order.vat_included_ils)}</td>
        </tr>
        <tr style="border-top:2px solid #14542E;">
          <td style="padding:12px 0 4px;font-size:17px;font-weight:800;color:#14542E;">Final Order Total (₪):</td>
          <td style="padding:12px 0 4px;text-align:right;font-size:18px;font-weight:800;color:#14542E;">${formatIls(order.total_ils)}</td>
        </tr>
      </table>

      ${testPaymentConfirmationHtml}
    </div>
  </div>
</body>
</html>`;

  const text = [
    subject,
    '='.repeat(subject.length),
    isTest ? '*** TEST ORDER — NO ACTUAL PAYMENT CHARGED / NO PRODUCTION INVENTORY REDUCED ***' : '',
    '',
    'ORDER INFORMATION',
    `Order Number:       ${order.order_number}`,
    `Order Date & Time:  ${orderDate} (Israel Time)`,
    `Order Status:       ${order.status}`,
    `Payment Status:     ${order.payment_status}${isTest ? ' (TEST PAYMENT)' : ''}`,
    `Payment Method:     ${paymentMethodDisplay}`,
    `Order Type:         ${isTest ? 'TEST ORDER' : 'LIVE ORDER'}`,
    '',
    'CUSTOMER INFORMATION',
    `Full Name:          ${customerName}`,
    `Email Address:      ${customerEmail}`,
    `Telephone Number:   ${customerPhone || '—'}`,
    `Delivery Address:   ${deliveryAddress}`,
    deliveryNotes ? `Delivery Notes:     ${deliveryNotes}` : '',
    '',
    'ORDERED PRODUCTS',
    '| Barcode | Product Name | Volume-Weight | Quantity | Unit Price (₪) | Total (₪) |',
    productRowsText,
    '',
    'ORDER FINANCIAL SUMMARY',
    `Product Subtotal:   ${formatIls(order.subtotal_ils)}`,
    Number(order.discount_amount_ils || 0) > 0
      ? `Discounts:          -${formatIls(order.discount_amount_ils)}${order.discount_code ? ` (${order.discount_code})` : ''}`
      : '',
    `Delivery Charges:   ${Number(order.shipping_cost_ils || 0) === 0 ? 'FREE (₪0.00)' : formatIls(order.shipping_cost_ils)}`,
    `Included 18% VAT:   ${formatIls(order.vat_included_ils)} (already included in prices)`,
    `Final Order Total:  ${formatIls(order.total_ils)}`,
    isTest ? `Test Payment Conf.: Simulated sandbox payment approved (${order.transaction_ref || ''}).` : ''
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    to,
    subject,
    html,
    text,
    is_test_order: isTest
  };
}

/**
 * Pure-Node SMTP sender supporting SSL/TLS (port 465) and STARTTLS (port 587).
 * Compatible with Gmail SMTP (smtp.gmail.com + App Password) and standard SMTP servers.
 */
async function sendViaSmtp({ host, port, user, pass, from, to, subject, html, text }) {
  const smtpPort = Number(port || 465);
  const useImplicitTls = smtpPort === 465;

  const boundary = `----DinuMarketBoundary${Date.now().toString(16)}`;
  const rawMessage = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64'),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(html, 'utf8').toString('base64'),
    `--${boundary}--`,
    ''
  ].join('\r\n');

  return new Promise((resolve, reject) => {
    let socket = useImplicitTls
      ? tls.connect({ host, port: smtpPort, servername: host, timeout: 15000 })
      : net.connect({ host, port: smtpPort, timeout: 15000 });

    let buffer = '';
    let waitingResolve = null;
    let waitingReject = null;

    function attachListeners(sock) {
      sock.setEncoding('utf8');
      sock.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        // Complete SMTP reply ends with "NNN <text>" (space after 3-digit code)
        for (let i = lines.length - 1; i >= 0; i--) {
          if (/^\d{3} /.test(lines[i])) {
            const fullReply = buffer;
            buffer = '';
            if (waitingResolve) {
              const r = waitingResolve;
              waitingResolve = null;
              waitingReject = null;
              r(fullReply);
            }
            break;
          }
        }
      });
      sock.on('error', (err) => {
        if (waitingReject) {
          const rej = waitingReject;
          waitingResolve = null;
          waitingReject = null;
          rej(err);
        }
      });
      sock.on('timeout', () => {
        sock.destroy(new Error('SMTP connection timed out.'));
      });
    }

    function readReply() {
      return new Promise((res, rej) => {
        waitingResolve = res;
        waitingReject = rej;
      });
    }

    async function sendCmd(cmd, expectedPrefix) {
      const p = readReply();
      socket.write(`${cmd}\r\n`);
      const reply = await p;
      if (expectedPrefix && !reply.trim().startsWith(expectedPrefix)) {
        throw new Error(`SMTP command failed (${cmd.split(' ')[0]}): ${reply.trim()}`);
      }
      return reply;
    }

    attachListeners(socket);

    (async () => {
      try {
        await readReply(); // Server greeting 220
        await sendCmd('EHLO dinumarket.co.il', '250');

        if (!useImplicitTls) {
          await sendCmd('STARTTLS', '220');
          socket = tls.connect({ socket, servername: host });
          attachListeners(socket);
          await sendCmd('EHLO dinumarket.co.il', '250');
        }

        if (user && pass) {
          await sendCmd('AUTH LOGIN', '334');
          await sendCmd(Buffer.from(user, 'utf8').toString('base64'), '334');
          await sendCmd(Buffer.from(pass, 'utf8').toString('base64'), '235');
        }

        const fromAddrMatch = from.match(/<([^>]+)>/);
        const envelopeFrom = fromAddrMatch ? fromAddrMatch[1] : from;
        await sendCmd(`MAIL FROM:<${envelopeFrom}>`, '250');
        await sendCmd(`RCPT TO:<${to}>`, '250');
        await sendCmd('DATA', '354');
        const dataPromise = readReply();
        // Dot-stuff lines beginning with '.'
        const stuffed = rawMessage.replace(/(^|\r\n)\./g, '$1..');
        socket.write(`${stuffed}\r\n.\r\n`);
        const dataReply = await dataPromise;
        if (!dataReply.trim().startsWith('250')) {
          throw new Error(`SMTP DATA rejected: ${dataReply.trim()}`);
        }
        await sendCmd('QUIT', '221').catch(() => {});
        socket.end();
        resolve({ delivered: true, mode: 'smtp', serverReply: dataReply.trim() });
      } catch (err) {
        try {
          socket.destroy();
        } catch {}
        reject(err);
      }
    })();
  });
}

/**
 * Dispatches the order notification email using:
 *   1. Mock transport (during automated tests)
 *   2. Resend HTTP API (if RESEND_API_KEY is set)
 *   3. SMTP (if SMTP_HOST + SMTP_USER + SMTP_PASS are set)
 *   4. Local outbox file fallback (Website/data/sent_emails/) if no email credentials are configured
 */
async function sendOrderNotificationEmail(order) {
  const emailPayload = buildOrderNotificationEmail(order);
  const fromAddress = String(
    process.env.EMAIL_FROM || process.env.SMTP_USER || 'Dinu Market <orders@dinumarket.co.il>'
  ).trim();

  if (mockEmailTransportForTests) {
    const mockResult = await mockEmailTransportForTests({
      from: fromAddress,
      ...emailPayload
    });
    return {
      sent: true,
      delivery_mode: mockResult?.mode || 'mock_test_transport',
      recipient: emailPayload.to,
      subject: emailPayload.subject,
      email_preview_path: ''
    };
  }

  const resendApiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (resendApiKey) {
    const resendFrom = String(process.env.EMAIL_FROM || 'Dinu Market <onboarding@resend.dev>').trim();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: resendFrom,
        to: [emailPayload.to],
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text
      })
    });
    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`Resend API error (${res.status}): ${bodyText}`);
    }
    let resendId = '';
    try {
      resendId = JSON.parse(bodyText)?.id || '';
    } catch {}
    return {
      sent: true,
      delivery_mode: 'resend_api',
      recipient: emailPayload.to,
      subject: emailPayload.subject,
      from: resendFrom,
      resend_id: resendId,
      email_preview_path: ''
    };
  }

  const smtpHost = String(process.env.SMTP_HOST || '').trim();
  const smtpUser = String(process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
  const smtpPass = String(process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
  const effectiveSmtpHost = smtpHost || (smtpUser && smtpPass ? 'smtp.gmail.com' : '');
  if (effectiveSmtpHost && smtpUser && smtpPass) {
    const effectiveFrom = String(process.env.EMAIL_FROM || `Dinu Market <${smtpUser}>`).trim();
    await sendViaSmtp({
      host: effectiveSmtpHost,
      port: process.env.SMTP_PORT || 465,
      user: smtpUser,
      pass: smtpPass,
      from: effectiveFrom,
      to: emailPayload.to,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text
    });
    return {
      sent: true,
      delivery_mode: 'smtp',
      recipient: emailPayload.to,
      subject: emailPayload.subject,
      ethereal_preview_url: '',
      email_preview_path: ''
    };
  }

  // Always save a local HTML + JSON copy in Website/data/sent_emails/ for audit/preview
  const outboxDir = path.join(__dirname, 'data', 'sent_emails');
  fs.mkdirSync(outboxDir, { recursive: true });
  const safeFileBase = String(order.order_number || order.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const htmlPath = path.join(outboxDir, `${safeFileBase}.html`);
  const jsonPath = path.join(outboxDir, `${safeFileBase}.json`);

  fs.writeFileSync(htmlPath, emailPayload.html, 'utf8');
  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        from: fromAddress,
        to: emailPayload.to,
        subject: emailPayload.subject,
        is_test_order: emailPayload.is_test_order,
        order_number: order.order_number,
        generated_at: new Date().toISOString(),
        text: emailPayload.text
      },
      null,
      2
    ),
    'utf8'
  );

  // No live SMTP/Resend credentials configured — log setup note & execute Ethereal test SMTP fallback
  console.warn(
    `[Email Service] No live EMAIL_USER/EMAIL_PASS, SMTP_*, or RESEND_API_KEY configured in Website/.env. Falling back to Ethereal test SMTP transport for ${order.order_number} (To: ${emailPayload.to}).`
  );

  try {
    const ethRes = await fetch('https://api.nodemailer.com/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestor: 'dinu-market', version: '1.0.0' })
    });
    if (ethRes.ok) {
      const ethAcc = await ethRes.json();
      if (ethAcc?.user && ethAcc?.pass && ethAcc?.smtp?.host) {
        const ethFrom = `Dinu Market <${ethAcc.user}>`;
        const smtpRes = await sendViaSmtp({
          host: ethAcc.smtp.host,
          port: ethAcc.smtp.port || 587,
          user: ethAcc.user,
          pass: ethAcc.pass,
          from: ethFrom,
          to: emailPayload.to,
          subject: emailPayload.subject,
          html: emailPayload.html,
          text: emailPayload.text
        });
        const msgIdMatch = String(smtpRes.serverReply || '').match(/MSGID=([^\s\]]+)/i);
        const previewUrl = msgIdMatch
          ? `https://ethereal.email/message/${msgIdMatch[1]}`
          : `https://ethereal.email/messages (login: ${ethAcc.user})`;
        console.log(
          `[Email Service] Ethereal test email sent for ${order.order_number} (To: ${emailPayload.to}, Subject: "${emailPayload.subject}") | Preview: ${previewUrl}`
        );
        return {
          sent: true,
          delivery_mode: 'ethereal_test_smtp',
          recipient: emailPayload.to,
          subject: emailPayload.subject,
          ethereal_preview_url: previewUrl,
          ethereal_user: ethAcc.user,
          email_preview_path: htmlPath
        };
      }
    }
  } catch (ethErr) {
    console.warn(`[Email Service] Ethereal test transport unavailable (${ethErr.message}); local preview saved at ${htmlPath}`);
  }

  return {
    sent: false,
    delivery_mode: 'local_outbox_unconfigured',
    recipient: emailPayload.to,
    subject: emailPayload.subject,
    ethereal_preview_url: '',
    email_preview_path: htmlPath
  };
}

module.exports = {
  isTestModeEnabled,
  getTestOrderEmail,
  getOrderEmailSubjectPrefix,
  buildOrderEmailSubject,
  resolveOrderEmailRecipient,
  getPublicTestModeConfig,
  buildOrderNotificationEmail,
  sendOrderNotificationEmail,
  __setMockEmailTransportForTests
};
