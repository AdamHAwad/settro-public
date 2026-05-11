import logger from '../lib/logger.js';
import { sendToChannel } from './state-machine/channel-send.js';

function parseCartSummary(cartSummary) {
  if (!cartSummary) return null;
  if (typeof cartSummary === 'object') return cartSummary;
  if (typeof cartSummary !== 'string') return null;

  try {
    return JSON.parse(cartSummary);
  } catch {
    return null;
  }
}

function extractQuotedTerms(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = [...text.matchAll(/"([^"\n]{2,120})"/g)];
  return matches.map((m) => m[1].trim()).filter(Boolean);
}

export function buildPreserveTerms(order, messageBody = '') {
  const preserveTerms = [];

  if (order?.restaurant_name) preserveTerms.push(order.restaurant_name);
  if (order?.contact_name) preserveTerms.push(order.contact_name);

  const cartSummary = parseCartSummary(order?.cart_summary);
  const cartItems = Array.isArray(cartSummary?.items) ? cartSummary.items : [];
  for (const item of cartItems) {
    if (item?.name) preserveTerms.push(item.name);
    if (Array.isArray(item?.modifiers)) {
      preserveTerms.push(...item.modifiers.filter((m) => typeof m === 'string' && m.trim().length > 0));
    }
  }

  preserveTerms.push(...extractQuotedTerms(messageBody));

  const deduped = [];
  const seen = new Set();

  for (const raw of preserveTerms) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (!value) continue;

    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(value);

    if (deduped.length >= 40) break;
  }

  return deduped;
}

function buildChannelContext(order, channel) {
  if (channel === 'facebook') {
    return {
      channel: 'facebook',
      recipientId: order?.contact_facebook_psid,
      senderId: null,
      pageAccessToken: order?.restaurant_facebook_page_access_token || null,
    };
  }

  if (channel === 'instagram') {
    return {
      channel: 'instagram',
      recipientId: order?.contact_instagram_psid || order?.contact_facebook_psid,
      senderId: null,
      pageAccessToken: order?.restaurant_facebook_page_access_token || order?.restaurant_instagram_access_token || null,
    };
  }

  return {
    channel: 'sms',
    recipientId: order?.contact_phone,
    senderId: order?.restaurant_twilio_number,
  };
}

/**
 * Send a message to a customer via the appropriate channel (SMS, Facebook, Instagram).
 *
 * Expects an "order context" object as returned by
 * `src/services/order-orchestrator/repository.js:getOrderWithContext()`.
 */
export async function sendToCustomer(order, messageBody, skipFormatting = false) {
  const channel = order?.conversation_channel || 'sms';
  const channelCtx = buildChannelContext(order, channel);
  const isDemoConversation = order?.conversation_is_demo === true;
  const allowDemoSmsWithoutSender =
    isDemoConversation && channelCtx.channel === 'sms' && !channelCtx.senderId;

  const missingRecipient = !channelCtx.recipientId;
  const missingSmsSender =
    channelCtx.channel === 'sms' &&
    !channelCtx.senderId &&
    !allowDemoSmsWithoutSender;
  const missingSocialToken =
    (channelCtx.channel === 'facebook' || channelCtx.channel === 'instagram') && !channelCtx.pageAccessToken;

  if (missingRecipient || missingSmsSender || missingSocialToken) {
    logger.error('Missing credentials for outbound customer message', {
      orderId: order?.id,
      channel: channelCtx.channel,
      hasRecipient: !!channelCtx.recipientId,
      hasSmsSender: !!channelCtx.senderId,
      hasSocialToken: !!channelCtx.pageAccessToken,
      isDemoConversation,
    });
    throw new Error('Missing credentials for outbound customer message');
  }

  if (allowDemoSmsWithoutSender) {
    logger.info('Allowing demo SMS send without configured sender', {
      orderId: order?.id,
      conversationId: order?.conversation_id,
      restaurantId: order?.restaurant_id,
      channel: channelCtx.channel,
    });
  }

  const preserveTerms = buildPreserveTerms(order, messageBody);

  logger.info('Sending outbound customer message', {
    orderId: order?.id,
    conversationId: order?.conversation_id,
    restaurantId: order?.restaurant_id,
    channel: channelCtx.channel,
    isDemoConversation,
    messagePreview: String(messageBody || '').slice(0, 120),
  });

  const result = await sendToChannel(channelCtx, messageBody, {
    restaurantId: order?.restaurant_id,
    restaurantName: order?.restaurant_name || 'Restaurant',
    conversationId: order?.conversation_id || null,
    contactId: order?.contact_id || null,
    skipFormatting,
    preserveTerms,
  });

  if (!result?.success) {
    logger.error('Outbound customer message failed', {
      orderId: order?.id,
      conversationId: order?.conversation_id,
      restaurantId: order?.restaurant_id,
      channel: channelCtx.channel,
      isDemoConversation,
      error: result?.error || 'Unknown outbound send failure',
    });
    throw new Error(result?.error || 'Outbound customer message failed');
  }

  logger.info('Outbound customer message sent', {
    orderId: order?.id,
    channel: channelCtx.channel,
    success: result?.success,
    conversationId: order?.conversation_id,
    restaurantId: order?.restaurant_id,
    isDemoConversation,
    eventId: result?.eventId,
    messageId: result?.messageId,
    messageSid: result?.messageSid,
  });

  return result;
}
