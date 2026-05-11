/**
 * Unit Tests: Facebook Messenger Service
 *
 * Tests the Facebook Messenger service methods for sending text messages and quick replies.
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';

describe('Facebook Messenger Service', () => {
  let originalFetch;
  let mockFetch;

  beforeEach(() => {
    // Save original fetch
    originalFetch = global.fetch;
    // Create mock fetch
    mockFetch = mock.fn();
    global.fetch = mockFetch;
  });

  afterEach(() => {
    // Restore original fetch
    global.fetch = originalFetch;
  });

  describe('sendTextMessage', () => {
    it('should export sendTextMessage function', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');
      assert.strictEqual(typeof sendTextMessage, 'function');
    });

    it('should return error when pageAccessToken is missing', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      const result = await sendTextMessage(null, '123456789', 'Hello');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Page access token'));
    });

    it('should return error when recipientId is missing', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      const result = await sendTextMessage('token123', null, 'Hello');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Recipient ID'));
    });

    it('should return error when text is missing', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      const result = await sendTextMessage('token123', '123456789', null);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Message text is required'));
    });

    it('should return error when text exceeds 2000 characters', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      const longText = 'a'.repeat(2001);
      const result = await sendTextMessage('token123', '123456789', longText);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('2000 characters'));
    });

    it('should send text message successfully', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            message_id: 'mid.123456',
            recipient_id: '123456789',
          }),
        })
      );

      const result = await sendTextMessage('token123', '123456789', 'Hello, World!');

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.messageId, 'mid.123456');
      assert.strictEqual(result.recipientId, '123456789');

      // Verify fetch was called with correct parameters
      const fetchCall = mockFetch.mock.calls[0];
      assert.ok(fetchCall.arguments[0].includes('/me/messages'));
      assert.strictEqual(fetchCall.arguments[1].method, 'POST');

      const body = JSON.parse(fetchCall.arguments[1].body);
      assert.strictEqual(body.recipient.id, '123456789');
      assert.strictEqual(body.message.text, 'Hello, World!');
      assert.strictEqual(body.messaging_type, 'RESPONSE');
      assert.strictEqual(body.access_token, 'token123');
    });

    it('should handle API error response', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({
          ok: false,
          status: 400,
          json: () => Promise.resolve({
            error: {
              message: 'Invalid OAuth access token',
            },
          }),
        })
      );

      const result = await sendTextMessage('invalid_token', '123456789', 'Hello');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Invalid OAuth access token'));
    });

    it('should handle network error', async () => {
      const { sendTextMessage } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.reject(new Error('Network error'))
      );

      const result = await sendTextMessage('token123', '123456789', 'Hello');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Network error'));
    });
  });

  describe('sendQuickReplies', () => {
    it('should export sendQuickReplies function', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');
      assert.strictEqual(typeof sendQuickReplies, 'function');
    });

    it('should return error when pageAccessToken is missing', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies(null, '123456789', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Page access token'));
    });

    it('should return error when recipientId is missing', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies('token123', null, 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Recipient ID'));
    });

    it('should return error when text is missing', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies('token123', '123456789', null, replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Message text is required'));
    });

    it('should return error when text exceeds 2000 characters', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const longText = 'a'.repeat(2001);
      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies('token123', '123456789', longText, replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('2000 characters'));
    });

    it('should return error when replies array is empty', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const result = await sendQuickReplies('token123', '123456789', 'Choose:', []);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('At least one quick reply'));
    });

    it('should return error when replies is not an array', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const result = await sendQuickReplies('token123', '123456789', 'Choose:', 'not an array');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('At least one quick reply'));
    });

    it('should return error when replies exceed 13', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = Array.from({ length: 14 }, (_, i) => ({
        title: `Option ${i}`,
        payload: `OPTION_${i}`,
      }));
      const result = await sendQuickReplies('token123', '123456789', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Maximum of 13'));
    });

    it('should return error when reply is missing title', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = [{ payload: 'YES' }];
      const result = await sendQuickReplies('token123', '123456789', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('must have a title'));
    });

    it('should return error when reply is missing payload', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      const replies = [{ title: 'Yes' }];
      const result = await sendQuickReplies('token123', '123456789', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('must have a payload'));
    });

    it('should send quick replies successfully', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            message_id: 'mid.789012',
            recipient_id: '123456789',
          }),
        })
      );

      const replies = [
        { title: 'Yes', payload: 'YES' },
        { title: 'No', payload: 'NO' },
      ];
      const result = await sendQuickReplies('token123', '123456789', 'Do you agree?', replies);

      assert.strictEqual(result.success, true);
      assert.strictEqual(result.messageId, 'mid.789012');
      assert.strictEqual(result.recipientId, '123456789');

      // Verify fetch was called with correct parameters
      const fetchCall = mockFetch.mock.calls[0];
      const body = JSON.parse(fetchCall.arguments[1].body);

      assert.strictEqual(body.recipient.id, '123456789');
      assert.strictEqual(body.message.text, 'Do you agree?');
      assert.strictEqual(body.message.quick_replies.length, 2);
      assert.strictEqual(body.message.quick_replies[0].content_type, 'text');
      assert.strictEqual(body.message.quick_replies[0].title, 'Yes');
      assert.strictEqual(body.message.quick_replies[0].payload, 'YES');
      assert.strictEqual(body.message.quick_replies[1].title, 'No');
      assert.strictEqual(body.message.quick_replies[1].payload, 'NO');
    });

    it('should include image_url when provided', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            message_id: 'mid.789012',
            recipient_id: '123456789',
          }),
        })
      );

      const replies = [
        { title: 'Red', payload: 'RED', image_url: 'http://example.com/red.png' },
      ];
      const result = await sendQuickReplies('token123', '123456789', 'Pick a color:', replies);

      assert.strictEqual(result.success, true);

      const fetchCall = mockFetch.mock.calls[0];
      const body = JSON.parse(fetchCall.arguments[1].body);

      assert.strictEqual(body.message.quick_replies[0].image_url, 'http://example.com/red.png');
    });

    it('should handle API error response', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({
          ok: false,
          status: 400,
          json: () => Promise.resolve({
            error: {
              message: 'Invalid recipient',
            },
          }),
        })
      );

      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies('token123', 'invalid_id', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Invalid recipient'));
    });

    it('should handle network error', async () => {
      const { sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      mockFetch.mock.mockImplementation(() =>
        Promise.reject(new Error('Connection refused'))
      );

      const replies = [{ title: 'Yes', payload: 'YES' }];
      const result = await sendQuickReplies('token123', '123456789', 'Choose:', replies);

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Connection refused'));
    });
  });

  describe('Module exports', () => {
    it('should export default object with all functions', async () => {
      const facebookMessenger = await import('../../src/services/facebook-messenger.js');

      assert.ok(facebookMessenger.default);
      assert.strictEqual(typeof facebookMessenger.default.sendTextMessage, 'function');
      assert.strictEqual(typeof facebookMessenger.default.sendQuickReplies, 'function');
    });

    it('should export named exports', async () => {
      const { sendTextMessage, sendQuickReplies } = await import('../../src/services/facebook-messenger.js');

      assert.strictEqual(typeof sendTextMessage, 'function');
      assert.strictEqual(typeof sendQuickReplies, 'function');
    });
  });
});
