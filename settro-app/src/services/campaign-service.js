import { enqueueWebhook } from '../lib/webhook-queue.js';
import { query, withTransaction } from '../db/pool.js';
import logger from '../lib/logger.js';
import { sendToChannel } from './state-machine/channel-send.js';
import {
  getCampaignRuntimeEntitlements,
  normalizeRuntimeCampaignChannels,
} from './campaign-entitlements.js';

const CAMPAIGN_CHANNELS = ['sms', 'facebook', 'instagram'];

function normalizeChannel(value) {
  const raw = String(value || '').trim().toLowerCase();
  return CAMPAIGN_CHANNELS.includes(raw) ? raw : null;
}

function isValidSmsAddress(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('facebook:') || trimmed.startsWith('instagram:')) return false;
  return /^\+[1-9]\d{9,14}$/.test(trimmed);
}

function normalizePhoneForConsent(phone) {
  if (!phone || typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (phone.startsWith('+') && digits.length >= 10) return `+${digits}`;
  return null;
}

function getContactOrderStats(contact) {
  const orders = Array.isArray(contact.orders) ? contact.orders : [];
  const completedOrders = orders.filter((order) => order.status === 'completed');
  const totalSpentCents = completedOrders.reduce((sum, order) => sum + Number(order.total_cents || 0), 0);
  const lastCompletedAt = completedOrders.length
    ? new Date(Math.max(...completedOrders.map((order) => new Date(order.completed_at || 0).getTime())))
    : null;

  return {
    completedCount: completedOrders.length,
    totalSpentCents,
    lastCompletedAt,
    createdAt: new Date(contact.created_at),
  };
}

function normalizeCampaignSegment(segment) {
  const value = String(segment || '').trim().toLowerCase();
  if (['all_customers', 'repeat_customers', 'inactive_customers', 'high_value', 'new_customers'].includes(value)) {
    return value;
  }
  return 'all_customers';
}

function passesSegment(contact, segment) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const stats = getContactOrderStats(contact);

  switch (segment) {
    case 'all_customers':
      return stats.completedCount > 0;
    case 'repeat_customers':
      return stats.completedCount >= 3;
    case 'inactive_customers':
      return stats.completedCount > 0 && stats.lastCompletedAt && stats.lastCompletedAt < sixtyDaysAgo;
    case 'high_value':
      return stats.totalSpentCents >= 20000;
    case 'new_customers':
      return stats.completedCount > 0 && stats.completedCount <= 2 && stats.createdAt >= thirtyDaysAgo;
    default:
      return stats.completedCount > 0;
  }
}

function renderCampaignMessage(template, contactName, restaurantName) {
  return String(template || '')
    .replace(/\{name\}/g, contactName || 'Valued Customer')
    .replace(/\{restaurant\}/g, restaurantName || 'our restaurant');
}

function buildOfferToken(prefix, contactId) {
  const cleanPrefix = String(prefix || 'STOFR').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'STOFR';
  const suffix = String(contactId || '').replace(/-/g, '').slice(0, 8).toUpperCase() || '00000000';
  return `${cleanPrefix}${suffix}`;
}

function appendOfferCta(message, offer, contactId) {
  if (!offer) return message;
  const keyword = String(offer.cta_keyword || 'SETTROOFFER').toUpperCase();
  const token = buildOfferToken(offer.cta_token_prefix, contactId);
  return `${message}\n\nReply ${keyword} ${token} to redeem this offer.`;
}

function resolveCampaignReadiness(campaign, channels) {
  const blocks = [];
  const readyChannels = [];
  const entitlements = getCampaignRuntimeEntitlements(campaign.subscription_plan);

  if (!entitlements.moduleAccess) {
    return {
      ready: false,
      blocks: [
        {
          channel: 'module',
          reasons: ['Campaign module disabled by runtime flags or plan'],
        },
      ],
      readyChannels: [],
    };
  }

  const forbiddenChannels = channels.filter((channel) => !entitlements.allowedChannels.includes(channel));
  for (const channel of forbiddenChannels) {
    blocks.push({
      channel,
      reasons: ['Channel disabled by plan or runtime feature flags'],
    });
  }

  for (const channel of channels) {
    if (forbiddenChannels.includes(channel)) {
      continue;
    }

    const channelBlocks = [];

    if (channel === 'sms') {
      if (!campaign.twilio_number) {
        channelBlocks.push('SMS sender number is missing');
      }
      if (campaign.a2p_status !== 'approved') {
        channelBlocks.push('A2P registration is not approved');
      }
      if (campaign.twilio_number_status !== 'active') {
        channelBlocks.push('Twilio number is not active');
      }
    }

    if (channel === 'facebook') {
      if (!campaign.facebook_page_id) {
        channelBlocks.push('Facebook page is not connected');
      }
      if (!campaign.facebook_page_access_token) {
        channelBlocks.push('Facebook page token is missing');
      }
    }

    if (channel === 'instagram') {
      if (!campaign.instagram_account_id) {
        channelBlocks.push('Instagram account is not connected');
      }
      if (!campaign.instagram_access_token && !campaign.facebook_page_access_token) {
        channelBlocks.push('Instagram delivery token is missing');
      }
    }

    if (channelBlocks.length === 0) {
      readyChannels.push(channel);
    } else {
      blocks.push({ channel, reasons: channelBlocks });
    }
  }

  return {
    ready: blocks.length === 0,
    blocks,
    readyChannels,
  };
}

async function loadCampaignContext(campaignId) {
  const campaignResult = await query(
    `
    SELECT
      c.*,
      r.subscription_plan,
      r.name AS restaurant_name,
      r.twilio_number,
      r.twilio_messaging_service_sid,
      r.twilio_number_status,
      r.a2p_status,
      r.facebook_page_id,
      r.facebook_page_access_token,
      r.instagram_account_id,
      r.instagram_access_token
    FROM sms_campaigns c
    JOIN restaurants r ON r.id = c.restaurant_id
    WHERE c.id = $1
    LIMIT 1
    `,
    [campaignId],
  );

  const campaign = campaignResult.rows[0] || null;
  if (!campaign) {
    return { campaign: null, offer: null };
  }

  let offer = null;
  if (campaign.offer_id) {
    const offerResult = await query(
      `
      SELECT id, campaign_id, title, reward_type, reward_value, cta_keyword, cta_token_prefix, expires_at
      FROM campaign_offers
      WHERE id = $1
      LIMIT 1
      `,
      [campaign.offer_id],
    );
    offer = offerResult.rows[0] || null;
  }

  return { campaign, offer };
}

async function buildEligibleDeliveriesForCampaign(campaign, channels) {
  const contactsResult = await query(
    `
    SELECT
      c.id,
      c.name,
      c.phone_e164,
      c.facebook_user_id,
      c.instagram_user_id,
      c.opted_out,
      c.created_at,
      COALESCE(
        JSON_AGG(
          JSON_BUILD_OBJECT(
            'status', o.status,
            'total_cents', o.total_cents,
            'completed_at', o.completed_at
          )
        ) FILTER (WHERE o.id IS NOT NULL),
        '[]'::json
      ) AS orders
    FROM contacts c
    LEFT JOIN orders o ON o.contact_id = c.id
    WHERE c.restaurant_id = $1
    GROUP BY c.id
    `,
    [campaign.restaurant_id],
  );

  const consentResult = await query(
    `
    SELECT phone, sms_consent, marketing_consent, consent_captured_at, created_at
    FROM contact_submissions
    WHERE restaurant_id = $1
      AND phone IS NOT NULL
    ORDER BY created_at DESC
    `,
    [campaign.restaurant_id],
  );

  const consentByPhone = new Map();
  for (const row of consentResult.rows || []) {
    const phone = normalizePhoneForConsent(row.phone);
    if (!phone || consentByPhone.has(phone)) {
      continue;
    }

    consentByPhone.set(phone, {
      smsConsent: row.sms_consent === true,
      marketingConsent: row.marketing_consent === true,
      capturedAt: row.consent_captured_at || row.created_at || null,
    });
  }

  const segment = normalizeCampaignSegment(campaign.audience_segment);
  const isPromotional = campaign.is_promotional !== false;
  const deliveries = [];

  for (const contact of contactsResult.rows || []) {
    if (!passesSegment(contact, segment)) {
      continue;
    }

    const normalizedPhone = normalizePhoneForConsent(contact.phone_e164);
    const consent = normalizedPhone
      ? consentByPhone.get(normalizedPhone) || { smsConsent: false, marketingConsent: false }
      : { smsConsent: false, marketingConsent: false };

    for (const channel of channels) {
      if (contact.opted_out) {
        continue;
      }

      if (channel === 'sms') {
        if (!isValidSmsAddress(contact.phone_e164)) {
          continue;
        }
        if (isPromotional && (!consent.smsConsent || !consent.marketingConsent)) {
          continue;
        }

        deliveries.push({
          campaign_id: campaign.id,
          restaurant_id: campaign.restaurant_id,
          contact_id: contact.id,
          channel,
          destination: contact.phone_e164,
          status: 'pending',
        });
        continue;
      }

      if (channel === 'facebook') {
        if (!contact.facebook_user_id) {
          continue;
        }

        deliveries.push({
          campaign_id: campaign.id,
          restaurant_id: campaign.restaurant_id,
          contact_id: contact.id,
          channel,
          destination: contact.facebook_user_id,
          status: 'pending',
        });
        continue;
      }

      if (channel === 'instagram') {
        if (!contact.instagram_user_id) {
          continue;
        }

        deliveries.push({
          campaign_id: campaign.id,
          restaurant_id: campaign.restaurant_id,
          contact_id: contact.id,
          channel,
          destination: contact.instagram_user_id,
          status: 'pending',
        });
      }
    }
  }

  return deliveries;
}

async function bulkInsertDeliveries(deliveries) {
  if (!Array.isArray(deliveries) || deliveries.length === 0) {
    return;
  }

  const values = [];
  const placeholders = deliveries.map((delivery, index) => {
    const base = index * 6;
    values.push(
      delivery.campaign_id,
      delivery.restaurant_id,
      delivery.contact_id,
      delivery.channel,
      delivery.destination,
      delivery.status,
    );
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
  });

  await query(
    `
    INSERT INTO campaign_deliveries (
      campaign_id,
      restaurant_id,
      contact_id,
      channel,
      destination,
      status
    ) VALUES ${placeholders.join(', ')}
    ON CONFLICT (campaign_id, contact_id, channel)
    DO UPDATE SET
      destination = EXCLUDED.destination,
      status = EXCLUDED.status,
      updated_at = NOW()
    `,
    values,
  );
}

async function refreshCampaignStats(campaignId) {
  const statsResult = await query(
    `
    SELECT
      COUNT(*) FILTER (WHERE status IN ('sent','delivered'))::INT AS sent_count,
      COUNT(*) FILTER (WHERE status = 'delivered')::INT AS delivered_count,
      COUNT(*) FILTER (WHERE status IN ('failed','blocked'))::INT AS failed_count,
      COUNT(*) FILTER (WHERE status = 'pending')::INT AS pending_count
    FROM campaign_deliveries
    WHERE campaign_id = $1
    `,
    [campaignId],
  );

  const stats = statsResult.rows[0] || {
    sent_count: 0,
    delivered_count: 0,
    failed_count: 0,
    pending_count: 0,
  };

  return {
    sentCount: Number(stats.sent_count || 0),
    deliveredCount: Number(stats.delivered_count || 0),
    failedCount: Number(stats.failed_count || 0),
    pendingCount: Number(stats.pending_count || 0),
  };
}

function deriveTerminalStatus({ deliveredCount, failedCount }) {
  if (deliveredCount === 0 && failedCount > 0) {
    return 'failed';
  }
  if (failedCount > 0) {
    return 'completed_partial';
  }
  return 'completed';
}

async function markDelivery(deliveryId, updates) {
  const keys = Object.keys(updates);
  if (!keys.length) {
    return;
  }

  const setClause = keys
    .map((key, idx) => `${key} = $${idx + 2}`)
    .join(', ');
  const values = keys.map((key) => updates[key]);

  await query(
    `
    UPDATE campaign_deliveries
    SET ${setClause}, updated_at = NOW()
    WHERE id = $1
    `,
    [deliveryId, ...values],
  );
}

async function dispatchDelivery({ campaign, offer, delivery }) {
  const channel = normalizeChannel(delivery.channel);
  if (!channel) {
    await markDelivery(delivery.id, {
      status: 'failed',
      failed_at: new Date().toISOString(),
      error_message: 'Unsupported channel',
      attempt_count: Number(delivery.attempt_count || 0) + 1,
    });
    return { success: false, reason: 'unsupported_channel' };
  }

  if (delivery.opted_out) {
    await markDelivery(delivery.id, {
      status: 'blocked',
      failed_at: new Date().toISOString(),
      error_message: 'Recipient opted out',
      attempt_count: Number(delivery.attempt_count || 0) + 1,
    });
    return { success: false, reason: 'opted_out' };
  }

  const baseMessage = renderCampaignMessage(
    campaign.message_template,
    delivery.contact_name,
    campaign.restaurant_name,
  );
  const body = appendOfferCta(baseMessage, offer, delivery.contact_id);

  let channelCtx;
  if (channel === 'sms') {
    const to = delivery.destination || delivery.phone_e164;
    if (!to || !campaign.twilio_number) {
      await markDelivery(delivery.id, {
        status: 'failed',
        failed_at: new Date().toISOString(),
        error_message: 'Missing SMS destination or sender number',
        attempt_count: Number(delivery.attempt_count || 0) + 1,
      });
      return { success: false, reason: 'missing_sms_identity' };
    }

    channelCtx = {
      channel: 'sms',
      recipientId: to,
      senderId: campaign.twilio_number,
      pageAccessToken: null,
    };
  }

  if (channel === 'facebook') {
    const recipientId = delivery.destination || delivery.facebook_user_id;
    if (!recipientId || !campaign.facebook_page_access_token) {
      await markDelivery(delivery.id, {
        status: 'failed',
        failed_at: new Date().toISOString(),
        error_message: 'Missing Facebook identity or page token',
        attempt_count: Number(delivery.attempt_count || 0) + 1,
      });
      return { success: false, reason: 'missing_facebook_identity' };
    }

    channelCtx = {
      channel: 'facebook',
      recipientId,
      senderId: campaign.facebook_page_id,
      pageAccessToken: campaign.facebook_page_access_token,
    };
  }

  if (channel === 'instagram') {
    const recipientId = delivery.destination || delivery.instagram_user_id;
    if (!recipientId) {
      await markDelivery(delivery.id, {
        status: 'failed',
        failed_at: new Date().toISOString(),
        error_message: 'Missing Instagram identity',
        attempt_count: Number(delivery.attempt_count || 0) + 1,
      });
      return { success: false, reason: 'missing_instagram_identity' };
    }

    channelCtx = {
      channel: 'instagram',
      recipientId,
      senderId: campaign.instagram_account_id,
      pageAccessToken: campaign.facebook_page_access_token,
    };
  }

  try {
    const sendResult = await sendToChannel(channelCtx, body, {
      restaurantId: campaign.restaurant_id,
      restaurantName: campaign.restaurant_name,
      contactId: delivery.contact_id,
      skipTranslation: true,
    });

    const providerMessageId = sendResult?.messageSid || sendResult?.messageId || sendResult?.id || null;
    const sentAt = new Date().toISOString();
    await markDelivery(delivery.id, {
      status: 'delivered',
      provider_message_id: providerMessageId,
      sent_at: sentAt,
      delivered_at: sentAt,
      error_message: null,
      attempt_count: Number(delivery.attempt_count || 0) + 1,
    });

    return { success: true };
  } catch (error) {
    await markDelivery(delivery.id, {
      status: 'failed',
      failed_at: new Date().toISOString(),
      error_message: String(error?.message || 'Channel send failed').slice(0, 500),
      attempt_count: Number(delivery.attempt_count || 0) + 1,
    });

    return { success: false, reason: 'send_error' };
  }
}

export async function enqueueCampaignDispatch({
  campaignId,
  idempotencyKey,
  source = 'api_send',
  requestedBy = null,
}) {
  const normalizedCampaignId = String(campaignId || '').trim();
  if (!normalizedCampaignId) {
    throw new Error('campaignId is required');
  }

  const resolvedIdempotencyKey =
    String(idempotencyKey || '').trim() || `campaign_send_${normalizedCampaignId}_${Date.now()}`;

  const job = await enqueueWebhook(
    {
      type: 'campaign_dispatch',
      source: `campaign:${normalizedCampaignId}`,
      payload: { campaignId: normalizedCampaignId },
      metadata: {
        idempotencyKey: resolvedIdempotencyKey,
        originalTimestamp: new Date().toISOString(),
        requestedBy,
        source,
      },
    },
    {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    },
  );

  return {
    jobId: job.id,
    idempotencyKey: resolvedIdempotencyKey,
  };
}

export async function processCampaignDispatchJob(payload, metadata = {}) {
  const campaignId = String(payload?.campaignId || '').trim();
  if (!campaignId) {
    throw new Error('campaign_dispatch payload requires campaignId');
  }

  const idempotencyKey = String(metadata?.idempotencyKey || '').trim() || null;
  const { campaign, offer } = await loadCampaignContext(campaignId);

  if (!campaign) {
    return { success: true, skipped: true, reason: 'campaign_not_found' };
  }

  if (['completed', 'completed_partial', 'failed', 'cancelled'].includes(campaign.status)) {
    return { success: true, skipped: true, reason: 'campaign_terminal' };
  }

  if (idempotencyKey && campaign.send_idempotency_key && campaign.send_idempotency_key !== idempotencyKey) {
    return { success: true, skipped: true, reason: 'idempotency_mismatch' };
  }

  if (campaign.status !== 'sending') {
    await query(
      `
      UPDATE sms_campaigns
      SET
        status = 'sending',
        started_at = COALESCE(started_at, NOW()),
        send_idempotency_key = COALESCE(send_idempotency_key, $2),
        updated_at = NOW()
      WHERE id = $1
      `,
      [campaignId, idempotencyKey],
    );
  }

  const channels = normalizeRuntimeCampaignChannels(campaign.channel_targets);
  const readiness = resolveCampaignReadiness(campaign, channels);
  if (!readiness.ready) {
    const reason = readiness.blocks
      .flatMap((block) => block.reasons || [])
      .join('; ')
      .slice(0, 255) || 'Campaign preflight failed during dispatch';

    await query(
      `
      UPDATE campaign_deliveries
      SET
        status = 'blocked',
        failed_at = NOW(),
        error_message = COALESCE(error_message, $2),
        updated_at = NOW()
      WHERE campaign_id = $1
        AND status = 'pending'
      `,
      [campaignId, reason],
    );

    const stats = await refreshCampaignStats(campaignId);
    const terminalStatus = deriveTerminalStatus(stats);
    await query(
      `
      UPDATE sms_campaigns
      SET
        status = $2,
        completed_at = COALESCE(completed_at, NOW()),
        updated_at = NOW()
      WHERE id = $1
      `,
      [campaignId, terminalStatus],
    );

    return {
      success: true,
      skipped: true,
      reason: 'preflight_failed',
      blocks: readiness.blocks,
      campaignId,
    };
  }

  const deliveriesResult = await query(
    `
    SELECT
      d.id,
      d.contact_id,
      d.channel,
      d.destination,
      d.status,
      d.attempt_count,
      c.name AS contact_name,
      c.phone_e164,
      c.facebook_user_id,
      c.instagram_user_id,
      c.opted_out
    FROM campaign_deliveries d
    JOIN contacts c ON c.id = d.contact_id
    WHERE d.campaign_id = $1
      AND d.status = 'pending'
    ORDER BY d.created_at ASC
    LIMIT 5000
    `,
    [campaignId],
  );

  const deliveries = deliveriesResult.rows || [];
  if (deliveries.length === 0) {
    const stats = await refreshCampaignStats(campaignId);
    if (stats.pendingCount === 0) {
      const terminalStatus = deriveTerminalStatus(stats);
      await query(
        `
        UPDATE sms_campaigns
        SET
          status = $2,
          completed_at = COALESCE(completed_at, NOW()),
          updated_at = NOW()
        WHERE id = $1
        `,
        [campaignId, terminalStatus],
      );
    }

    return {
      success: true,
      campaignId,
      processed: 0,
      delivered: stats.deliveredCount,
      failed: stats.failedCount,
      pending: stats.pendingCount,
    };
  }

  let processed = 0;
  for (const delivery of deliveries) {
    // eslint-disable-next-line no-await-in-loop
    await dispatchDelivery({ campaign, offer, delivery });
    processed += 1;
  }

  const stats = await refreshCampaignStats(campaignId);
  if (stats.pendingCount === 0) {
    const terminalStatus = deriveTerminalStatus(stats);
    await query(
      `
      UPDATE sms_campaigns
      SET
        status = $2,
        completed_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
      `,
      [campaignId, terminalStatus],
    );
  }

  logger.info('[CampaignDispatch] processed', {
    campaignId,
    processed,
    delivered: stats.deliveredCount,
    failed: stats.failedCount,
    pending: stats.pendingCount,
  });

  return {
    success: true,
    campaignId,
    processed,
    delivered: stats.deliveredCount,
    failed: stats.failedCount,
    pending: stats.pendingCount,
  };
}

export async function processDueCampaigns({ limit = 25 } = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 25));

  const dueCampaigns = await withTransaction(async (client) => {
    const result = await client.query(
      `
      WITH due AS (
        SELECT id
        FROM sms_campaigns
        WHERE status = 'scheduled'
          AND scheduled_at IS NOT NULL
          AND scheduled_at <= NOW()
        ORDER BY scheduled_at ASC
        LIMIT $1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE sms_campaigns c
      SET
        status = 'sending',
        started_at = COALESCE(c.started_at, NOW()),
        send_idempotency_key = COALESCE(
          c.send_idempotency_key,
          CONCAT('campaign_send_', c.id::text, '_', EXTRACT(EPOCH FROM NOW())::BIGINT::text)
        ),
        updated_at = NOW()
      FROM due
      WHERE c.id = due.id
      RETURNING c.id, c.send_idempotency_key
      `,
      [safeLimit],
    );

    return result.rows || [];
  });

  if (dueCampaigns.length === 0) {
    return { processed: 0, queued: 0, failed: 0, campaignIds: [] };
  }

  const queuedCampaignIds = [];
  const failedCampaignIds = [];

  for (const row of dueCampaigns) {
    const campaignId = String(row.id);
    const idempotencyKey = String(row.send_idempotency_key || '').trim();

    // eslint-disable-next-line no-await-in-loop
    const { campaign } = await loadCampaignContext(campaignId);
    if (!campaign) {
      failedCampaignIds.push(campaignId);
      continue;
    }

    const channels = normalizeRuntimeCampaignChannels(campaign.channel_targets);
    const readiness = resolveCampaignReadiness(campaign, channels);

    if (!readiness.ready) {
      // eslint-disable-next-line no-await-in-loop
      await query(
        `
        UPDATE sms_campaigns
        SET
          status = 'failed',
          completed_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
        `,
        [campaignId],
      );
      failedCampaignIds.push(campaignId);
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    const deliveries = await buildEligibleDeliveriesForCampaign(campaign, channels);

    // eslint-disable-next-line no-await-in-loop
    await query('DELETE FROM campaign_deliveries WHERE campaign_id = $1', [campaignId]);

    if (deliveries.length === 0) {
      // eslint-disable-next-line no-await-in-loop
      await query(
        `
        UPDATE sms_campaigns
        SET
          status = 'failed',
          total_recipients = 0,
          completed_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
        `,
        [campaignId],
      );
      failedCampaignIds.push(campaignId);
      continue;
    }

    // eslint-disable-next-line no-await-in-loop
    await bulkInsertDeliveries(deliveries);

    // eslint-disable-next-line no-await-in-loop
    await query(
      `
      UPDATE sms_campaigns
      SET total_recipients = $2, updated_at = NOW()
      WHERE id = $1
      `,
      [campaignId, deliveries.length],
    );

    // eslint-disable-next-line no-await-in-loop
    await enqueueCampaignDispatch({
      campaignId,
      idempotencyKey,
      source: 'scheduled',
      requestedBy: null,
    });

    queuedCampaignIds.push(campaignId);
  }

  return {
    processed: dueCampaigns.length,
    queued: queuedCampaignIds.length,
    failed: failedCampaignIds.length,
    campaignIds: queuedCampaignIds,
    failedCampaignIds,
  };
}

export default {
  enqueueCampaignDispatch,
  processCampaignDispatchJob,
  processDueCampaigns,
};
