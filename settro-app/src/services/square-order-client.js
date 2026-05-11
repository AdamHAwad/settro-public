import { SquareError } from 'square';
import { getSquareClient, getSquareRestaurantConfig } from './square-client.js';
import { normalizeProviderPhone } from './provider-phone.js';

function asQuantity(value) {
  const n = Number(value || 1);
  const qty = Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  return String(qty);
}

function buildLineItemsFromNormalizedItems(normalizedItems) {
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    throw new Error('normalizedItems required to build Square line items');
  }

  return normalizedItems.map((item) => {
    const variationId = item.square_variation_id || item.squareVariationId;
    if (!variationId) {
      throw new Error(`Missing square_variation_id for line item: ${item?.name || 'unknown'}`);
    }

    const squareModifiers = Array.isArray(item.square_modifiers) ? item.square_modifiers : [];
    const modifiers = squareModifiers
      .filter((mod) => mod && mod.square_modifier_id)
      .map((mod) => ({ catalogObjectId: mod.square_modifier_id }));

    return {
      quantity: asQuantity(item.quantity),
      catalogObjectId: variationId, // MUST be CatalogItemVariation ID
      ...(modifiers.length > 0 ? { modifiers } : {}),
    };
  });
}

function buildSquareOrderDiscounts(campaignOffer) {
  if (!campaignOffer || typeof campaignOffer !== 'object') {
    return [];
  }

  const rewardType = String(campaignOffer.reward_type || '').trim().toLowerCase();
  const rewardValueRaw = String(campaignOffer.reward_value || '').trim();
  const rewardValueCentsRaw = Number(campaignOffer.reward_value_cents || 0);
  const discountName = String(campaignOffer.title || 'Campaign Offer').trim() || 'Campaign Offer';

  const parseRewardValueCents = () => {
    if (Number.isFinite(rewardValueCentsRaw) && rewardValueCentsRaw > 0) {
      return Math.floor(rewardValueCentsRaw);
    }
    const dollars = Number.parseFloat(rewardValueRaw.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(dollars) || dollars <= 0) return null;
    return Math.round(dollars * 100);
  };

  if (rewardType === 'percent_off') {
    const percentage = Number.parseFloat(rewardValueRaw.replace('%', ''));
    if (!Number.isFinite(percentage) || percentage <= 0) return [];
    return [
      {
        name: discountName,
        scope: 'ORDER',
        percentage: String(Math.min(100, percentage)),
      },
    ];
  }

  if (['amount_off', 'free_item', 'free_drink'].includes(rewardType)) {
    const amountCents = parseRewardValueCents();
    if (!amountCents) return [];
    return [
      {
        name: discountName,
        scope: 'ORDER',
        amountMoney: {
          amount: amountCents,
          currency: 'USD',
        },
      },
    ];
  }

  return [];
}

export async function calculateSquareOrder({
  restaurantId,
  normalizedItems = [],
  campaignOffer = null,
}) {
  if (!restaurantId) throw new Error('restaurantId required');

  const client = await getSquareClient(restaurantId);
  const config = await getSquareRestaurantConfig(restaurantId);
  const locationId = config.square_location_id;
  if (!locationId) {
    throw new Error('Square location missing (ordering_site_config.square_location_id)');
  }

  const lineItems = buildLineItemsFromNormalizedItems(normalizedItems);
  const discounts = buildSquareOrderDiscounts(campaignOffer);

  try {
    const calcResponse = await client.orders.calculate({
      order: {
        locationId,
        lineItems,
        ...(discounts.length > 0 ? { discounts } : {}),
        pricingOptions: {
          // Apply Square dashboard "rule-based" taxes/discounts (pricing rules).
          // Without this, calculated tax often shows as $0.00 even when configured.
          autoApplyTaxes: true,
          autoApplyDiscounts: true,
        },
      },
    });

    // The SDK returns the calculated order (with totals) on the response.
    const order = calcResponse?.order || calcResponse?.result?.order || null;
    if (!order) {
      throw new Error('Square order calculate returned no order');
    }

    return { order };
  } catch (err) {
    if (err instanceof SquareError) {
      const details = err.body || {};
      throw new Error(`Square order calculate failed (${err.statusCode}): ${JSON.stringify(details).slice(0, 500)}`);
    }
    throw err;
  }
}

export async function createSquareOrder({
  orderId,
  restaurantId,
  normalizedItems = [],
  fulfillmentType = 'pickup',
  contactName = null,
  contactPhone = null,
  campaignOffer = null,
}) {
  if (!orderId) throw new Error('orderId required');
  if (!restaurantId) throw new Error('restaurantId required');
  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    throw new Error('normalizedItems required to create Square order');
  }

  const client = await getSquareClient(restaurantId);
  const config = await getSquareRestaurantConfig(restaurantId);
  const locationId = config.square_location_id;
  if (!locationId) {
    throw new Error('Square location missing (ordering_site_config.square_location_id)');
  }

  const lineItems = buildLineItemsFromNormalizedItems(normalizedItems);
  const discounts = buildSquareOrderDiscounts(campaignOffer);
  const recipientPhone = normalizeProviderPhone(contactPhone);
  const recipientName = String(contactName || '').trim() || 'Guest Customer';

  if (fulfillmentType === 'pickup' && !recipientPhone) {
    throw new Error(
      'Square pickup recipient phone is required. Please provide a valid phone number in E.164 format (for example, +15551234567).',
    );
  }

  try {
    // Calculate first (helpful to validate the cart).
    await client.orders.calculate({
      order: {
        locationId,
        lineItems,
        ...(discounts.length > 0 ? { discounts } : {}),
        pricingOptions: {
          autoApplyTaxes: true,
          autoApplyDiscounts: true,
        },
      },
    });

    const createResponse = await client.orders.create({
      order: {
        locationId,
        referenceId: orderId,
        lineItems,
        ...(discounts.length > 0 ? { discounts } : {}),
        pricingOptions: {
          autoApplyTaxes: true,
          autoApplyDiscounts: true,
        },
        fulfillments: [{
          type: fulfillmentType === 'delivery' ? 'DELIVERY' : 'PICKUP',
          state: 'PROPOSED',
          ...(fulfillmentType === 'pickup' ? {
            pickupDetails: {
              recipient: {
                displayName: recipientName,
                phoneNumber: recipientPhone,
              },
              scheduleType: 'ASAP',
            },
          } : {}),
        }],
      },
      idempotencyKey: orderId,
    });

    return {
      squareOrderId: createResponse?.order?.id,
      order: createResponse?.order,
    };
  } catch (err) {
    if (err instanceof SquareError) {
      const details = err.body || {};
      throw new Error(`Square order create failed (${err.statusCode}): ${JSON.stringify(details).slice(0, 500)}`);
    }
    throw err;
  }
}

export default {
  calculateSquareOrder,
  createSquareOrder,
};

export const __squareOrderClientTest = {
  buildLineItemsFromNormalizedItems,
  buildSquareOrderDiscounts,
};
