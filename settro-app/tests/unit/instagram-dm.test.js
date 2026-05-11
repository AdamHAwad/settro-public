/**
 * Unit Tests: Instagram DM Service
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';
import { sendDirectMessage } from '../../src/services/instagram-dm.js';

describe('Instagram DM Service', () => {
  let originalFetch;

  beforeEach(() => {
    originalFetch = global.fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('sendDirectMessage', () => {
    it('should return error when access token is missing', async () => {
      const result = await sendDirectMessage(null, 'recipient123', 'Hello');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Access token is required');
    });

    it('should return error when access token is empty string', async () => {
      const result = await sendDirectMessage('', 'recipient123', 'Hello');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Access token is required');
    });

    it('should return error when recipient ID is missing', async () => {
      const result = await sendDirectMessage('valid_token', null, 'Hello');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Recipient ID is required');
    });

    it('should return error when recipient ID is empty string', async () => {
      const result = await sendDirectMessage('valid_token', '', 'Hello');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Recipient ID is required');
    });

    it('should return error when message text is missing', async () => {
      const result = await sendDirectMessage('valid_token', 'recipient123', null);

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Message text is required and must be a non-empty string');
    });

    it('should return error when message text is empty string', async () => {
      const result = await sendDirectMessage('valid_token', 'recipient123', '');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Message text is required and must be a non-empty string');
    });

    it('should return error when message text is whitespace only', async () => {
      const result = await sendDirectMessage('valid_token', 'recipient123', '   ');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Message text is required and must be a non-empty string');
    });

    it('should return error when message text is not a string', async () => {
      const result = await sendDirectMessage('valid_token', 'recipient123', 12345);

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Message text is required and must be a non-empty string');
    });

    it('should send message successfully', async () => {
      global.fetch = mock.fn(async () => ({
        ok: true,
        json: async () => ({
          message_id: 'mid.123456789',
          recipient_id: 'recipient123',
        }),
      }));

      const result = await sendDirectMessage('valid_token', 'recipient123', 'Hello!');

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.messageId, 'mid.123456789');
      assert.strictEqual(result.recipientId, 'recipient123');

      // Verify fetch was called with correct parameters
      assert.strictEqual(global.fetch.mock.calls.length, 1);
      const [url, options] = global.fetch.mock.calls[0].arguments;
      assert.strictEqual(url, 'https://graph.instagram.com/v24.0/me/messages');
      assert.strictEqual(options.method, 'POST');
      assert.strictEqual(options.headers['Content-Type'], 'application/json');
      assert.strictEqual(options.headers.Authorization, 'Bearer valid_token');

      const body = JSON.parse(options.body);
      assert.deepStrictEqual(body.recipient, { id: 'recipient123' });
      assert.deepStrictEqual(body.message, { text: 'Hello!' });
      assert.strictEqual(body.messaging_type, undefined);
      assert.strictEqual(body.access_token, undefined);
    });

    it('should handle Instagram API error response', async () => {
      global.fetch = mock.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            message: 'Invalid recipient',
            code: 100,
            error_subcode: 2018109,
          },
        }),
      }));

      const result = await sendDirectMessage('valid_token', 'invalid_recipient', 'Hello!');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Invalid recipient');
      assert.strictEqual(result.errorCode, 100);
      assert.strictEqual(result.errorSubcode, 2018109);
    });

    it('should handle Instagram API error without message', async () => {
      global.fetch = mock.fn(async () => ({
        ok: false,
        status: 500,
        json: async () => ({}),
      }));

      const result = await sendDirectMessage('valid_token', 'recipient123', 'Hello!');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Instagram API error: 500');
    });

    it('should handle network errors', async () => {
      global.fetch = mock.fn(async () => {
        throw new Error('Network request failed');
      });

      const result = await sendDirectMessage('valid_token', 'recipient123', 'Hello!');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Network request failed');
    });

    it('should handle JSON parse errors', async () => {
      global.fetch = mock.fn(async () => ({
        ok: true,
        json: async () => {
          throw new Error('Unexpected token');
        },
      }));

      const result = await sendDirectMessage('valid_token', 'recipient123', 'Hello!');

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Unexpected token');
    });

    it('should return error when message exceeds 1000 bytes', async () => {
      const tooLong = 'a'.repeat(1001);
      const result = await sendDirectMessage('valid_token', 'recipient123', tooLong);

      assert.strictEqual(result.success, false);
      assert.strictEqual(result.error, 'Message text exceeds maximum length of 1000 bytes');
    });
  });
});
