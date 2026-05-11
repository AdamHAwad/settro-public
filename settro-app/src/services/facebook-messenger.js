/**
 * Facebook Messenger Service
 *
 * Handles sending messages via the Facebook Messenger Send API.
 * Provides methods for sending text messages and quick replies.
 */

import logger from '../lib/logger.js';

/**
 * Facebook Graph API base URL
 */
const FACEBOOK_GRAPH_API = 'https://graph.facebook.com/v18.0';

/**
 * Send a text message via Facebook Messenger.
 *
 * @param {string} pageAccessToken - The Facebook Page access token
 * @param {string} recipientId - The recipient's Page-Scoped ID (PSID)
 * @param {string} text - The message text to send (max 2000 characters)
 * @returns {Promise<{success: boolean, messageId?: string, recipientId?: string, error?: string}>}
 */
export async function sendTextMessage(pageAccessToken, recipientId, text) {
  if (!pageAccessToken) {
    return {
      success: false,
      error: 'Page access token is required',
    };
  }

  if (!recipientId) {
    return {
      success: false,
      error: 'Recipient ID is required',
    };
  }

  if (!text) {
    return {
      success: false,
      error: 'Message text is required',
    };
  }

  if (text.length > 2000) {
    return {
      success: false,
      error: 'Message text exceeds maximum length of 2000 characters',
    };
  }

  try {
    const requestPayload = {
      recipient: { id: recipientId },
      message: { text },
      messaging_type: 'RESPONSE',
      access_token: pageAccessToken,
    };

    logger.info('Facebook Messenger sending request', {
      recipientId,
      textLength: text.length,
      textPreview: text.substring(0, 100),
      hasAccessToken: !!pageAccessToken,
      accessTokenPrefix: pageAccessToken ? pageAccessToken.substring(0, 20) + '...' : 'NONE',
    });

    const response = await fetch(`${FACEBOOK_GRAPH_API}/me/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestPayload),
    });

    const data = await response.json();

    // Log the full response for debugging
    logger.info('Facebook Messenger API response', {
      recipientId,
      status: response.status,
      ok: response.ok,
      messageId: data.message_id,
      responseRecipientId: data.recipient_id,
      error: data.error,
    });

    if (!response.ok) {
      const errorMessage = data.error?.message || `Facebook API error: ${response.status}`;
      logger.error('Facebook Messenger sendTextMessage failed', {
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

    logger.info('Facebook Messenger text message sent successfully', {
      messageId: data.message_id,
      recipientId: data.recipient_id,
    });

    return {
      success: true,
      messageId: data.message_id,
      recipientId: data.recipient_id,
    };
  } catch (error) {
    logger.error('Facebook Messenger sendTextMessage error', {
      recipientId,
      error: error.message,
    });
    return {
      success: false,
      error: error.message,
    };
  }
}

/**
 * Send a message with quick replies via Facebook Messenger.
 *
 * Quick replies present buttons that the user can tap to respond.
 * When tapped, the button title is posted as a message.
 *
 * @param {string} pageAccessToken - The Facebook Page access token
 * @param {string} recipientId - The recipient's Page-Scoped ID (PSID)
 * @param {string} text - The message text to accompany the quick replies (max 2000 characters)
 * @param {Array<{title: string, payload: string, image_url?: string}>} replies - Array of quick reply options (max 13)
 * @returns {Promise<{success: boolean, messageId?: string, recipientId?: string, error?: string}>}
 */
export async function sendQuickReplies(pageAccessToken, recipientId, text, replies) {
  if (!pageAccessToken) {
    return {
      success: false,
      error: 'Page access token is required',
    };
  }

  if (!recipientId) {
    return {
      success: false,
      error: 'Recipient ID is required',
    };
  }

  if (!text) {
    return {
      success: false,
      error: 'Message text is required',
    };
  }

  if (text.length > 2000) {
    return {
      success: false,
      error: 'Message text exceeds maximum length of 2000 characters',
    };
  }

  if (!replies || !Array.isArray(replies) || replies.length === 0) {
    return {
      success: false,
      error: 'At least one quick reply is required',
    };
  }

  if (replies.length > 13) {
    return {
      success: false,
      error: 'Maximum of 13 quick replies allowed',
    };
  }

  // Validate and format quick replies
  const quickReplies = replies.map((reply) => {
    const quickReply = {
      content_type: 'text',
      title: reply.title,
      payload: reply.payload,
    };

    if (reply.image_url) {
      quickReply.image_url = reply.image_url;
    }

    return quickReply;
  });

  // Validate each quick reply has required fields
  for (const reply of quickReplies) {
    if (!reply.title) {
      return {
        success: false,
        error: 'Each quick reply must have a title',
      };
    }
    if (!reply.payload) {
      return {
        success: false,
        error: 'Each quick reply must have a payload',
      };
    }
  }

  try {
    const response = await fetch(`${FACEBOOK_GRAPH_API}/me/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        message: {
          text,
          quick_replies: quickReplies,
        },
        messaging_type: 'RESPONSE',
        access_token: pageAccessToken,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const errorMessage = data.error?.message || `Facebook API error: ${response.status}`;
      logger.error('Facebook Messenger sendQuickReplies failed', {
        recipientId,
        status: response.status,
        error: errorMessage,
      });
      return {
        success: false,
        error: errorMessage,
      };
    }

    logger.debug('Facebook Messenger quick replies sent', {
      messageId: data.message_id,
      recipientId: data.recipient_id,
      replyCount: quickReplies.length,
    });

    return {
      success: true,
      messageId: data.message_id,
      recipientId: data.recipient_id,
    };
  } catch (error) {
    logger.error('Facebook Messenger sendQuickReplies error', {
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
  sendTextMessage,
  sendQuickReplies,
};
