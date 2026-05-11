/**
 * SMS Service
 *
 * Handles sending SMS messages and logging events.
 */

import twilio from 'twilio';
import { query } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';
import logger from '../lib/logger.js';

let twilioClient = null;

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
 * Format message body with restaurant signature and optional opt-out text.
 *
 * @param {string} body - Original message body
 * @param {string} restaurantName - Name of the restaurant
 * @param {number} outboundCount - Number of outbound messages already sent in this conversation
 * @returns {string} - Formatted message with signature
 */
export function formatMessageBody(body, restaurantName, outboundCount = 0) {
  // Add signature: blank line + "- [Restaurant Name] AI"
  let formattedBody = `${body}\n\n- ${restaurantName} AI`;

  // Add "Reply BYE to cancel." every 8 messages (1st, 9th, 17th, etc.)
  // outboundCount is the count BEFORE this message, so 0 means this is the 1st message
  if (outboundCount % 8 === 0) {
    formattedBody += '\nReply BYE to cancel.';
  }

  return formattedBody;
}

/**
 * Get the count of outbound SMS messages in a conversation.
 *
 * @param {string} conversationId - Conversation UUID
 * @returns {Promise<number>} - Count of outbound messages
 */
export async function getOutboundMessageCount(conversationId) {
  if (!conversationId) return 0;

  const result = await query(`
    SELECT COUNT(*) as count FROM events
    WHERE conversation_id = $1 AND type = 'outbound_sms'
  `, [conversationId]);

  return parseInt(result.rows[0]?.count || '0', 10);
}

/**
 * Send an SMS message and log the event.
 *
 * @param {object} params
 * @param {string} params.to - Recipient phone (E.164)
 * @param {string} params.from - Sender phone (E.164)
 * @param {string} params.body - Message body
 * @param {string} params.restaurantId - Restaurant UUID
 * @param {string} params.conversationId - Conversation UUID (optional)
 * @param {string} params.contactId - Contact UUID (optional)
 * @returns {Promise<{success: boolean, messageSid?: string, error?: string}>}
 */
export async function sendSms({ to, from, body, restaurantId, conversationId, contactId }) {
  const eventId = uuidv4();

  if (restaurantId) {
    const restaurantResult = await query(
      'SELECT twilio_number_status FROM restaurants WHERE id = $1 LIMIT 1',
      [restaurantId],
    );
    const twilioNumberStatus = restaurantResult.rows?.[0]?.twilio_number_status || 'not_configured';
    if (twilioNumberStatus !== 'active') {
      logger.warn('SMS send skipped because Twilio number is not active', {
        restaurantId,
        conversationId,
        contactId,
        to,
        twilioNumberStatus,
        eventId,
      });
      return {
        success: false,
        error: `SMS sending is disabled while Twilio number status is '${twilioNumberStatus}'`,
        eventId,
      };
    }
  }

  try {
    const client = getTwilioClient();

    const message = await client.messages.create({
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
        messageSid: message.sid,
        to,
        from,
        body,
        status: message.status,
      }),
    ]);

    return {
      success: true,
      messageSid: message.sid,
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
        to,
        from,
        body,
        error: error.message,
        status: 'failed',
      }),
    ]);

    return {
      success: false,
      error: error.message,
      eventId,
    };
  }
}

/**
 * Send SMS without Twilio (for testing/simulation mode).
 */
export async function sendSmsSimulated({ to, from, body, restaurantId, conversationId, contactId }) {
  const eventId = uuidv4();
  const messageSid = `SIM_${uuidv4().slice(0, 8)}`;

  logger.info('Sending simulated SMS', {
    restaurantId,
    conversationId,
    contactId,
    to,
    from: from || null,
    eventId,
    messageSid,
  });

  await query(`
    INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
    VALUES ($1, $2, $3, $4, 'outbound_sms', $5)
  `, [
    eventId,
    restaurantId,
    conversationId || null,
    contactId || null,
    JSON.stringify({
      messageSid,
      to,
      from,
      body,
      status: 'simulated',
    }),
  ]);

  return {
    success: true,
    messageSid,
    eventId,
    simulated: true,
  };
}

export default {
  sendSms,
  sendSmsSimulated,
  formatMessageBody,
  getOutboundMessageCount,
};
