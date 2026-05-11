import crypto from 'crypto';
import axios from 'axios';
import { instagramService } from '../../services/instagram';
import { inboundMessageFixture } from '../fixtures/instagram-webhook';

describe('InstagramService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('parseWebhookPayload', () => {
    it('should parse valid Instagram webhook payload', () => {
      const result = instagramService.parseWebhookPayload(inboundMessageFixture);

      expect(result).not.toBeNull();
      expect(result?.object).toBe('instagram');
      expect(result?.entry).toHaveLength(1);
    });

    it('should return null for invalid payload', () => {
      const invalidPayload = { object: 'facebook', entry: [] };
      const result = instagramService.parseWebhookPayload(invalidPayload);

      expect(result).toBeNull();
    });

    it('should return null for missing entry', () => {
      const invalidPayload = { object: 'instagram' };
      const result = instagramService.parseWebhookPayload(invalidPayload);

      expect(result).toBeNull();
    });
  });

  describe('extractMessages', () => {
    it('should extract messages from webhook payload', () => {
      const messages = instagramService.extractMessages(inboundMessageFixture);

      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        senderId: 'user_instagram_id_123',
        recipientId: 'page_instagram_id_456',
        messageId: 'message_id_abc123',
        text: 'Hi, I saw your post about the new pizza menu. I want to order!',
      });
      expect(messages[0].timestamp).toBeInstanceOf(Date);
    });

    it('should return empty array for payload with no messages', () => {
      const emptyPayload = {
        object: 'instagram' as const,
        entry: [
          {
            id: '123',
            time: Date.now(),
            messaging: [],
          },
        ],
      };

      const messages = instagramService.extractMessages(emptyPayload);
      expect(messages).toHaveLength(0);
    });

    it('should handle payload with no messaging property', () => {
      const payload = {
        object: 'instagram' as const,
        entry: [
          {
            id: '123',
            time: Date.now(),
          },
        ],
      };

      const messages = instagramService.extractMessages(payload);
      expect(messages).toHaveLength(0);
    });
  });

  describe('verifyWebhookSignature', () => {
    it('should verify valid signature', () => {
      const payload = JSON.stringify({ test: 'data' });
      const digest = crypto
        .createHmac('sha256', process.env.IG_APP_SECRET!)
        .update(payload)
        .digest('hex');
      const signature = `sha256=${digest}`;

      const result = instagramService.verifyWebhookSignature(payload, signature);
      expect(result).toBe(true);
    });
  });

  describe('getAccountDetails', () => {
    it('should normalize Instagram account details', async () => {
      jest.spyOn(axios, 'get').mockResolvedValue({
        data: {
          id: 'app_scoped_user_123',
          user_id: 'instagram_account_456',
          username: 'riverside_diner',
          account_type: 'BUSINESS',
        },
      });

      const result = await instagramService.getAccountDetails('access-token');

      expect(result).toEqual({
        appScopedId: 'app_scoped_user_123',
        instagramAccountId: 'instagram_account_456',
        username: 'riverside_diner',
        accountType: 'BUSINESS',
      });
    });

    it('should return null when account identifiers are missing', async () => {
      jest.spyOn(axios, 'get').mockResolvedValue({ data: {} });

      await expect(instagramService.getAccountDetails('access-token')).resolves.toBeNull();
    });
  });

  describe('sendMessage', () => {
    it('should send a text message through Instagram', async () => {
      const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({
        data: {
          recipient_id: 'user_instagram_id_123',
          message_id: 'message_id_999',
        },
      });

      const result = await instagramService.sendMessage({
        recipientId: 'user_instagram_id_123',
        text: 'Your order link is ready.',
        accessToken: 'page-access-token',
      });

      expect(result).toEqual({
        recipient_id: 'user_instagram_id_123',
        message_id: 'message_id_999',
      });
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/me/messages'),
        {
          recipient: { id: 'user_instagram_id_123' },
          message: { text: 'Your order link is ready.' },
        },
        expect.objectContaining({
          params: { access_token: 'page-access-token' },
        })
      );
    });

    it('should map Instagram rate-limit errors', async () => {
      jest.spyOn(axios, 'isAxiosError').mockReturnValue(true);
      jest.spyOn(axios, 'post').mockRejectedValue({
        response: {
          status: 429,
          data: {
            error: { code: 80004 },
          },
        },
      });

      await expect(
        instagramService.sendMessage({
          recipientId: 'user_instagram_id_123',
          text: 'Your order link is ready.',
          accessToken: 'page-access-token',
        })
      ).rejects.toThrow('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('message actions', () => {
    it('should mark messages as seen without returning data', async () => {
      const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: {} });

      await expect(
        instagramService.markAsSeen('user_instagram_id_123', 'page-access-token')
      ).resolves.toBeUndefined();

      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/me/messages'),
        {
          recipient: { id: 'user_instagram_id_123' },
          sender_action: 'mark_seen',
        },
        { params: { access_token: 'page-access-token' } }
      );
    });

    it('should send typing indicators without returning data', async () => {
      const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: {} });

      await expect(
        instagramService.sendTypingIndicator('user_instagram_id_123', 'page-access-token')
      ).resolves.toBeUndefined();

      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/me/messages'),
        {
          recipient: { id: 'user_instagram_id_123' },
          sender_action: 'typing_on',
        },
        { params: { access_token: 'page-access-token' } }
      );
    });
  });
});
