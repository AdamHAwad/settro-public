/**
 * Unit Tests: Unified Messaging Service
 *
 * Tests the unified messaging interface for SMS, Facebook Messenger, and Instagram DM.
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';

describe('Unified Messaging Service', () => {
  let originalEnv;

  beforeEach(() => {
    // Save original env
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    // Restore original env
    process.env = originalEnv;
  });

  describe('CHANNELS constant', () => {
    it('should export channel constants', async () => {
      const { CHANNELS } = await import('../../src/services/messaging.js');

      assert.strictEqual(CHANNELS.SMS, 'sms');
      assert.strictEqual(CHANNELS.FACEBOOK_MESSENGER, 'facebook_messenger');
      assert.strictEqual(CHANNELS.INSTAGRAM_DM, 'instagram_dm');
    });
  });

  describe('detectChannelFromIdentifier', () => {
    it('should detect SMS channel from E.164 phone number', async () => {
      const { detectChannelFromIdentifier, CHANNELS } = await import('../../src/services/messaging.js');

      assert.strictEqual(detectChannelFromIdentifier('+15551234567'), CHANNELS.SMS);
      assert.strictEqual(detectChannelFromIdentifier('+1234567890'), CHANNELS.SMS);
    });

    it('should return null for numeric identifiers (ambiguous PSID)', async () => {
      const { detectChannelFromIdentifier } = await import('../../src/services/messaging.js');

      // PSIDs are numeric strings - could be Facebook or Instagram
      assert.strictEqual(detectChannelFromIdentifier('1234567890123456'), null);
    });

    it('should return null for invalid inputs', async () => {
      const { detectChannelFromIdentifier } = await import('../../src/services/messaging.js');

      assert.strictEqual(detectChannelFromIdentifier(null), null);
      assert.strictEqual(detectChannelFromIdentifier(undefined), null);
      assert.strictEqual(detectChannelFromIdentifier(''), null);
      assert.strictEqual(detectChannelFromIdentifier(123), null);
    });
  });

  describe('validateChannelConfig', () => {
    it('should return invalid for SMS when Twilio credentials are missing', async () => {
      const { validateChannelConfig, CHANNELS } = await import('../../src/services/messaging.js');

      // Clear Twilio env vars
      delete process.env.TWILIO_ACCOUNT_SID;
      delete process.env.TWILIO_AUTH_TOKEN;

      const result = validateChannelConfig(CHANNELS.SMS);

      assert.strictEqual(result.valid, false);
      assert.ok(result.missingConfig.includes('TWILIO_ACCOUNT_SID'));
      assert.ok(result.missingConfig.includes('TWILIO_AUTH_TOKEN'));
    });

    it('should return valid for SMS when Twilio credentials are present', async () => {
      const { validateChannelConfig, CHANNELS } = await import('../../src/services/messaging.js');

      // Set Twilio env vars
      process.env.TWILIO_ACCOUNT_SID = 'test_sid';
      process.env.TWILIO_AUTH_TOKEN = 'test_token';

      const result = validateChannelConfig(CHANNELS.SMS);

      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.missingConfig, undefined);
    });

    it('should return invalid for Facebook Messenger when token is missing', async () => {
      const { validateChannelConfig, CHANNELS } = await import('../../src/services/messaging.js');

      delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

      const result = validateChannelConfig(CHANNELS.FACEBOOK_MESSENGER);

      assert.strictEqual(result.valid, false);
      assert.ok(result.missingConfig.includes('FACEBOOK_PAGE_ACCESS_TOKEN'));
    });

    it('should return valid for Facebook Messenger when token is present', async () => {
      const { validateChannelConfig, CHANNELS } = await import('../../src/services/messaging.js');

      process.env.FACEBOOK_PAGE_ACCESS_TOKEN = 'test_token';

      const result = validateChannelConfig(CHANNELS.FACEBOOK_MESSENGER);

      assert.strictEqual(result.valid, true);
    });

    it('should return invalid for Instagram DM when token is missing', async () => {
      const { validateChannelConfig, CHANNELS } = await import('../../src/services/messaging.js');

      delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

      const result = validateChannelConfig(CHANNELS.INSTAGRAM_DM);

      assert.strictEqual(result.valid, false);
      assert.ok(result.missingConfig.includes('FACEBOOK_PAGE_ACCESS_TOKEN'));
    });

    it('should return invalid for unknown channel', async () => {
      const { validateChannelConfig } = await import('../../src/services/messaging.js');

      const result = validateChannelConfig('unknown_channel');

      assert.strictEqual(result.valid, false);
      assert.ok(result.missingConfig[0].includes('Unknown channel'));
    });
  });

  describe('sendMessage interface', () => {
    it('should export sendMessage function', async () => {
      const { sendMessage } = await import('../../src/services/messaging.js');

      assert.strictEqual(typeof sendMessage, 'function');
    });

    it('should return error for unknown channel', async () => {
      const { sendMessage } = await import('../../src/services/messaging.js');

      const result = await sendMessage('unknown_channel', 'recipient', 'message');

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('Unknown channel'));
    });

    it('should return error for SMS without from number', async () => {
      const { sendMessage, CHANNELS } = await import('../../src/services/messaging.js');

      // Set Twilio credentials but don't provide 'from' number
      process.env.TWILIO_ACCOUNT_SID = 'test_sid';
      process.env.TWILIO_AUTH_TOKEN = 'test_token';

      const result = await sendMessage(CHANNELS.SMS, '+15551234567', 'test message', {});

      assert.strictEqual(result.success, false);
      assert.ok(result.error.includes('from'));
    });
  });

  describe('receiveMessage interface', () => {
    it('should export receiveMessage function', async () => {
      const { receiveMessage } = await import('../../src/services/messaging.js');

      assert.strictEqual(typeof receiveMessage, 'function');
    });
  });

  describe('Module exports', () => {
    it('should export default object with all functions', async () => {
      const messaging = await import('../../src/services/messaging.js');

      assert.ok(messaging.default);
      assert.strictEqual(typeof messaging.default.sendMessage, 'function');
      assert.strictEqual(typeof messaging.default.receiveMessage, 'function');
      assert.strictEqual(typeof messaging.default.detectChannelFromIdentifier, 'function');
      assert.strictEqual(typeof messaging.default.validateChannelConfig, 'function');
      assert.ok(messaging.default.CHANNELS);
    });

    it('should export named exports', async () => {
      const { sendMessage, receiveMessage, CHANNELS, detectChannelFromIdentifier, validateChannelConfig } = await import('../../src/services/messaging.js');

      assert.strictEqual(typeof sendMessage, 'function');
      assert.strictEqual(typeof receiveMessage, 'function');
      assert.ok(CHANNELS);
      assert.strictEqual(typeof detectChannelFromIdentifier, 'function');
      assert.strictEqual(typeof validateChannelConfig, 'function');
    });
  });

  describe('Channel constants validation', () => {
    it('should have unique channel values', async () => {
      const { CHANNELS } = await import('../../src/services/messaging.js');

      const values = Object.values(CHANNELS);
      const uniqueValues = new Set(values);

      assert.strictEqual(values.length, uniqueValues.size, 'All channel values should be unique');
    });

    it('should have lowercase channel values', async () => {
      const { CHANNELS } = await import('../../src/services/messaging.js');

      for (const [key, value] of Object.entries(CHANNELS)) {
        assert.strictEqual(value, value.toLowerCase(), `Channel ${key} should have lowercase value`);
      }
    });
  });
});
