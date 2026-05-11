import { v4 as uuidv4 } from 'uuid';
import { query } from '../../db/pool.js';
import { sendSms, sendSmsSimulated, formatMessageBody, getOutboundMessageCount } from '../sms.js';
import { sendTextMessage as sendFacebookTextMessage } from '../facebook-messenger.js';
import { sendDirectMessage as sendInstagramDirectMessage } from '../instagram-dm.js';
import * as ai from '../ai.js';
import { captureException } from '../../lib/sentry.js';
import { SIMULATION_MODE } from './constants.js';
import logger from '../../lib/logger.js';

async function shouldSimulateSms({
  conversationId,
  restaurantId,
  contactId,
}) {
  if (SIMULATION_MODE) {
    return true;
  }

  if (conversationId) {
    const result = await query(
      `
      SELECT is_demo
      FROM conversations
      WHERE id = $1
      LIMIT 1
    `,
      [conversationId]
    );

    return result.rows[0]?.is_demo === true;
  }

  if (restaurantId && contactId) {
    const result = await query(
      `
      SELECT is_demo
      FROM conversations
      WHERE restaurant_id = $1
        AND contact_id = $2
      ORDER BY updated_at DESC
      LIMIT 1
    `,
      [restaurantId, contactId]
    );

    return result.rows[0]?.is_demo === true;
  }

  return false;
}

/**
 * Get the detected language for a conversation.
 * Returns 'en' (English) as default if no language is stored.
 */
async function getConversationLanguage(conversationId) {
  if (!conversationId) return 'en';

  try {
    const result = await query(
      `
      SELECT detected_language FROM conversations WHERE id = $1
    `,
      [conversationId]
    );

    return result.rows[0]?.detected_language || 'en';
  } catch (error) {
    console.error('Error getting conversation language:', error);
    return 'en';
  }
}

/**
 * Get the count of outbound social messages (Facebook/Instagram) in a conversation.
 */
async function getOutboundFacebookMessageCount(conversationId) {
  if (!conversationId) return 0;

  const result = await query(
    `
    SELECT COUNT(*) as count FROM events
    WHERE conversation_id = $1 AND type IN ('outbound_facebook', 'outbound_instagram')
  `,
    [conversationId]
  );

  return parseInt(result.rows[0]?.count || '0', 10);
}

function isTokenOrPermissionFailure(result) {
  if (!result || result.success) return false;
  const code = Number(result.errorCode || 0);
  const message = String(result.error || '').toLowerCase();
  return (
    code === 10 || // permission denied
    code === 190 || // invalid/expired OAuth token
    code === 200 || // permissions error
    message.includes('invalid oauth access token') ||
    message.includes('error validating access token') ||
    message.includes('session has expired') ||
    message.includes('permission')
  );
}

/**
 * Send SMS helper - uses simulation or real Twilio based on mode.
 * Automatically adds restaurant signature, opt-out text, and translates to customer's language.
 */
export async function send(params) {
  const {
    body,
    restaurantName,
    conversationId,
    skipTranslation,
    skipFormatting,
    preserveTerms,
    ...rest
  } = params;

  try {
    const smsLogger = logger.child({
      component: 'channel-send',
      provider: 'sms',
      restaurantId: rest.restaurantId || null,
      conversationId: conversationId || null,
      contactId: rest.contactId || null,
      recipientId: rest.to || null,
    });

    // Get outbound message count for this conversation to determine if we show "Reply BYE"
    const outboundCount = await getOutboundMessageCount(conversationId);

    // Get conversation language and translate if needed
    let translatedBody = body;
    if (!skipTranslation && conversationId) {
      const language = await getConversationLanguage(conversationId);
      if (language !== 'en') {
        const translation = await ai.translateMessage(
          body,
          language,
          rest.restaurantId,
          conversationId,
          {
            preserveTerms: [restaurantName, ...(Array.isArray(preserveTerms) ? preserveTerms : [])],
          },
        );
        if (!translation.error) {
          translatedBody = translation.translated;
          console.log(`[Translation] Translated message to ${language}`);
        }
      }
    }

    // Format the message with signature/opt-out unless explicitly disabled.
    const formattedBody = skipFormatting
      ? translatedBody
      : formatMessageBody(translatedBody, restaurantName || 'Restaurant', outboundCount);

    const smsParams = {
      ...rest,
      body: formattedBody,
      conversationId,
    };

    const simulateSms = await shouldSimulateSms({
      conversationId,
      restaurantId: rest.restaurantId,
      contactId: rest.contactId,
    });

    smsLogger.info('Dispatching channel message', {
      simulateSms,
      outboundCount,
      skipTranslation: !!skipTranslation,
      skipFormatting: !!skipFormatting,
      messagePreview: String(formattedBody || '').slice(0, 120),
    });

    if (simulateSms) {
      return sendSmsSimulated(smsParams);
    }
    return sendSms(smsParams);
  } catch (error) {
    logger.error('Channel SMS dispatch failed', {
      component: 'channel-send',
      provider: 'sms',
      restaurantId: params.restaurantId || null,
      conversationId: conversationId || null,
      contactId: params.contactId || null,
      recipientId: params.to || null,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Send Facebook Messenger message helper.
 * Automatically adds restaurant signature, translates to customer's language,
 * and logs the outbound event.
 */
export async function sendFacebook(params) {
  const {
    recipientPsid,
    pageAccessToken,
    body,
    restaurantId,
    restaurantName,
    conversationId,
    contactId,
    skipTranslation,
    channel,
    preserveTerms,
  } = params;

  // Determine the channel: explicit param > conversation lookup > default 'facebook'
  let resolvedChannel = channel;
  if (!resolvedChannel && conversationId) {
    const convResult = await query(`SELECT channel FROM conversations WHERE id = $1`, [conversationId]);
    resolvedChannel = convResult.rows[0]?.channel || 'facebook';
  }
  if (!resolvedChannel) resolvedChannel = 'facebook';
  const eventType = resolvedChannel === 'instagram' ? 'outbound_instagram' : 'outbound_facebook';

  // For Instagram channel, support both login modes:
  // - Instagram Login token (graph.instagram.com)
  // - Facebook Page token (graph.facebook.com Messenger API)
  let instagramAccessToken = null;
  let facebookAccessToken = pageAccessToken || null;
  if (resolvedChannel === 'instagram' && restaurantId) {
    const restResult = await query(
      `SELECT facebook_page_access_token, instagram_access_token FROM restaurants WHERE id = $1`,
      [restaurantId]
    );
    const rest = restResult.rows[0];
    instagramAccessToken = rest?.instagram_access_token || null;
    facebookAccessToken = rest?.facebook_page_access_token || facebookAccessToken;
  }

  try {
    // Get outbound message count for this conversation
    const outboundCount = conversationId ? await getOutboundFacebookMessageCount(conversationId) : 0;

    // Get conversation language and translate if needed
    let translatedBody = body;
    if (!skipTranslation && conversationId) {
      const language = await getConversationLanguage(conversationId);
      if (language !== 'en') {
        const translation = await ai.translateMessage(
          body,
          language,
          restaurantId,
          conversationId,
          {
            preserveTerms: [restaurantName, ...(Array.isArray(preserveTerms) ? preserveTerms : [])],
          },
        );
        if (!translation.error) {
          translatedBody = translation.translated;
          console.log(`[Translation] Translated Facebook message to ${language}`);
        }
      }
    }

    // No signature needed for Facebook - the restaurant's page profile shows who's messaging
    const formattedBody = translatedBody;

    console.log(`[${resolvedChannel}] Sending message to ${recipientPsid}`, {
      hasInstagramAccessToken: !!instagramAccessToken,
      hasFacebookAccessToken: !!facebookAccessToken,
      recipientPsid,
      messageLength: formattedBody.length,
      messagePreview: formattedBody.substring(0, 80),
    });

    // Send via appropriate API.
    // For Instagram, prefer Instagram Login token first (official IG host),
    // then fall back to Page token if auth/permission fails.
    let result;
    if (resolvedChannel === 'instagram') {
      if (instagramAccessToken) {
        result = await sendInstagramDirectMessage(instagramAccessToken, recipientPsid, formattedBody);
        if (!result.success && isTokenOrPermissionFailure(result) && facebookAccessToken) {
          console.warn('[instagram] Native token send failed; retrying with Facebook Page token fallback', {
            recipientPsid,
            error: result.error,
            errorCode: result.errorCode,
          });
          result = await sendFacebookTextMessage(facebookAccessToken, recipientPsid, formattedBody);
        }
      } else {
        result = await sendFacebookTextMessage(facebookAccessToken, recipientPsid, formattedBody);
      }
    } else {
      result = await sendFacebookTextMessage(facebookAccessToken, recipientPsid, formattedBody);
    }

    console.log(`[${resolvedChannel}] Send result:`, {
      success: result.success,
      messageId: result.messageId,
      error: result.error,
      errorCode: result.errorCode,
    });

    if (!result.success) {
      throw new Error(result.error || 'Failed to send Facebook message');
    }

    // Log the outbound event
    const eventId = uuidv4();
    await query(
      `
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, $5, $6)
    `,
      [
        eventId,
        restaurantId,
        conversationId || null,
        contactId || null,
        eventType,
        JSON.stringify({
          recipientPsid,
          text: formattedBody,
          messageId: result.messageId,
        }),
      ]
    );

    return {
      success: true,
      messageId: result.messageId,
      eventId,
    };
  } catch (error) {
    console.error('Error in sendFacebook():', {
      message: error.message,
      stack: error.stack,
      params: { recipientPsid, restaurantId, conversationId },
    });
    captureException(error, {
      service: 'state-machine',
      method: 'sendFacebook',
      recipientPsid,
      restaurantId,
      conversationId,
    });

    // Log the failed attempt
    const eventId = uuidv4();
    await query(
      `
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, $5, $6)
    `,
      [
        eventId,
        restaurantId,
        conversationId || null,
        contactId || null,
        eventType,
        JSON.stringify({
          recipientPsid,
          text: body,
          error: error.message,
          status: 'failed',
        }),
      ]
    );

    throw error;
  }
}

/**
 * Send a message to the appropriate channel based on channel context.
 * This is the unified send function that routes to SMS, Facebook, or Instagram.
 */
export async function sendToChannel(channelCtx, body, options = {}) {
  const { channel, recipientId, senderId, pageAccessToken } = channelCtx;
  const {
    restaurantId,
    restaurantName,
    conversationId,
    contactId,
    skipTranslation,
    skipFormatting,
    preserveTerms,
  } = options;

  logger.info('Routing outbound message to channel', {
    component: 'channel-send',
    channel: channel || 'sms',
    restaurantId: restaurantId || null,
    conversationId: conversationId || null,
    contactId: contactId || null,
    recipientId: recipientId || null,
    hasSenderId: !!senderId,
    hasPageAccessToken: !!pageAccessToken,
    skipTranslation: !!skipTranslation,
    skipFormatting: !!skipFormatting,
    messagePreview: String(body || '').slice(0, 120),
  });

  switch (channel) {
    case 'facebook':
      return sendFacebook({
        recipientPsid: recipientId,
        pageAccessToken,
        body,
        restaurantId,
        restaurantName,
        conversationId,
        contactId,
        skipTranslation,
        preserveTerms,
      });

    case 'instagram':
      // Instagram uses the same send function as Facebook
      return sendFacebook({
        recipientPsid: recipientId,
        pageAccessToken,
        body,
        restaurantId,
        restaurantName,
        conversationId,
        contactId,
        skipTranslation,
        channel: 'instagram',
        preserveTerms,
      });

    case 'sms':
    default:
      return send({
        to: recipientId,
        from: senderId,
        body,
        restaurantId,
        restaurantName,
        conversationId,
        contactId,
        skipTranslation,
        skipFormatting,
        preserveTerms,
      });
  }
}
