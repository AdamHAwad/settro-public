/**
 * Webhook Handlers
 *
 * Handlers for different webhook types that can be processed by the webhook queue.
 * Each handler receives the webhook payload and metadata and processes it.
 */

import { query } from '../db/pool.js';
import stateMachine from '../services/state-machine.js';
import { normalizePhoneE164 } from '../utils/phone.js';
import { isServiceActive } from '../utils/subscription.js';
import logger from './logger.js';
import { registerWebhookHandler } from './webhook-queue.js';
import { sendToCustomer } from '../services/customer-messaging.js';
import {
  handleStudioGenerateJob,
  handleStudioPublishJob,
  runStudioRetentionCleanup,
} from '../services/studio-service.js';
import { handleStudioAgentStartJob } from '../services/studio-agent-start-service.js';
import { processCampaignDispatchJob } from '../services/campaign-service.js';
import { recordCampaignAttribution } from '../services/campaign-attribution.js';
import { processMetaDeletionRequest } from '../services/meta-data-deletion.js';
import { handlePaymentLinkExpirationWebhook } from '../services/payment-link-expiration.js';

async function attachCampaignAttributionToInboundEvent({
  idempotencyKey,
  restaurantId,
  contactId,
  channel,
  match,
}) {
  if (!idempotencyKey || !restaurantId || !match?.campaignId || !match?.offerId) {
    return;
  }

  const eventResult = await query(
    `
    SELECT id
    FROM events
    WHERE idempotency_key = $1
      AND restaurant_id = $2
    ORDER BY created_at DESC
    LIMIT 1
    `,
    [idempotencyKey, restaurantId],
  );
  const eventId = eventResult.rows[0]?.id || null;
  if (!eventId) {
    return;
  }

  await query(
    `
    UPDATE events
    SET
      campaign_id = $2,
      campaign_channel = $3,
      campaign_offer_id = $4
    WHERE id = $1
    `,
    [eventId, match.campaignId, channel, match.offerId],
  );

  await query(
    `
    UPDATE campaign_redemptions
    SET source_event_id = $1, updated_at = NOW()
    WHERE restaurant_id = $2
      AND contact_id = $3
      AND campaign_id = $4
      AND offer_id = $5
      AND source_event_id IS NULL
      AND status = 'pending'
    `,
    [eventId, restaurantId, contactId, match.campaignId, match.offerId],
  );
}

/**
 * SMS webhook handler
 * Processes inbound SMS messages from Twilio
 *
 * @param {Object} payload - Webhook payload
 * @param {string} payload.From - Sender phone number
 * @param {string} payload.To - Recipient phone number
 * @param {string} payload.Body - Message body
 * @param {string} payload.MessageSid - Twilio message SID
 * @param {Object} metadata - Additional metadata
 * @returns {Promise<Object>} Processing result
 */
async function handleSmsWebhook(payload, metadata) {
  const { From: rawFrom, To: rawTo, Body, MessageSid } = payload;

  // Normalize phone numbers to E.164 format
  const From = normalizePhoneE164(rawFrom);
  const To = normalizePhoneE164(rawTo);

  logger.info('Processing SMS webhook', {
    from: From,
    to: To,
    messageSid: MessageSid,
    bodyPreview: Body.substring(0, 50),
  });

  // Find the restaurant by Twilio number
  const restaurant = await query(`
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
      grace_period_started_at,
      twilio_number_status
    FROM restaurants
    WHERE twilio_number = $1
  `, [To]);

  if (restaurant.rows.length === 0) {
    logger.warn('No restaurant found for Twilio number', { twilioNumber: To });
    return { success: true, skipped: true, reason: 'no_restaurant' };
  }

  const r = restaurant.rows[0];

  // Check if services are active (subscription + grace period check)
  if (!isServiceActive(r)) {
    logger.info('Service suspended - ignoring inbound SMS', { restaurantId: r.id });
    return { success: true, skipped: true, reason: 'service_suspended' };
  }

  if (r.twilio_number_status !== 'active') {
    await query(
      `INSERT INTO events (id, restaurant_id, contact_id, type, payload, idempotency_key)
       VALUES (uuid_generate_v4(), $1, NULL, 'inbound_sms', $2, $3)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        r.id,
        JSON.stringify({
          from: From,
          to: To,
          body: Body,
          messageSid: MessageSid,
          blocked: true,
          reason: 'twilio_number_pending',
        }),
        `sms_pending_${MessageSid}`,
      ],
    );

    logger.info('Inbound SMS blocked because Twilio number is not active', {
      restaurantId: r.id,
      twilioNumberStatus: r.twilio_number_status,
    });

    return { success: true, skipped: true, reason: 'twilio_number_pending' };
  }

  // Get or create contact
  const { contact } = await stateMachine.getOrCreateContact(r.id, From);

  // Check if contact opted out
  if (contact.opted_out) {
    logger.info('Contact opted out - ignoring message', { contactPhone: From });
    return { success: true, skipped: true, reason: 'contact_opted_out' };
  }

  const idempotencyKey = metadata.idempotencyKey || `sms_${MessageSid}`;
  const attribution = await recordCampaignAttribution({
    restaurantId: r.id,
    contactId: contact.id,
    channel: 'sms',
    message: Body,
  });

  // Process the inbound SMS through the state machine
  const result = await stateMachine.handleInboundSms(r, contact, Body, idempotencyKey);

  const firstMatch = attribution?.matches?.[0] || null;
  if (firstMatch) {
    try {
      await attachCampaignAttributionToInboundEvent({
        idempotencyKey,
        restaurantId: r.id,
        contactId: contact.id,
        channel: 'sms',
        match: firstMatch,
      });
    } catch (error) {
      logger.warn('Failed to attach SMS campaign attribution to event', {
        restaurantId: r.id,
        contactId: contact.id,
        error: error.message,
      });
    }
  }

  logger.debug('SMS processing result', { messageSid: MessageSid, result });

  return { success: true, result };
}

/**
 * Voice dial result handler
 * Processes dial result callbacks from Twilio (for missed call detection)
 *
 * @param {Object} payload - Webhook payload
 * @param {Object} metadata - Additional metadata
 * @returns {Promise<Object>} Processing result
 */
async function handleVoiceDialResultWebhook(payload, metadata) {
  const { DialCallStatus, CallSid, From, To } = payload;

  logger.info('Processing voice dial result', {
    callSid: CallSid,
    dialCallStatus: DialCallStatus,
    from: From,
    to: To,
  });

  // Check if call was not answered (missed call)
  if (DialCallStatus === 'no-answer' || DialCallStatus === 'busy' || DialCallStatus === 'failed') {
    // Find restaurant by Twilio number
    const restaurant = await query(`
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
        grace_period_started_at,
        twilio_number_status
      FROM restaurants
      WHERE twilio_number = $1
    `, [To]);

    if (restaurant.rows.length === 0) {
      return { success: true, skipped: true, reason: 'no_restaurant' };
    }

    const r = restaurant.rows[0];

    if (!isServiceActive(r)) {
      return { success: true, skipped: true, reason: 'service_suspended' };
    }

    if (r.twilio_number_status !== 'active') {
      return { success: true, skipped: true, reason: 'twilio_number_pending' };
    }

    const callerPhone = normalizePhoneE164(From);
    const { contact } = await stateMachine.getOrCreateContact(r.id, callerPhone);

    if (contact.opted_out) {
      return { success: true, skipped: true, reason: 'contact_opted_out' };
    }

    // Handle missed call via state machine
    const idempotencyKey = metadata.idempotencyKey || `voice_missed_${CallSid}`;
    const result = await stateMachine.handleMissedCall(r, contact, idempotencyKey);

    return { success: true, result };
  }

  return { success: true, skipped: true, reason: 'call_answered' };
}

/**
 * Facebook Messenger webhook handler
 * Processes inbound messages from Facebook Messenger
 *
 * @param {Object} payload - Webhook payload
 * @param {string} payload.restaurantId - Restaurant UUID
 * @param {string} payload.contactId - Contact UUID
 * @param {string} payload.conversationId - Conversation UUID
 * @param {string} payload.facebookPsid - Facebook Page-Scoped ID
 * @param {string} payload.message - Message text
 * @param {string} payload.messageId - Facebook message ID
 * @param {Object} metadata - Additional metadata
 * @returns {Promise<Object>} Processing result
 */
async function handleFacebookWebhook(payload, metadata) {
  const { restaurantId, contactId, conversationId, facebookPsid, message, messageId } = payload;

  logger.info('Processing Facebook webhook', {
    restaurantId,
    contactId,
    facebookPsid,
    messagePreview: message?.substring(0, 50),
  });

  // Get restaurant
  const restaurantResult = await query(`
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
  `, [restaurantId]);

  if (restaurantResult.rows.length === 0) {
    logger.warn('No restaurant found', { restaurantId });
    return { success: false, error: 'Restaurant not found' };
  }

  const restaurant = restaurantResult.rows[0];

  // Check if services are active
  if (!isServiceActive(restaurant)) {
    logger.info('Service suspended - ignoring Facebook message', { restaurantId });
    return { success: true, skipped: true, reason: 'service_suspended' };
  }

  // Get contact
  const contactResult = await query(`
    SELECT id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id
    FROM contacts
    WHERE id = $1
  `, [contactId]);

  if (contactResult.rows.length === 0) {
    logger.warn('No contact found', { contactId });
    return { success: false, error: 'Contact not found' };
  }

  const contact = contactResult.rows[0];

  // Check if contact opted out
  if (contact.opted_out) {
    logger.info('Contact opted out - ignoring Facebook message', { contactId });
    return { success: true, skipped: true, reason: 'contact_opted_out' };
  }

  const idempotencyKey = metadata.idempotencyKey || `facebook_${messageId}`;
  const attribution = await recordCampaignAttribution({
    restaurantId,
    contactId,
    channel: 'facebook',
    message,
  });

  // Process the inbound Facebook message through the state machine
  const result = await stateMachine.handleInboundFacebook(
    restaurant,
    contact,
    message,
    idempotencyKey,
    conversationId
  );

  const firstMatch = attribution?.matches?.[0] || null;
  if (firstMatch) {
    try {
      await attachCampaignAttributionToInboundEvent({
        idempotencyKey,
        restaurantId,
        contactId,
        channel: 'facebook',
        match: firstMatch,
      });
    } catch (error) {
      logger.warn('Failed to attach Facebook campaign attribution to event', {
        restaurantId,
        contactId,
        error: error.message,
      });
    }
  }

  logger.debug('Facebook processing result', { messageId, result });

  return { success: true, result };
}

/**
 * Instagram webhook handler
 * Processes inbound Instagram DM messages forwarded from the Next.js frontend
 *
 * @param {Object} payload - Webhook payload
 * @param {string} payload.restaurantId - Restaurant UUID
 * @param {string} payload.contactId - Contact UUID
 * @param {string} payload.conversationId - Conversation UUID
 * @param {string} payload.instagramUserId - Instagram User ID
 * @param {string} payload.message - Message text
 * @param {string} payload.messageId - Instagram message ID
 * @param {Object} metadata - Additional metadata
 * @returns {Promise<Object>} Processing result
 */
async function handleInstagramWebhook(payload, metadata) {
  const { restaurantId, contactId, conversationId, instagramUserId, message, messageId } = payload;

  logger.info('Processing Instagram webhook', {
    restaurantId,
    contactId,
    instagramUserId,
    messagePreview: message?.substring(0, 50),
  });

  // Get restaurant
  const restaurantResult = await query(`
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
  `, [restaurantId]);

  if (restaurantResult.rows.length === 0) {
    logger.warn('No restaurant found', { restaurantId });
    return { success: false, error: 'Restaurant not found' };
  }

  const restaurant = restaurantResult.rows[0];

  // Check if services are active
  if (!isServiceActive(restaurant)) {
    logger.info('Service suspended - ignoring Instagram message', { restaurantId });
    return { success: true, skipped: true, reason: 'service_suspended' };
  }

  // Get contact
  const contactResult = await query(`
    SELECT id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id
    FROM contacts
    WHERE id = $1
  `, [contactId]);

  if (contactResult.rows.length === 0) {
    logger.warn('No contact found', { contactId });
    return { success: false, error: 'Contact not found' };
  }

  const contact = contactResult.rows[0];

  // Check if contact opted out
  if (contact.opted_out) {
    logger.info('Contact opted out - ignoring Instagram message', { contactId });
    return { success: true, skipped: true, reason: 'contact_opted_out' };
  }

  const idempotencyKey = metadata.idempotencyKey || `instagram_${messageId}`;
  const attribution = await recordCampaignAttribution({
    restaurantId,
    contactId,
    channel: 'instagram',
    message,
  });

  // Process the inbound Instagram message through the state machine
  const result = await stateMachine.handleInboundInstagram(
    restaurant,
    contact,
    message,
    idempotencyKey,
    conversationId
  );

  const firstMatch = attribution?.matches?.[0] || null;
  if (firstMatch) {
    try {
      await attachCampaignAttributionToInboundEvent({
        idempotencyKey,
        restaurantId,
        contactId,
        channel: 'instagram',
        match: firstMatch,
      });
    } catch (error) {
      logger.warn('Failed to attach Instagram campaign attribution to event', {
        restaurantId,
        contactId,
        error: error.message,
      });
    }
  }

  logger.debug('Instagram processing result', { messageId, result });

  return { success: true, result };
}

/**
 * Feedback request webhook handler
 * Sends a feedback request message to the customer after a completed order.
 * Triggered 3 hours after order completion via delayed BullMQ job.
 *
 * @param {Object} payload - Webhook payload
 * @param {string} payload.orderId - Order UUID
 * @param {string} payload.feedbackRequestId - Feedback request UUID
 * @param {Object} metadata - Additional metadata
 * @returns {Promise<Object>} Processing result
 */
async function handleFeedbackRequestWebhook(payload, metadata) {
  const { orderId, feedbackRequestId } = payload;

  logger.info('Processing feedback request webhook', { orderId, feedbackRequestId });

  // Check if already sent (idempotency)
  const feedbackResult = await query(`
    SELECT id, sent_at
    FROM feedback_requests
    WHERE id = $1
  `, [feedbackRequestId]);

  if (feedbackResult.rows.length === 0) {
    logger.warn('Feedback request not found', { feedbackRequestId });
    return { success: false, error: 'Feedback request not found' };
  }

  const feedbackRequest = feedbackResult.rows[0];
  if (feedbackRequest.sent_at) {
    logger.info('Feedback request already sent', { feedbackRequestId });
    return { success: true, skipped: true, reason: 'already_sent' };
  }

  // Get order with channel info
  const orderOrchestrator = (await import('../services/order-orchestrator.js')).default;
  const order = await orderOrchestrator.getOrder(orderId);

  if (!order) {
    logger.warn('Order not found for feedback request', { orderId });
    return { success: false, error: 'Order not found' };
  }

  // Verify order is still completed
  if (order.status !== 'completed') {
    logger.info('Order not in completed status, skipping feedback', { orderId, status: order.status });
    return { success: true, skipped: true, reason: 'order_not_completed' };
  }

  // Check if contact opted out
  const contactResult = await query(`
    SELECT opted_out FROM contacts WHERE id = $1
  `, [order.contact_id]);

  if (contactResult.rows[0]?.opted_out) {
    logger.info('Contact opted out, skipping feedback request', { contactId: order.contact_id });
    return { success: true, skipped: true, reason: 'contact_opted_out' };
  }

  // Send direct Google review request
  if (!order.google_review_url) {
    logger.info('No Google review URL configured, skipping feedback request', { orderId });
    return { success: true, skipped: true, reason: 'no_review_url' };
  }

  const restaurantName = order.restaurant_name || 'us';
  const messageBody = `Hi! Thanks for ordering from ${restaurantName}. If you enjoyed your meal, we'd really appreciate a Google review — it helps us a lot!\n\n${order.google_review_url}`;

  try {
    await sendToCustomer(order, messageBody);
  } catch (sendError) {
    logger.error('Error sending feedback request message', { orderId, error: sendError.message });
    return { success: false, error: 'Failed to send message' };
  }

  // Mark as sent
  await query(`
    UPDATE feedback_requests SET sent_at = NOW() WHERE id = $1
  `, [feedbackRequestId]);

  logger.info('Feedback request sent', { orderId, feedbackRequestId });
  return { success: true };
}

/**
 * Studio generation job handler.
 */
async function handleStudioGenerateWebhook(payload, metadata) {
  return handleStudioGenerateJob(payload, metadata);
}

/**
 * Studio agent startup job handler.
 */
async function handleStudioAgentStartWebhook(payload, metadata) {
  return handleStudioAgentStartJob(payload, metadata);
}

/**
 * Studio publish job handler.
 */
async function handleStudioPublishWebhook(payload, metadata) {
  return handleStudioPublishJob(payload, metadata);
}

/**
 * Studio asset retention cleanup handler.
 */
async function handleStudioRetentionCleanupWebhook(payload) {
  return runStudioRetentionCleanup({ limit: payload?.limit });
}

async function handleCampaignDispatchWebhook(payload, metadata) {
  return processCampaignDispatchJob(payload, metadata);
}

async function handleMetaDataDeletionWebhook(payload) {
  const { requestId, appScopedUserId } = payload || {};
  if (!requestId || !appScopedUserId) {
    return { success: false, error: 'Missing requestId or appScopedUserId' };
  }

  const result = await processMetaDeletionRequest(requestId, appScopedUserId);
  return { success: true, result };
}

async function handlePaymentLinkExpirationWebhookWrapper(payload, metadata) {
  const result = await handlePaymentLinkExpirationWebhook(payload, metadata);
  return { success: true, result };
}

/**
 * Register all webhook handlers with the queue
 */
export function registerAllWebhookHandlers() {
  registerWebhookHandler('sms', handleSmsWebhook);
  registerWebhookHandler('voice_dial_result', handleVoiceDialResultWebhook);
  registerWebhookHandler('facebook', handleFacebookWebhook);
  registerWebhookHandler('instagram', handleInstagramWebhook);
  registerWebhookHandler('feedback_request', handleFeedbackRequestWebhook);
  registerWebhookHandler('studio_agent_start', handleStudioAgentStartWebhook);
  registerWebhookHandler('studio_generate', handleStudioGenerateWebhook);
  registerWebhookHandler('studio_publish', handleStudioPublishWebhook);
  registerWebhookHandler('studio_retention_cleanup', handleStudioRetentionCleanupWebhook);
  registerWebhookHandler('campaign_dispatch', handleCampaignDispatchWebhook);
  registerWebhookHandler('meta_data_deletion', handleMetaDataDeletionWebhook);
  registerWebhookHandler('payment_link_expiration', handlePaymentLinkExpirationWebhookWrapper);

  logger.info('All webhook handlers registered');
}

export {
  handleSmsWebhook,
  handleVoiceDialResultWebhook,
  handleFacebookWebhook,
  handleInstagramWebhook,
  handleFeedbackRequestWebhook,
  handleStudioAgentStartWebhook,
  handleStudioGenerateWebhook,
  handleStudioPublishWebhook,
  handleStudioRetentionCleanupWebhook,
  handleCampaignDispatchWebhook,
  handleMetaDataDeletionWebhook,
  handlePaymentLinkExpirationWebhookWrapper,
};
