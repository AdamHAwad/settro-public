/**
 * Request Tracing Middleware
 *
 * Generates or extracts X-Request-ID for each incoming request,
 * stores it in AsyncLocalStorage for context propagation,
 * and adds it to response headers.
 */

import { Sentry } from '../lib/sentry.js';
import logger, {
  generateRequestId,
  runWithContext,
  getRequestId,
} from '../lib/logger.js';

/**
 * Request ID header name
 */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Middleware to add request tracing to all incoming requests
 *
 * - Extracts X-Request-ID from incoming request headers, or generates a new UUID
 * - Stores the request ID in AsyncLocalStorage for access throughout the request lifecycle
 * - Adds X-Request-ID to response headers
 * - Logs request start/completion with duration
 * - Integrates with Sentry for error correlation
 *
 * @returns {Function} Express middleware function
 */
export function requestTracingMiddleware() {
  return (req, res, next) => {
    // Extract existing request ID from headers or generate new one
    const requestId = req.get(REQUEST_ID_HEADER) || generateRequestId();

    // Create request context
    const context = {
      requestId,
      startTime: Date.now(),
      method: req.method,
      path: req.path,
    };

    // Add request ID to response headers
    res.setHeader(REQUEST_ID_HEADER, requestId);

    // Make request ID easily accessible on req object
    req.requestId = requestId;

    // Set Sentry context for error correlation
    if (Sentry) {
      Sentry.setTag('request_id', requestId);
      Sentry.setContext('request', {
        requestId,
        method: req.method,
        path: req.path,
        query: req.query,
      });
    }

    // Log request completion on response finish
    res.on('finish', () => {
      const duration = Date.now() - context.startTime;
      logger.request(req, res, duration);
    });

    // Run the rest of the request with context
    runWithContext(context, () => {
      next();
    });
  };
}

/**
 * Get request ID from Express request object
 * Falls back to AsyncLocalStorage context if not on req
 *
 * @param {Object} req - Express request object (optional)
 * @returns {string|undefined} Request ID
 */
export function getRequestIdFromReq(req) {
  if (req?.requestId) {
    return req.requestId;
  }
  return getRequestId();
}

/**
 * Create headers object with X-Request-ID for outgoing requests
 *
 * @param {Object} additionalHeaders - Additional headers to include
 * @returns {Object} Headers object with X-Request-ID
 */
export function createTracingHeaders(additionalHeaders = {}) {
  const requestId = getRequestId();
  if (requestId) {
    return {
      [REQUEST_ID_HEADER]: requestId,
      ...additionalHeaders,
    };
  }
  return additionalHeaders;
}

export default requestTracingMiddleware;
