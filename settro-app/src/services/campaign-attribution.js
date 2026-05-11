import { query } from '../db/pool.js';
import logger from '../lib/logger.js';

function normalizeMessage(value) {
  return String(value || '').trim();
}

function extractOfferToken(messageUpper, keyword) {
  const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`\\b${escapedKeyword}\\b\\s+([A-Z0-9]{6,24})`, 'i');
  const match = messageUpper.match(regex);
  return match?.[1] ? String(match[1]).toUpperCase() : null;
}

export async function recordCampaignAttribution({
  restaurantId,
  contactId,
  channel,
  message,
}) {
  const text = normalizeMessage(message);
  if (!text) {
    return { tracked: 0, skipped: true, reason: 'empty_message' };
  }

  try {
    const offersResult = await query(
      `
      SELECT
        id,
        campaign_id,
        cta_keyword,
        cta_token_prefix,
        expires_at
      FROM campaign_offers
      WHERE restaurant_id = $1
        AND (expires_at IS NULL OR expires_at > NOW())
      `,
      [restaurantId],
    );

    const offers = offersResult.rows || [];
    if (!offers.length) {
      return { tracked: 0, skipped: true, reason: 'no_active_offers' };
    }

    const upper = text.toUpperCase();
    let tracked = 0;
    const matches = [];

    for (const offer of offers) {
      const keyword = String(offer.cta_keyword || '').trim().toUpperCase();
      const prefix = String(offer.cta_token_prefix || '').trim().toUpperCase();

      if (!keyword || !prefix || !upper.includes(keyword)) {
        continue;
      }

      const token = extractOfferToken(upper, keyword);
      if (!token || !token.startsWith(prefix)) {
        continue;
      }

      // eslint-disable-next-line no-await-in-loop
      await query(
        `
        INSERT INTO campaign_redemptions (
          offer_id,
          campaign_id,
          restaurant_id,
          contact_id,
          channel,
          status,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, 'pending', NOW(), NOW())
        ON CONFLICT (offer_id, contact_id)
        DO NOTHING
        `,
        [offer.id, offer.campaign_id, restaurantId, contactId, channel],
      );

      tracked += 1;
      matches.push({
        campaignId: offer.campaign_id,
        offerId: offer.id,
        keyword,
        token,
        channel,
      });
    }

    return { tracked, matches };
  } catch (error) {
    logger.warn('[CampaignAttribution] Failed to record attribution', {
      restaurantId,
      contactId,
      channel,
      error: error.message,
    });

    return { tracked: 0, matches: [], error: error.message };
  }
}

export default {
  recordCampaignAttribution,
};
