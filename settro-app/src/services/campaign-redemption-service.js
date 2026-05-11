import { query, withTransaction } from '../db/pool.js';
import logger from '../lib/logger.js';

function normalizeChannel(value) {
  const channel = String(value || '').trim().toLowerCase();
  return ['sms', 'facebook', 'instagram'].includes(channel) ? channel : null;
}

function toSafeProvider(value) {
  const provider = String(value || '').trim().toLowerCase();
  if (!provider) return null;
  return provider.slice(0, 32);
}

function toSafeReference(value) {
  const reference = String(value || '').trim();
  if (!reference) return null;
  return reference.slice(0, 255);
}

function toSafeVoidReason(value) {
  const reason = String(value || '').trim();
  if (!reason) return 'payment_failed';
  return reason.slice(0, 255);
}

async function loadOrderForRedemption(client, orderId) {
  const result = await client.query(
    `
    SELECT id, restaurant_id, contact_id, campaign_id, campaign_channel, campaign_offer_id
    FROM orders
    WHERE id = $1
    FOR UPDATE
    `,
    [orderId],
  );

  return result.rows[0] || null;
}

async function loadAppliedRedemptionForOrder(client, orderId) {
  const result = await client.query(
    `
    SELECT
      cr.id,
      cr.offer_id,
      cr.campaign_id,
      cr.restaurant_id,
      cr.contact_id,
      cr.channel,
      cr.status,
      cr.redeemed_order_id,
      co.title,
      co.reward_type,
      co.reward_value,
      co.reward_value_cents,
      co.cta_keyword,
      co.cta_token_prefix,
      co.max_redemptions_per_contact,
      co.expires_at
    FROM campaign_redemptions cr
    JOIN campaign_offers co ON co.id = cr.offer_id
    WHERE cr.redeemed_order_id = $1
      AND cr.status IN ('applied', 'redeemed')
    ORDER BY cr.updated_at DESC
    LIMIT 1
    FOR UPDATE
    `,
    [orderId],
  );

  return result.rows[0] || null;
}

async function loadPendingRedemption(client, { restaurantId, contactId, channel = null }) {
  const normalizedChannel = normalizeChannel(channel);
  const values = [restaurantId, contactId];
  let channelSql = '';

  if (normalizedChannel) {
    values.push(normalizedChannel);
    channelSql = 'AND cr.channel = $3';
  }

  const result = await client.query(
    `
    SELECT
      cr.id,
      cr.offer_id,
      cr.campaign_id,
      cr.restaurant_id,
      cr.contact_id,
      cr.channel,
      cr.status,
      co.title,
      co.reward_type,
      co.reward_value,
      co.reward_value_cents,
      co.cta_keyword,
      co.cta_token_prefix,
      co.max_redemptions_per_contact,
      co.expires_at
    FROM campaign_redemptions cr
    JOIN campaign_offers co ON co.id = cr.offer_id
    WHERE cr.restaurant_id = $1
      AND cr.contact_id = $2
      AND cr.status = 'pending'
      AND (co.expires_at IS NULL OR co.expires_at > NOW())
      ${channelSql}
    ORDER BY cr.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
    `,
    values,
  );

  return result.rows[0] || null;
}

async function attachRedemptionToOrder(client, {
  orderId,
  campaignId,
  campaignChannel,
  campaignOfferId,
}) {
  await client.query(
    `
    UPDATE orders
    SET
      campaign_id = $2,
      campaign_channel = $3,
      campaign_offer_id = $4,
      updated_at = NOW()
    WHERE id = $1
    `,
    [orderId, campaignId, campaignChannel, campaignOfferId],
  );
}

export async function claimPendingRedemptionForOrder({
  orderId,
  restaurantId,
  contactId,
  channel = null,
}) {
  if (!orderId) throw new Error('orderId required');
  if (!restaurantId) throw new Error('restaurantId required');
  if (!contactId) throw new Error('contactId required');

  return withTransaction(async (client) => {
    const order = await loadOrderForRedemption(client, orderId);
    if (!order) {
      throw new Error('Order not found for redemption claim');
    }

    if (order.restaurant_id !== restaurantId || order.contact_id !== contactId) {
      throw new Error('Order context does not match redemption claim context');
    }

    const existing = await loadAppliedRedemptionForOrder(client, orderId);
    if (existing) {
      await attachRedemptionToOrder(client, {
        orderId,
        campaignId: existing.campaign_id,
        campaignChannel: existing.channel,
        campaignOfferId: existing.offer_id,
      });

      return {
        claimed: false,
        alreadyApplied: true,
        redemption: existing,
        campaignOffer: {
          id: existing.offer_id,
          title: existing.title,
          reward_type: existing.reward_type,
          reward_value: existing.reward_value,
          reward_value_cents: existing.reward_value_cents,
          cta_keyword: existing.cta_keyword,
          cta_token_prefix: existing.cta_token_prefix,
          max_redemptions_per_contact: existing.max_redemptions_per_contact,
          expires_at: existing.expires_at,
        },
      };
    }

    const pending = await loadPendingRedemption(client, {
      restaurantId,
      contactId,
      channel,
    });

    if (!pending) {
      return {
        claimed: false,
        alreadyApplied: false,
        redemption: null,
        campaignOffer: null,
      };
    }

    const appliedResult = await client.query(
      `
      UPDATE campaign_redemptions
      SET
        status = 'applied',
        redeemed_order_id = $2,
        claimed_at = COALESCE(claimed_at, NOW()),
        updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [pending.id, orderId],
    );

    const applied = appliedResult.rows[0] || null;
    if (!applied) {
      return {
        claimed: false,
        alreadyApplied: false,
        redemption: null,
        campaignOffer: null,
      };
    }

    await attachRedemptionToOrder(client, {
      orderId,
      campaignId: applied.campaign_id,
      campaignChannel: applied.channel,
      campaignOfferId: applied.offer_id,
    });

    return {
      claimed: true,
      alreadyApplied: false,
      redemption: {
        ...applied,
        reward_type: pending.reward_type,
        reward_value: pending.reward_value,
        reward_value_cents: pending.reward_value_cents,
      },
      campaignOffer: {
        id: pending.offer_id,
        title: pending.title,
        reward_type: pending.reward_type,
        reward_value: pending.reward_value,
        reward_value_cents: pending.reward_value_cents,
        cta_keyword: pending.cta_keyword,
        cta_token_prefix: pending.cta_token_prefix,
        max_redemptions_per_contact: pending.max_redemptions_per_contact,
        expires_at: pending.expires_at,
      },
    };
  });
}

export async function applyRedemptionToOrderContext({
  orderId,
  restaurantId,
  contactId,
  channel = null,
}) {
  const result = await claimPendingRedemptionForOrder({
    orderId,
    restaurantId,
    contactId,
    channel,
  });

  return {
    applied: Boolean(result.claimed || result.alreadyApplied),
    claimed: Boolean(result.claimed),
    campaignOffer: result.campaignOffer,
    redemption: result.redemption,
  };
}

export async function finalizeRedemptionOnPaymentSuccess({
  orderId,
  posProvider,
  posReference,
}) {
  if (!orderId) throw new Error('orderId required');

  return withTransaction(async (client) => {
    const existing = await loadAppliedRedemptionForOrder(client, orderId);
    if (!existing) {
      return { updated: false, reason: 'no_applied_redemption' };
    }

    if (existing.status === 'redeemed') {
      return {
        updated: false,
        reason: 'already_redeemed',
        redemptionId: existing.id,
      };
    }

    const updateResult = await client.query(
      `
      UPDATE campaign_redemptions
      SET
        status = 'redeemed',
        redeemed_at = COALESCE(redeemed_at, NOW()),
        pos_provider = COALESCE($2, pos_provider),
        pos_reference = COALESCE($3, pos_reference),
        voided_at = NULL,
        void_reason = NULL,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [existing.id, toSafeProvider(posProvider), toSafeReference(posReference)],
    );

    return {
      updated: true,
      redemptionId: existing.id,
      redemption: updateResult.rows[0] || existing,
    };
  });
}

export async function releaseRedemptionOnPaymentFailure({
  orderId,
  reason = 'payment_failed',
}) {
  if (!orderId) throw new Error('orderId required');

  return withTransaction(async (client) => {
    const existing = await loadAppliedRedemptionForOrder(client, orderId);
    if (!existing) {
      return { updated: false, reason: 'no_applied_redemption' };
    }

    if (existing.status !== 'applied') {
      return {
        updated: false,
        reason: `status_${existing.status}`,
        redemptionId: existing.id,
      };
    }

    const releaseResult = await client.query(
      `
      UPDATE campaign_redemptions
      SET
        status = 'pending',
        redeemed_order_id = NULL,
        pos_provider = NULL,
        pos_reference = NULL,
        voided_at = NULL,
        void_reason = $2,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [existing.id, toSafeVoidReason(reason)],
    );

    await client.query(
      `
      UPDATE orders
      SET
        campaign_id = NULL,
        campaign_channel = NULL,
        campaign_offer_id = NULL,
        updated_at = NOW()
      WHERE id = $1
      `,
      [orderId],
    );

    return {
      updated: true,
      redemptionId: existing.id,
      redemption: releaseResult.rows[0] || existing,
    };
  });
}

export async function getAppliedRedemptionForOrder(orderId) {
  if (!orderId) return null;

  try {
    const result = await query(
      `
      SELECT *
      FROM campaign_redemptions
      WHERE redeemed_order_id = $1
        AND status IN ('applied', 'redeemed')
      ORDER BY updated_at DESC
      LIMIT 1
      `,
      [orderId],
    );

    return result.rows[0] || null;
  } catch (error) {
    logger.warn('[CampaignRedemption] failed to load applied redemption', {
      orderId,
      error: error.message,
    });
    return null;
  }
}

export default {
  claimPendingRedemptionForOrder,
  applyRedemptionToOrderContext,
  finalizeRedemptionOnPaymentSuccess,
  releaseRedemptionOnPaymentFailure,
  getAppliedRedemptionForOrder,
};
