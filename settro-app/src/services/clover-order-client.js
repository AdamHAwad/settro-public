import {
  cloverPlatformFetch,
  getCloverRestaurantConfig,
  getCloverAuthContext,
  ensureCloverOrderTypeIds,
} from './clover-client.js';

async function resolveCloverOrderTypeId({ restaurantId, fulfillmentType }) {
  let config = await getCloverRestaurantConfig(restaurantId);
  const compute = (cfg) => {
    const pickupType = cfg?.clover_order_type_id_pickup || null;
    const deliveryType = cfg?.clover_order_type_id_delivery || null;
    return fulfillmentType === 'delivery' && deliveryType ? deliveryType : pickupType;
  };

  let orderTypeId = compute(config);
  if (!orderTypeId) {
    // Best-effort: earlier OAuth callback versions sometimes failed to persist order type ids.
    // Ensure lazily so AI ordering can still proceed without falling back to link-based ordering.
    await ensureCloverOrderTypeIds(restaurantId).catch(() => null);
    config = await getCloverRestaurantConfig(restaurantId);
    orderTypeId = compute(config);
  }

  // Order types are not guaranteed to exist in every Clover sandbox/merchant config.
  // We'll omit orderType in atomic payloads when unavailable and let Clover validate.
  // If Clover requires orderType, we surface a clear setup error downstream.
  return { orderTypeId: orderTypeId ? String(orderTypeId) : null, config };
}

function asQuantity(value) {
  const n = Number(value || 1);
  const qty = Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  return qty;
}

function parseOfferAmountCents(campaignOffer) {
  if (!campaignOffer || typeof campaignOffer !== 'object') return null;
  const rewardValueCents = Number(campaignOffer.reward_value_cents || 0);
  if (Number.isFinite(rewardValueCents) && rewardValueCents > 0) {
    return Math.floor(rewardValueCents);
  }

  const rewardValueRaw = String(campaignOffer.reward_value || '').trim();
  const dollars = Number.parseFloat(rewardValueRaw.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  return Math.round(dollars * 100);
}

function estimateSubtotalCents(normalizedItems = []) {
  if (!Array.isArray(normalizedItems)) return 0;
  return normalizedItems.reduce((sum, item) => {
    const qty = asQuantity(item?.quantity);
    const priceCents = Number(item?.price_cents || 0);
    if (!Number.isFinite(priceCents) || priceCents <= 0) return sum;
    return sum + (priceCents * qty);
  }, 0);
}

function estimateCheckoutSubtotalCents(orderCart) {
  const rawLineItems = asArrayElements(orderCart?.lineItems);
  if (!rawLineItems.length) return 0;
  return rawLineItems.reduce((sum, li) => sum + Math.max(0, extractLineItemTotalCents(li)), 0);
}

function buildCloverOrderDiscounts({ campaignOffer, normalizedItems = [], checkoutOrderCart = null }) {
  if (!campaignOffer || typeof campaignOffer !== 'object') return [];

  const rewardType = String(campaignOffer.reward_type || '').trim().toLowerCase();
  const rewardValueRaw = String(campaignOffer.reward_value || '').trim();
  const discountName = String(campaignOffer.title || 'Campaign Offer').trim() || 'Campaign Offer';

  if (rewardType === 'percent_off') {
    const percent = Number.parseFloat(rewardValueRaw.replace('%', ''));
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return [];

    const subtotalCents = checkoutOrderCart
      ? estimateCheckoutSubtotalCents(checkoutOrderCart)
      : estimateSubtotalCents(normalizedItems);
    if (!Number.isFinite(subtotalCents) || subtotalCents <= 0) return [];

    const amount = -Math.max(1, Math.round((subtotalCents * percent) / 100));
    return [{ name: discountName, amount }];
  }

  if (['amount_off', 'free_item', 'free_drink'].includes(rewardType)) {
    const amountCents = parseOfferAmountCents(campaignOffer);
    if (!amountCents) return [];
    return [{ name: discountName, amount: -Math.abs(amountCents) }];
  }

  return [];
}

function buildAtomicOrderPayload({ merchantId, orderTypeId, normalizedItems = [], discounts = [] }) {
  if (!merchantId) throw new Error('merchantId required');
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    throw new Error('normalizedItems required');
  }

  const lineItems = [];
  for (const item of normalizedItems) {
    const itemId = item.clover_item_id || item.cloverItemId;
    if (!itemId) {
      throw new Error(`Missing clover_item_id for line item: ${item?.name || 'unknown'}`);
    }

    const qty = asQuantity(item.quantity);
    const cloverMods = Array.isArray(item.clover_modifiers) ? item.clover_modifiers : [];
    const modifications = cloverMods
      .filter((m) => m && m.clover_modifier_id)
      .map((m) => ({ modifier: { id: String(m.clover_modifier_id) } }));

    // Atomic Order line items do not have a clearly-documented quantity field. We
    // replicate the item `qty` times so the server computes totals correctly.
    for (let i = 0; i < qty; i++) {
      lineItems.push({
        item: { id: String(itemId) },
        ...(modifications.length > 0 ? { modifications } : {}),
      });
    }
  }

  return {
    orderCart: {
      lineItems,
      ...(Array.isArray(discounts) && discounts.length > 0 ? { discounts } : {}),
      ...(orderTypeId ? { orderType: { id: String(orderTypeId) } } : {}),
    },
  };
}

function extractOrderCart(value) {
  if (!value) return null;
  return value?.orderCart || value?.checkout?.orderCart || value?.result?.orderCart || null;
}

function asArrayElements(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && Array.isArray(value.elements)) return value.elements;
  return [];
}

function safeInt(value, fallback = 0) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function buildAtomicOrderCreatePayloadFromCheckout({ checkoutOrderCart, orderTypeId, discounts = [] }) {
  const rawLineItems = asArrayElements(checkoutOrderCart?.lineItems);

  const lineItems = rawLineItems.map((li) => {
    const itemId = li?.item?.id || li?.item?.item?.id || null;
    if (!itemId) return null;

    const rawMods = asArrayElements(li?.modifications);
    const modifications = rawMods
      .map((m) => {
        const modId = m?.id || m?.modifier?.id || null;
        const modName = m?.name || m?.modifier?.name || null;
        const amount = m?.amount != null ? safeInt(m.amount, 0) : (m?.price != null ? safeInt(m.price, 0) : 0);
        if (!modId) return null;

        // Clover docs/examples are inconsistent: some show modifier.id nested, others show id/name/amount at the top level.
        // We follow the "Create atomic order" example shape, which avoids nested modifier.id.
        return {
          modifier: {
            available: m?.modifier?.available ?? true,
            price: m?.modifier?.price ?? '0',
          },
          id: String(modId),
          ...(modName ? { name: String(modName) } : {}),
          ...(Number.isFinite(amount) ? { amount } : {}),
        };
      })
      .filter(Boolean);

    return {
      item: { id: String(itemId) },
      printed: Boolean(li?.printed),
      exchanged: Boolean(li?.exchanged),
      ...(modifications.length > 0 ? { modifications } : {}),
    };
  }).filter(Boolean);

  return {
    orderCart: {
      lineItems,
      ...(Array.isArray(discounts) && discounts.length > 0 ? { discounts } : {}),
      ...(orderTypeId ? { orderType: { id: String(orderTypeId) } } : {}),
    },
  };
}

function safeNumber(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeAmountCents(value) {
  if (value == null) return null;
  if (typeof value === 'object') {
    const v = value;
    // Clover responses sometimes wrap amounts in objects.
    const candidates = [v.amount, v.value, v.cents];
    for (const c of candidates) {
      const n = safeNumber(c);
      if (n != null) return n;
    }
    return null;
  }
  return safeNumber(value);
}

function extractLineItemTotalCents(li) {
  // Best-effort: Clover Atomic Order responses often include `price` on each line item.
  const price = safeNumber(li?.price);
  if (price != null) return Math.round(price);

  const total = safeNumber(li?.total);
  if (total != null) return Math.round(total);

  return 0;
}

export async function calculateCloverCheckout({
  restaurantId,
  normalizedItems = [],
  fulfillmentType = 'pickup',
  campaignOffer = null,
}) {
  if (!restaurantId) throw new Error('restaurantId required');
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    throw new Error('normalizedItems required');
  }

  const { merchantId } = await getCloverAuthContext(restaurantId);
  const { orderTypeId } = await resolveCloverOrderTypeId({ restaurantId, fulfillmentType });
  const discounts = buildCloverOrderDiscounts({ campaignOffer, normalizedItems });
  const payload = buildAtomicOrderPayload({ merchantId, orderTypeId, normalizedItems, discounts });
  const resp = await cloverPlatformFetch(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/atomic_order/checkouts`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    },
  );

  const raw = await resp.text().catch(() => '');
  const data = raw
    ? (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      })()
    : null;
  if (!resp.ok) {
    const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(raw || '').slice(0, 500);
    const looksLikeOrderTypeRequired =
      /order[\s_-]*type/i.test(details) && /(required|missing|invalid|not\s+set)/i.test(details);
    if (looksLikeOrderTypeRequired) {
      throw new Error(
        'Clover order type required. Fix: enable the "Order Types" module for the Clover app and ensure the merchant has at least one pickup order type configured, then reconnect Clover.',
      );
    }
    throw new Error(`Clover atomic checkout failed (${resp.status}): ${details}`);
  }

  return data || {};
}

export async function createCloverOrder({
  orderId,
  restaurantId,
  normalizedItems = [],
  fulfillmentType = 'pickup',
  requestId = null,
  campaignOffer = null,
}) {
  if (!orderId) throw new Error('orderId required');
  if (!restaurantId) throw new Error('restaurantId required');
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    throw new Error('normalizedItems required');
  }

  const { merchantId } = await getCloverAuthContext(restaurantId);
  const { orderTypeId } = await resolveCloverOrderTypeId({ restaurantId, fulfillmentType });

  // Create a checkout first, then create an order using the validated/expanded cart shape.
  // Clover’s Atomic Orders examples for /orders differ from /checkouts and can reject a minimal payload
  // with a generic “data validation error” if the shape isn’t exact.
  const checkoutDiscounts = buildCloverOrderDiscounts({ campaignOffer, normalizedItems });
  const checkoutPayload = buildAtomicOrderPayload({
    merchantId,
    orderTypeId,
    normalizedItems,
    discounts: checkoutDiscounts,
  });
  const checkoutResp = await cloverPlatformFetch(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/atomic_order/checkouts`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(checkoutPayload),
    },
  );

  const checkoutRaw = await checkoutResp.text().catch(() => '');
  const checkoutData = checkoutRaw
    ? (() => { try { return JSON.parse(checkoutRaw); } catch { return null; } })()
    : null;
  if (!checkoutResp.ok) {
    const details = checkoutData && typeof checkoutData === 'object'
      ? JSON.stringify(checkoutData).slice(0, 500)
      : String(checkoutRaw || '').slice(0, 500);
    throw new Error(`Clover atomic checkout failed (${checkoutResp.status}): ${details || 'unknown error'}`);
  }

  const checkoutOrderCart = extractOrderCart(checkoutData);
  if (!checkoutOrderCart) {
    throw new Error('Clover atomic checkout returned no orderCart');
  }

  const createDiscounts = buildCloverOrderDiscounts({
    campaignOffer,
    normalizedItems,
    checkoutOrderCart,
  });
  const payload = buildAtomicOrderCreatePayloadFromCheckout({
    checkoutOrderCart,
    orderTypeId,
    discounts: createDiscounts,
  });
  if (!Array.isArray(payload?.orderCart?.lineItems) || payload.orderCart.lineItems.length === 0) {
    throw new Error('Clover atomic order create payload has no lineItems');
  }

  const resp = await cloverPlatformFetch(
    restaurantId,
    `/v3/merchants/${encodeURIComponent(merchantId)}/atomic_order/orders`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    },
  );

  const raw = await resp.text().catch(() => '');
  const data = raw
    ? (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      })()
    : null;
  if (!resp.ok) {
    const details = data && typeof data === 'object' ? JSON.stringify(data).slice(0, 500) : String(raw || '').slice(0, 500);
    const looksLikeOrderTypeRequired =
      /order[\s_-]*type/i.test(details) && /(required|missing|invalid|not\s+set)/i.test(details);
    if (looksLikeOrderTypeRequired) {
      throw new Error(
        'Clover order type required. Fix: enable the "Order Types" module for the Clover app and ensure the merchant has at least one pickup order type configured, then reconnect Clover.',
      );
    }

    // Safe diagnostic: IDs/counts only (no tokens, no card data).
    console.warn('[CloverAtomicOrder] create_failed', {
      requestId: requestId || undefined,
      status: resp.status,
      merchantId: String(merchantId),
      hasOrderTypeId: Boolean(orderTypeId),
      lineItemsCount: Array.isArray(payload?.orderCart?.lineItems) ? payload.orderCart.lineItems.length : null,
      details: details || 'unknown',
    });
    throw new Error(`Clover atomic order create failed (${resp.status}): ${details || 'unknown error'}`);
  }

  const cloverOrderId = data?.id || data?.orderCart?.id || null;
  if (!cloverOrderId) {
    throw new Error('Clover order create returned no order id');
  }

  return { cloverOrderId: String(cloverOrderId), order: data };
}

export function buildCartDataFromCloverCheckout(checkout, normalizedItems = []) {
  const orderCart = checkout?.orderCart || checkout?.checkout?.orderCart || checkout?.result?.orderCart || null;

  const expanded = [];
  for (let idx = 0; idx < normalizedItems.length; idx++) {
    const item = normalizedItems[idx];
    const qty = asQuantity(item.quantity);
    for (let j = 0; j < qty; j++) {
      expanded.push({ idx });
    }
  }

  const rawLineItems = Array.isArray(orderCart?.lineItems) ? orderCart.lineItems
    : Array.isArray(orderCart?.lineItems?.elements) ? orderCart.lineItems.elements
      : [];

  const totalsByIndex = new Map();
  for (let i = 0; i < expanded.length; i++) {
    const idx = expanded[i]?.idx;
    const li = rawLineItems[i] || null;
    const cents = extractLineItemTotalCents(li);
    totalsByIndex.set(idx, (totalsByIndex.get(idx) || 0) + cents);
  }

  const items = normalizedItems.map((it, idx) => ({
    name: it?.name || 'Item',
    quantity: asQuantity(it?.quantity),
    price_cents: totalsByIndex.has(idx)
      ? totalsByIndex.get(idx)
      : (typeof it?.price_cents === 'number' ? it.price_cents * asQuantity(it?.quantity) : 0),
    ...(Array.isArray(it?.modifiers) && it.modifiers.length > 0 ? { modifiers: it.modifiers } : {}),
  }));

  const itemsTotal = items.reduce((sum, it) => sum + (Number(it.price_cents) || 0), 0);

  const total =
    safeAmountCents(orderCart?.total) ??
    safeAmountCents(orderCart?.totalAmount) ??
    safeAmountCents(checkout?.total) ??
    null;

  const taxFromApi =
    safeAmountCents(orderCart?.tax) ??
    safeAmountCents(orderCart?.taxAmount) ??
    safeAmountCents(orderCart?.totalTaxAmount) ??
    safeAmountCents(orderCart?.totalTax) ??
    safeAmountCents(orderCart?.totalTaxValue) ??
    safeAmountCents(checkout?.tax) ??
    safeAmountCents(checkout?.taxAmount) ??
    safeAmountCents(checkout?.totalTaxAmount) ??
    null;

  // Prefer explicit API tax values when present. Otherwise derive from total - line items.
  // This matches the confirmation UX we use for Square (subtotal excludes tax).
  let tax = taxFromApi != null ? Math.max(0, taxFromApi) : null;
  let subtotal = total != null ? null : itemsTotal;

  if (total != null) {
    if (tax != null && tax > 0) {
      subtotal = Math.max(0, total - tax);
    } else if (itemsTotal > 0 && itemsTotal <= total) {
      subtotal = itemsTotal;
      tax = Math.max(0, total - itemsTotal);
    } else {
      subtotal = total;
      tax = 0;
    }
  }

  const totalOut = total != null ? total : (subtotal || 0) + (tax || 0);

  return {
    items,
    subtotal_cents: Math.round(subtotal),
    tax_cents: Math.round(tax || 0),
    total_cents: Math.round(totalOut),
  };
}

export const __cloverOrderTest = {
  buildAtomicOrderPayload,
  buildCloverOrderDiscounts,
  buildCartDataFromCloverCheckout,
};

export default {
  calculateCloverCheckout,
  createCloverOrder,
  buildCartDataFromCloverCheckout,
};
