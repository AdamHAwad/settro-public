import { cloverEcomFetch } from './clover-client.js';

function safeJsonString(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function toErrorWithMeta(message, { status = null, details = null } = {}) {
  const err = new Error(message);
  if (status != null) err.status = status;
  if (details != null) err.details = details;
  return err;
}

export async function payCloverOrder({
  restaurantId,
  cloverOrderId,
  source = null,
  customer = null,
  amountCents,
  currency = 'usd',
  tipCents = null,
  billingAddress = null,
  clientIp = null,
  idempotencyKey,
}) {
  if (!restaurantId) throw new Error('restaurantId required');
  if (!cloverOrderId) throw new Error('cloverOrderId required');
  if (!source && !customer) {
    throw new Error('Either source or customer is required');
  }
  if (!clientIp) throw new Error('clientIp required for Clover pay request');
  if (!idempotencyKey) throw new Error('idempotencyKey required');

  // Clover's pay-for-order contract documents source/customer + amount/currency/tip/ecomind.
  // We normalize and carry billing address in our app flow, but do not send unsupported
  // address fields in this request body.
  void billingAddress;

  // Clover eCommerce docs use an `ecomind` marker for eCommerce/online payments.
  const body = {
    ecomind: 'ecom',
    ...(typeof amountCents === 'number' && amountCents >= 0 ? { amount: Math.floor(amountCents) } : {}),
    ...(currency ? { currency: String(currency).toLowerCase() } : {}),
    ...(source ? { source: String(source) } : {}),
    ...(customer ? { customer: String(customer) } : {}),
    ...(typeof tipCents === 'number' && tipCents > 0 ? { tip_amount: Math.floor(tipCents) } : {}),
    // Prevent abandoned/unpaid orders from lingering in Clover when payment fails.
    // This matches Clover's Atomic Order guidance.
    metadata: { delete_order_on_failure: true },
  };

  const resp = await cloverEcomFetch(
    restaurantId,
    `/v1/orders/${encodeURIComponent(String(cloverOrderId))}/pay`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        // Header names are case-insensitive, but we set both canonical forms
        // to avoid intermediary/proxy header normalization issues.
        'Idempotency-Key': String(idempotencyKey),
        'idempotency-key': String(idempotencyKey),
        'X-Forwarded-For': String(clientIp),
        'x-forwarded-for': String(clientIp),
      },
      body: JSON.stringify(body),
    },
  );

  const raw = await resp.text().catch(() => '');
  const data = raw ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : null;
  if (!resp.ok) {
    const details = data && typeof data === 'object'
      ? safeJsonString(data).slice(0, 500)
      : String(raw || '').slice(0, 500);
    throw toErrorWithMeta(`Clover pay-for-order failed (${resp.status}): ${details}`, { status: resp.status, details: data });
  }

  return data || {};
}

export default {
  payCloverOrder,
};
