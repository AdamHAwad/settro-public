/**
 * Instagram DM Service
 *
 * Handles sending direct messages via Instagram Graph API.
 */

import logger from '../lib/logger.js';

/**
 * Instagram Graph API base URL
 */
const INSTAGRAM_GRAPH_API = 'https://graph.instagram.com/v24.0';

/**
 * Send a direct message via Instagram Graph API.
 *
 * Instagram API with Instagram Login uses:
 * POST https://graph.instagram.com/v24.0/me/messages
 * with Authorization: Bearer <instagram_user_access_token>
 *
 * Requirements:
 * - Instagram Business or Creator account
 * - Valid Instagram User access token with instagram_business_manage_messages permission
 * - Recipient must have initiated conversation within 24-hour window (standard messaging)
 *   or be within 7-day window for human agent responses
 *
 * @param {string} accessToken - Instagram User access token
 * @param {string} recipientId - Instagram-scoped ID (IGSID) of the recipient
 * @param {string} text - Message text to send
 * @returns {Promise<{success: boolean, messageId?: string, recipientId?: string, error?: string}>}
 */
export async function sendDirectMessage(accessToken, recipientId, text) {
  if (!accessToken) {
    return {
      success: false,
      error: 'Access token is required',
    };
  }

  if (!recipientId) {
    return {
      success: false,
      error: 'Recipient ID is required',
    };
  }

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return {
      success: false,
      error: 'Message text is required and must be a non-empty string',
    };
  }

  // Instagram Messaging API text limit: 1000 bytes.
  if (Buffer.byteLength(text, 'utf8') > 1000) {
    return {
      success: false,
      error: 'Message text exceeds maximum length of 1000 bytes',
    };
  }

  logger.info('Sending Instagram DM', {
    recipientId,
    textLength: text.length,
  });

  try {
    const response = await fetch(`${INSTAGRAM_GRAPH_API}/me/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        message: { text },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const errorMessage = data.error?.message || `Instagram API error: ${response.status}`;
      logger.error('Instagram DM send failed', {
        recipientId,
        status: response.status,
        error: errorMessage,
        errorCode: data.error?.code,
        errorSubcode: data.error?.error_subcode,
      });

      return {
        success: false,
        error: errorMessage,
        errorCode: data.error?.code,
        errorSubcode: data.error?.error_subcode,
      };
    }

    logger.debug('Instagram DM sent successfully', {
      messageId: data.message_id,
      recipientId: data.recipient_id,
    });

    return {
      success: true,
      messageId: data.message_id,
      recipientId: data.recipient_id,
    };
  } catch (error) {
    logger.error('Instagram DM send error', {
      recipientId,
      error: error.message,
    });

    return {
      success: false,
      error: error.message,
    };
  }
}

export default {
  sendDirectMessage,
};
