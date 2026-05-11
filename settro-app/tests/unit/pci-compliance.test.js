/**
 * Unit Tests: PCI Compliance Utilities
 *
 * Tests for the PCI-DSS compliant data handling functions.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';

// Set up required environment variables before importing the module
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key-for-testing-only-min-32-chars';
process.env.SUPABASE_URL = 'https://test-project.supabase.co';

import {
  maskCardNumber,
  sanitizeForLogging,
  createSafeErrorLog,
  encryptSensitiveData,
  decryptSensitiveData,
  isEncrypted,
  logPciAuditEvent,
  PCI_CONSTANTS,
} from '../../src/lib/pci-compliance.js';

describe('PCI Compliance Utilities', () => {
  describe('maskCardNumber', () => {
    it('should mask a valid card number showing only last 4 digits', () => {
      const result = maskCardNumber('4111111111111111');
      assert.strictEqual(result, '****-****-****-1111');
    });

    it('should handle card numbers with spaces', () => {
      const result = maskCardNumber('4111 1111 1111 1111');
      assert.strictEqual(result, '****-****-****-1111');
    });

    it('should handle card numbers with dashes', () => {
      const result = maskCardNumber('4111-1111-1111-1111');
      assert.strictEqual(result, '****-****-****-1111');
    });

    it('should return [INVALID] for cards with less than 4 digits', () => {
      const result = maskCardNumber('123');
      assert.strictEqual(result, '[INVALID]');
    });

    it('should return [INVALID] for empty input', () => {
      const result = maskCardNumber('');
      assert.strictEqual(result, '[INVALID]');
    });

    it('should return [INVALID] for null/undefined', () => {
      const result = maskCardNumber(null);
      assert.strictEqual(result, '[INVALID]');
    });
  });

  describe('sanitizeForLogging', () => {
    it('should redact card number field', () => {
      const input = { cardNumber: '4111111111111111', name: 'John Doe' };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.cardNumber, '[REDACTED]');
      assert.strictEqual(result.name, 'John Doe');
    });

    it('should redact CVV field', () => {
      const input = { cvc: '123', email: 'test@example.com' };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.cvc, '[REDACTED]');
      assert.strictEqual(result.email, 'test@example.com');
    });

    it('should redact expiration fields', () => {
      const input = { exp_month: '12', exp_year: '25', orderId: '123' };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.exp_month, '[REDACTED]');
      assert.strictEqual(result.exp_year, '[REDACTED]');
      assert.strictEqual(result.orderId, '123');
    });

    it('should redact encrypted_card field', () => {
      const input = { encrypted_card: 'base64encodeddata', status: 'success' };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.encrypted_card, '[REDACTED]');
      assert.strictEqual(result.status, 'success');
    });

    it('should redact API key fields', () => {
      const input = { api_key: 'secret-key', restaurant_id: '123' };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.api_key, '[REDACTED]');
      assert.strictEqual(result.restaurant_id, '123');
    });

    it('should handle nested objects', () => {
      const input = {
        order: {
          card: { number: '4111111111111111', cvc: '123' },
          total: 1000,
        },
      };
      const result = sanitizeForLogging(input);
      assert.strictEqual(result.order.card.number, '[REDACTED]');
      assert.strictEqual(result.order.card.cvc, '[REDACTED]');
      assert.strictEqual(result.order.total, 1000);
    });

    it('should handle arrays', () => {
      const input = [
        { cardNumber: '4111111111111111' },
        { cardNumber: '5500000000000004' },
      ];
      const result = sanitizeForLogging(input);
      assert.strictEqual(result[0].cardNumber, '[REDACTED]');
      assert.strictEqual(result[1].cardNumber, '[REDACTED]');
    });

    it('should handle null and undefined', () => {
      assert.strictEqual(sanitizeForLogging(null), null);
      assert.strictEqual(sanitizeForLogging(undefined), undefined);
    });

    it('should sanitize card numbers in strings', () => {
      const input = 'Card: 4111111111111111';
      const result = sanitizeForLogging(input);
      assert.strictEqual(result, 'Card: [REDACTED]');
    });
  });

  describe('createSafeErrorLog', () => {
    it('should sanitize error messages containing card data', () => {
      const error = new Error('Failed to process card 4111111111111111');
      const result = createSafeErrorLog(error);
      assert.ok(!result.message.includes('4111111111111111'));
      assert.ok(result.message.includes('[REDACTED]'));
    });

    it('should preserve error name and stack', () => {
      const error = new Error('Test error');
      error.name = 'TestError';
      const result = createSafeErrorLog(error);
      assert.strictEqual(result.name, 'TestError');
      assert.ok(result.stack);
    });

    it('should sanitize context object', () => {
      const error = new Error('Payment failed');
      const context = { cardNumber: '4111111111111111', orderId: '123' };
      const result = createSafeErrorLog(error, context);
      assert.strictEqual(result.context.cardNumber, '[REDACTED]');
      assert.strictEqual(result.context.orderId, '123');
    });

    it('should handle string errors', () => {
      const result = createSafeErrorLog('Card 4111111111111111 failed');
      assert.ok(!result.message.includes('4111111111111111'));
    });

    it('should handle object errors', () => {
      const result = createSafeErrorLog({ error: 'failed', cardNumber: '4111111111111111' });
      assert.ok(!result.message.includes('4111111111111111'));
    });
  });

  describe('encryptSensitiveData / decryptSensitiveData', () => {
    it('should encrypt and decrypt data successfully', () => {
      const plaintext = 'secret-api-key-12345';
      const encrypted = encryptSensitiveData(plaintext);
      const decrypted = decryptSensitiveData(encrypted);
      assert.strictEqual(decrypted, plaintext);
    });

    it('should produce different ciphertext for same plaintext (random IV)', () => {
      const plaintext = 'secret-api-key-12345';
      const encrypted1 = encryptSensitiveData(plaintext);
      const encrypted2 = encryptSensitiveData(plaintext);
      assert.notStrictEqual(encrypted1, encrypted2);
    });

    it('should return null/empty for null/empty input', () => {
      assert.strictEqual(encryptSensitiveData(null), null);
      assert.strictEqual(encryptSensitiveData(''), '');
      assert.strictEqual(decryptSensitiveData(null), null);
      assert.strictEqual(decryptSensitiveData(''), '');
    });

    it('should return plaintext as-is if not encrypted (migration support)', () => {
      const plaintext = 'plaintext-api-key';
      const result = decryptSensitiveData(plaintext);
      assert.strictEqual(result, plaintext);
    });

    it('should encrypt special characters correctly', () => {
      const plaintext = 'key-with-$pecial-chars!@#%^&*()';
      const encrypted = encryptSensitiveData(plaintext);
      const decrypted = decryptSensitiveData(encrypted);
      assert.strictEqual(decrypted, plaintext);
    });

    it('should encrypt unicode characters correctly', () => {
      const plaintext = 'unicode-key-测试-🔑';
      const encrypted = encryptSensitiveData(plaintext);
      const decrypted = decryptSensitiveData(encrypted);
      assert.strictEqual(decrypted, plaintext);
    });
  });

  describe('isEncrypted', () => {
    it('should return true for encrypted format', () => {
      const encrypted = encryptSensitiveData('test-key');
      assert.strictEqual(isEncrypted(encrypted), true);
    });

    it('should return false for plaintext', () => {
      assert.strictEqual(isEncrypted('plaintext-key'), false);
    });

    it('should return false for null/undefined', () => {
      assert.strictEqual(isEncrypted(null), false);
      assert.strictEqual(isEncrypted(undefined), false);
    });

    it('should return false for empty string', () => {
      assert.strictEqual(isEncrypted(''), false);
    });

    it('should return false for strings with colons but wrong format', () => {
      assert.strictEqual(isEncrypted('not:encrypted'), false);
      assert.strictEqual(isEncrypted('a:b:'), false);
      assert.strictEqual(isEncrypted(':b:c'), false);
    });
  });

  describe('PCI_CONSTANTS', () => {
    it('should have required constants defined', () => {
      assert.strictEqual(PCI_CONSTANTS.ENCRYPTED_CARD_RETENTION_HOURS, 24);
      assert.strictEqual(PCI_CONSTANTS.PAYMENT_TOKEN_EXPIRY_MINUTES, 15);
      assert.strictEqual(PCI_CONSTANTS.AUDIT_LOG_PREFIX, '[PCI-AUDIT]');
    });
  });

  describe('logPciAuditEvent', () => {
    it('should sanitize event details', () => {
      // Capture console.log output
      const logs = [];
      const originalLog = console.log;
      console.log = (...args) => logs.push(args.join(' '));

      try {
        logPciAuditEvent('PAYMENT_SUBMITTED', {
          orderId: '123',
          cardNumber: '4111111111111111',
        });

        assert.strictEqual(logs.length, 1);
        assert.ok(logs[0].includes('[PCI-AUDIT]'));
        assert.ok(logs[0].includes('PAYMENT_SUBMITTED'));
        assert.ok(logs[0].includes('123'));
        assert.ok(!logs[0].includes('4111111111111111'));
        assert.ok(logs[0].includes('[REDACTED]'));
      } finally {
        console.log = originalLog;
      }
    });
  });
});
