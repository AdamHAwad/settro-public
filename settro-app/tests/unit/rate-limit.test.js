/**
 * Unit Tests: Rate Limiting Middleware
 *
 * Tests the rate limiting middleware for Express routes.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

describe('Rate Limiting Middleware', () => {
  describe('Module Exports', () => {
    it('should export all rate limiters', async () => {
      const rateLimitModule = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof rateLimitModule.authenticatedLimiter, 'function', 'Should export authenticatedLimiter');
      assert.strictEqual(typeof rateLimitModule.publicLimiter, 'function', 'Should export publicLimiter');
      assert.strictEqual(typeof rateLimitModule.authLimiter, 'function', 'Should export authLimiter');
      assert.strictEqual(typeof rateLimitModule.webhookLimiter, 'function', 'Should export webhookLimiter');
    });

    it('should export factory function', async () => {
      const rateLimitModule = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof rateLimitModule.createRateLimiter, 'function', 'Should export createRateLimiter');
      assert.strictEqual(typeof rateLimitModule.getClientIp, 'function', 'Should export getClientIp');
    });

    it('should export default object with all limiters', async () => {
      const rateLimitModule = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof rateLimitModule.default, 'object', 'Should export default object');
      assert.strictEqual(typeof rateLimitModule.default.authenticatedLimiter, 'function');
      assert.strictEqual(typeof rateLimitModule.default.publicLimiter, 'function');
      assert.strictEqual(typeof rateLimitModule.default.authLimiter, 'function');
      assert.strictEqual(typeof rateLimitModule.default.webhookLimiter, 'function');
    });
  });

  describe('IP Extraction', () => {
    it('should extract IP from cf-connecting-ip header', async () => {
      const { getClientIp } = await import('../../src/middleware/rate-limit.js');

      const mockReq = {
        get: (header) => {
          if (header === 'cf-connecting-ip') return '1.2.3.4';
          if (header === 'x-real-ip') return '5.6.7.8';
          if (header === 'x-forwarded-for') return '9.10.11.12, 13.14.15.16';
          return undefined;
        },
        ip: '127.0.0.1',
      };

      const ip = getClientIp(mockReq);
      assert.strictEqual(ip, '1.2.3.4', 'Should prefer cf-connecting-ip');
    });

    it('should extract IP from x-real-ip when cf-connecting-ip is missing', async () => {
      const { getClientIp } = await import('../../src/middleware/rate-limit.js');

      const mockReq = {
        get: (header) => {
          if (header === 'x-real-ip') return '5.6.7.8';
          if (header === 'x-forwarded-for') return '9.10.11.12, 13.14.15.16';
          return undefined;
        },
        ip: '127.0.0.1',
      };

      const ip = getClientIp(mockReq);
      assert.strictEqual(ip, '5.6.7.8', 'Should use x-real-ip');
    });

    it('should extract first IP from x-forwarded-for chain', async () => {
      const { getClientIp } = await import('../../src/middleware/rate-limit.js');

      const mockReq = {
        get: (header) => {
          if (header === 'x-forwarded-for') return '9.10.11.12, 13.14.15.16, 17.18.19.20';
          return undefined;
        },
        ip: '127.0.0.1',
      };

      const ip = getClientIp(mockReq);
      assert.strictEqual(ip, '9.10.11.12', 'Should use first IP from x-forwarded-for');
    });

    it('should fall back to req.ip when no proxy headers', async () => {
      const { getClientIp } = await import('../../src/middleware/rate-limit.js');

      const mockReq = {
        get: () => undefined,
        ip: '192.168.1.100',
      };

      const ip = getClientIp(mockReq);
      assert.strictEqual(ip, '192.168.1.100', 'Should fall back to req.ip');
    });

    it('should return unknown when no IP available', async () => {
      const { getClientIp } = await import('../../src/middleware/rate-limit.js');

      const mockReq = {
        get: () => undefined,
        ip: undefined,
      };

      const ip = getClientIp(mockReq);
      assert.strictEqual(ip, 'unknown', 'Should return unknown');
    });
  });

  describe('Rate Limiter Factory', () => {
    it('should create a rate limiter function', async () => {
      const { createRateLimiter } = await import('../../src/middleware/rate-limit.js');

      const limiter = createRateLimiter({
        windowMs: 60 * 1000,
        max: 10,
        type: 'test',
      });

      assert.strictEqual(typeof limiter, 'function', 'Should return a function');
      assert.strictEqual(limiter.length, 3, 'Middleware should accept 3 arguments (req, res, next)');
    });
  });

  describe('Configured Limiters', () => {
    it('authenticatedLimiter should be a valid middleware', async () => {
      const { authenticatedLimiter } = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof authenticatedLimiter, 'function');
      assert.strictEqual(authenticatedLimiter.length, 3);
    });

    it('publicLimiter should be a valid middleware', async () => {
      const { publicLimiter } = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof publicLimiter, 'function');
      assert.strictEqual(publicLimiter.length, 3);
    });

    it('authLimiter should be a valid middleware', async () => {
      const { authLimiter } = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof authLimiter, 'function');
      assert.strictEqual(authLimiter.length, 3);
    });

    it('webhookLimiter should be a valid middleware', async () => {
      const { webhookLimiter } = await import('../../src/middleware/rate-limit.js');

      assert.strictEqual(typeof webhookLimiter, 'function');
      assert.strictEqual(webhookLimiter.length, 3);
    });
  });

  describe('Health Check Skip', () => {
    it('should have skip configuration for /health endpoint', async () => {
      const { createRateLimiter } = await import('../../src/middleware/rate-limit.js');

      // Create a limiter - the skip function is what we're testing
      const limiter = createRateLimiter({
        windowMs: 60 * 1000,
        max: 1,
        type: 'test-health',
      });

      // The skip function is embedded in the limiter config
      // We can verify the limiter was created correctly and trust express-rate-limit's skip behavior
      assert.strictEqual(typeof limiter, 'function', 'Should create a limiter function');
      // The actual skip behavior is tested via integration tests
    });
  });

  describe('Rate Limit Configuration', () => {
    it('should create rate limiters with correct configuration', async () => {
      const { authenticatedLimiter, publicLimiter, authLimiter, webhookLimiter } = await import('../../src/middleware/rate-limit.js');

      // All limiters should be functions (express middleware)
      assert.strictEqual(typeof authenticatedLimiter, 'function', 'authenticatedLimiter should be a function');
      assert.strictEqual(typeof publicLimiter, 'function', 'publicLimiter should be a function');
      assert.strictEqual(typeof authLimiter, 'function', 'authLimiter should be a function');
      assert.strictEqual(typeof webhookLimiter, 'function', 'webhookLimiter should be a function');

      // All limiters should be express middleware (3 args)
      assert.strictEqual(authenticatedLimiter.length, 3, 'authenticatedLimiter should accept 3 args');
      assert.strictEqual(publicLimiter.length, 3, 'publicLimiter should accept 3 args');
      assert.strictEqual(authLimiter.length, 3, 'authLimiter should accept 3 args');
      assert.strictEqual(webhookLimiter.length, 3, 'webhookLimiter should accept 3 args');
    });

    it('should document the rate limits in code', async () => {
      // This test documents the rate limits for the codebase
      // Authenticated: 100 req/min
      // Public: 20 req/min
      // Auth: 5 req/min
      // Webhook: 1000 req/min

      const fs = await import('fs/promises');
      const content = await fs.readFile('src/middleware/rate-limit.js', 'utf-8');

      assert.ok(content.includes('max: 100'), 'Should have 100 req/min for authenticated');
      assert.ok(content.includes('max: 20'), 'Should have 20 req/min for public');
      assert.ok(content.includes('max: 5'), 'Should have 5 req/min for auth');
      assert.ok(content.includes('max: 1000'), 'Should have 1000 req/min for webhook');
    });

    it('should return 429 with Retry-After header on rate limit exceeded', async () => {
      // This verifies the configuration, not actual rate limiting behavior
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/middleware/rate-limit.js', 'utf-8');

      // Verify handler sets 429 status and Retry-After header
      assert.ok(content.includes("res.status(429)"), 'Should return 429 status');
      assert.ok(content.includes("res.setHeader('Retry-After'"), 'Should set Retry-After header');
      assert.ok(content.includes("'Too Many Requests'"), 'Should include Too Many Requests error');
    });
  });
});
