import axios, { AxiosError } from 'axios';
import crypto from 'crypto';
import { config } from '../config';
import { logger } from '../lib/logger';
import type { InstagramWebhookPayload } from '../types';

interface SendMessageParams {
  recipientId: string;
  text: string;
  accessToken: string;
}

interface SendMessageResponse {
  recipient_id: string;
  message_id: string;
}

export class InstagramService {
  private readonly apiVersion = 'v24.0';
  private readonly baseUrl = `https://graph.instagram.com/${this.apiVersion}`;

  /**
   * Verify webhook request signature from Instagram
   */
  verifyWebhookSignature(payload: string, signature: string): boolean {
    const expectedSignature = crypto
      .createHmac('sha256', config.instagram.appSecret)
      .update(payload)
      .digest('hex');

    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(`sha256=${expectedSignature}`)
    );
  }

  /**
   * Fetch Instagram account details using an access token.
   * Returns both the app-scoped user ID and the Instagram account ID used by webhooks.
   */
  async getAccountDetails(accessToken: string): Promise<{
    appScopedId: string;
    instagramAccountId: string;
    username: string;
    accountType?: string;
  } | null> {
    try {
      const response = await axios.get(
        `${this.baseUrl}/me`,
        {
          params: {
            fields: 'id,user_id,username,account_type',
            access_token: accessToken,
          },
        }
      );

      const data = Array.isArray(response.data?.data)
        ? response.data.data[0]
        : response.data;

      if (!data) {
        logger.warn('Instagram account details response was empty');
        return null;
      }

      const appScopedId: string | undefined = data.id;
      const instagramAccountId: string | undefined = data.user_id ?? data.id;
      const username: string | undefined = data.username;

      if (!appScopedId || !instagramAccountId) {
        logger.warn({ data }, 'Instagram account details missing expected identifiers');
        return null;
      }

      return {
        appScopedId: appScopedId.toString(),
        instagramAccountId: instagramAccountId.toString(),
        username: username || `ig_user_${instagramAccountId}`,
        accountType: data.account_type,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        logger.error({
          error: error.response?.data,
          status: error.response?.status,
        }, 'Failed to fetch Instagram account details');
      } else {
        logger.error({ error }, 'Failed to fetch Instagram account details');
      }
      return null;
    }
  }

  /**
   * Send a DM to an Instagram user
   */
  async sendMessage(params: SendMessageParams): Promise<SendMessageResponse> {
    const { recipientId, text, accessToken } = params;

    try {
      logger.info({
        recipientId,
        textLength: text.length,
      }, 'Sending Instagram message');

      const response = await axios.post(
        `${this.baseUrl}/me/messages`,
        {
          recipient: { id: recipientId },
          message: { text },
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          params: {
            access_token: accessToken,
          },
        }
      );

      logger.info({
        recipientId,
        messageId: response.data.message_id,
      }, 'Instagram message sent successfully');

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError;
        logger.error({
          error: axiosError.response?.data,
          status: axiosError.response?.status,
          recipientId,
        }, 'Failed to send Instagram message');

          // Handle specific Instagram API errors
        const errorData = axiosError.response?.data as any;
        const errorCode = errorData?.error?.code;

        // Handle rate limiting (error code 80004 or 190 with specific message, or 429 status)
        if (axiosError.response?.status === 429 || errorCode === 80004) {
          throw new Error('RATE_LIMIT_EXCEEDED');
        }

        // Handle invalid/expired token (error code 190)
        if (errorCode === 190 || axiosError.response?.status === 401 || axiosError.response?.status === 403) {
          throw new Error('INVALID_ACCESS_TOKEN');
        }

        // Handle user blocked bot (error code 10)
        if (errorCode === 10) {
          throw new Error('USER_BLOCKED_BOT');
        }

        // Handle messaging not available (error code 36103)
        if (errorCode === 36103) {
          throw new Error('MESSAGING_NOT_AVAILABLE');
        }
      }

      throw error;
    }
  }

  /**
   * Parse and validate Instagram webhook payload
   */
  parseWebhookPayload(body: unknown): InstagramWebhookPayload | null {
    try {
      const payload = body as InstagramWebhookPayload;

      if (payload.object !== 'instagram') {
        logger.warn({ payload }, 'Invalid webhook object type');
        return null;
      }

      if (!payload.entry || !Array.isArray(payload.entry)) {
        logger.warn({ payload }, 'Invalid webhook entry format');
        return null;
      }

      return payload;
    } catch (error) {
      logger.error({ error, body }, 'Failed to parse webhook payload');
      return null;
    }
  }

  /**
   * Extract messages from webhook payload
   */
  extractMessages(payload: InstagramWebhookPayload) {
    const messages: Array<{
      senderId: string;
      recipientId: string;
      messageId: string;
      text: string;
      timestamp: Date;
    }> = [];

    for (const entry of payload.entry) {
      if (!entry.messaging) continue;

      for (const event of entry.messaging) {
        if (event.message?.text) {
          messages.push({
            senderId: event.sender.id,
            recipientId: event.recipient.id,
            messageId: event.message.mid,
            text: event.message.text,
            timestamp: new Date(event.timestamp),
          });
        }
      }
    }

    return messages;
  }

  /**
   * Get user profile information
   * Note: Instagram API does not provide profile_picture_url for users in DM conversations
   */
  async getUserProfile(userId: string, accessToken: string) {
    try {
      const response = await axios.get(
        `${this.baseUrl}/${userId}`,
        {
          params: {
            fields: 'id,username,name',
            access_token: accessToken,
          },
        }
      );

      return response.data;
    } catch (error) {
      logger.error({ error, userId }, 'Failed to fetch user profile');
      return null;
    }
  }

  /**
   * Mark message as seen
   */
  async markAsSeen(senderId: string, accessToken: string): Promise<void> {
    try {
      await axios.post(
        `${this.baseUrl}/me/messages`,
        {
          recipient: { id: senderId },
          sender_action: 'mark_seen',
        },
        {
          params: {
            access_token: accessToken,
          },
        }
      );
    } catch (error) {
      logger.error({ error, senderId }, 'Failed to mark message as seen');
      // Non-critical, don't throw
    }
  }

  /**
   * Send typing indicator
   */
  async sendTypingIndicator(recipientId: string, accessToken: string): Promise<void> {
    try {
      await axios.post(
        `${this.baseUrl}/me/messages`,
        {
          recipient: { id: recipientId },
          sender_action: 'typing_on',
        },
        {
          params: {
            access_token: accessToken,
          },
        }
      );
    } catch (error) {
      logger.error({ error, recipientId }, 'Failed to send typing indicator');
      // Non-critical, don't throw
    }
  }
}

export const instagramService = new InstagramService();
