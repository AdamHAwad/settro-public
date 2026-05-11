import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { query } from '../db/pool.js';
import stateMachine from '../services/state-machine.js';

const router = express.Router();

function getInternalApiKey() {
  const value = String(process.env.INTERNAL_API_KEY || '').trim();
  return value || null;
}

function validateInternalApiKey(req, res, next) {
  const internalApiKey = getInternalApiKey();
  const apiKey = req.headers['x-internal-api-key'];

  if (!internalApiKey) {
    logger.error('[Demo] INTERNAL_API_KEY not configured - rejecting request');
    return res.status(503).json({ error: 'Demo endpoint unavailable' });
  }

  if (apiKey !== internalApiKey) {
    logger.warn('[Demo] Invalid internal API key');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

router.post('/process-message', validateInternalApiKey, async (req, res) => {
  try {
    const { restaurantId, contactId, message, idempotencyKey } = req.body || {};

    if (!restaurantId || !contactId || !message) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['restaurantId', 'contactId', 'message'],
      });
    }

    const restaurantResult = await query(
      `
      SELECT
        id,
        name,
        twilio_number,
        ordering_url,
        ordering_site_type,
        ordering_site_config,
        website_slug,
        timezone,
        open_hours,
        fulfillment_modes,
        ai_ordering_enabled,
        facebook_page_id,
        facebook_page_access_token,
        instagram_account_id,
        instagram_access_token,
        subscription_status,
        grace_period_started_at
      FROM restaurants
      WHERE id = $1
      LIMIT 1
      `,
      [restaurantId]
    );

    const contactResult = await query(
      `
      SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id
      FROM contacts
      WHERE id = $1
        AND restaurant_id = $2
      LIMIT 1
      `,
      [contactId, restaurantId]
    );

    const restaurant = restaurantResult.rows[0] || null;
    const contact = contactResult.rows[0] || null;
    const demoConversationResult = await query(
      `
      SELECT id, state, channel
      FROM conversations
      WHERE restaurant_id = $1
        AND contact_id = $2
        AND is_demo = TRUE
      ORDER BY updated_at DESC
      LIMIT 1
      `,
      [restaurantId, contactId]
    );
    const demoConversation = demoConversationResult.rows[0] || null;

    if (!restaurant || !contact || !demoConversation) {
      return res.status(404).json({ error: 'Demo conversation context not found' });
    }

    const demoLogger = logger.child({
      component: 'demo-route',
      restaurantId,
      contactId,
      conversationId: demoConversation.id,
      idempotencyKey:
        typeof idempotencyKey === 'string' && idempotencyKey.trim()
          ? idempotencyKey.trim()
          : null,
    });

    demoLogger.info('[Demo] Processing Clover demo message', {
      messagePreview: String(message).slice(0, 80),
      conversationState: demoConversation.state || null,
      channel: demoConversation.channel || 'sms',
    });

    const result = await stateMachine.handleInboundSms(
      restaurant,
      contact,
      String(message),
      typeof idempotencyKey === 'string' && idempotencyKey.trim()
        ? idempotencyKey.trim()
        : `demo_${demoConversation.id}_${Date.now()}`
    );

    demoLogger.info('[Demo] Clover demo message processed', {
      action: result?.action || null,
      orderId: result?.orderId || null,
      provider: result?.provider || null,
      sessionId: result?.sessionId || null,
    });

    return res.status(200).json({
      success: true,
      result,
    });
  } catch (error) {
    logger.error('[Demo] Failed to process demo message', {
      error: error?.message || String(error),
    });
    captureException(error, { route: 'demo/process-message' });
    return res.status(500).json({ error: 'Failed to process demo message' });
  }
});

export default router;
