/**
 * Unified Messaging Service
 *
 * Abstracts SMS (Twilio), Facebook Messenger, and Instagram DM into a unified interface.
 * Provides consistent methods for sending and receiving messages across all channels.
 */

import twilio from 'twilio';
import { query } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

/**
 * Supported messaging channels
 */
export const CHANNELS = {
  SMS: 'sms',
  FACEBOOK_MESSENGER: 'facebook_messenger',
  INSTAGRAM_DM: 'instagram_dm',
};

/**
 * Facebook Graph API base URL
 */
const FACEBOOK_GRAPH_API = 'https://graph.facebook.com/v18.0';

// Twilio client singleton
let twilioClient = null;

/**
 * Get or create Twilio client
 * @returns {Object} Twilio client instance
 */
function getTwilioClient() {
  if (!twilioClient) {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!accountSid || !authToken) {
      throw new Error('Twilio credentials not configured');
    }

    twilioClient = twilio(accountSid, authToken);
  }
  return twilioClient;
}

/**
 * Get Facebook Page Access Token
 * @returns {string} Page access token
 */
function getFacebookPageAccessToken() {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  if (!token) {
    throw new Error('FACEBOOK_PAGE_ACCESS_TOKEN not configured');
  }
  return token;
}

/**
 * Send a message via the appropriate channel.
 *
 * @param {string} channel - The messaging channel (sms, facebook_messenger, instagram_dm)
 * @param {string} recipientId - The recipient identifier (phone number for SMS, PSID for Facebook/Instagram)
 * @param {string} message - The message text to send
 * @param {Object} options - Additional options
 * @param {string} options.from - Sender identifier (required for SMS - Twilio number)
 * @param {string} options.restaurantId - Restaurant UUID for logging
 * @param {string} options.conversationId - Conversation UUID for logging
 * @param {string} options.contactId - Contact UUID for logging
 * @returns {Promise<{success: boolean, messageId?: string, error?: string}>}
 */
export async function sendMessage(channel, recipientId, message, options = {}) {
  const { from, restaurantId, conversationId, contactId } = options;

  logger.info('Sending message', {
    channel,
    recipientId: channel === CHANNELS.SMS ? recipientId.slice(-4) : recipientId,
    restaurantId,
  });

  switch (channel) {
    case CHANNELS.SMS:
      return sendSmsMessage(recipientId, message, { from, restaurantId, conversationId, contactId });

    case CHANNELS.FACEBOOK_MESSENGER:
      return sendFacebookMessage(recipientId, message, { restaurantId, conversationId, contactId });

    case CHANNELS.INSTAGRAM_DM:
      return sendInstagramMessage(recipientId, message, { restaurantId, conversationId, contactId });

    default:
      logger.error('Unknown messaging channel', { channel });
      return {
        success: false,
        error: `Unknown channel: ${channel}`,
      };
  }
}

/**
 * Process an inbound message from any channel.
 * This normalizes the message format for downstream processing.
 *
 * @param {string} channel - The messaging channel
 * @param {string} senderId - The sender identifier
 * @param {string} message - The message text received
 * @param {Object} options - Additional options
 * @param {string} options.restaurantId - Restaurant UUID
 * @param {string} options.conversationId - Conversation UUID
 * @param {string} options.contactId - Contact UUID
 * @param {string} options.messageId - External message ID (MessageSid for Twilio, mid for Facebook)
 * @param {Object} options.rawPayload - Raw payload from the channel for logging
 * @returns {Promise<{success: boolean, eventId?: string, error?: string}>}
 */
export async function receiveMessage(channel, senderId, message, options = {}) {
  const { restaurantId, conversationId, contactId, messageId, rawPayload } = options;

  logger.info('Receiving message', {
    channel,
    senderId: channel === CHANNELS.SMS ? senderId.slice(-4) : senderId,
    restaurantId,
    messageId,
  });

  const eventId = uuidv4();

  try {
    // Log the inbound message event
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload, idempotency_key)
      VALUES ($1, $2, $3, $4, 'inbound_sms', $5, $6)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel,
        senderId,
        message,
        messageId,
        rawPayload: rawPayload || null,
      }),
      messageId ? `${channel}_${messageId}` : null,
    ]);

    return {
      success: true,
      eventId,
      channel,
      senderId,
      message,
    };
  } catch (error) {
    logger.error('Error logging inbound message', { channel, error: error.message });
    captureException(error, { service: 'messaging', method: 'receiveMessage', channel, senderId });
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Send SMS via Twilio
 */
async function sendSmsMessage(to, body, options) {
  const { from, restaurantId, conversationId, contactId } = options;
  const eventId = uuidv4();

  if (!from) {
    return {
      success: false,
      error: 'SMS requires a "from" phone number',
    };
  }

  if (restaurantId) {
    const restaurantResult = await query(
      'SELECT twilio_number_status FROM restaurants WHERE id = $1 LIMIT 1',
      [restaurantId],
    );
    const twilioNumberStatus = restaurantResult.rows?.[0]?.twilio_number_status || 'not_configured';
    if (twilioNumberStatus !== 'active') {
      return {
        success: false,
        error: `SMS sending is disabled while Twilio number status is '${twilioNumberStatus}'`,
        eventId,
      };
    }
  }

  try {
    const client = getTwilioClient();

    const twilioMessage = await client.messages.create({
      to,
      from,
      body,
    });

    // Log the outbound SMS event
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_sms', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.SMS,
        messageSid: twilioMessage.sid,
        to,
        from,
        body,
        status: twilioMessage.status,
      }),
    ]);

    logger.debug('SMS sent successfully', { messageSid: twilioMessage.sid });

    return {
      success: true,
      messageId: twilioMessage.sid,
      eventId,
    };
  } catch (error) {
    // Log the failed attempt
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_sms', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.SMS,
        to,
        from,
        body,
        error: error.message,
        status: 'failed',
      }),
    ]);

    logger.error('SMS send failed', { to: to.slice(-4), error: error.message });
    captureException(error, { service: 'messaging', method: 'sendSmsMessage', to: to.slice(-4), restaurantId });

    return {
      success: false,
      error: error.message,
      eventId,
    };
  }
}

/**
 * Send message via Facebook Messenger (Graph API)
 */
async function sendFacebookMessage(recipientPsid, messageText, options) {
  const { restaurantId, conversationId, contactId } = options;
  const eventId = uuidv4();

  try {
    const accessToken = getFacebookPageAccessToken();

    const response = await fetch(`${FACEBOOK_GRAPH_API}/me/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipient: { id: recipientPsid },
        message: { text: messageText },
        messaging_type: 'RESPONSE',
        access_token: accessToken,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || `Facebook API error: ${response.status}`);
    }

    // Log the outbound Facebook message event
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_facebook', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.FACEBOOK_MESSENGER,
        recipientPsid,
        text: messageText,
        messageId: data.message_id,
        recipientId: data.recipient_id,
      }),
    ]);

    logger.debug('Facebook message sent successfully', { messageId: data.message_id });

    return {
      success: true,
      messageId: data.message_id,
      eventId,
    };
  } catch (error) {
    // Log the failed attempt
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_facebook', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.FACEBOOK_MESSENGER,
        recipientPsid,
        text: messageText,
        error: error.message,
        status: 'failed',
      }),
    ]);

    logger.error('Facebook message send failed', { recipientPsid, error: error.message });
    captureException(error, { service: 'messaging', method: 'sendFacebookMessage', recipientPsid, restaurantId });

    return {
      success: false,
      error: error.message,
      eventId,
    };
  }
}

/**
 * Send message via Instagram DM (Graph API)
 * Instagram uses the same Graph API as Facebook Messenger
 */
async function sendInstagramMessage(recipientIgsid, messageText, options) {
  const { restaurantId, conversationId, contactId } = options;
  const eventId = uuidv4();

  try {
    const accessToken = getFacebookPageAccessToken();

    // Instagram DM uses the same endpoint as Messenger
    const response = await fetch(`${FACEBOOK_GRAPH_API}/me/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipient: { id: recipientIgsid },
        message: { text: messageText },
        messaging_type: 'RESPONSE',
        access_token: accessToken,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || `Instagram API error: ${response.status}`);
    }

    // Log the outbound Instagram message event
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_instagram', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.INSTAGRAM_DM,
        recipientIgsid,
        text: messageText,
        messageId: data.message_id,
        recipientId: data.recipient_id,
      }),
    ]);

    logger.debug('Instagram message sent successfully', { messageId: data.message_id });

    return {
      success: true,
      messageId: data.message_id,
      eventId,
    };
  } catch (error) {
    // Log the failed attempt
    await query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
      VALUES ($1, $2, $3, $4, 'outbound_instagram', $5)
    `, [
      eventId,
      restaurantId,
      conversationId || null,
      contactId || null,
      JSON.stringify({
        channel: CHANNELS.INSTAGRAM_DM,
        recipientIgsid,
        text: messageText,
        error: error.message,
        status: 'failed',
      }),
    ]);

    logger.error('Instagram message send failed', { recipientIgsid, error: error.message });
    captureException(error, { service: 'messaging', method: 'sendInstagramMessage', recipientIgsid, restaurantId });

    return {
      success: false,
      error: error.message,
      eventId,
    };
  }
}

/**
 * Determine the channel type from a recipient identifier.
 * SMS: E.164 phone numbers start with +
 * Facebook/Instagram: PSIDs are numeric strings
 *
 * @param {string} identifier - The recipient identifier
 * @returns {string|null} The channel type or null if unknown
 */
export function detectChannelFromIdentifier(identifier) {
  if (!identifier || typeof identifier !== 'string') {
    return null;
  }

  // E.164 phone numbers start with +
  if (identifier.startsWith('+')) {
    return CHANNELS.SMS;
  }

  // PSIDs are numeric (this is a heuristic - in practice you'd store the channel with the contact)
  if (/^\d+$/.test(identifier)) {
    // Could be Facebook or Instagram - would need additional context
    return null;
  }

  return null;
}

/**
 * Validate that required configuration exists for a channel.
 *
 * @param {string} channel - The messaging channel to validate
 * @returns {{valid: boolean, missingConfig?: string[]}}
 */
export function validateChannelConfig(channel) {
  const missing = [];

  switch (channel) {
    case CHANNELS.SMS:
      if (!process.env.TWILIO_ACCOUNT_SID) missing.push('TWILIO_ACCOUNT_SID');
      if (!process.env.TWILIO_AUTH_TOKEN) missing.push('TWILIO_AUTH_TOKEN');
      break;

    case CHANNELS.FACEBOOK_MESSENGER:
    case CHANNELS.INSTAGRAM_DM:
      if (!process.env.FACEBOOK_PAGE_ACCESS_TOKEN) missing.push('FACEBOOK_PAGE_ACCESS_TOKEN');
      break;

    default:
      return {
        valid: false,
        missingConfig: [`Unknown channel: ${channel}`],
      };
  }

  return {
    valid: missing.length === 0,
    missingConfig: missing.length > 0 ? missing : undefined,
  };
}

export default {
  CHANNELS,
  sendMessage,
  receiveMessage,
  detectChannelFromIdentifier,
  validateChannelConfig,
};
