import { SquareError } from 'square';
import { createHash } from 'node:crypto';
import { getSquareClient, getSquareRestaurantConfig } from './square-client.js';
import { normalizeProviderPhone } from './provider-phone.js';

function toBigIntCents(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n < 0) return BigInt(0);
  return BigInt(Math.floor(n));
}

function isOrderAlreadyPaidSquareError(err) {
  if (!(err instanceof SquareError)) return false;
  const errors = err.body?.errors;
  if (!Array.isArray(errors)) return false;
  return errors.some((e) => {
    const detail = String(e?.detail || '');
    return /already paid/i.test(detail);
  });
}

function normalizeSquareBillingAddress(input) {
  if (!input || typeof input !== 'object') return null;

  const readString = (value) => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = readString(input.addressLine1);
  const addressLine2 = readString(input.addressLine2);
  const locality = readString(input.locality) || readString(input.city);
  const administrativeDistrictLevel1 =
    readString(input.administrativeDistrictLevel1) || readString(input.state);
  const postalCode = readString(input.postalCode);
  const country = (
    readString(input.country) ||
    readString(input.countryCode) ||
    null
  )?.toUpperCase() || null;

  const normalized = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(addressLine2 ? { addressLine2 } : {}),
    ...(locality ? { locality } : {}),
    ...(administrativeDistrictLevel1 ? { administrativeDistrictLevel1 } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };

  return Object.keys(normalized).length > 0 ? normalized : null;
}

function shortStableHash(value) {
  return createHash('sha256').update(String(value || '')).digest('hex').slice(0, 8);
}

function sanitizeIdempotencyPart(value) {
  const cleaned = String(value || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || shortStableHash(value);
}

function buildSquarePaymentIdempotencyKey({ orderId, sourceId }) {
  const orderPart = sanitizeIdempotencyPart(orderId).slice(0, 30);
  const sourcePart = shortStableHash(`source:${sourceId}`);
  return `pay_${orderPart}_${sourcePart}`;
}

function buildSquareOrderCloseIdempotencyKey({ orderId, paymentId }) {
  const orderPart = sanitizeIdempotencyPart(orderId).slice(0, 30);
  const paymentPart = shortStableHash(`payment:${paymentId}`);
  return `close_${orderPart}_${paymentPart}`;
}

export async function processSquarePayment({
  orderId,
  restaurantId,
  sourceId,
  amountCents,
  squareOrderId,
  tipCents = null,
  buyerEmailAddress = null,
  buyerPhoneNumber = null,
  billingAddress = null,
}) {
  if (!orderId) throw new Error('orderId required');
  if (!restaurantId) throw new Error('restaurantId required');
  if (!sourceId) throw new Error('sourceId required');
  if (!squareOrderId) throw new Error('squareOrderId required');

  const client = await getSquareClient(restaurantId);
  const config = await getSquareRestaurantConfig(restaurantId);
  const locationId = config.square_location_id;
  if (!locationId) {
    throw new Error('Square location missing (ordering_site_config.square_location_id)');
  }

  const normalizedBuyerPhoneNumber = normalizeProviderPhone(buyerPhoneNumber);
  const normalizedBillingAddress = normalizeSquareBillingAddress(billingAddress);
  const paymentIdempotencyKey = buildSquarePaymentIdempotencyKey({ orderId, sourceId });

  const paymentResponse = await client.payments.create({
    sourceId,
    idempotencyKey: paymentIdempotencyKey,
    amountMoney: {
      amount: toBigIntCents(amountCents),
      currency: 'USD',
    },
    ...(typeof tipCents === 'number' && tipCents > 0 ? {
      tipMoney: {
        amount: toBigIntCents(tipCents),
        currency: 'USD',
      },
    } : {}),
    orderId: squareOrderId,
    locationId,
    referenceId: orderId,
    customerDetails: {
      customerInitiated: true,
      sellerKeyedIn: false,
    },
    ...(buyerEmailAddress ? { buyerEmailAddress: String(buyerEmailAddress) } : {}),
    ...(normalizedBuyerPhoneNumber ? { buyerPhoneNumber: normalizedBuyerPhoneNumber } : {}),
    ...(normalizedBillingAddress ? { billingAddress: normalizedBillingAddress } : {}),
  });

  const paymentId = paymentResponse?.payment?.id;
  const status = paymentResponse?.payment?.status;

  if (!paymentId) {
    throw new Error('Square payment created but no paymentId returned');
  }

  try {
    const closeIdempotencyKey = buildSquareOrderCloseIdempotencyKey({ orderId, paymentId });
    await client.orders.pay({
      orderId: squareOrderId,
      idempotencyKey: closeIdempotencyKey,
      paymentIds: [paymentId],
    });
  } catch (err) {
    // When `payments.create` includes `orderId`, Square often considers the order paid already.
    // In that case, `orders.pay` can return 400 "The order is already paid." Treat as success.
    if (isOrderAlreadyPaidSquareError(err)) {
      return { paymentId, status };
    }

    if (err instanceof SquareError) {
      const details = err.body || {};
      throw new Error(`Square order pay failed (${err.statusCode}): ${JSON.stringify(details).slice(0, 500)}`);
    }

    throw err;
  }

  return { paymentId, status };
}

export default {
  processSquarePayment,
};
