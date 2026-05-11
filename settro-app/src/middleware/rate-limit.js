/**
 * Rate Limiting Middleware
 *
 * Provides tiered rate limiting for different endpoint types:
 * - Authenticated endpoints: 100 req/min
 * - Public endpoints: 20 req/min
 * - Auth endpoints: 5 req/min
 *
 * Returns 429 Too Many Requests with Retry-After header when limit exceeded.
 */

import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import logger from '../lib/logger.js';

/**
 * Default key generator using client IP
 * Handles proxied requests via x-forwarded-for
 *
 * @param {Object} req - Express request object
 * @returns {string} Client identifier for rate limiting
 */
export function getClientIp(req) {
  // Trust x-forwarded-for for proxied requests (Vercel, Railway, Cloudflare, etc.)
  const forwardedFor = req.get('x-forwarded-for');
  const realIp = req.get('x-real-ip');
  const cfConnectingIp = req.get('cf-connecting-ip');

  // Use the most specific header available, falling back to socket address
  return cfConnectingIp || realIp || forwardedFor?.split(',')[0]?.trim() || req.ip || 'unknown';
}

/**
 * Create a rate limiter with custom configuration
 *
 * @param {Object} options - Rate limiter configuration
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.max - Maximum requests per window
 * @param {string} options.type - Type of endpoint for logging (e.g., 'auth', 'public', 'authenticated')
 * @param {Function} [options.keyGenerator] - Custom key generator function
 * @returns {Function} Express middleware
 */
export function createRateLimiter({ windowMs, max, type, keyGenerator }) {
  const defaultKeyGenerator = (req) => ipKeyGenerator(getClientIp(req));

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
    legacyHeaders: false, // Disable `X-RateLimit-*` headers
    keyGenerator: keyGenerator || defaultKeyGenerator,
    skip: (req) => {
      // Skip rate limiting for health checks
      if (req.path === '/health') {
        return true;
      }
      return false;
    },
    handler: (req, res, next, options) => {
      const clientId = (keyGenerator || defaultKeyGenerator)(req);
      const retryAfter = Math.ceil(options.windowMs / 1000);

      logger.warn('Rate limit exceeded', {
        type,
        clientId,
        path: req.path,
        method: req.method,
        limit: options.max,
        windowMs: options.windowMs,
      });

      res.setHeader('Retry-After', retryAfter);
      res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Please try again in ${retryAfter} seconds.`,
        retryAfter,
      });
    },
  });
}


/**
 * Rate limiter for authenticated endpoints
 * Limit: 100 requests per minute
 */
export const authenticatedLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  type: 'authenticated',
});

/**
 * Rate limiter for public endpoints
 * Limit: 20 requests per minute
 */
export const publicLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  type: 'public',
});

/**
 * Rate limiter for auth endpoints (login, register, etc.)
 * Limit: 5 requests per minute
 */
export const authLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  type: 'auth',
});

/**
 * Rate limiter for webhook endpoints
 * More permissive since webhooks come from trusted services
 * Limit: 1000 requests per minute (allows burst traffic from Twilio, etc.)
 */
export const webhookLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 1000,
  type: 'webhook',
});

export default {
  authenticatedLimiter,
  publicLimiter,
  authLimiter,
  webhookLimiter,
  createRateLimiter,
  getClientIp,
};
