/**
 * State Machine Service
 *
 * The core orchestrator for Settro's conversation flow.
 * Implements deterministic state transitions based on the DOE framework.
 */

import { query, withTransaction } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';
import { isRestaurantOpen, getClosureMessage, getChatClosureMessage } from './business-hours.js';
import * as ai from './ai.js';
import crypto from 'crypto';
import { formatConflictWarning } from './modifier-conflict-detector.js';
import { captureException } from '../lib/sentry.js';
import { SKIP_BUSINESS_HOURS } from './state-machine/constants.js';
import { createChannelContext } from './state-machine/channel-context.js';
import { send, sendFacebook, sendToChannel } from './state-machine/channel-send.js';
import { tryHandleInboundFeedbackRating } from './feedback.js';
import { hasActiveOrderFailed, ORDER_RELATED_STATES } from './state-machine/order-guards.js';
import { createSmsStateHandlers, createFacebookStateHandlers } from './state-machine/dispatch.js';
import {
  classifyExpiredPaymentContinuation,
  expirePaymentLinkOrder,
} from './payment-link-expiration.js';

function getWebBaseUrl() {
  return (
    process.env.WEB_BASE_URL ||
    process.env.FRONTEND_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3001'
  ).replace(/\/+$/, '');
}

// POS integrations that build the cart "instantly" via API (no browser automation),
// so we should not send a "working on it" wait message.
// Add new API-based POS types here as they ship (e.g. clover, itsacheckmate).
const INSTANT_POS_TYPES = new Set(['square', 'clover']);
const OPT_OUT_KEYWORDS = new Set(['stop', 'unsubscribe', 'cancel', 'quit', 'end', 'bye', 'revoke', 'optout']);
const HELP_KEYWORDS = new Set(['help']);

function isInstantPos(restaurant) {
  return INSTANT_POS_TYPES.has(restaurant?.ordering_site_type);
}

function normalizeKeywordInput(message) {
  return String(message || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function isOptOutKeyword(message) {
  return OPT_OUT_KEYWORDS.has(normalizeKeywordInput(message));
}

function isHelpKeyword(message) {
  return HELP_KEYWORDS.has(normalizeKeywordInput(message));
}

function buildHelpReply(restaurant) {
  const supportPhone =
    restaurant?.website_contact_phone
    || restaurant?.rep_phone
    || restaurant?.twilio_number
    || 'our support line';
  return `${restaurant.name}: For help, reply with your question or call ${supportPhone}. Message & data rates may apply. Reply STOP to opt out.`;
}

function getIntegratedPosProvider(restaurant) {
  const provider = String(restaurant?.ordering_site_type || '').toLowerCase().trim();
  if (provider === 'square' || provider === 'clover') {
    return provider;
  }
  return null;
}

function getIntegratedPosReadiness(restaurant) {
  const provider = getIntegratedPosProvider(restaurant);
  if (!provider) {
    return { provider: null, ready: false, reason: 'unsupported_provider' };
  }

  const cfg =
    restaurant?.ordering_site_config &&
    typeof restaurant.ordering_site_config === 'object' &&
    !Array.isArray(restaurant.ordering_site_config)
      ? restaurant.ordering_site_config
      : {};

  if (provider === 'square') {
    const locationId = typeof cfg.square_location_id === 'string' ? cfg.square_location_id.trim() : '';
    if (!locationId) {
      return { provider, ready: false, reason: 'missing_square_location_id' };
    }
    return { provider, ready: true, reason: null };
  }

  const merchantId = typeof cfg.clover_merchant_id === 'string' ? cfg.clover_merchant_id.trim() : '';
  const accessToken = typeof cfg.clover_access_token === 'string' ? cfg.clover_access_token.trim() : '';
  if (!merchantId || !accessToken) {
    return { provider, ready: false, reason: 'missing_clover_credentials' };
  }

  return { provider, ready: true, reason: null };
}

async function handleIntegratedPosUnavailable(restaurant, contact, conversation, options = {}) {
  const { channelCtx = null, reason = 'pos_not_ready' } = options;
  const resolvedChannelCtx = channelCtx || createChannelContext(conversation, restaurant, contact);
  const provider = getIntegratedPosProvider(restaurant);
  const providerLabel = provider === 'square' ? 'Square' : provider === 'clover' ? 'Clover' : 'POS';

  let message = `Sorry, we're finishing your ${providerLabel} setup in Settro and can't place this order in chat yet. Please try again shortly.`;
  if (restaurant?.website_slug) {
    message += `\n\nYou can still browse the menu here: ${getWebBaseUrl()}/m/${restaurant.website_slug}`;
  }

  await sendToChannel(resolvedChannelCtx, message, {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await notifyStaff(restaurant.id, 'POS integration not ready for conversational ordering', {
    contactPhone: contact.phone_e164,
    conversationState: conversation.state,
    suggestedAction: `Verify ${providerLabel} connection and token/config health`,
    reason,
  });

  await transitionState(conversation.id, 'IDLE');
  return { action: 'integrated_pos_unavailable', provider, reason, conversationId: conversation.id };
}

async function recoverLegacyLinkState(restaurant, contact, conversation, message = null) {
  const channelCtx = createChannelContext(conversation, restaurant, contact);
  if (!isAIOrderingEnabled(restaurant)) {
    return handleIntegratedPosUnavailable(restaurant, contact, conversation, {
      channelCtx,
      reason: 'legacy_link_state_pos_not_ready',
    });
  }

  let body = "We've upgraded ordering in chat. Tell me what you'd like to order and I'll build your cart.";
  if (restaurant?.website_slug) {
    body += `\n\nView menu: ${getWebBaseUrl()}/m/${restaurant.website_slug}`;
  }

  await sendToChannel(channelCtx, body, {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

  return {
    action: 'legacy_link_state_recovered',
    conversationId: conversation.id,
    previousMessage: message || null,
  };
}

/**
 * Detect and store the language of a customer message.
 * Only detects on the first message to avoid overhead on every message.
 *
 * @param {string} conversationId - Conversation UUID
 * @param {string} restaurantId - Restaurant UUID
 * @param {string} message - Customer's message
 * @returns {Promise<string>} Detected language code
 */
async function detectAndStoreLanguage(conversationId, restaurantId, message) {
  if (!conversationId) return 'en';

  try {
    // Check if language is already detected
    const existing = await query(`
      SELECT detected_language, language_confidence FROM conversations WHERE id = $1
    `, [conversationId]);

    // If already detected with high confidence, don't re-detect
    if (existing.rows[0]?.detected_language && existing.rows[0]?.language_confidence >= 0.7) {
      return existing.rows[0].detected_language;
    }

    // Detect language
    const detection = await ai.detectLanguage(message, restaurantId, conversationId);

    // Store the detected language
    await query(`
      UPDATE conversations
      SET detected_language = $1, language_confidence = $2, updated_at = NOW()
      WHERE id = $3
    `, [detection.language, detection.confidence, conversationId]);

    console.log(`[Language] Detected ${detection.languageName} (${detection.language}) with confidence ${detection.confidence} for conversation ${conversationId}`);

    return detection.language;
  } catch (error) {
    console.error('Error detecting language:', error);
    return 'en';
  }
}

/**
 * Get or create a contact for a phone number.
 */
export async function getOrCreateContact(restaurantId, phoneE164) {
  const existing = await query(`
    SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id
    FROM contacts
    WHERE restaurant_id = $1 AND phone_e164 = $2
  `, [restaurantId, phoneE164]);

  if (existing.rows.length > 0) {
    return { contact: existing.rows[0], created: false };
  }

  const contactId = uuidv4();
  const result = await query(`
    INSERT INTO contacts (id, restaurant_id, phone_e164)
    VALUES ($1, $2, $3)
    RETURNING *
  `, [contactId, restaurantId, phoneE164]);

  return { contact: result.rows[0], created: true };
}

/**
 * Get or create a conversation for a contact.
 * @param {string} restaurantId - Restaurant UUID
 * @param {string} contactId - Contact UUID
 * @param {string} triggerSource - Trigger source (missed_call, inbound_sms, link_click, inbound_instagram)
 * @param {string} channel - Message channel: 'sms', 'instagram', or 'facebook' (defaults to 'sms')
 */
export async function getOrCreateConversation(restaurantId, contactId, triggerSource, channel = 'sms') {
  // Find existing non-IDLE conversation
  const existing = await query(`
    SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
    FROM conversations
    WHERE restaurant_id = $1 AND contact_id = $2 AND state != 'IDLE'
    ORDER BY updated_at DESC
    LIMIT 1
  `, [restaurantId, contactId]);

  if (existing.rows.length > 0) {
    if (triggerSource) {
      // Update trigger source and channel if switching channels
      await query(`
        UPDATE conversations SET last_trigger_source = $1, channel = $2, updated_at = NOW() WHERE id = $3
      `, [triggerSource, channel, existing.rows[0].id]);
      existing.rows[0].last_trigger_source = triggerSource;
      existing.rows[0].channel = channel;
    }
    return { conversation: existing.rows[0], created: false };
  }

  // Demo conversations stay IDLE between reviewer turns. Reuse the seeded
  // demo thread instead of creating a parallel non-demo SMS conversation.
  const existingDemo = await query(`
    SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
    FROM conversations
    WHERE restaurant_id = $1 AND contact_id = $2 AND is_demo = true
    ORDER BY updated_at DESC
    LIMIT 1
  `, [restaurantId, contactId]);

  if (existingDemo.rows.length > 0) {
    if (triggerSource) {
      await query(`
        UPDATE conversations
        SET last_trigger_source = $1, channel = $2, updated_at = NOW()
        WHERE id = $3
      `, [triggerSource, channel, existingDemo.rows[0].id]);
      existingDemo.rows[0].last_trigger_source = triggerSource;
      existingDemo.rows[0].channel = channel;
    }

    return { conversation: existingDemo.rows[0], created: false };
  }

  const conversationId = uuidv4();
  const result = await query(`
    INSERT INTO conversations (id, restaurant_id, contact_id, last_trigger_source, channel)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `, [conversationId, restaurantId, contactId, triggerSource || null, channel]);

  return { conversation: result.rows[0], created: true };
}

/**
 * Transition conversation to a new state.
 */
export async function transitionState(conversationId, newState, options = {}) {
  const { expiresInMinutes, additionalUpdates } = options;

  return withTransaction(async (client) => {
    // Acquire advisory lock
    const lockKey = parseInt(conversationId.replace(/-/g, '').slice(0, 15), 16);
    await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);

    // Get current conversation
    const current = await client.query(`
      SELECT id, state, restaurant_id, contact_id, channel, detected_language
      FROM conversations
      WHERE id = $1
      FOR UPDATE
    `, [conversationId]);

    if (current.rows.length === 0) {
      throw new Error('Conversation not found');
    }

    const previousState = current.rows[0].state;

    // Build update query
    const updates = ['state = $2', 'updated_at = NOW()'];
    const params = [conversationId, newState];
    let paramIndex = 3;

    // Handle expiration
    const timeout = expiresInMinutes;
    if (timeout && timeout > 0) {
      updates.push(`state_expires_at = NOW() + INTERVAL '${timeout} minutes'`);
    } else {
      updates.push('state_expires_at = NULL');
    }

    // Handle additional updates
    if (additionalUpdates) {
      for (const [key, value] of Object.entries(additionalUpdates)) {
        const allowedFields = ['last_trigger_source', 'last_order_status', 'assigned_staff', 'last_completed_order_id'];
        if (allowedFields.includes(key)) {
          updates.push(`${key} = $${paramIndex}`);
          params.push(value);
          paramIndex++;
        }
      }
    }

    const updateResult = await client.query(`
      UPDATE conversations
      SET ${updates.join(', ')}
      WHERE id = $1
      RETURNING *
    `, params);

    // Log state transition event
    await client.query(`
      INSERT INTO events (id, restaurant_id, conversation_id, type, payload)
      VALUES ($1, $2, $3, 'state_transition', $4)
    `, [
      uuidv4(),
      updateResult.rows[0].restaurant_id,
      conversationId,
      JSON.stringify({ from: previousState, to: newState }),
    ]);

    return {
      conversation: updateResult.rows[0],
      previousState,
    };
  });
}

function isMissingConversationStateEnumValueError(error, stateValue) {
  const msg = String(error?.message || '');
  return msg.includes('invalid input value for enum conversation_state')
    && msg.includes(`"${stateValue}"`);
}

async function transitionToReorderConfirmState(conversationId) {
  try {
    await transitionState(conversationId, 'WAITING_REORDER_CONFIRM');
    return 'WAITING_REORDER_CONFIRM';
  } catch (error) {
    if (!isMissingConversationStateEnumValueError(error, 'WAITING_REORDER_CONFIRM')) {
      throw error;
    }

    // Compatibility fallback for environments where WAITING_REORDER_CONFIRM enum
    // has not been migrated yet. WAITING_REORDER_YN is treated as an alias.
    console.warn('[StateMachine] WAITING_REORDER_CONFIRM missing in DB enum; falling back to WAITING_REORDER_YN');
    await transitionState(conversationId, 'WAITING_REORDER_YN');
    return 'WAITING_REORDER_YN';
  }
}

/**
 * Notify staff about an escalation.
 */
async function notifyStaff(restaurantId, message, details) {
  const restaurant = await query(`
    SELECT name, twilio_number, staff_notification_targets
    FROM restaurants WHERE id = $1
  `, [restaurantId]);

  if (restaurant.rows.length === 0) return;

  const { name, twilio_number, staff_notification_targets } = restaurant.rows[0];
  const targets = staff_notification_targets || [];

  const fullMessage = [
    `[${name}] ${message}`,
    details.contactPhone ? `Phone: ${details.contactPhone}` : null,
    details.conversationState ? `State: ${details.conversationState}` : null,
    details.lastMessage ? `Last msg: "${details.lastMessage}"` : null,
    details.suggestedAction ? `Action: ${details.suggestedAction}` : null,
  ].filter(Boolean).join('\n');

  for (const target of targets) {
    if (target.type === 'sms') {
      // Staff notifications use sendSms directly (no AI signature)
      if (SIMULATION_MODE) {
        await sendSmsSimulated({
          to: target.target,
          from: twilio_number,
          body: fullMessage,
          restaurantId,
        });
      } else {
        await sendSms({
          to: target.target,
          from: twilio_number,
          body: fullMessage,
          restaurantId,
        });
      }
    }
  }

  // Log staff notification event
  await query(`
    INSERT INTO events (id, restaurant_id, type, payload)
    VALUES ($1, $2, 'staff_notified', $3)
  `, [
    uuidv4(),
    restaurantId,
    JSON.stringify({ message, details }),
  ]);
}

/**
 * Create a tracked link for the ordering URL.
 */
async function createTrackedLink(restaurantId, conversationId, contactId) {
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenId = uuidv4();
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours

  await query(`
    INSERT INTO link_tokens (id, restaurant_id, conversation_id, contact_id, token, expires_at)
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [tokenId, restaurantId, conversationId, contactId, token, expiresAt]);

  const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
  return `${baseUrl}/l/${token}`;
}

/**
 * Handle a missed call trigger.
 */
export async function handleMissedCall(restaurant, contact, callerPhone) {
  console.log('handleMissedCall called:', {
    restaurantId: restaurant?.id,
    restaurantName: restaurant?.name,
    contactId: contact?.id,
    callerPhone,
  });

  // Check business hours (skip if testing)
  const hoursCheck = isRestaurantOpen(restaurant.timezone, restaurant.open_hours);

  if (!hoursCheck.isOpen && !SKIP_BUSINESS_HOURS) {
    await send({
      to: callerPhone,
      from: restaurant.twilio_number,
      body: getClosureMessage(),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });
    return { action: 'closed', hoursCheck };
  }

  // Get or create conversation
  const { conversation } = await getOrCreateConversation(restaurant.id, contact.id, 'missed_call');

  // Check for returning customer with previous order
  const lastOrder = await getLastCompletedOrder(contact.id, restaurant.id);
  const orderSummary = formatOrderSummary(lastOrder);
  const supportsDelivery = hasDeliveryOption(restaurant);

  if (lastOrder && orderSummary) {
    // Returning customer - offer reorder
    const fulfillmentType = lastOrder.fulfillment_type || 'pickup';
    let message;

    if (supportsDelivery) {
      // Restaurant supports both - ask about fulfillment too (delivery fees apply at checkout)
      message = `Hi, this is ${restaurant.name}! Sorry we missed your call. Would you like to reorder "${orderSummary}" for pickup or delivery? (Delivery fees apply at checkout) Reply: REORDER PICKUP, REORDER DELIVERY, or NEW ORDER`;
    } else {
      // Pickup only
      message = `Hi, this is ${restaurant.name}! Sorry we missed your call. Would you like to reorder "${orderSummary}" for pickup? (Yes/No/New Order)`;
    }

    // Store reorder context in conversation
    await query(`
      UPDATE conversations
      SET pending_reorder_id = $1,
          pending_fulfillment_type = $2
      WHERE id = $3
    `, [lastOrder.id, fulfillmentType, conversation.id]);

    // Transition before sending to avoid race conditions on fast replies ("Yes"/"No")
    // when webhook jobs process concurrently.
    await transitionToReorderConfirmState(conversation.id);

    await send({
      to: callerPhone,
      from: restaurant.twilio_number,
      body: message,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    return { action: 'reorder_offer_sent', conversationId: conversation.id, lastOrderId: lastOrder.id };
  }

  // New customer or no previous order
  let message;
  if (supportsDelivery) {
    // Restaurant supports both pickup and delivery - note that delivery fees are shown at checkout
    message = `Hi, this is ${restaurant.name}! Sorry we missed your call. Would you like to order for pickup or delivery? (Delivery fees apply at checkout) Reply: PICKUP or DELIVERY`;
    await send({
      to: callerPhone,
      from: restaurant.twilio_number,
      body: message,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
  } else {
    // Pickup only
    message = `Hi, this is ${restaurant.name}! Sorry we missed your call. Would you like to order for pickup over text? (Yes/No)`;
    await send({
      to: callerPhone,
      from: restaurant.twilio_number,
      body: message,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    await transitionState(conversation.id, 'WAITING_MISSEDCALL_YN');
  }

  return { action: 'missed_call_flow_started', conversationId: conversation.id };
}

/**
 * Handle an inbound SMS.
 */
export async function handleInboundSms(restaurant, contact, message, idempotencyKey) {
  // Check for duplicate
  if (idempotencyKey) {
    const existing = await query(`
      SELECT id FROM events WHERE idempotency_key = $1
    `, [idempotencyKey]);

    if (existing.rows.length > 0) {
      return { action: 'duplicate', eventId: existing.rows[0].id };
    }
  }

  // HELP is a stateless short-circuit and should never mutate conversation state.
  if (isHelpKeyword(message)) {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: buildHelpReply(restaurant),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });
    return { action: 'help_info_sent' };
  }

  // Check for opt-out keywords first (must work regardless of business hours).
  // Keep BYE as a backward-compatible alias.
  if (isOptOutKeyword(message)) {
    await query(`UPDATE contacts SET opted_out = true WHERE id = $1`, [contact.id]);
    return { action: 'opted_out' };
  }

  // Feedback rating replies (1-5) should work on any channel and regardless of business hours.
  // If the customer is responding to a pending feedback request, consume it here so we don't
  // route a bare "5" into the ordering state machine.
  const feedbackHandled = await tryHandleInboundFeedbackRating({
    restaurant,
    contact,
    message,
    conversationId: null,
    channel: 'sms',
    idempotencyKey,
  });
  if (feedbackHandled.handled) {
    return feedbackHandled;
  }

  if (isHelpKeyword(message)) {
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: buildHelpReply(restaurant),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
      conversationId: conversationId || null,
    });
    return { action: 'help_info_sent' };
  }

  if (isOptOutKeyword(message)) {
    await query(`UPDATE contacts SET opted_out = true WHERE id = $1`, [contact.id]);
    return { action: 'opted_out' };
  }

  // Check business hours (skip if testing)
  const hoursCheck = isRestaurantOpen(restaurant.timezone, restaurant.open_hours);

  if (!hoursCheck.isOpen && !SKIP_BUSINESS_HOURS) {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: getClosureMessage(),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });

    // Log the inbound SMS
    await query(`
      INSERT INTO events (id, restaurant_id, contact_id, type, payload, idempotency_key)
      VALUES ($1, $2, $3, 'inbound_sms', $4, $5)
    `, [uuidv4(), restaurant.id, contact.id, JSON.stringify({ message, action: 'closed' }), idempotencyKey]);

    return { action: 'closed', hoursCheck };
  }

  // Get existing conversation
  const existingConv = await query(`
    SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
    FROM conversations
    WHERE restaurant_id = $1 AND contact_id = $2 AND state != 'IDLE'
    ORDER BY updated_at DESC
    LIMIT 1
  `, [restaurant.id, contact.id]);

  const conversation = existingConv.rows[0];

  // Log inbound SMS (conversation_id may be null if no active conversation yet)
  const inboundEventId = uuidv4();
  await query(`
    INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload, idempotency_key)
    VALUES ($1, $2, $3, $4, 'inbound_sms', $5, $6)
  `, [
    inboundEventId,
    restaurant.id,
    conversation?.id || null,
    contact.id,
    JSON.stringify({ message }),
    idempotencyKey,
  ]);

  if (conversation) {
    // Detect and store customer's language (runs asynchronously to avoid blocking the response)
    detectAndStoreLanguage(conversation.id, restaurant.id, message)
      .catch(err => console.error('Language detection failed:', err));
  }

  // Route based on current state
  if (conversation) {
    return handleStateResponse(restaurant, contact, conversation, message);
  }

  // No active conversation - classify the message
  const expiredPaymentRecovery = await maybeHandleExpiredPaymentRecovery({
    restaurant,
    contact,
    message,
    triggerSource: 'inbound_sms',
    channel: 'sms',
  });
  if (expiredPaymentRecovery) {
    if (expiredPaymentRecovery.conversationId) {
      await query(`UPDATE events SET conversation_id = $1 WHERE id = $2`, [expiredPaymentRecovery.conversationId, inboundEventId]);
    }
    return expiredPaymentRecovery;
  }

  const classification = await ai.classifyMessageIntent(message, restaurant.id, null);

  if (classification.intent === 'ORDER' || classification.intent === 'GREETING') {
    // Check if this is a returning customer with a previous completed order
    const lastOrder = await getLastCompletedOrder(contact.id, restaurant.id);
    const orderSummary = formatOrderSummary(lastOrder);

    if (lastOrder && orderSummary) {
      // Returning customer - offer reorder flow (same as missed call)
      const { conversation: newConversation } = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_sms');
      const supportsDelivery = hasDeliveryOption(restaurant);
      const fulfillmentType = lastOrder.fulfillment_type || 'pickup';

      // Detect customer's language from their message before responding
      await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

      // Store reorder context in conversation
      await query(`
        UPDATE conversations
        SET pending_reorder_id = $1,
            pending_fulfillment_type = $2
        WHERE id = $3
      `, [lastOrder.id, fulfillmentType, newConversation.id]);

      let reorderMessage;
      if (supportsDelivery) {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup or delivery? (Delivery fees apply at checkout) Reply: REORDER PICKUP, REORDER DELIVERY, or NEW ORDER`;
      } else {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup? (Yes/No/New Order)`;
      }

      // Transition before sending to avoid race conditions on fast replies.
      await transitionToReorderConfirmState(newConversation.id);

      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: reorderMessage,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: newConversation.id,
        contactId: contact.id,
      });

      // Update the inbound SMS event with the new conversation ID
      await query(`UPDATE events SET conversation_id = $1 WHERE id = $2`, [newConversation.id, inboundEventId]);

      return { action: 'reorder_offer_sent', conversationId: newConversation.id, lastOrderId: lastOrder.id };
    }

    // New customer or no previous order - route by detected intent.
    const result = classification.intent === 'ORDER'
      ? await startOrderFlow(restaurant, contact, 'inbound_sms', null, message)
      : await startGreetingFlow(restaurant, contact, message);
    // Update the inbound SMS event with the new conversation ID
    if (result.conversationId) {
      await query(`UPDATE events SET conversation_id = $1 WHERE id = $2`, [result.conversationId, inboundEventId]);
    }
    return result;
  }

  // FIX 2.4: Check for gratitude/goodbye phrases before treating as unknown
  const lowerMessage = message.toLowerCase().trim();
  const gratitudePhrases = ['thank', 'thanks', 'thx', 'ty', 'appreciate'];
  const goodbyePhrases = ['goodbye', 'bye', 'later', 'see you', 'take care', 'have a good'];
  const isGratitude = gratitudePhrases.some(phrase => lowerMessage.includes(phrase));
  const isGoodbye = goodbyePhrases.some(phrase => lowerMessage.includes(phrase));

  if (isGratitude || isGoodbye) {
    // Send a friendly response without creating a conversation
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "You're welcome! Text us anytime you'd like to order. Have a great day!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });

    return { action: 'gratitude_goodbye_acknowledged' };
  }

  // NONE intent - send helpful fallback response (FIX 1.1)
  // Instead of leaving customer with no response, acknowledge and offer guidance
  const { conversation: newConversation } = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_sms');

  // Detect customer's language from their message before responding
  await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

  await send({
    to: contact.phone_e164,
    from: restaurant.twilio_number,
    body: `Hi! I'm not sure I understood that. You can:\n- Text your order\n- Say "menu" to see options\n- Say "reorder" to repeat a past order`,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: newConversation.id,
    contactId: contact.id,
  });

  // Update the inbound SMS event with the new conversation ID
  await query(`UPDATE events SET conversation_id = $1 WHERE id = $2`, [newConversation.id, inboundEventId]);

  return { action: 'none_intent_help_sent', classification, conversationId: newConversation.id };
}

/**
 * Handle an inbound Facebook Messenger message.
 * Mirrors handleInboundSms but uses Facebook for responses.
 *
 * @param {object} restaurant - Restaurant object with facebook_page_id and facebook_page_access_token
 * @param {object} contact - Contact object with id and facebook_user_id
 * @param {string} message - Message text
 * @param {string} idempotencyKey - Idempotency key to prevent duplicates
 * @param {string} conversationId - Existing conversation ID (if already created by webhook)
 */
export async function handleInboundFacebook(restaurant, contact, message, idempotencyKey, conversationId = null) {
  const recipientPsid = contact.facebook_user_id;
  const pageAccessToken = restaurant.facebook_page_access_token;

  if (!pageAccessToken) {
    console.error(`[Facebook] No page access token for restaurant ${restaurant.id}`);
    return { action: 'error', error: 'No Facebook page access token configured' };
  }

  if (!recipientPsid) {
    console.error(`[Facebook] No Facebook user ID for contact ${contact.id}`);
    return { action: 'error', error: 'No Facebook user ID for contact' };
  }

  // Handle 1-5 rating replies regardless of business hours.
  const feedbackHandled = await tryHandleInboundFeedbackRating({
    restaurant,
    contact,
    message,
    conversationId,
    channel: 'facebook',
    idempotencyKey,
  });
  if (feedbackHandled.handled) {
    return feedbackHandled;
  }

  if (isHelpKeyword(message)) {
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: buildHelpReply(restaurant),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
      conversationId: conversationId || null,
    });
    return { action: 'help_info_sent' };
  }

  if (isOptOutKeyword(message)) {
    await query(`UPDATE contacts SET opted_out = true WHERE id = $1`, [contact.id]);
    return { action: 'opted_out' };
  }

  // Check business hours (skip if testing)
  const hoursCheck = isRestaurantOpen(restaurant.timezone, restaurant.open_hours);

  if (!hoursCheck.isOpen && !SKIP_BUSINESS_HOURS) {
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: getChatClosureMessage(),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
      conversationId,
    });

    return { action: 'closed', hoursCheck };
  }

  // Get existing conversation (prioritize the one passed in, then look for active ones)
  let conversation = null;
  if (conversationId) {
    const existingConv = await query(`
      SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1
    `, [conversationId]);
    conversation = existingConv.rows[0];
  }

  if (!conversation || conversation.state === 'IDLE') {
    // Look for any active (non-IDLE) conversation for this contact on Facebook
    const activeConv = await query(`
      SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
      FROM conversations
      WHERE restaurant_id = $1 AND contact_id = $2 AND channel = 'facebook' AND state != 'IDLE'
      ORDER BY updated_at DESC
      LIMIT 1
    `, [restaurant.id, contact.id]);

    if (activeConv.rows.length > 0) {
      conversation = activeConv.rows[0];
    }
  }

  if (conversation && conversation.state !== 'IDLE') {
    // Detect and store customer's language
    detectAndStoreLanguage(conversation.id, restaurant.id, message)
      .catch(err => console.error('Language detection failed:', err));
  }

  // Route based on current state
  if (conversation && conversation.state !== 'IDLE') {
    return handleFacebookStateResponse(restaurant, contact, conversation, message, pageAccessToken, recipientPsid);
  }

  // If we have an IDLE conversation passed from the webhook, reuse it instead of creating a new one.
  const existingIdleConvId = (conversation && conversation.state === 'IDLE') ? conversation.id : null;

  // No active conversation - classify the message (use conversationId when available for audit logs).
  const expiredPaymentRecovery = await maybeHandleExpiredPaymentRecovery({
    restaurant,
    contact,
    message,
    triggerSource: 'inbound_facebook',
    channel: 'facebook',
    existingIdleConversationId: existingIdleConvId,
  });
  if (expiredPaymentRecovery) {
    return expiredPaymentRecovery;
  }

  const classification = await ai.classifyMessageIntent(message, restaurant.id, existingIdleConvId);

  if (classification.intent === 'ORDER' || classification.intent === 'GREETING') {
    // Check if this is a returning customer with a previous completed order
    const lastOrder = await getLastCompletedOrder(contact.id, restaurant.id);
    const orderSummary = formatOrderSummary(lastOrder);

    if (lastOrder && orderSummary) {
      // Returning customer - offer reorder flow
      // Reuse existing IDLE conversation if available, otherwise create new
      let newConversation;
      if (existingIdleConvId) {
        await query(`UPDATE conversations SET last_trigger_source = 'inbound_facebook', channel = 'facebook', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
        const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
        newConversation = convResult.rows[0];
      } else {
        const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_facebook', 'facebook');
        newConversation = result.conversation;
      }

      const supportsDelivery = hasDeliveryOption(restaurant);
      const fulfillmentType = lastOrder.fulfillment_type || 'pickup';

      // Detect customer's language from their message before responding
      await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

      // Store reorder context in conversation
      await query(`
        UPDATE conversations
        SET pending_reorder_id = $1,
            pending_fulfillment_type = $2
        WHERE id = $3
      `, [lastOrder.id, fulfillmentType, newConversation.id]);

      let reorderMessage;
      if (supportsDelivery) {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup or delivery? (Delivery fees apply at checkout) Reply: REORDER PICKUP, REORDER DELIVERY, or NEW ORDER`;
      } else {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup? (Yes/No/New Order)`;
      }

      // Transition before sending to avoid race conditions on fast replies.
      await transitionToReorderConfirmState(newConversation.id);

      await sendFacebook({
        recipientPsid,
        pageAccessToken,
        body: reorderMessage,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: newConversation.id,
        contactId: contact.id,
      });

      return { action: 'reorder_offer_sent', conversationId: newConversation.id, lastOrderId: lastOrder.id };
    }

    // New customer or no previous order - route by detected intent.
    const result = classification.intent === 'ORDER'
      ? await startFacebookOrderFlow(restaurant, contact, pageAccessToken, recipientPsid, message, existingIdleConvId)
      : await startFacebookGreetingFlow(restaurant, contact, pageAccessToken, recipientPsid, message, existingIdleConvId);
    return result;
  }

  // Check for gratitude/goodbye phrases
  const lowerMessage = message.toLowerCase().trim();
  const gratitudePhrases = ['thank', 'thanks', 'thx', 'ty', 'appreciate'];
  const goodbyePhrases = ['goodbye', 'bye', 'later', 'see you', 'take care', 'have a good'];
  const isGratitude = gratitudePhrases.some(phrase => lowerMessage.includes(phrase));
  const isGoodbye = goodbyePhrases.some(phrase => lowerMessage.includes(phrase));

  if (isGratitude || isGoodbye) {
    // Send a friendly response without creating a conversation
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: "You're welcome! Message us anytime you'd like to order. Have a great day!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });

    return { action: 'gratitude_goodbye_acknowledged' };
  }

  // NONE intent - send helpful fallback response
  let newConversation;
  if (existingIdleConvId) {
    await query(`UPDATE conversations SET last_trigger_source = 'inbound_facebook', channel = 'facebook', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
    const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
    newConversation = convResult.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_facebook', 'facebook');
    newConversation = result.conversation;
  }

  // Detect customer's language from their message before responding
  await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

  await sendFacebook({
    recipientPsid,
    pageAccessToken,
    body: `Hi! I'm not sure I understood that. You can:\n- Send your order\n- Say "menu" to see options\n- Say "reorder" to repeat a past order`,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: newConversation.id,
    contactId: contact.id,
  });

  return { action: 'none_intent_help_sent', classification, conversationId: newConversation.id };
}

/**
 * Handle inbound Instagram DM through the state machine.
 * Uses the same Graph API and send function as Facebook, but with Instagram-specific
 * channel context (instagram_user_id, channel='instagram').
 *
 * @param {object} restaurant - Restaurant record
 * @param {object} contact - Contact record (must have instagram_user_id)
 * @param {string} message - Message text
 * @param {string} idempotencyKey - Idempotency key to prevent duplicates
 * @param {string} conversationId - Existing conversation ID (if already created by webhook)
 */
export async function handleInboundInstagram(restaurant, contact, message, idempotencyKey, conversationId = null) {
  const recipientId = contact.instagram_user_id;
  const pageAccessToken = restaurant.facebook_page_access_token || restaurant.instagram_access_token;

  if (!pageAccessToken) {
    console.error(`[Instagram] No access token for restaurant ${restaurant.id}`);
    return { action: 'error', error: 'No access token configured for Instagram' };
  }

  if (!recipientId) {
    console.error(`[Instagram] No Instagram user ID for contact ${contact.id}`);
    return { action: 'error', error: 'No Instagram user ID for contact' };
  }

  // Handle 1-5 rating replies regardless of business hours.
  const feedbackHandled = await tryHandleInboundFeedbackRating({
    restaurant,
    contact,
    message,
    conversationId,
    channel: 'instagram',
    idempotencyKey,
  });
  if (feedbackHandled.handled) {
    return feedbackHandled;
  }

  // Check business hours (skip if testing)
  const hoursCheck = isRestaurantOpen(restaurant.timezone, restaurant.open_hours);

  if (!hoursCheck.isOpen && !SKIP_BUSINESS_HOURS) {
    await sendFacebook({
      recipientPsid: recipientId,
      pageAccessToken,
      body: getChatClosureMessage(),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
      conversationId,
    });

    return { action: 'closed', hoursCheck };
  }

  // Get existing conversation (prioritize the one passed in, then look for active ones)
  let conversation = null;
  if (conversationId) {
    const existingConv = await query(`
      SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1
    `, [conversationId]);
    conversation = existingConv.rows[0];
  }

  if (!conversation || conversation.state === 'IDLE') {
    // Look for any active (non-IDLE) conversation for this contact on Instagram
    const activeConv = await query(`
      SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
      FROM conversations
      WHERE restaurant_id = $1 AND contact_id = $2 AND channel = 'instagram' AND state != 'IDLE'
      ORDER BY updated_at DESC
      LIMIT 1
    `, [restaurant.id, contact.id]);

    if (activeConv.rows.length > 0) {
      conversation = activeConv.rows[0];
    }
  }

  if (conversation && conversation.state !== 'IDLE') {
    detectAndStoreLanguage(conversation.id, restaurant.id, message)
      .catch(err => console.error('Language detection failed:', err));
  }

  // Route based on current state
  if (conversation && conversation.state !== 'IDLE') {
    // Use the same state response handler - it creates channelCtx from conversation.channel
    return handleFacebookStateResponse(restaurant, contact, conversation, message, pageAccessToken, recipientId);
  }

  // If we have an IDLE conversation passed from the webhook, reuse it instead of creating a new one.
  const existingIdleConvId = (conversation && conversation.state === 'IDLE') ? conversation.id : null;

  // No active conversation - classify the message (use conversationId when available for audit logs).
  const expiredPaymentRecovery = await maybeHandleExpiredPaymentRecovery({
    restaurant,
    contact,
    message,
    triggerSource: 'inbound_instagram',
    channel: 'instagram',
    existingIdleConversationId: existingIdleConvId,
  });
  if (expiredPaymentRecovery) {
    return expiredPaymentRecovery;
  }

  const classification = await ai.classifyMessageIntent(message, restaurant.id, existingIdleConvId);

  if (classification.intent === 'ORDER' || classification.intent === 'GREETING') {
    // Check if this is a returning customer with a previous completed order
    const lastOrder = await getLastCompletedOrder(contact.id, restaurant.id);
    const orderSummary = formatOrderSummary(lastOrder);

    if (lastOrder && orderSummary) {
      // Returning customer - offer reorder flow
      let newConversation;
      if (existingIdleConvId) {
        await query(`UPDATE conversations SET last_trigger_source = 'inbound_instagram', channel = 'instagram', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
        const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
        newConversation = convResult.rows[0];
      } else {
        const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_instagram', 'instagram');
        newConversation = result.conversation;
      }

      const supportsDelivery = hasDeliveryOption(restaurant);
      const fulfillmentType = lastOrder.fulfillment_type || 'pickup';

      await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

      await query(`
        UPDATE conversations
        SET pending_reorder_id = $1,
            pending_fulfillment_type = $2
        WHERE id = $3
      `, [lastOrder.id, fulfillmentType, newConversation.id]);

      let reorderMessage;
      if (supportsDelivery) {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup or delivery? (Delivery fees apply at checkout) Reply: REORDER PICKUP, REORDER DELIVERY, or NEW ORDER`;
      } else {
        reorderMessage = `Hi! Welcome back to ${restaurant.name}. Would you like to reorder "${orderSummary}" for pickup? (Yes/No/New Order)`;
      }

      // Transition before sending to avoid race conditions on fast replies.
      await transitionToReorderConfirmState(newConversation.id);

      await sendFacebook({
        recipientPsid: recipientId,
        pageAccessToken,
        body: reorderMessage,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: newConversation.id,
        contactId: contact.id,
      });

      return { action: 'reorder_offer_sent', conversationId: newConversation.id, lastOrderId: lastOrder.id };
    }

    // New customer or no previous order - route by detected intent.
    return classification.intent === 'ORDER'
      ? startInstagramOrderFlow(restaurant, contact, pageAccessToken, recipientId, message, existingIdleConvId)
      : startInstagramGreetingFlow(restaurant, contact, pageAccessToken, recipientId, message, existingIdleConvId);
  }

  // Check for gratitude/goodbye phrases
  const lowerMessage = message.toLowerCase().trim();
  const gratitudePhrases = ['thank', 'thanks', 'thx', 'ty', 'appreciate'];
  const goodbyePhrases = ['goodbye', 'bye', 'later', 'see you', 'take care', 'have a good'];
  const isGratitude = gratitudePhrases.some(phrase => lowerMessage.includes(phrase));
  const isGoodbye = goodbyePhrases.some(phrase => lowerMessage.includes(phrase));

  if (isGratitude || isGoodbye) {
    await sendFacebook({
      recipientPsid: recipientId,
      pageAccessToken,
      body: "You're welcome! Message us anytime you'd like to order. Have a great day!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      contactId: contact.id,
    });

    return { action: 'gratitude_goodbye_acknowledged' };
  }

  // NONE intent - send helpful fallback response
  let newConversation;
  if (existingIdleConvId) {
    await query(`UPDATE conversations SET last_trigger_source = 'inbound_instagram', channel = 'instagram', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
    const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
    newConversation = convResult.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_instagram', 'instagram');
    newConversation = result.conversation;
  }

  await detectAndStoreLanguage(newConversation.id, restaurant.id, message);

  await sendFacebook({
    recipientPsid: recipientId,
    pageAccessToken,
    body: `Hi! I'm not sure I understood that. You can:\n- Send your order\n- Say "menu" to see options\n- Say "reorder" to repeat a past order`,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: newConversation.id,
    contactId: contact.id,
  });

  return { action: 'none_intent_help_sent', classification, conversationId: newConversation.id };
}

/**
 * Build the first greeting prompt shown on GREETING intent across all channels.
 */
function buildGreetingPrompt(restaurant) {
  if (hasDeliveryOption(restaurant)) {
    return `Hi! Welcome to ${restaurant.name}! Would you like to place an order for pickup or delivery today?`;
  }
  return `Hi! Welcome to ${restaurant.name}! Would you like to place an order for pickup today?`;
}

/**
 * Start Instagram greeting flow - mirrors startFacebookGreetingFlow but with Instagram channel.
 */
async function startInstagramGreetingFlow(restaurant, contact, pageAccessToken, recipientId, message, existingIdleConvId = null) {
  let conversation;
  if (existingIdleConvId) {
    await query(`UPDATE conversations SET last_trigger_source = 'inbound_instagram', channel = 'instagram', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
    const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
    conversation = convResult.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_instagram', 'instagram');
    conversation = result.conversation;
  }

  await detectAndStoreLanguage(conversation.id, restaurant.id, message);

  await sendFacebook({
    recipientPsid: recipientId,
    pageAccessToken,
    body: buildGreetingPrompt(restaurant),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'WAITING_GREETING_YN');

  return { action: 'greeting_flow_started', conversationId: conversation.id };
}

/**
 * Start Instagram order flow - mirrors startFacebookOrderFlow but with Instagram channel.
 */
async function startInstagramOrderFlow(restaurant, contact, pageAccessToken, recipientId, message, existingConversationId = null) {
  let conversation;

  if (existingConversationId) {
    await query(`UPDATE conversations SET last_trigger_source = 'inbound_instagram', channel = 'instagram', updated_at = NOW() WHERE id = $1`, [existingConversationId]);
    const conv = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingConversationId]);
    conversation = conv.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_instagram', 'instagram');
    conversation = result.conversation;
  }

  await detectAndStoreLanguage(conversation.id, restaurant.id, message);

  const fbContext = { pageAccessToken, recipientPsid: recipientId };

  const singleOption = getSingleFulfillmentOption(restaurant);
  const orderType = singleOption || 'pickup';
  await query(`UPDATE contacts SET last_order_type = $1 WHERE id = $2`, [orderType, contact.id]);

  if (isAIOrderingEnabled(restaurant)) {
    if (!singleOption && hasDeliveryOption(restaurant)) {
      await sendFacebook({
        recipientPsid: recipientId,
        pageAccessToken,
        body: "Would you like pickup or delivery? (Delivery fees apply at checkout)",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
      return { action: 'order_flow_ask_fulfillment', conversationId: conversation.id };
    }
    return startFacebookAIOrderFlow(restaurant, contact, conversation, orderType, null, fbContext);
  }

  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Handle Facebook state responses - routes to appropriate handler based on conversation state.
 * This is the Facebook equivalent of handleStateResponse, mirroring the full SMS flow.
 */
async function handleFacebookStateResponse(restaurant, contact, conversation, message, pageAccessToken, recipientPsid) {
  const state = conversation.state;

  // Check for opt-out keywords (Facebook users can block/stop differently, but we handle text-based opt-out)
  if (isHelpKeyword(message)) {
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: buildHelpReply(restaurant),
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    return { action: 'help_info_sent' };
  }

  if (isOptOutKeyword(message)) {
    await query(`UPDATE contacts SET opted_out = true WHERE id = $1`, [contact.id]);
    return { action: 'opted_out' };
  }

  console.log(`[Facebook] Received message in state ${state}: "${message.substring(0, 50)}..."`);

  // Create Facebook channel context for handlers (legacy format)
  const fbContext = { pageAccessToken, recipientPsid };

  // Create unified channel context
  const channelCtx = createChannelContext(conversation, restaurant, contact);

  // Guard: For order-related states, check if the order has already failed
  if (ORDER_RELATED_STATES.includes(state)) {
    const orderFailed = await hasActiveOrderFailed(conversation.id);
    if (orderFailed) {
      console.log(`[Facebook] Order failed for conversation ${conversation.id}, transitioning to IDLE`);
      await transitionState(conversation.id, 'IDLE');
      return { action: 'order_already_failed', previousState: state };
    }
  }

  const stateHandlers = createFacebookStateHandlers({
    handleFacebookGreetingResponse,
    handleFulfillmentChoiceResponseUnified,
    handleDeliveryAddressResponseUnified,
    handleReorderConfirmResponseUnified,
    handleOrderDetailsResponseUnified,
    handleCartConfirmResponseUnified,
    handleModificationResponseUnified,
    handleWaitingPaymentMessageUnified,
    handleAgentProcessingMessageUnified,
    pageAccessToken,
    recipientPsid,
  });

  const stateHandler = stateHandlers[state];
  if (stateHandler) {
    return stateHandler({ restaurant, contact, conversation, message, channelCtx, fbContext });
  }

  // Unknown state or IDLE - check if it's an order intent
  const classification = await ai.classifyMessageIntent(message, restaurant.id, conversation.id);
  if (classification.intent === 'ORDER') {
    return startFacebookOrderFlow(restaurant, contact, pageAccessToken, recipientPsid, message);
  }

  // For unhandled states, send helpful message
  await sendFacebook({
    recipientPsid,
    pageAccessToken,
    body: "I'm here to help! Send me your order anytime.",
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });
  return { action: 'no_action', state };
}

/**
 * Start Facebook greeting flow - equivalent of startGreetingFlow for SMS.
 */
async function startFacebookGreetingFlow(restaurant, contact, pageAccessToken, recipientPsid, message, existingIdleConvId = null) {
  // Reuse existing IDLE conversation if available, otherwise create new
  let conversation;
  if (existingIdleConvId) {
    await query(`UPDATE conversations SET last_trigger_source = 'inbound_facebook', channel = 'facebook', updated_at = NOW() WHERE id = $1`, [existingIdleConvId]);
    const convResult = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingIdleConvId]);
    conversation = convResult.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_facebook', 'facebook');
    conversation = result.conversation;
  }

  // Detect customer's language
  await detectAndStoreLanguage(conversation.id, restaurant.id, message);

  await sendFacebook({
    recipientPsid,
    pageAccessToken,
    body: buildGreetingPrompt(restaurant),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'WAITING_GREETING_YN');

  return { action: 'greeting_flow_started', conversationId: conversation.id };
}

/**
 * Handle Facebook/Instagram greeting response by delegating to the unified greeting handler.
 */
async function handleFacebookGreetingResponse(restaurant, contact, conversation, message, pageAccessToken, recipientPsid) {
  void pageAccessToken;
  void recipientPsid;
  const channelCtx = createChannelContext(conversation, restaurant, contact);
  return handleGreetingResponseUnified(restaurant, contact, conversation, message, channelCtx);
}

/**
 * Start pickup flow from a greeting response using channel-aware send paths.
 */
async function startPickupOrderFromGreeting(restaurant, contact, conversation, channelCtx) {
  const resolvedChannelCtx = channelCtx || createChannelContext(conversation, restaurant, contact);
  await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);

  if (resolvedChannelCtx.channel === 'sms') {
    if (isAIOrderingEnabled(restaurant)) {
      return startAIOrderFlow(restaurant, contact, conversation, 'pickup', null);
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  }

  const fbContext = {
    pageAccessToken: resolvedChannelCtx.pageAccessToken,
    recipientPsid: resolvedChannelCtx.recipientId,
  };

  if (isAIOrderingEnabled(restaurant)) {
    return startFacebookAIOrderFlow(restaurant, contact, conversation, 'pickup', null, fbContext);
  }
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Unified greeting response handler used by SMS, Facebook, and Instagram.
 * Keeps GREETING follow-up behavior identical across channels.
 */
async function handleGreetingResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const resolvedChannelCtx = channelCtx || createChannelContext(conversation, restaurant, contact);
  const lowerMessage = message.toLowerCase().trim();

  // Check for explicit PICKUP choice
  if (lowerMessage.includes('pickup') || lowerMessage === 'pick up' || lowerMessage === 'pick-up') {
    return startPickupOrderFromGreeting(restaurant, contact, conversation, resolvedChannelCtx);
  }

  // Check for explicit DELIVERY choice
  if (lowerMessage.includes('delivery') || lowerMessage === 'deliver') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'delivery' WHERE id = $1`, [contact.id]);

    // Check for saved delivery address
    const savedAddress = await getSavedDeliveryAddress(contact.id);

    if (savedAddress) {
      // Offer to use saved address
      await sendToChannel(resolvedChannelCtx, `Great! Should I deliver to ${savedAddress.address}? (Yes/No)`, {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      // Store pending address confirmation
      await query(`
        UPDATE conversations
        SET pending_fulfillment_type = 'delivery',
            pending_delivery_address = $1
        WHERE id = $2
      `, [savedAddress.address, conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    } else {
      // Ask for delivery address
      await sendToChannel(resolvedChannelCtx, "Great! What's your delivery address?", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await query(`
        UPDATE conversations SET pending_fulfillment_type = 'delivery' WHERE id = $1
      `, [conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    }

    return { action: 'delivery_selected', conversationId: conversation.id };
  }

  // Check for negative responses
  const negativeResponses = ['no', 'nope', 'nah', 'n', 'not now', 'later', 'maybe'];
  if (negativeResponses.some(r => lowerMessage === r || lowerMessage.startsWith(r))) {
    // User doesn't want to order now
    await sendToChannel(resolvedChannelCtx, "No problem! Message us anytime when you're ready to order. Have a great day!", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await transitionState(conversation.id, 'IDLE');
    return { action: 'greeting_declined', conversationId: conversation.id };
  }

  // Check for generic positive responses (yes, yeah, sure, etc.)
  const positiveResponses = ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'y', 'yea', 'please'];
  if (positiveResponses.some(r => lowerMessage.includes(r))) {
    // User wants to order but didn't specify fulfillment type
    // If restaurant supports both options, ask for clarification
    if (hasDeliveryOption(restaurant)) {
      await sendToChannel(resolvedChannelCtx, "Would you like pickup or delivery? (Delivery fees apply at checkout)", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
      return { action: 'asking_fulfillment_choice', conversationId: conversation.id };
    }
    return startPickupOrderFromGreeting(restaurant, contact, conversation, resolvedChannelCtx);
  }

  // Unclear response - if restaurant supports delivery, ask for clarification
  // Otherwise, assume order intent and proceed with pickup
  if (hasDeliveryOption(restaurant)) {
    await sendToChannel(resolvedChannelCtx, "Would you like pickup or delivery? (Delivery fees apply at checkout)", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
    return { action: 'asking_fulfillment_choice', conversationId: conversation.id };
  }

  return startPickupOrderFromGreeting(restaurant, contact, conversation, resolvedChannelCtx);
}

/**
 * Start Facebook order flow - equivalent of startOrderFlow for SMS.
 * This mirrors the SMS startOrderFlow logic.
 */
async function startFacebookOrderFlow(restaurant, contact, pageAccessToken, recipientPsid, message, existingConversationId = null) {
  let conversation;

  if (existingConversationId) {
    const conv = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [existingConversationId]);
    conversation = conv.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_facebook', 'facebook');
    conversation = result.conversation;
  }

  // Detect customer's language
  await detectAndStoreLanguage(conversation.id, restaurant.id, message);

  const fbContext = { pageAccessToken, recipientPsid };

  // Check if restaurant only supports one fulfillment option
  const singleOption = getSingleFulfillmentOption(restaurant);

  // Update contact's last order type
  const orderType = singleOption || 'pickup';
  await query(`UPDATE contacts SET last_order_type = $1 WHERE id = $2`, [orderType, contact.id]);

  // Check if AI ordering is enabled for this restaurant
  if (isAIOrderingEnabled(restaurant)) {
    // If both options supported, need to ask first
    if (!singleOption && hasDeliveryOption(restaurant)) {
      await sendFacebook({
        recipientPsid,
        pageAccessToken,
        body: "Would you like pickup or delivery? (Delivery fees apply at checkout)",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
      return { action: 'order_flow_ask_fulfillment', conversationId: conversation.id };
    }
    // Single option or pickup-only - proceed directly
    return startFacebookAIOrderFlow(restaurant, contact, conversation, orderType, null, fbContext);
  }

  // Provider not ready: send setup message
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Handle Facebook order details response - when customer sends their order.
 * This mirrors handleOrderDetailsResponse for SMS.
 */
/**
 * Process a Facebook reorder - rebuild cart from previous order.
 * This mirrors processReorder for SMS.
 */
async function processFacebookReorder(restaurant, contact, conversation, fulfillmentType, deliveryAddress, fbContext) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const { matchOrderToMenu } = await import('./order-matcher.js');
  const { pageAccessToken, recipientPsid } = fbContext;

  // Get the previous order
  const previousOrder = await query(`
    SELECT normalized_items, order_text, cart_summary
    FROM orders WHERE id = $1
  `, [conversation.pending_reorder_id]);

  if (previousOrder.rows.length === 0) {
    await sendFacebook({
      recipientPsid,
      pageAccessToken,
      body: "Sorry, I couldn't find your previous order. What would you like to order today?",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await query(`
      UPDATE conversations SET pending_reorder_id = NULL WHERE id = $1
    `, [conversation.id]);

    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
    return { action: 'previous_order_not_found' };
  }

  const order = previousOrder.rows[0];

  // Clear the reorder context and persist the fulfillment choice for downstream steps.
  await query(`
    UPDATE conversations
    SET pending_reorder_id = NULL,
        pending_fulfillment_type = $1,
        pending_delivery_address = $2
    WHERE id = $3
  `, [fulfillmentType, deliveryAddress, conversation.id]);

  // Guard: reordered cart rebuild is only supported for API POS.
  if (!isAIOrderingEnabled(restaurant)) {
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  }

  let normalizedItems = order.normalized_items;
  if (typeof normalizedItems === 'string') {
    try { normalizedItems = JSON.parse(normalizedItems); } catch { normalizedItems = null; }
  }

  if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
    normalizedItems = order.cart_summary?.items || [];
  }

  // For API POS we must have deterministic provider IDs; if missing, rematch from menu.
  if (isInstantPos(restaurant)) {
    const needsSquareIds =
      restaurant?.ordering_site_type === 'square' &&
      Array.isArray(normalizedItems) &&
      normalizedItems.some((it) => !it?.square_variation_id && !it?.squareVariationId);
    const needsCloverIds =
      restaurant?.ordering_site_type === 'clover' &&
      Array.isArray(normalizedItems) &&
      normalizedItems.some((it) => !it?.clover_item_id && !it?.cloverItemId);

    if (needsSquareIds || needsCloverIds) {
      const matchResult = await matchOrderToMenu({
        orderingUrl: restaurant.ordering_url,
        orderText: order.order_text || 'Reorder',
        restaurantName: restaurant.name,
        restaurantId: restaurant.id,
      });
      normalizedItems = matchResult?.normalized_items || matchResult || [];
    }
  }

  const { orderId } = await orderOrchestrator.startOrder(
    restaurant,
    contact,
    conversation,
    order.order_text || 'Reorder',
    { normalizedItems, fulfillmentType, deliveryAddress, isReorder: true },
  );

  // For API POS, the cart-ready message is sent by the orchestrator; avoid duplicate "working on it" copy.
  await transitionState(conversation.id, 'PROCESSING_ORDER');
  return { action: 'reorder_started', orderId, fulfillmentType };
}

/**
 * Start Facebook AI order flow.
 * This mirrors startAIOrderFlow for SMS but sends via Facebook Messenger.
 */
async function startFacebookAIOrderFlow(restaurant, contact, conversation, fulfillmentType = 'pickup', deliveryAddress = null, fbContext) {
  const { pageAccessToken, recipientPsid } = fbContext;

  // Store fulfillment context in conversation
  await query(`
    UPDATE conversations
    SET pending_fulfillment_type = $1,
        pending_delivery_address = $2
    WHERE id = $3
  `, [fulfillmentType, deliveryAddress, conversation.id]);

  // Ask customer what they'd like to order
  const fulfillmentText = fulfillmentType === 'delivery' ? 'delivery' : 'pickup';

  // Build the order prompt message, including menu link if available
  let orderPrompt = `Great! What would you like to order from ${restaurant.name} for ${fulfillmentText}?`;

  // Add menu link if restaurant has a website slug (hosted menu)
  if (restaurant.website_slug) {
    const baseUrl = getWebBaseUrl();
    const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
    orderPrompt += `\n\nView menu: ${menuLink}`;
  }

  await sendFacebook({
    recipientPsid,
    pageAccessToken,
    body: orderPrompt,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

  return { action: 'ai_order_flow_started', conversationId: conversation.id, fulfillmentType };
}

/**
 * Legacy wrapper retained for compatibility during cutover.
 */
async function sendFacebookOrderingLink(restaurant, contact, conversation, fbContext) {
  void fbContext;
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Legacy wrapper retained for compatibility during cutover.
 */
async function sendFacebookOrderingLinkWithDelivery(restaurant, contact, conversation, deliveryAddress, fbContext) {
  void deliveryAddress;
  void fbContext;
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Handle a response in a specific state.
 */
async function handleStateResponse(restaurant, contact, conversation, message) {
  const state = conversation.state;

  // Create channel context for unified handlers
  const channelCtx = createChannelContext(conversation, restaurant, contact);

  // Guard: For order-related states, check if the order has already failed
  // This prevents race conditions where error callback hasn't fully transitioned state yet
  if (ORDER_RELATED_STATES.includes(state)) {
    const orderFailed = await hasActiveOrderFailed(conversation.id);
    if (orderFailed) {
      console.log(`[StateMachine] Order failed for conversation ${conversation.id}, transitioning to IDLE`);
      // Order has failed - transition to IDLE and let them start fresh
      await transitionState(conversation.id, 'IDLE');
      return { action: 'order_already_failed', previousState: state };
    }
  }

  const stateHandlers = createSmsStateHandlers({
    handleYesNoResponse,
    handleGreetingResponseUnified,
    handlePickupIntentResponse,
    handleWaitingLinkMessage,
    handleNameResponse,
    handleDoneResponse,
    handleFulfillmentChoiceResponseUnified,
    handleDeliveryAddressResponseUnified,
    handleReorderConfirmResponseUnified,
    handleOrderDetailsResponseUnified,
    handleCartConfirmResponseUnified,
    handleModificationResponseUnified,
    handleWaitingPaymentMessageUnified,
    handleAgentProcessingMessageUnified,
  });

  const stateHandler = stateHandlers[state];
  if (stateHandler) {
    return stateHandler({ restaurant, contact, conversation, message, channelCtx });
  }

  // Unknown state, start fresh
  const classification = await ai.classifyMessageIntent(message, restaurant.id, conversation.id);
  if (classification.intent === 'ORDER') {
    return startOrderFlow(restaurant, contact, 'inbound_sms');
  }
  return { action: 'no_action', state };
}

/**
 * Handle YES/NO response.
 */
async function handleYesNoResponse(restaurant, contact, conversation, message, context) {
  const classification = await ai.classifyYesNo(
    message,
    context === 'order' ? 'Asked if customer wants to order for pickup' : 'Asked if customer wants to reorder for pickup',
    restaurant.id,
    conversation.id
  );

  if (classification.classification === 'YES') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);

    // Check if AI ordering is enabled for this restaurant
    if (isAIOrderingEnabled(restaurant)) {
      return startAIOrderFlow(restaurant, contact, conversation);
    }

    // Provider not ready: send setup message
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  } else if (classification.classification === 'NO') {
    // End conversation
    await transitionState(conversation.id, 'IDLE');
    return { action: 'conversation_ended', reason: 'user_declined' };
  } else {
    // Unclear - notify staff
    await notifyStaff(restaurant.id, 'Unclear response to yes/no question', {
      contactPhone: contact.phone_e164,
      conversationState: conversation.state,
      lastMessage: message,
      suggestedAction: 'Follow up with customer',
    });

    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "A staff member has been notified and may reach out. In the meantime, feel free to text your order anytime to start fresh!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    // FIX 2.3: Transition to IDLE so customer can start fresh
    await transitionState(conversation.id, 'IDLE');

    return { action: 'escalated', reason: 'unclear_response' };
  }
}

/**
 * Handle pickup intent response.
 */
async function handlePickupIntentResponse(restaurant, contact, conversation, message) {
  const detection = await ai.detectPickupIntent(message, restaurant.id, conversation.id);

  if (detection.detected) {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);
    if (isAIOrderingEnabled(restaurant)) {
      return startAIOrderFlow(restaurant, contact, conversation, 'pickup');
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation, {
      reason: 'pickup_intent_pos_not_ready',
    });
  }

  // Not detected - notify staff
  await notifyStaff(restaurant.id, 'Customer did not confirm pickup intent', {
    contactPhone: contact.phone_e164,
    conversationState: conversation.state,
    lastMessage: message,
    suggestedAction: 'Clarify if customer wants pickup or has other questions',
  });

  await send({
    to: contact.phone_e164,
    from: restaurant.twilio_number,
    body: "A staff member has been notified and may reach out. In the meantime, feel free to text your order anytime to start fresh!",
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  // FIX 2.3: Transition to IDLE so customer can start fresh
  await transitionState(conversation.id, 'IDLE');

  return { action: 'escalated', reason: 'pickup_not_confirmed' };
}

/**
 * Handle message while waiting for link click.
 */
async function handleWaitingLinkMessage(restaurant, contact, conversation, message) {
  return recoverLegacyLinkState(restaurant, contact, conversation, message);
}

/**
 * Handle name response.
 */
async function handleNameResponse(restaurant, contact, conversation, message) {
  return recoverLegacyLinkState(restaurant, contact, conversation, message);
}

/**
 * Handle order details response (AI Ordering Flow).
 * Customer is describing what they want to order.
 */
/**
 * Handle order details response - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleOrderDetailsResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const { matchOrderToMenu, cloverMatching, fuzzyMatchMenuItems } = await import('./order-matcher.js');
  const upsellService = await import('./upsell-suggestions.js');

  // Get the active order for this conversation
  const orderResult = await query(`
    SELECT id FROM orders
    WHERE conversation_id = $1 AND status = 'processing'
    ORDER BY created_at DESC
    LIMIT 1
  `, [conversation.id]);
  let activeOrderId = orderResult.rows[0]?.id || null;

  // Recovery: older conflict/unavailable flows could leave a processing order open
  // while still waiting for new order details. Cancel that stale order and continue.
  if (activeOrderId && conversation.state === 'WAITING_ORDER_DETAILS') {
    await query(
      `
        UPDATE orders
        SET status = 'cancelled',
            error_message = 'Superseded by updated order details',
            updated_at = NOW()
        WHERE id = $1 AND status = 'processing'
      `,
      [activeOrderId],
    );
    activeOrderId = null;
  }

  // Get fulfillment context from conversation
  const fulfillmentType = conversation.pending_fulfillment_type || 'pickup';
  const deliveryAddress = conversation.pending_delivery_address || null;

  if (!activeOrderId) {
    // No active order - attempt menu match + pre-confirmation
    try {
      const matchResult = await matchOrderToMenu({
        orderingUrl: restaurant.ordering_url,
        orderText: message,
        restaurantName: restaurant.name,
        restaurantId: restaurant.id,
      });

      // Handle both old format (array) and new format (object with normalized_items)
      const normalizedItems = matchResult.normalized_items || matchResult;
      const unavailableItems = matchResult.unavailable_items || [];
      const modifierConflicts = matchResult.modifier_conflicts || [];
      const hasConflicts = matchResult.has_conflicts || false;

      // Instant/API POS (Square/Clover) cannot proceed without deterministic IDs.
      // If we can't confidently map the message to menu items, ask the customer to retry
      // instead of falling back to browser-agent/link flows.
      if (isInstantPos(restaurant) && (!Array.isArray(normalizedItems) || normalizedItems.length === 0)) {
        let retryMessage = "Sorry, I couldn't find that on the menu. Please reply with the exact item name(s) you'd like to order.";
        if (restaurant.website_slug) {
          const baseUrl = getWebBaseUrl();
          const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
          retryMessage += `\n\nView menu: ${menuLink}`;
        }

        await sendToChannel(channelCtx, retryMessage, {
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          conversationId: conversation.id,
          contactId: contact.id,
        });

        await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
        return { action: 'instant_pos_no_menu_match' };
      }

      // Clover: ensure every normalized item has a Clover item id before we start the
      // instant cart-build flow. If not, ask for clarification with suggestions.
      if (isInstantPos(restaurant) && restaurant?.ordering_site_type === 'clover' && Array.isArray(normalizedItems) && normalizedItems.length > 0) {
        const missing = normalizedItems
          .filter((it) => !it?.clover_item_id && !it?.cloverItemId)
          .map((it) => String(it?.name || '').trim())
          .filter(Boolean);

        if (missing.length > 0) {
          let suggestionsSection = '';
          try {
            const cacheResult = await query(
              `
                SELECT menu_data
                FROM restaurant_menu_cache
                WHERE restaurant_id = $1 AND pos_type = 'clover'
                LIMIT 1
              `,
              [restaurant.id],
            );
            const menuData = cacheResult.rows?.[0]?.menu_data || null;
            const flattened = cloverMatching.flattenCloverMenu(menuData);

            const lines = [];
            for (const missingName of missing.slice(0, 2)) {
              const matches = fuzzyMatchMenuItems(missingName, flattened.itemsForPrompt, {
                threshold: 0.2,
                maxResults: 3,
              });
              if (matches.length > 0) {
                const names = matches.map((m) => m.item.name).join(', ');
                lines.push(`- "${missingName}": ${names}`);
              }
            }
            if (lines.length > 0) {
              suggestionsSection = `\n\nDid you mean:\n${lines.join('\n')}`;
            }
          } catch (e) {
            // Best-effort suggestions only.
          }

          let retryMessage = `I couldn't find ${missing.length === 1 ? `"${missing[0]}"` : `these items: ${missing.map((n) => `"${n}"`).join(', ')}`} on the menu. Please reply with the exact item name(s) from the menu.${suggestionsSection}`;
          if (restaurant.website_slug) {
            const baseUrl = getWebBaseUrl();
            const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
            retryMessage += `\n\nView menu: ${menuLink}`;
          }

          await sendToChannel(channelCtx, retryMessage, {
            restaurantId: restaurant.id,
            restaurantName: restaurant.name,
            conversationId: conversation.id,
            contactId: contact.id,
          });

          await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
          return { action: 'clover_missing_item_ids', missing };
        }
      }

      if (normalizedItems && normalizedItems.length > 0) {
        // Check if any items are unavailable or have modifier conflicts
        const hasUnavailable = unavailableItems.length > 0;

        // Build summary lines, marking unavailable items
        const summaryLines = normalizedItems.map((item) => {
          const qty = item.quantity || 1;
          const mods = item.modifiers && item.modifiers.length ? ` (${item.modifiers.join(', ')})` : '';
          const price = item.price_cents ? ` - $${(item.price_cents / 100).toFixed(2)}` : '';
          const unavailableMarker = item.is_unavailable ? ' [UNAVAILABLE]' : '';
          return `- ${qty}x ${item.name}${mods}${price}${unavailableMarker}`;
        }).join('\n');

        // Build unavailability warning with alternatives
        let unavailableWarning = '';
        if (hasUnavailable) {
          const warnings = unavailableItems.map((ui) => {
            let warning = `\n- ${ui.name} is not available right now`;
            if (ui.alternatives && ui.alternatives.length > 0) {
              const altNames = ui.alternatives.map(a => a.name).join(' or ');
              warning += `. Try: ${altNames}`;
            }
            return warning;
          });
          unavailableWarning = `\n\nSome items are out:${warnings.join('')}\n\nPlease pick a replacement, or reply SKIP to remove them.`;
        }

        if (hasUnavailable) {
          // If there are unavailable items, ask customer to adjust before proceeding
          await sendToChannel(channelCtx, `I found these on ${restaurant.name}'s menu:\n${summaryLines}${unavailableWarning}`, {
            restaurantId: restaurant.id,
            restaurantName: restaurant.name,
            conversationId: conversation.id,
            contactId: contact.id,
          });

          await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

          return { action: 'order_unavailable_warning', unavailableItems };
        }

        // Check for modifier conflicts (e.g., "no cheese" and "extra cheese")
	        if (hasConflicts) {
	          const conflictWarning = formatConflictWarning(modifierConflicts);

	          await sendToChannel(channelCtx, `I found these on ${restaurant.name}'s menu:\n${summaryLines}${conflictWarning}`, {
	            restaurantId: restaurant.id,
	            restaurantName: restaurant.name,
	            conversationId: conversation.id,
	            contactId: contact.id,
	          });

          await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

	          return { action: 'order_conflict_warning', modifierConflicts };
	        }

		        // All items available and no conflicts.
		        // For API POS (Square/Clover), skip the pre-confirmation (YES/CHANGE) step and go
		        // directly to building a cart + sending the cart summary confirmation (OK/CHANGE).
		        if (isInstantPos(restaurant)) {
		          const { orderId, sessionId } = await orderOrchestrator.startOrder(
		            restaurant,
		            contact,
		            conversation,
	            message,
	            { normalizedItems, fulfillmentType, deliveryAddress }
	          );

	          await transitionState(conversation.id, 'PROCESSING_ORDER');

		          return { action: 'order_started', orderId, sessionId };
		        }
	      }
	    } catch (err) {
	      console.error('[OrderDetails] Menu match failed:', err);
	    }

	    // If we couldn't match, ask the customer to retry with exact item names.
	    let retryMessage = "Sorry, I couldn't find that on the menu. Please reply with the exact item name(s) you'd like to order.";
	    if (restaurant.website_slug) {
	      const baseUrl = getWebBaseUrl();
	      const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
	      retryMessage += `\n\nView menu: ${menuLink}`;
	    }
	    await sendToChannel(channelCtx, retryMessage, {
	      restaurantId: restaurant.id,
	      restaurantName: restaurant.name,
	      conversationId: conversation.id,
	      contactId: contact.id,
	    });
	    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
	    return { action: 'order_match_failed' };
	  }

	  // Order exists - this is additional details or clarification
	  // For API POS, avoid a redundant "working on it" message; the cart-ready summary is sent quickly.
	  if (!isInstantPos(restaurant)) {
	    await sendToChannel(channelCtx, "Thanks! I'm working on your order now and will message you back with a summary to confirm shortly.", {
	      restaurantId: restaurant.id,
	      restaurantName: restaurant.name,
	      conversationId: conversation.id,
	      contactId: contact.id,
	    });
	  }

	  return { action: 'order_already_processing', orderId: activeOrderId };
	}

/**
 * Handle cart confirmation response (AI Ordering Flow) - UNIFIED for all channels.
 * Customer is responding to cart summary (OK/CHANGE).
 * Also handles upsell responses (e.g., "yes add the lemonade").
 * Note: Driver tips are now collected via the payment web form, not SMS.
 */
async function handleCartConfirmResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const upsellService = (await import('./upsell-suggestions.js'));
  const { matchOrderToMenu } = await import('./order-matcher.js');

  // Classify the response
  const classification = await ai.classifyYesNo(
    message,
    'Asked customer to confirm their order cart (OK to continue, CHANGE to modify)',
    restaurant.id,
    conversation.id
  );

  // Get the active order with upsell info
  const orderResult = await query(`
    SELECT o.id, o.total_cents, o.fulfillment_type, o.upsell_suggestion_id, o.cart_summary, o.normalized_items,
           uh.suggested_items, uh.response as upsell_response
    FROM orders o
    LEFT JOIN upsell_history uh ON uh.id = o.upsell_suggestion_id
    WHERE o.conversation_id = $1 AND o.status = 'cart_ready'
    ORDER BY o.created_at DESC
    LIMIT 1
  `, [conversation.id]);

  if (orderResult.rows.length === 0) {
    // No cart ready - something went wrong
    let cartNotFoundMessage = "Sorry, I couldn't find your order. Please send us what you'd like to order and we'll start fresh.";

    // Add menu link if restaurant has a website slug (hosted menu)
    if (restaurant.website_slug) {
      const baseUrl = getWebBaseUrl();
      const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
      cartNotFoundMessage += `\n\nView menu: ${menuLink}`;
    }

    await sendToChannel(channelCtx, cartNotFoundMessage, {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
    return { action: 'cart_not_found' };
  }

  const order = orderResult.rows[0];

  // Check if there was an upsell suggestion and if the customer is responding to it
  let upsellAccepted = false;
  let acceptedUpsellItems = [];

  if (order.upsell_suggestion_id && order.suggested_items && !order.upsell_response) {
    // There's a pending upsell suggestion - check if customer is accepting
    const suggestions = typeof order.suggested_items === 'string'
      ? JSON.parse(order.suggested_items)
      : order.suggested_items;

    if (suggestions && suggestions.length > 0) {
      // Use AI to classify if the customer accepted the upsell
      const upsellClassification = await upsellService.classifyUpsellResponse(
        message,
        suggestions,
        restaurant.id,
        conversation.id
      );

      if (upsellClassification.response === 'ACCEPTED') {
        upsellAccepted = true;
        // Find the accepted items from the suggestions
        acceptedUpsellItems = suggestions.filter(s =>
          upsellClassification.acceptedItems.length === 0 ||
          upsellClassification.acceptedItems.some(accepted =>
            s.name.toLowerCase().includes(accepted.toLowerCase()) ||
            accepted.toLowerCase().includes(s.name.toLowerCase())
          )
        );

        // If no specific items identified, assume they want the first suggestion
        if (acceptedUpsellItems.length === 0 && upsellClassification.acceptedItems.length === 0) {
          acceptedUpsellItems = [suggestions[0]];
        }

        // Record the upsell response
        await upsellService.recordUpsellResponse({
          suggestionId: order.upsell_suggestion_id,
          response: 'accepted',
          acceptedItems: acceptedUpsellItems,
          responseMessage: message,
        });
      } else if (upsellClassification.response === 'DECLINED') {
        // Record the decline
        await upsellService.recordUpsellResponse({
          suggestionId: order.upsell_suggestion_id,
          response: 'declined',
          acceptedItems: [],
          responseMessage: message,
        });
      }
      // If UNCLEAR, we'll treat it as a regular cart confirmation response
    }
  }

  if (upsellAccepted && acceptedUpsellItems.length > 0) {
    // Customer accepted upsell - add items to the order and rebuild cart via provider APIs.
    const itemNames = acceptedUpsellItems.map(i => i.name).join(', ');

    await sendToChannel(channelCtx, `Great choice! Adding ${itemNames} to your order. I'll update your cart and message you back shortly.`, {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    const siteType = restaurant?.ordering_site_type;
    if (siteType !== 'square' && siteType !== 'clover') {
      // Safety: shouldn't happen because upsells only apply in AI ordering flows.
      await transitionState(conversation.id, 'WAITING_CART_CONFIRM');
      return { action: 'upsell_skipped_unsupported_pos', orderId: order.id };
    }

    let existingNormalized = order.normalized_items;
    if (typeof existingNormalized === 'string') {
      try { existingNormalized = JSON.parse(existingNormalized); } catch { existingNormalized = []; }
    }
    if (!Array.isArray(existingNormalized)) existingNormalized = [];

    // Match accepted upsell item names back to the provider menu to get deterministic IDs.
    const upsellText = acceptedUpsellItems.map((i) => i.name).join(', ');
    const matchResult = await matchOrderToMenu({
      orderingUrl: restaurant.ordering_url,
      orderText: upsellText,
      restaurantName: restaurant.name,
      restaurantId: restaurant.id,
    });
    const upsellNormalized = matchResult?.normalized_items || matchResult || [];

    if (!Array.isArray(upsellNormalized) || upsellNormalized.length === 0) {
      await sendToChannel(channelCtx, "Sorry, I couldn't add that item. Reply CHANGE to modify your order, or OK to continue without it.", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_CART_CONFIRM');
      return { action: 'upsell_match_failed', orderId: order.id };
    }

    const combined = [...existingNormalized, ...upsellNormalized];

    await query(
      `UPDATE orders SET normalized_items = $1, status = 'processing', updated_at = NOW() WHERE id = $2`,
      [JSON.stringify(combined), order.id],
    );

    if (siteType === 'square') {
      await orderOrchestrator.rebuildSquareCartAndNotify(order.id, { normalizedItemsOverride: combined });
    } else {
      await orderOrchestrator.rebuildCloverCartAndNotify(order.id, { normalizedItemsOverride: combined });
    }

    await upsellService.recordUpsellResponse({
      suggestionId: order.upsell_suggestion_id,
      response: 'accepted',
      acceptedItems: acceptedUpsellItems,
      responseMessage: message,
    });

    await transitionState(conversation.id, 'PROCESSING_ORDER');
    return { action: 'upsell_accepted', orderId: order.id, acceptedItems: acceptedUpsellItems };
  }

  if (classification.classification === 'YES') {
    // Customer confirmed without accepting upsell - record no response if there was an upsell
    if (order.upsell_suggestion_id && !order.upsell_response) {
      await upsellService.recordUpsellResponse({
        suggestionId: order.upsell_suggestion_id,
        response: 'declined',
        acceptedItems: [],
        responseMessage: message,
      });
    }

    // Customer confirmed - generate payment link
    // Note: Driver tip will be collected via the payment web form
    const paymentUrl = await orderOrchestrator.generatePaymentUrl(order.id);

    const totalDollars = (order.total_cents / 100).toFixed(2);

    // Delivery orders: mention tip will be added on payment form
    let confirmMessage = `Perfect! Tap here to pay $${totalDollars} and complete your order:\n\n${paymentUrl}\n\nThis link expires in 15 minutes.`;
    if (order.fulfillment_type === 'delivery') {
      confirmMessage = `Perfect! Tap here to pay and complete your order (you can add a driver tip on the payment page):\n\n${paymentUrl}\n\nThis link expires in 15 minutes.`;
    }

    await sendToChannel(channelCtx, confirmMessage, {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await transitionState(conversation.id, 'WAITING_PAYMENT');

    return { action: 'payment_link_sent', orderId: order.id, paymentUrl };
  } else if (classification.classification === 'NO') {
    // Customer wants to change - store current cart state for modification
    // The cart_summary already contains the items from cart_ready callback
    const cartData = await query(`
      SELECT cart_summary, normalized_items FROM orders WHERE id = $1
    `, [order.id]);

    const currentCart = cartData.rows[0]?.cart_summary || {};
    const normalizedItems = cartData.rows[0]?.normalized_items || [];

    // Mark order as pending modification with current cart context
    await query(`
      UPDATE orders
      SET modification_pending = TRUE,
          modification_context = $1,
          updated_at = NOW()
      WHERE id = $2
    `, [JSON.stringify({
      original_items: currentCart.items || normalizedItems || [],
      // Keep the structured normalized items (with Square IDs) so API POS can rebuild carts reliably.
      original_normalized_items: normalizedItems || [],
      original_total_cents: currentCart.total_cents || order.total_cents,
      modification_requested_at: new Date().toISOString(),
    }), order.id]);

    // Transition to modification state BEFORE sending message to prevent race condition
    // (customer might respond before state transition commits)
    await transitionState(conversation.id, 'WAITING_MODIFICATION');

    await sendToChannel(channelCtx, "No problem! What would you like to change? (e.g., 'remove the fries' or 'add a drink')", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'cart_change_requested', orderId: order.id };
  } else {
    // Unclear response
    await sendToChannel(channelCtx, "Sorry, I didn't catch that. Reply OK to confirm your order, or CHANGE if you want to modify it.", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'unclear_response' };
  }
}

/**
 * Handle modification response (AI Ordering Flow) - UNIFIED for all channels.
 * Customer has described what they want to change after saying CHANGE.
 */
async function handleModificationResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;

  // First, check if order has already failed (guard against race conditions)
  const failedOrderCheck = await query(`
    SELECT id, status FROM orders
    WHERE conversation_id = $1 AND status IN ('failed', 'cancelled')
    ORDER BY created_at DESC
    LIMIT 1
  `, [conversation.id]);

  if (failedOrderCheck.rows.length > 0) {
    // Order has failed - don't try to modify, just let customer know they can start fresh
    console.log(`[handleModificationResponseUnified] Order ${failedOrderCheck.rows[0].id} already failed, skipping modification`);
    await transitionState(conversation.id, 'IDLE');
    return { action: 'order_already_failed', orderId: failedOrderCheck.rows[0].id };
  }

  // Get the order with modification context
  const orderResult = await query(`
    SELECT id, modification_context, cart_summary, normalized_items, order_text
    FROM orders
    WHERE conversation_id = $1 AND modification_pending = TRUE
    ORDER BY created_at DESC
    LIMIT 1
  `, [conversation.id]);

  if (orderResult.rows.length === 0) {
    // No order pending modification - treat as new order
    await sendToChannel(channelCtx, "Sorry, I couldn't find your order to modify. Please send your full order again.", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
    return { action: 'modification_order_not_found' };
  }

  const order = orderResult.rows[0];
  const modificationContext = order.modification_context || {};
  const originalItems = modificationContext.original_items || [];
  const originalNormalizedItems =
    modificationContext.original_normalized_items ||
    order.normalized_items ||
    originalItems ||
    [];

  // Square/API POS: rebuild cart directly (no Modal agent modifications).
  if (restaurant?.ordering_site_type === 'square') {
    try {
      const { generateJSONCompletion } = await import('./openrouter.js');
      const { squareMatching, normalizeCountNamedItemQuantities } = await import('./order-matcher.js');

      // Load Square menu cache.
      const cacheResult = await query(
        `
          SELECT menu_data
          FROM restaurant_menu_cache
          WHERE restaurant_id = $1 AND pos_type = 'square'
          LIMIT 1
        `,
        [restaurant.id],
      );
      const menuData = cacheResult.rows?.[0]?.menu_data || null;
      const flattened = squareMatching.flattenSquareMenu(menuData);
      const limitedMenu = flattened.itemsForPrompt.slice(0, 60);

      const systemPrompt = `You are a precise restaurant ordering assistant.\n\nYou will receive the customer's current order (as structured items), and a modification instruction.\nYour job is to return the UPDATED order as normalized_items.\n\nRules:\n- Preserve all existing items unless the customer explicitly removes/changes them.\n- If the customer corrects a quantity (e.g. \"I only wanted 3 tenders\"), adjust the quantity accordingly.\n- Map requested items to exact menu item names.\n- quantity must be >= 1.\n- modifiers must be option strings from the menu when possible.\n- Return JSON only: {\"normalized_items\": [...]}.\n`;

      const userPrompt = `Current order items:\n${JSON.stringify(originalNormalizedItems, null, 2)}\n\nModification instruction:\n\"${message}\"\n\nMenu items (truncated):\n${JSON.stringify(limitedMenu, null, 2)}\n\nReturn JSON only in this format:\n{\n  \"normalized_items\": [\n    {\n      \"name\": \"exact menu item name\",\n      \"quantity\": 1,\n      \"modifiers\": [\"extra spicy\"],\n      \"notes\": \"optional\",\n      \"price_cents\": 0,\n      \"matched_from\": \"optional\",\n      \"confidence\": 0.0\n    }\n  ]\n}\n`;

      const aiResult = await generateJSONCompletion(systemPrompt, userPrompt, {
        maxTokens: 900,
        temperature: 0.2,
      });

      let updated = Array.isArray(aiResult?.normalized_items) ? aiResult.normalized_items : [];
      updated = squareMatching.applySquareIdsToNormalizedItems(updated, flattened.itemsForPrompt, flattened.metaByNameLower);
      updated = squareMatching.fillMissingRequiredSquareModifiers(updated, flattened.metaByNameLower, message);
      updated = normalizeCountNamedItemQuantities(updated, message);

      // Persist updated items, then rebuild cart + notify via orchestrator (reuses existing formatting + transitions).
      await query(
        `
          UPDATE orders
          SET normalized_items = $1,
              modification_pending = FALSE,
              modification_instruction = $2,
              status = 'processing',
              updated_at = NOW()
          WHERE id = $3
        `,
        [JSON.stringify(updated), message, order.id],
      );

      // Recalculate cart totals and send updated confirmation.
      // Use orchestrator helper to keep Square confirmation UX consistent.
      await orderOrchestrator.rebuildSquareCartAndNotify(order.id);

      return { action: 'square_modification_applied', orderId: order.id };
    } catch (err) {
      console.error('[handleModificationResponseUnified] Square modification failed:', err);
      await sendToChannel(channelCtx, "Sorry, I couldn't apply that change. Please reply with your full order again.", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
      return { action: 'square_modification_failed', orderId: order.id, error: err?.message };
    }
  }

  // Clover/API POS: rebuild cart directly (no Modal agent modifications).
  if (restaurant?.ordering_site_type === 'clover') {
    try {
      const { generateJSONCompletion } = await import('./openrouter.js');
      const { cloverMatching, normalizeCountNamedItemQuantities } = await import('./order-matcher.js');

      const cacheResult = await query(
        `
          SELECT menu_data
          FROM restaurant_menu_cache
          WHERE restaurant_id = $1 AND pos_type = 'clover'
          LIMIT 1
        `,
        [restaurant.id],
      );
      const menuData = cacheResult.rows?.[0]?.menu_data || null;
      const flattened = cloverMatching.flattenCloverMenu(menuData);
      const limitedMenu = flattened.itemsForPrompt.slice(0, 60);

      const systemPrompt = `You are a precise restaurant ordering assistant.\n\nYou will receive the customer's current order (as structured items), and a modification instruction.\nYour job is to return the UPDATED order as normalized_items.\n\nRules:\n- Preserve all existing items unless the customer explicitly removes/changes them.\n- If the customer corrects a quantity (e.g. \"I only wanted 3 tenders\"), adjust the quantity accordingly.\n- Map requested items to exact menu item names.\n- quantity must be >= 1.\n- modifiers must be option strings from the menu when possible.\n- Return JSON only: {\"normalized_items\": [...]}.\n`;

      const userPrompt = `Current order items:\n${JSON.stringify(originalNormalizedItems, null, 2)}\n\nModification instruction:\n\"${message}\"\n\nMenu items (truncated):\n${JSON.stringify(limitedMenu, null, 2)}\n\nReturn JSON only in this format:\n{\n  \"normalized_items\": [\n    {\n      \"name\": \"exact menu item name\",\n      \"quantity\": 1,\n      \"modifiers\": [\"extra spicy\"],\n      \"notes\": \"optional\",\n      \"price_cents\": 0,\n      \"matched_from\": \"optional\",\n      \"confidence\": 0.0\n    }\n  ]\n}\n`;

      const aiResult = await generateJSONCompletion(systemPrompt, userPrompt, {
        maxTokens: 900,
        temperature: 0.2,
      });

      let updated = Array.isArray(aiResult?.normalized_items) ? aiResult.normalized_items : [];
      updated = cloverMatching.applyCloverIdsToNormalizedItems(updated, flattened.itemsForPrompt, flattened.metaByNameLower);
      updated = cloverMatching.fillMissingRequiredCloverModifiers(updated, flattened.metaByNameLower, message);
      updated = normalizeCountNamedItemQuantities(updated, message);

      await query(
        `
          UPDATE orders
          SET normalized_items = $1,
              modification_pending = FALSE,
              modification_instruction = $2,
              status = 'processing',
              updated_at = NOW()
          WHERE id = $3
        `,
        [JSON.stringify(updated), message, order.id],
      );

      await orderOrchestrator.rebuildCloverCartAndNotify(order.id);

      return { action: 'clover_modification_applied', orderId: order.id };
    } catch (err) {
      console.error('[handleModificationResponseUnified] Clover modification failed:', err);
      await sendToChannel(channelCtx, "Sorry, I couldn't apply that change. Please reply with your full order again.", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
      return { action: 'clover_modification_failed', orderId: order.id, error: err?.message };
    }
  }

  // Unsupported provider: cancel the in-app order and fall back to link ordering.
  await orderOrchestrator.cancelOrder(order.id, 'Modification requested but POS is unsupported');

  if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
    const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  }

  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Handle message while waiting for payment (AI Ordering Flow).
 * FIX 1.3: Now handles modification requests (CHANGE, etc.)
 * FIX 1.4: Now acknowledges customer questions
 */
async function handleWaitingPaymentMessage(restaurant, contact, conversation, message) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const lowerMessage = message.toLowerCase().trim();

  // Check if they're trying to cancel
  const cancelKeywords = ['cancel', 'nevermind', 'never mind', 'stop order'];
  if (cancelKeywords.some(kw => lowerMessage.includes(kw))) {
    // Get active order and cancel it
    const orderResult = await query(`
      SELECT id FROM orders
      WHERE conversation_id = $1 AND status = 'payment_pending'
      ORDER BY created_at DESC
      LIMIT 1
    `, [conversation.id]);

    if (orderResult.rows.length > 0) {
      await orderOrchestrator.cancelOrder(orderResult.rows[0].id, 'Customer cancelled');
    }

    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "No problem, your order has been cancelled. Text us anytime if you'd like to order!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await transitionState(conversation.id, 'IDLE');

    return { action: 'order_cancelled' };
  }

  // FIX 1.3: Check if they want to modify their order
  const modificationKeywords = ['change', 'modify', 'remove', 'add', 'different', 'swap', 'switch', 'update'];
  if (modificationKeywords.some(kw => lowerMessage.includes(kw))) {
    // Get active order
    const orderResult = await query(`
      SELECT id, cart_summary, normalized_items FROM orders
      WHERE conversation_id = $1 AND status = 'payment_pending'
      ORDER BY created_at DESC
      LIMIT 1
    `, [conversation.id]);

    if (orderResult.rows.length > 0) {
      const order = orderResult.rows[0];

      // Mark order as pending modification with current cart context
      await query(`
        UPDATE orders
        SET modification_pending = TRUE,
            status = 'cart_ready',
            modification_context = $1,
            updated_at = NOW()
        WHERE id = $2
      `, [JSON.stringify({
        original_items: order.cart_summary?.items || order.normalized_items || [],
        modification_requested_at: new Date().toISOString(),
      }), order.id]);

      // Transition to modification state
      await transitionState(conversation.id, 'WAITING_MODIFICATION');

      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "Sure! What would you like to change? (e.g., 'remove the fries' or 'add a drink')",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      return { action: 'modification_requested_from_payment', orderId: order.id };
    }
  }

  // FIX 1.4: Check if they're asking a question
  const isQuestion = lowerMessage.includes('?') ||
    lowerMessage.startsWith('what') ||
    lowerMessage.startsWith('how') ||
    lowerMessage.startsWith('can') ||
    lowerMessage.startsWith('is') ||
    lowerMessage.startsWith('does') ||
    lowerMessage.startsWith('will') ||
    lowerMessage.startsWith('when');

  if (isQuestion) {
    // Get order for context
    const orderResult = await query(`
      SELECT payment_token, total_cents FROM orders
      WHERE conversation_id = $1 AND status = 'payment_pending'
      ORDER BY created_at DESC
      LIMIT 1
    `, [conversation.id]);

    if (orderResult.rows.length > 0) {
      const order = orderResult.rows[0];
      const totalDollars = (order.total_cents / 100).toFixed(2);
      const baseUrl = getWebBaseUrl();
      const paymentUrl = `${baseUrl}/pay/${order.payment_token}`;

      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: `I can help with that! For menu questions, please check the restaurant's website. Your order total is $${totalDollars}.\n\nReady to pay? ${paymentUrl}\n\nOr reply CHANGE to modify your order, or CANCEL to cancel.`,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      return { action: 'question_acknowledged_payment' };
    }
  }

  // Otherwise remind them about payment with helpful options
  const orderResult = await query(`
    SELECT payment_token, total_cents FROM orders
    WHERE conversation_id = $1 AND status = 'payment_pending'
    ORDER BY created_at DESC
    LIMIT 1
  `, [conversation.id]);

  if (orderResult.rows.length > 0) {
    const order = orderResult.rows[0];
    const totalDollars = (order.total_cents / 100).toFixed(2);
    const baseUrl = getWebBaseUrl();
    const paymentUrl = `${baseUrl}/pay/${order.payment_token}`;

    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: `Your order is ready! Tap here to pay $${totalDollars}:\n\n${paymentUrl}\n\nReply CHANGE to modify your order, or CANCEL to cancel.`,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  }

  return { action: 'payment_reminder_sent' };
}

/**
 * Handle waiting payment message - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleWaitingPaymentMessageUnified(restaurant, contact, conversation, message, channelCtx) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const lowerMessage = message.toLowerCase().trim();
  const activePaymentOrder = await getLatestPaymentPendingOrder(conversation.id);

  if (!activePaymentOrder) {
    await transitionState(conversation.id, 'IDLE');
    return { action: 'no_pending_order' };
  }

  const paymentLinkExpired =
    !activePaymentOrder.payment_token ||
    !activePaymentOrder.payment_token_expires_at ||
    new Date(activePaymentOrder.payment_token_expires_at).getTime() <= Date.now();

  if (paymentLinkExpired) {
    const expiryResult = await expirePaymentLinkOrder({
      orderId: activePaymentOrder.id,
      paymentToken: activePaymentOrder.payment_token || null,
    });

    if (expiryResult.action === 'no_action') {
      await transitionState(conversation.id, 'IDLE');
    }

    return { action: 'payment_link_expired', orderId: activePaymentOrder.id };
  }

  // Check if they're trying to cancel
  const cancelKeywords = ['cancel', 'nevermind', 'never mind', 'stop order'];
  if (cancelKeywords.some(kw => lowerMessage.includes(kw))) {
    await orderOrchestrator.cancelOrder(activePaymentOrder.id, 'Customer cancelled');

    await sendToChannel(channelCtx, "No problem, your order has been cancelled. Message us anytime if you'd like to order!", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    await transitionState(conversation.id, 'IDLE');
    return { action: 'order_cancelled' };
  }

  // Check if they want to modify their order
  const modificationKeywords = ['change', 'modify', 'remove', 'add', 'different', 'swap', 'switch', 'update'];
  if (modificationKeywords.some(kw => lowerMessage.includes(kw))) {
    await query(`
      UPDATE orders
      SET modification_pending = TRUE,
          status = 'cart_ready',
          modification_context = $1,
          updated_at = NOW()
      WHERE id = $2
    `, [JSON.stringify({
      original_items: activePaymentOrder.cart_summary?.items || activePaymentOrder.normalized_items || [],
      modification_requested_at: new Date().toISOString(),
    }), activePaymentOrder.id]);

    await transitionState(conversation.id, 'WAITING_MODIFICATION');

    await sendToChannel(channelCtx, "Sure! What would you like to change? (e.g., 'remove the fries' or 'add a drink')", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'modification_requested_from_payment', orderId: activePaymentOrder.id };
  }

  // Check if they're asking a question
  const isQuestion = lowerMessage.includes('?') ||
    lowerMessage.startsWith('what') ||
    lowerMessage.startsWith('how') ||
    lowerMessage.startsWith('can') ||
    lowerMessage.startsWith('is') ||
    lowerMessage.startsWith('does') ||
    lowerMessage.startsWith('will') ||
    lowerMessage.startsWith('when');

  if (isQuestion) {
    const totalDollars = (activePaymentOrder.total_cents / 100).toFixed(2);
    const baseUrl = getWebBaseUrl();
    const paymentUrl = `${baseUrl}/pay/${activePaymentOrder.payment_token}`;

    await sendToChannel(channelCtx, `I can help with that! For menu questions, please check the restaurant's website. Your order total is $${totalDollars}.\n\nReady to pay? ${paymentUrl}\n\nOr reply CHANGE to modify your order, or CANCEL to cancel.`, {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'question_acknowledged_payment' };
  }

  // Default: Remind them about payment
  const totalDollars = (activePaymentOrder.total_cents / 100).toFixed(2);
  const baseUrl = getWebBaseUrl();
  const paymentUrl = `${baseUrl}/pay/${activePaymentOrder.payment_token}`;

  await sendToChannel(channelCtx, `Your order is ready! Tap here to pay $${totalDollars}:\n\n${paymentUrl}\n\nReply CHANGE to modify your order, or CANCEL to cancel.`, {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  return { action: 'payment_reminder_sent' };
}

/**
 * Handle message while agent is processing (AI Ordering Flow).
 * Agent is working on cart or placing order - acknowledge but don't interrupt.
 */
async function handleAgentProcessingMessage(restaurant, contact, conversation, message) {
  const state = conversation.state;

  if (state === 'PROCESSING_ORDER') {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "I'm still putting your order together. I'll text you back shortly with a summary!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  } else if (state === 'PLACING_ORDER') {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "I'm completing your order now. You'll get a confirmation in just a moment!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  }

  return { action: 'processing_acknowledged', state };
}

/**
 * Handle agent processing message - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleAgentProcessingMessageUnified(restaurant, contact, conversation, message, channelCtx) {
  const state = conversation.state;
  const lowerMessage = message.toLowerCase().trim();

  // Check for cancellation (applies to all channels)
  const cancelKeywords = ['cancel', 'nevermind', 'never mind', 'stop'];
  if (cancelKeywords.some(kw => lowerMessage.includes(kw))) {
    const orderOrchestrator = (await import('./order-orchestrator.js')).default;

    const orderResult = await query(`
      SELECT id FROM orders
      WHERE conversation_id = $1 AND status IN ('processing', 'placing')
      ORDER BY created_at DESC
      LIMIT 1
    `, [conversation.id]);

    if (orderResult.rows.length > 0) {
      await orderOrchestrator.cancelOrder(orderResult.rows[0].id, 'Customer cancelled during processing');

      await sendToChannel(channelCtx, "I've cancelled your order. Message us anytime if you'd like to order!", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await transitionState(conversation.id, 'IDLE');
      return { action: 'order_cancelled_during_processing' };
    }
  }

  // Acknowledge based on state
  let responseMessage;
  if (state === 'PROCESSING_ORDER') {
    responseMessage = "I'm still putting your order together. I'll text you back shortly with a summary!";
  } else if (state === 'PLACING_ORDER') {
    responseMessage = "I'm completing your order now. You'll get a confirmation in just a moment!";
  } else {
    responseMessage = "I'm still working on your order - I'll message you as soon as it's ready!";
  }

  await sendToChannel(channelCtx, responseMessage, {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  return { action: 'processing_acknowledged', state };
}

/**
 * Handle "done" response.
 */
async function handleDoneResponse(restaurant, contact, conversation, message) {
  const doneCheck = await ai.detectDoneIntent(message, restaurant.id, conversation.id);

  if (doneCheck.done) {
    // Notify staff
    await notifyStaff(restaurant.id, 'Customer indicated order is done', {
      contactPhone: contact.phone_e164,
    });

    // Send confirmation
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "Got it — our staff has been notified. Thank you!",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    // Update order status and end conversation
    await transitionState(conversation.id, 'IDLE', {
      additionalUpdates: { last_order_status: 'done' },
    });

    return { action: 'done_confirmed' };
  }

  // Not done - notify staff and let customer know they can start fresh
  await notifyStaff(restaurant.id, 'Unclear response during WAITING_DONE', {
    contactPhone: contact.phone_e164,
    conversationState: conversation.state,
    lastMessage: message,
  });

  // FIX 2.3: Send helpful message and transition to IDLE
  await send({
    to: contact.phone_e164,
    from: restaurant.twilio_number,
    body: "A staff member has been notified and may reach out. In the meantime, feel free to text your order anytime to start fresh!",
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'IDLE');

  return { action: 'escalated', reason: 'done_not_confirmed' };
}

/**
 * Handle fulfillment choice response (pickup vs delivery).
 * Called when customer responds to "Would you like pickup or delivery?"
 */
async function handleFulfillmentChoiceResponse(restaurant, contact, conversation, message) {
  const classification = await ai.classifyFulfillmentChoice(message, restaurant.id, conversation.id);

  if (classification.choice === 'PICKUP') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);

    // Check if AI ordering is enabled
    if (isAIOrderingEnabled(restaurant)) {
      return startAIOrderFlow(restaurant, contact, conversation, 'pickup');
    }

    // Provider not ready: send setup message
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);

  } else if (classification.choice === 'DELIVERY') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'delivery' WHERE id = $1`, [contact.id]);

    // Check for saved delivery address
    const savedAddress = await getSavedDeliveryAddress(contact.id);

    if (savedAddress) {
      // Offer to use saved address
      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: `Great! Should I deliver to ${savedAddress.address}? (Yes/No)`,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      // Store pending address confirmation
      await query(`
        UPDATE conversations
        SET pending_fulfillment_type = 'delivery',
            pending_delivery_address = $1
        WHERE id = $2
      `, [savedAddress.address, conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    } else {
      // Ask for delivery address
      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "Great! What's your delivery address?",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await query(`
        UPDATE conversations SET pending_fulfillment_type = 'delivery' WHERE id = $1
      `, [conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    }

    return { action: 'delivery_selected', conversationId: conversation.id };

  } else {
    // Unclear response
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "Sorry, I didn't catch that. Would you like PICKUP or DELIVERY?",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'unclear_response' };
  }
}

/**
 * Handle fulfillment choice response - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleFulfillmentChoiceResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const classification = await ai.classifyFulfillmentChoice(message, restaurant.id, conversation.id);

  if (classification.choice === 'PICKUP') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'pickup' WHERE id = $1`, [contact.id]);

    // Check if AI ordering is enabled
    if (isAIOrderingEnabled(restaurant)) {
      // Route to appropriate AI order flow based on channel
      if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
        const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
        return startFacebookAIOrderFlow(restaurant, contact, conversation, 'pickup', null, fbContext);
      }
      return startAIOrderFlow(restaurant, contact, conversation, 'pickup');
    }

    // Provider not ready: send setup message
    if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
      const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);

  } else if (classification.choice === 'DELIVERY') {
    // Update contact's last order type
    await query(`UPDATE contacts SET last_order_type = 'delivery' WHERE id = $1`, [contact.id]);

    // Check for saved delivery address
    const savedAddress = await getSavedDeliveryAddress(contact.id);

    if (savedAddress) {
      // Offer to use saved address
      await sendToChannel(channelCtx, `Great! Should I deliver to ${savedAddress.address}? (Yes/No)`, {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      // Store pending address confirmation
      await query(`
        UPDATE conversations
        SET pending_fulfillment_type = 'delivery',
            pending_delivery_address = $1
        WHERE id = $2
      `, [savedAddress.address, conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    } else {
      // Ask for delivery address
      await sendToChannel(channelCtx, "Great! What's your delivery address?", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await query(`
        UPDATE conversations SET pending_fulfillment_type = 'delivery' WHERE id = $1
      `, [conversation.id]);

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
    }

    return { action: 'delivery_selected', conversationId: conversation.id };

  } else {
    // Unclear response
    await sendToChannel(channelCtx, "Sorry, I didn't catch that. Would you like PICKUP or DELIVERY?", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'unclear_response' };
  }
}

/**
 * Handle delivery address response.
 * Called when customer provides their delivery address.
 */
async function handleDeliveryAddressResponse(restaurant, contact, conversation, message) {
  // Check if this is a yes/no response to saved address confirmation
  const pendingAddress = conversation.pending_delivery_address;

  if (pendingAddress) {
    // Customer was asked to confirm saved address
    const yesNoResult = await ai.classifyYesNo(
      message,
      `Asked if customer wants to deliver to ${pendingAddress}`,
      restaurant.id,
      conversation.id
    );

    if (yesNoResult.classification === 'YES') {
      // Use saved address
      await saveDeliveryAddress(contact.id, pendingAddress);

      // Check if AI ordering is enabled
      if (isAIOrderingEnabled(restaurant)) {
        return startAIOrderFlow(restaurant, contact, conversation, 'delivery', pendingAddress);
      }

      // Provider not ready: send setup message
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);

    } else if (yesNoResult.classification === 'NO') {
      // Ask for new address
      await query(`
        UPDATE conversations SET pending_delivery_address = NULL WHERE id = $1
      `, [conversation.id]);

      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "No problem! What's your delivery address?",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      return { action: 'new_address_requested' };
    }
    // If unclear, fall through to address extraction
  }

  // Extract delivery address from message
  const addressResult = await ai.extractDeliveryAddress(message, restaurant.id, conversation.id);

  if (addressResult.extracted && addressResult.address) {
    // Save the address for future orders
    await saveDeliveryAddress(contact.id, addressResult.address);

    // Check if AI ordering is enabled
    if (isAIOrderingEnabled(restaurant)) {
      return startAIOrderFlow(restaurant, contact, conversation, 'delivery', addressResult.address);
    }

    // Provider not ready: send setup message
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);

  } else {
    // Could not extract address
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "I couldn't quite get that address. Please reply with your full street address (e.g., 123 Main St, Austin TX 78701).",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'address_not_extracted' };
  }
}

/**
 * Handle delivery address response - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleDeliveryAddressResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  // Check if this is a yes/no response to saved address confirmation
  const pendingAddress = conversation.pending_delivery_address;

  if (pendingAddress) {
    // Customer was asked to confirm saved address
    const yesNoResult = await ai.classifyYesNo(
      message,
      `Asked if customer wants to deliver to ${pendingAddress}`,
      restaurant.id,
      conversation.id
    );

    if (yesNoResult.classification === 'YES') {
      // Use saved address
      await saveDeliveryAddress(contact.id, pendingAddress);

      // Check if AI ordering is enabled
      if (isAIOrderingEnabled(restaurant)) {
        if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
          const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
          return startFacebookAIOrderFlow(restaurant, contact, conversation, 'delivery', pendingAddress, fbContext);
        }
        return startAIOrderFlow(restaurant, contact, conversation, 'delivery', pendingAddress);
      }

      // Provider not ready: send setup message
      if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
        const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
        return handleIntegratedPosUnavailable(restaurant, contact, conversation, { channelCtx });
      }
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);

    } else if (yesNoResult.classification === 'NO') {
      // Ask for new address
      await query(`
        UPDATE conversations SET pending_delivery_address = NULL WHERE id = $1
      `, [conversation.id]);

      await sendToChannel(channelCtx, "No problem! What's your delivery address?", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      return { action: 'new_address_requested' };
    }
    // If unclear, fall through to address extraction
  }

  // Extract delivery address from message
  const addressResult = await ai.extractDeliveryAddress(message, restaurant.id, conversation.id);

  if (addressResult.extracted && addressResult.address) {
    // Save the address for future orders
    await saveDeliveryAddress(contact.id, addressResult.address);

    // Check if AI ordering is enabled
    if (isAIOrderingEnabled(restaurant)) {
      if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
        const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
        return startFacebookAIOrderFlow(restaurant, contact, conversation, 'delivery', addressResult.address, fbContext);
      }
      return startAIOrderFlow(restaurant, contact, conversation, 'delivery', addressResult.address);
    }

    // Provider not ready: send setup message
    if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
      const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
      return handleIntegratedPosUnavailable(restaurant, contact, conversation, { channelCtx });
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);

  } else {
    // Could not extract address
    await sendToChannel(channelCtx, "I couldn't quite get that address. Please reply with your full street address (e.g., 123 Main St, Austin TX 78701).", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });

    return { action: 'address_not_extracted' };
  }
}

/**
 * Handle reorder confirmation response.
 * Called when returning customer responds to reorder offer.
 */
async function handleReorderConfirmResponse(restaurant, contact, conversation, message) {
  const lowerMessage = message.toLowerCase().trim();

  // Check for explicit reorder with fulfillment type
  if (lowerMessage.includes('reorder pickup') || lowerMessage.includes('pickup')) {
    return processReorder(restaurant, contact, conversation, 'pickup');
  }

  if (lowerMessage.includes('reorder delivery') || lowerMessage.includes('delivery')) {
    // Check for saved address first
    const savedAddress = await getSavedDeliveryAddress(contact.id);

    if (savedAddress) {
      return processReorder(restaurant, contact, conversation, 'delivery', savedAddress.address);
    } else {
      // Need address for delivery
      await query(`
        UPDATE conversations SET pending_fulfillment_type = 'delivery' WHERE id = $1
      `, [conversation.id]);

      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "Great! What's your delivery address for delivery?",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
      return { action: 'delivery_address_needed' };
    }
  }

  if (lowerMessage.includes('new order') || lowerMessage.includes('something else') || lowerMessage.includes('different')) {
    // Customer wants a new order - clear reorder context
    await query(`
      UPDATE conversations
      SET pending_reorder_id = NULL,
          pending_fulfillment_type = NULL,
          pending_delivery_address = NULL
      WHERE id = $1
    `, [conversation.id]);

    // Check if restaurant supports delivery
    if (hasDeliveryOption(restaurant)) {
      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "No problem! Would you like pickup or delivery? (Delivery fees apply at checkout)",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
    } else {
      // Pickup only - start order flow
      if (isAIOrderingEnabled(restaurant)) {
        return startAIOrderFlow(restaurant, contact, conversation, 'pickup');
      }
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);
    }

    return { action: 'new_order_requested' };
  }

  // Check for simple yes/no (for pickup-only restaurants or unclear responses)
  const yesNoResult = await ai.classifyYesNo(
    message,
    'Asked if customer wants to reorder their previous order',
    restaurant.id,
    conversation.id
  );

  if (yesNoResult.classification === 'YES') {
    // Use the pending fulfillment type or default to pickup
    const fulfillmentType = conversation.pending_fulfillment_type || 'pickup';
    return processReorder(restaurant, contact, conversation, fulfillmentType);
  } else if (yesNoResult.classification === 'NO') {
    // Customer declined reorder - FIX 1.5: Go directly to order flow instead of asking redundant yes/no
    await query(`
      UPDATE conversations
      SET pending_reorder_id = NULL,
          pending_delivery_address = NULL
      WHERE id = $1
    `, [conversation.id]);

    if (hasDeliveryOption(restaurant)) {
      // For delivery-enabled restaurants, ask pickup or delivery
      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: "No problem! Would you like to order something else for pickup or delivery? (Delivery fees apply at checkout)",
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
    } else {
      // FIX 1.5: For pickup-only restaurants, go directly to AI order flow
      // instead of asking "Would you like to order for pickup? (Yes/No)" which is redundant
      if (isAIOrderingEnabled(restaurant)) {
        return startAIOrderFlow(restaurant, contact, conversation, 'pickup');
      }
      // Provider not ready: send setup message
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);
    }

    return { action: 'reorder_declined' };
  }

  // Unclear response
  const supportsDelivery = hasDeliveryOption(restaurant);
  if (supportsDelivery) {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "Sorry, I didn't catch that. Reply REORDER PICKUP, REORDER DELIVERY, or NEW ORDER.",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  } else {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: "Sorry, I didn't catch that. Reply YES to reorder, or NEW ORDER for something different.",
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  }

  return { action: 'unclear_response' };
}

/**
 * Handle reorder confirmation response - UNIFIED (channel-agnostic version).
 * Works for SMS, Facebook, and Instagram.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} message - Customer message
 * @param {object} channelCtx - Channel context from createChannelContext()
 */
async function handleReorderConfirmResponseUnified(restaurant, contact, conversation, message, channelCtx) {
  const lowerMessage = message.toLowerCase().trim();
  const pendingReorderOrder = await getPendingReorderOrder(conversation.pending_reorder_id);
  const isExpiredPaymentRecovery =
    pendingReorderOrder?.status === 'cancelled' &&
    pendingReorderOrder?.error_code === 'payment_link_expired';
  const defaultFulfillmentType =
    conversation.pending_fulfillment_type ||
    pendingReorderOrder?.fulfillment_type ||
    'pickup';
  const defaultDeliveryAddress =
    conversation.pending_delivery_address ||
    pendingReorderOrder?.delivery_address ||
    null;

  // Helper to route to appropriate process function
  const processReorderForChannel = async (fulfillmentType, address = null) => {
    if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
      const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
      return processFacebookReorder(restaurant, contact, conversation, fulfillmentType, address, fbContext);
    }
    return processReorder(restaurant, contact, conversation, fulfillmentType, address);
  };

  // Helper to start order flow for channel
  const startOrderFlowForChannel = async (fulfillmentType) => {
    if (isAIOrderingEnabled(restaurant)) {
      if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
        const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
        return startFacebookAIOrderFlow(restaurant, contact, conversation, fulfillmentType, null, fbContext);
      }
      return startAIOrderFlow(restaurant, contact, conversation, fulfillmentType);
    }
    if (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') {
      const fbContext = { pageAccessToken: channelCtx.pageAccessToken, recipientPsid: channelCtx.recipientId };
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  };

  const clearExpiredMarkerIfNeeded = async () => {
    if (isExpiredPaymentRecovery) {
      await clearExpiredPaymentMarker(contact.id);
    }
  };

  const rebuildKeywords = ['rebuild', 'same order', 'same thing', 'build it again', 'again'];

  if (rebuildKeywords.some((keyword) => lowerMessage.includes(keyword))) {
    await clearExpiredMarkerIfNeeded();
    return processReorderForChannel(
      defaultFulfillmentType,
      defaultFulfillmentType === 'delivery' ? defaultDeliveryAddress : null,
    );
  }

  // Check for explicit reorder with fulfillment type
  if (lowerMessage.includes('reorder pickup') || lowerMessage.includes('pickup')) {
    await clearExpiredMarkerIfNeeded();
    return processReorderForChannel('pickup');
  }

  if (lowerMessage.includes('reorder delivery') || lowerMessage.includes('delivery')) {
    const savedAddress =
      defaultDeliveryAddress ||
      (await getSavedDeliveryAddress(contact.id))?.address ||
      null;

    if (savedAddress) {
      await clearExpiredMarkerIfNeeded();
      return processReorderForChannel('delivery', savedAddress);
    } else {
      // Need address for delivery
      await query(`
        UPDATE conversations SET pending_fulfillment_type = 'delivery' WHERE id = $1
      `, [conversation.id]);

      await sendToChannel(channelCtx, "Great! What's your delivery address for delivery?", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });

      await transitionState(conversation.id, 'WAITING_DELIVERY_ADDRESS');
      return { action: 'delivery_address_needed' };
    }
  }

  if (
    lowerMessage.includes('new order') ||
    lowerMessage.includes('something else') ||
    lowerMessage.includes('different') ||
    lowerMessage.includes('start fresh') ||
    lowerMessage.includes('start over')
  ) {
    // Customer wants a new order - clear reorder context
    await query(`
      UPDATE conversations
      SET pending_reorder_id = NULL, pending_fulfillment_type = NULL
      WHERE id = $1
    `, [conversation.id]);
    await clearExpiredMarkerIfNeeded();

    // Check if restaurant supports delivery
    if (hasDeliveryOption(restaurant)) {
      await sendToChannel(channelCtx, "No problem! Would you like pickup or delivery? (Delivery fees apply at checkout)", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
    } else {
      // Pickup only - start order flow
      return startOrderFlowForChannel('pickup');
    }

    return { action: 'new_order_requested' };
  }

  // Check for simple yes/no (for pickup-only restaurants or unclear responses)
  const yesNoResult = await ai.classifyYesNo(
    message,
    'Asked if customer wants to reorder their previous order',
    restaurant.id,
    conversation.id
  );

  if (yesNoResult.classification === 'YES') {
    await clearExpiredMarkerIfNeeded();
    return processReorderForChannel(
      defaultFulfillmentType,
      defaultFulfillmentType === 'delivery' ? defaultDeliveryAddress : null,
    );
  } else if (yesNoResult.classification === 'NO') {
    // Customer declined reorder - go directly to order flow
    await query(`
      UPDATE conversations SET pending_reorder_id = NULL WHERE id = $1
    `, [conversation.id]);
    await clearExpiredMarkerIfNeeded();

    if (hasDeliveryOption(restaurant)) {
      // For delivery-enabled restaurants, ask pickup or delivery
      await sendToChannel(channelCtx, "No problem! Would you like to order something else for pickup or delivery? (Delivery fees apply at checkout)", {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
    } else {
      // For pickup-only restaurants, go directly to AI order flow
      return startOrderFlowForChannel('pickup');
    }

    return { action: 'reorder_declined' };
  }

  // Unclear response
  const supportsDelivery = hasDeliveryOption(restaurant);
  if (isExpiredPaymentRecovery) {
    await sendToChannel(channelCtx, "Sorry, I didn't catch that. Reply REBUILD ORDER or NEW ORDER.", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  } else if (supportsDelivery) {
    await sendToChannel(channelCtx, "Sorry, I didn't catch that. Reply REORDER PICKUP, REORDER DELIVERY, or NEW ORDER.", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  } else {
    await sendToChannel(channelCtx, "Sorry, I didn't catch that. Reply YES to reorder, or NEW ORDER for something different.", {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  }

  return { action: 'unclear_response' };
}

/**
 * Process a reorder - rebuild cart from previous order.
 */
async function processReorder(restaurant, contact, conversation, fulfillmentType, deliveryAddress = null) {
  const orderOrchestrator = (await import('./order-orchestrator.js')).default;
  const { matchOrderToMenu } = await import('./order-matcher.js');

  // Get the previous order
  const previousOrder = await query(`
    SELECT normalized_items, order_text, cart_summary
    FROM orders WHERE id = $1
  `, [conversation.pending_reorder_id]);

  if (previousOrder.rows.length === 0) {
    // Fallback if previous order not found
    let fallbackMessage = "Sorry, I couldn't find your previous order. What would you like to order?";

    // Add menu link if restaurant has a website slug (hosted menu)
    if (restaurant.website_slug) {
      const baseUrl = getWebBaseUrl();
      const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
      fallbackMessage += `\n\nView menu: ${menuLink}`;
    }

    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: fallbackMessage,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
    await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');
    return { action: 'previous_order_not_found' };
  }

  const prevOrder = previousOrder.rows[0];
  if (!isAIOrderingEnabled(restaurant)) {
    if (fulfillmentType === 'delivery' && deliveryAddress) {
      return handleIntegratedPosUnavailable(restaurant, contact, conversation);
    }
    return handleIntegratedPosUnavailable(restaurant, contact, conversation);
  }

  let items = prevOrder.normalized_items;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { items = null; }
  }
  if (!Array.isArray(items) || items.length === 0) {
    items = prevOrder.cart_summary?.items || [];
  }

  if (isInstantPos(restaurant)) {
    const needsSquareIds =
      restaurant?.ordering_site_type === 'square' &&
      Array.isArray(items) &&
      items.some((it) => !it?.square_variation_id && !it?.squareVariationId);
    const needsCloverIds =
      restaurant?.ordering_site_type === 'clover' &&
      Array.isArray(items) &&
      items.some((it) => !it?.clover_item_id && !it?.cloverItemId);

    if (needsSquareIds || needsCloverIds) {
      const matchResult = await matchOrderToMenu({
        orderingUrl: restaurant.ordering_url,
        orderText: prevOrder.order_text || 'Reorder',
        restaurantName: restaurant.name,
        restaurantId: restaurant.id,
      });
      items = matchResult?.normalized_items || matchResult || [];
    }
  }

  // Update contact's last order type
  await query(`UPDATE contacts SET last_order_type = $1 WHERE id = $2`, [fulfillmentType, contact.id]);

  // Clear reorder context
  await query(`
    UPDATE conversations
    SET pending_reorder_id = NULL, pending_fulfillment_type = NULL
    WHERE id = $1
  `, [conversation.id]);

  // Start order with previous items
  const { orderId, sessionId } = await orderOrchestrator.startOrder(
    restaurant,
    contact,
    conversation,
    prevOrder.order_text || 'Reorder',
    {
      spawnAgent: true,
      normalizedItems: items,
      fulfillmentType,
      deliveryAddress,
      isReorder: true,
    }
  );

  // For API POS, the cart-ready message is sent by the orchestrator; avoid duplicate "working on it" copy.
  if (!isInstantPos(restaurant)) {
    await send({
      to: contact.phone_e164,
      from: restaurant.twilio_number,
      body: `Great! I'm rebuilding your previous order for ${fulfillmentType}. I'll send you a summary to confirm shortly.`,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      conversationId: conversation.id,
      contactId: contact.id,
    });
  }

  await transitionState(conversation.id, 'PROCESSING_ORDER');

  return { action: 'reorder_started', orderId, sessionId, fulfillmentType };
}

/**
 * Legacy wrapper retained for compatibility during cutover.
 */
async function sendOrderingLinkWithDelivery(restaurant, contact, conversation, deliveryAddress) {
  void deliveryAddress;
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Start the greeting flow.
 * GREETING always enters WAITING_GREETING_YN so all channels share the same first turn.
 */
async function startGreetingFlow(restaurant, contact, customerMessage = null) {
  const { conversation } = await getOrCreateConversation(restaurant.id, contact.id, 'inbound_sms');

  // Detect customer's language from their message before responding
  if (customerMessage) {
    await detectAndStoreLanguage(conversation.id, restaurant.id, customerMessage);
  }

  await send({
    to: contact.phone_e164,
    from: restaurant.twilio_number,
    body: buildGreetingPrompt(restaurant),
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });
  await transitionState(conversation.id, 'WAITING_GREETING_YN');

  return { action: 'greeting_flow_started', conversationId: conversation.id };
}

/**
 * Start the order flow.
 * Called when customer explicitly expresses order intent (e.g., "I want to order food").
 * FIX 3.3: Smart fulfillment detection - skip asking if only one option available
 */
async function startOrderFlow(restaurant, contact, triggerSource, existingConversation = null, customerMessage = null) {
  const conversation = existingConversation ||
    (await getOrCreateConversation(restaurant.id, contact.id, triggerSource)).conversation;

  // Detect customer's language from their message before responding
  if (customerMessage) {
    await detectAndStoreLanguage(conversation.id, restaurant.id, customerMessage);
  }

  // FIX 3.3: Check if restaurant only supports one fulfillment option
  const singleOption = getSingleFulfillmentOption(restaurant);

  // Update contact's last order type
  const orderType = singleOption || 'pickup';
  await query(`UPDATE contacts SET last_order_type = $1 WHERE id = $2`, [orderType, contact.id]);

  // Check if AI ordering is enabled for this restaurant
  if (isAIOrderingEnabled(restaurant)) {
    // If both options supported, need to ask first
    if (!singleOption && hasDeliveryOption(restaurant)) {
      await send({
        to: contact.phone_e164,
        from: restaurant.twilio_number,
        body: 'Would you like pickup or delivery? (Delivery fees apply at checkout) Reply: PICKUP or DELIVERY',
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        conversationId: conversation.id,
        contactId: contact.id,
      });
      await transitionState(conversation.id, 'WAITING_FULFILLMENT_CHOICE');
      return { action: 'order_flow_ask_fulfillment', conversationId: conversation.id };
    }
    // Single option or pickup-only - proceed directly
    return startAIOrderFlow(restaurant, contact, conversation, orderType);
  }

  // Provider not ready: send setup message
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

/**
 * Start the AI ordering flow.
 * Called when restaurant has AI ordering enabled and customer wants to order.
 *
 * @param {object} restaurant - Restaurant object
 * @param {object} contact - Contact object
 * @param {object} conversation - Conversation object
 * @param {string} fulfillmentType - 'pickup' or 'delivery' (default: 'pickup')
 * @param {string|null} deliveryAddress - Delivery address if fulfillmentType is 'delivery'
 */
async function startAIOrderFlow(restaurant, contact, conversation, fulfillmentType = 'pickup', deliveryAddress = null) {
  // Store fulfillment context in conversation
  await query(`
    UPDATE conversations
    SET pending_fulfillment_type = $1,
        pending_delivery_address = $2
    WHERE id = $3
  `, [fulfillmentType, deliveryAddress, conversation.id]);

  // Ask customer what they'd like to order
  const fulfillmentText = fulfillmentType === 'delivery' ? 'delivery' : 'pickup';

  // Build the order prompt message, including menu link if available
  let orderPrompt = `Great! What would you like to order from ${restaurant.name} for ${fulfillmentText}?`;

  // Add menu link if restaurant has a website slug (hosted menu)
  if (restaurant.website_slug) {
    const baseUrl = getWebBaseUrl();
    const menuLink = `${baseUrl}/m/${restaurant.website_slug}`;
    orderPrompt += `\n\nView menu: ${menuLink}`;
  }

  await send({
    to: contact.phone_e164,
    from: restaurant.twilio_number,
    body: orderPrompt,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  await transitionState(conversation.id, 'WAITING_ORDER_DETAILS');

  return { action: 'ai_order_flow_started', conversationId: conversation.id, fulfillmentType };
}

/**
 * Check if restaurant has AI ordering enabled.
 */
function isAIOrderingEnabled(restaurant) {
  return getIntegratedPosReadiness(restaurant).ready;
}

/**
 * Check if restaurant supports delivery.
 */
function hasDeliveryOption(restaurant) {
  const modes = restaurant.fulfillment_modes || ['pickup'];
  return modes.includes('delivery');
}

/**
 * FIX 3.3: Check if restaurant supports pickup.
 */
function hasPickupOption(restaurant) {
  const modes = restaurant.fulfillment_modes || ['pickup'];
  return modes.includes('pickup');
}

/**
 * FIX 3.3: Get the only fulfillment option if restaurant supports just one.
 * Returns 'pickup', 'delivery', or null if both are supported.
 */
function getSingleFulfillmentOption(restaurant) {
  const supportsPickup = hasPickupOption(restaurant);
  const supportsDelivery = hasDeliveryOption(restaurant);

  if (supportsPickup && !supportsDelivery) return 'pickup';
  if (supportsDelivery && !supportsPickup) return 'delivery';
  return null; // Both supported, need to ask
}

/**
 * Get the last completed order for a contact at a restaurant.
 * Returns order details for reorder suggestions.
 */
async function getLastCompletedOrder(contactId, restaurantId) {
  const result = await query(`
    SELECT
      o.id,
      o.order_text,
      o.normalized_items,
      o.cart_summary,
      o.total_cents,
      o.fulfillment_type,
      o.delivery_address,
      o.created_at
    FROM orders o
    WHERE o.contact_id = $1
      AND o.restaurant_id = $2
      AND o.status = 'completed'
    ORDER BY o.created_at DESC
    LIMIT 1
  `, [contactId, restaurantId]);

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0];
}

async function getPendingReorderOrder(orderId) {
  if (!orderId) return null;

  const result = await query(`
    SELECT id, status, error_code, fulfillment_type, delivery_address
    FROM orders
    WHERE id = $1
    LIMIT 1
  `, [orderId]);

  return result.rows[0] || null;
}

async function clearExpiredPaymentMarker(contactId) {
  await query(`
    UPDATE contacts
    SET last_expired_payment_order_id = NULL,
        updated_at = NOW()
    WHERE id = $1
  `, [contactId]);
}

async function getExpiredPaymentResumeOrder(contactId) {
  const result = await query(`
    SELECT
      c.last_expired_payment_order_id,
      o.id,
      o.order_text,
      o.normalized_items,
      o.cart_summary,
      o.total_cents,
      o.fulfillment_type,
      o.delivery_address,
      o.status,
      o.error_code
    FROM contacts c
    LEFT JOIN orders o ON o.id = c.last_expired_payment_order_id
    WHERE c.id = $1
    LIMIT 1
  `, [contactId]);

  const row = result.rows[0];
  if (!row?.last_expired_payment_order_id) {
    return null;
  }

  if (!row?.id) {
    await clearExpiredPaymentMarker(contactId);
    return null;
  }

  return row;
}

async function prepareExpiredPaymentRecoveryConversation({
  restaurant,
  contact,
  message,
  triggerSource,
  channel,
  existingIdleConversationId = null,
  expiredOrder,
}) {
  let conversation;

  if (existingIdleConversationId) {
    await query(`
      UPDATE conversations
      SET last_trigger_source = $1,
          channel = $2,
          updated_at = NOW()
      WHERE id = $3
    `, [triggerSource, channel, existingIdleConversationId]);

    const convResult = await query(`
      SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
      FROM conversations
      WHERE id = $1
    `, [existingIdleConversationId]);

    conversation = convResult.rows[0];
  } else {
    const result = await getOrCreateConversation(restaurant.id, contact.id, triggerSource, channel);
    conversation = result.conversation;
  }

  await query(`
    UPDATE conversations
    SET pending_reorder_id = $1,
        pending_fulfillment_type = $2,
        pending_delivery_address = $3,
        updated_at = NOW()
    WHERE id = $4
  `, [
    expiredOrder.id,
    expiredOrder.fulfillment_type || 'pickup',
    expiredOrder.delivery_address || null,
    conversation.id,
  ]);

  if (message) {
    await detectAndStoreLanguage(conversation.id, restaurant.id, message);
  }

  const refreshedConversation = await query(`
    SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address
    FROM conversations
    WHERE id = $1
  `, [conversation.id]);

  return refreshedConversation.rows[0];
}

function buildExpiredPaymentRecoveryPrompt(orderSummary) {
  const subject = orderSummary
    ? `your last order "${orderSummary}"`
    : 'your last order';

  return `It looks like the payment link for ${subject} expired. I can rebuild that order or start a new one. Reply REBUILD ORDER or NEW ORDER.`;
}

async function maybeHandleExpiredPaymentRecovery({
  restaurant,
  contact,
  message,
  triggerSource,
  channel,
  existingIdleConversationId = null,
}) {
  const expiredOrder = await getExpiredPaymentResumeOrder(contact.id);
  if (!expiredOrder) {
    return null;
  }

  const nextAction = classifyExpiredPaymentContinuation(message);
  const conversation = await prepareExpiredPaymentRecoveryConversation({
    restaurant,
    contact,
    message,
    triggerSource,
    channel,
    existingIdleConversationId,
    expiredOrder,
  });
  const channelCtx = createChannelContext(conversation, restaurant, contact);

  if (nextAction === 'rebuild') {
    return handleReorderConfirmResponseUnified(
      restaurant,
      contact,
      conversation,
      'REBUILD ORDER',
      channelCtx,
    );
  }

  if (nextAction === 'new_order') {
    return handleReorderConfirmResponseUnified(
      restaurant,
      contact,
      conversation,
      'NEW ORDER',
      channelCtx,
    );
  }

  const orderSummary = formatOrderSummary(expiredOrder);

  await transitionToReorderConfirmState(conversation.id);

  await sendToChannel(channelCtx, buildExpiredPaymentRecoveryPrompt(orderSummary), {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    conversationId: conversation.id,
    contactId: contact.id,
  });

  return {
    action: 'expired_payment_followup_prompted',
    conversationId: conversation.id,
    orderId: expiredOrder.id,
  };
}

async function getLatestPaymentPendingOrder(conversationId) {
  const result = await query(`
    SELECT id, payment_token, payment_token_expires_at, total_cents, cart_summary, normalized_items
    FROM orders
    WHERE conversation_id = $1
      AND status = 'payment_pending'
    ORDER BY created_at DESC
    LIMIT 1
  `, [conversationId]);

  return result.rows[0] || null;
}

/**
 * Format an order summary for display to the customer.
 * Creates a human-readable string from order items.
 */
function formatOrderSummary(order) {
  if (!order) return null;

  // Try to use normalized_items first, then cart_summary, then order_text
  const items = order.normalized_items || order.cart_summary?.items || null;

  if (items && Array.isArray(items) && items.length > 0) {
    const itemStrings = items.slice(0, 5).map(item => {
      const qty = item.quantity || 1;
      const name = item.name || item.item_name || 'item';
      return qty > 1 ? `${qty}x ${name}` : name;
    });

    let summary = itemStrings.join(', ');

    if (items.length > 5) {
      summary += ` (+${items.length - 5} more)`;
    }

    return summary;
  }

  // Fallback to order_text (truncated)
  if (order.order_text) {
    const text = order.order_text.trim();
    if (text.length > 80) {
      return text.substring(0, 77) + '...';
    }
    return text;
  }

  return null;
}

/**
 * Get saved delivery address for a contact.
 */
async function getSavedDeliveryAddress(contactId) {
  const result = await query(`
    SELECT saved_delivery_address, saved_delivery_instructions
    FROM contacts
    WHERE id = $1
  `, [contactId]);

  if (result.rows.length === 0 || !result.rows[0].saved_delivery_address) {
    return null;
  }

  return {
    address: result.rows[0].saved_delivery_address,
    instructions: result.rows[0].saved_delivery_instructions || null,
  };
}

/**
 * Save delivery address for a contact (for future orders).
 */
async function saveDeliveryAddress(contactId, address, instructions = null) {
  await query(`
    UPDATE contacts
    SET saved_delivery_address = $1,
        saved_delivery_instructions = $2
    WHERE id = $3
  `, [address, instructions, contactId]);
}

/**
 * Legacy wrapper retained for compatibility during cutover.
 */
async function sendOrderingLink(restaurant, contact, conversation) {
  return handleIntegratedPosUnavailable(restaurant, contact, conversation);
}

// Delay before asking for name after link click (2 minutes)
const LINK_CLICK_DELAY_MS = 2 * 60 * 1000; // 2 minutes

// Follow-up delay in milliseconds (8 minutes after the first message)
const FOLLOW_UP_DELAY_MS = 8 * 60 * 1000; // 8 minutes

/**
 * Schedule the initial "did you place the order" message after link click.
 * Sent 2 minutes after clicking to give customer time to order.
 */
function scheduleNameRequest(restaurantId, conversationId, contactId) {
  setTimeout(async () => {
    try {
      // Check if conversation is still in WAITING_NAME state
      const conv = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [conversationId]);

      if (conv.rows.length === 0 || conv.rows[0].state !== 'WAITING_NAME') {
        // Already moved on, no message needed
        return;
      }

      const restaurant = await query(`SELECT id, name, twilio_number, ordering_url, ordering_site_type, ordering_site_config, website_slug, timezone, open_hours, fulfillment_modes, ai_ordering_enabled, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token, subscription_status, grace_period_started_at FROM restaurants WHERE id = $1`, [restaurantId]);
      const contact = await query(`SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id FROM contacts WHERE id = $1`, [contactId]);

      if (!restaurant.rows[0] || !contact.rows[0]) {
        return;
      }

      const r = restaurant.rows[0];
      const c = contact.rows[0];

      // Send the name request
      await send({
        to: c.phone_e164,
        from: r.twilio_number,
        body: "Thanks! Did you place the order? If so, reply with your full name so we can match it.",
        restaurantId: r.id,
        restaurantName: r.name,
        conversationId: conversationId,
        contactId: c.id,
      });

      console.log(`Sent name request SMS to ${c.phone_e164} for conversation ${conversationId}`);

      // Schedule follow-up SMS in case they don't reply (8 minutes after this message)
      scheduleNameFollowUp(r.id, conversationId, c.id);
    } catch (error) {
      console.error('Error sending name request SMS:', error);
      captureException(error, { service: 'state-machine', method: 'scheduleNameRequest', conversationId });
    }
  }, LINK_CLICK_DELAY_MS);
}

/**
 * Schedule a follow-up SMS if customer hasn't replied with their name.
 * Sent 8 minutes after the initial name request.
 */
function scheduleNameFollowUp(restaurantId, conversationId, contactId) {
  setTimeout(async () => {
    try {
      // Check if conversation is still in WAITING_NAME state
      const conv = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [conversationId]);

      if (conv.rows.length === 0 || conv.rows[0].state !== 'WAITING_NAME') {
        // Already moved on, no follow-up needed
        return;
      }

      const restaurant = await query(`SELECT id, name, twilio_number, ordering_url, ordering_site_type, ordering_site_config, website_slug, timezone, open_hours, fulfillment_modes, ai_ordering_enabled, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token, subscription_status, grace_period_started_at FROM restaurants WHERE id = $1`, [restaurantId]);
      const contact = await query(`SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id FROM contacts WHERE id = $1`, [contactId]);

      if (!restaurant.rows[0] || !contact.rows[0]) {
        return;
      }

      const r = restaurant.rows[0];
      const c = contact.rows[0];

      // Send follow-up
      await send({
        to: c.phone_e164,
        from: r.twilio_number,
        body: "Just checking in — did you finish ordering? Reply with your full name so we can match your order!",
        restaurantId: r.id,
        restaurantName: r.name,
        conversationId: conversationId,
        contactId: c.id,
      });

      console.log(`Sent follow-up SMS to ${c.phone_e164} for conversation ${conversationId}`);
    } catch (error) {
      console.error('Error sending follow-up SMS:', error);
      captureException(error, { service: 'state-machine', method: 'scheduleNameFollowUp', conversationId });
    }
  }, FOLLOW_UP_DELAY_MS);
}

/**
 * Handle a link click event.
 * Sends a message asking for the customer's name to match their order.
 */
export async function handleLinkClick(linkToken) {
  // Get associated data
  const restaurant = await query(`SELECT id, name, twilio_number, ordering_url, ordering_site_type, ordering_site_config, website_slug, timezone, open_hours, fulfillment_modes, ai_ordering_enabled, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token, subscription_status, grace_period_started_at FROM restaurants WHERE id = $1`, [linkToken.restaurantId]);
  const contact = await query(`SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id FROM contacts WHERE id = $1`, [linkToken.contactId]);
  const conversation = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [linkToken.conversationId]);

  if (!restaurant.rows[0] || !contact.rows[0] || !conversation.rows[0]) {
    return { action: 'error', reason: 'missing_data' };
  }

  const r = restaurant.rows[0];
  const c = contact.rows[0];
  const conv = conversation.rows[0];

  // Check business hours (skip if testing)
  const hoursCheck = isRestaurantOpen(r.timezone, r.open_hours);

  if (!hoursCheck.isOpen && !SKIP_BUSINESS_HOURS) {
    await send({
      to: c.phone_e164,
      from: r.twilio_number,
      body: getClosureMessage(),
      restaurantId: r.id,
      restaurantName: r.name,
      conversationId: conv.id,
      contactId: c.id,
    });
    return { action: 'closed' };
  }

  // Log link click event
  await query(`
    INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
    VALUES ($1, $2, $3, $4, 'link_click', $5)
  `, [
    uuidv4(),
    r.id,
    conv.id,
    c.id,
    JSON.stringify({ token: linkToken.token, state: conv.state }),
  ]);

  // Legacy compatibility: route customers into the current conversational flow.
  return recoverLegacyLinkState(r, c, conv, 'link_click');
}

/**
 * Deprecated compatibility hook.
 *
 * Automatic conversation timeout processing is no longer wired into the active
 * runtime. Keep this export for compatibility in case an out-of-tree caller
 * still imports it directly.
 */
export async function handleTimeout(conversationId) {
  const conv = await query(`SELECT id, restaurant_id, contact_id, state, channel, pending_reorder_id, pending_fulfillment_type, pending_delivery_address FROM conversations WHERE id = $1`, [conversationId]);

  if (conv.rows.length === 0 || conv.rows[0].state === 'IDLE') {
    return { action: 'no_action', reason: 'conversation_idle_or_not_found' };
  }

  const conversation = conv.rows[0];

  // Check if there's a recent order that was already resolved (prevents race condition
  // where timeout fires after error callback already sent a resolution message)
  const recentOrder = await query(`
    SELECT id, status, updated_at
    FROM orders
    WHERE conversation_id = $1
      AND updated_at > NOW() - INTERVAL '2 minutes'
      AND status IN ('completed', 'failed', 'cancelled')
    ORDER BY updated_at DESC
    LIMIT 1
  `, [conversationId]);

  if (recentOrder.rows.length > 0) {
    // Order was already resolved, just transition to IDLE without sending another message
    await transitionState(conversation.id, 'IDLE');
    return { action: 'no_action', reason: 'order_already_resolved', orderId: recentOrder.rows[0].id };
  }

  const contact = await query(`SELECT id, restaurant_id, phone_e164, name, opted_out, facebook_user_id, instagram_user_id, last_order_id FROM contacts WHERE id = $1`, [conversation.contact_id]);
  const restaurant = await query(`SELECT id, name, twilio_number, ordering_url, ordering_site_type, ordering_site_config, website_slug, timezone, open_hours, fulfillment_modes, ai_ordering_enabled, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token, subscription_status, grace_period_started_at FROM restaurants WHERE id = $1`, [conversation.restaurant_id]);

  if (!contact.rows[0] || !restaurant.rows[0]) {
    return { action: 'error', reason: 'missing_data' };
  }

  const r = restaurant.rows[0];
  const c = contact.rows[0];

  // Send appropriate closure message via the correct channel
  const message = conversation.state === 'WAITING_MISSEDCALL_YN'
    ? "No worries — if you'd like to order, just text us again and we'll help you out!"
    : getChatClosureMessage();

  const channelCtx = createChannelContext(conversation, r, c);
  await sendToChannel(channelCtx, message, {
    restaurantId: r.id,
    restaurantName: r.name,
    conversationId: conversation.id,
    contactId: c.id,
  });

  // Log timeout event
  await query(`
    INSERT INTO events (id, restaurant_id, conversation_id, type, payload)
    VALUES ($1, $2, $3, 'timeout', $4)
  `, [
    uuidv4(),
    r.id,
    conversation.id,
    JSON.stringify({ state: conversation.state }),
  ]);

  // End conversation
  await transitionState(conversation.id, 'IDLE');

  return { action: 'timeout_processed', state: conversation.state };
}

export default {
  getOrCreateContact,
  getOrCreateConversation,
  transitionState,
  handleMissedCall,
  handleInboundSms,
  handleInboundFacebook,
  handleInboundInstagram,
  handleLinkClick,
  handleTimeout,
  // AI Ordering exports
  isAIOrderingEnabled,
  startAIOrderFlow,
  // Channel-agnostic infrastructure
  createChannelContext,
  sendToChannel,
};
