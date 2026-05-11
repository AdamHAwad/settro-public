/**
 * Structured JSON Logger with Request Tracing
 *
 * Provides consistent JSON logging format across all services with:
 * - Request ID tracing (X-Request-ID header support)
 * - Structured JSON output for log aggregation
 * - Context propagation via AsyncLocalStorage
 * - Integration with Sentry for error correlation
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { v4 as uuidv4 } from 'uuid';
import { addBreadcrumb } from './sentry.js';

// AsyncLocalStorage for request context propagation
const requestContext = new AsyncLocalStorage();

/**
 * Log levels with numeric values for filtering
 */
const LOG_LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * Get current minimum log level from environment
 */
function getMinLevel() {
  const level = process.env.LOG_LEVEL?.toLowerCase() || 'info';
  return LOG_LEVELS[level] || LOG_LEVELS.info;
}

/**
 * Get current request context (request ID, etc.)
 * @returns {Object} Current request context or empty object
 */
export function getRequestContext() {
  return requestContext.getStore() || {};
}

/**
 * Get current request ID from context
 * @returns {string|undefined} Current request ID
 */
export function getRequestId() {
  const ctx = getRequestContext();
  return ctx.requestId;
}

/**
 * Run a function with a specific request context
 * @param {Object} context - The context to run with
 * @param {Function} fn - The function to execute
 * @returns {*} The return value of fn
 */
export function runWithContext(context, fn) {
  return requestContext.run(context, fn);
}

/**
 * Generate a new request ID (UUID v4)
 * @returns {string} New UUID
 */
export function generateRequestId() {
  return uuidv4();
}

/**
 * Format a log entry as structured JSON
 * @param {string} level - Log level
 * @param {string} message - Log message
 * @param {Object} meta - Additional metadata
 * @returns {string} JSON formatted log entry
 */
function formatLogEntry(level, message, meta = {}) {
  const ctx = getRequestContext();
  const timestamp = new Date().toISOString();

  const entry = {
    timestamp,
    level,
    message,
    requestId: ctx.requestId || undefined,
    ...meta,
  };

  // Add service identifier
  entry.service = process.env.SERVICE_NAME || 'settro-api';

  // Add environment
  entry.env = process.env.NODE_ENV || 'development';

  // Remove undefined values for cleaner output
  Object.keys(entry).forEach(key => {
    if (entry[key] === undefined) {
      delete entry[key];
    }
  });

  return JSON.stringify(entry);
}

/**
 * Logger object with level-specific methods
 */
const logger = {
  /**
   * Debug level log
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  debug(message, meta = {}) {
    if (getMinLevel() <= LOG_LEVELS.debug) {
      console.log(formatLogEntry('debug', message, meta));
    }
  },

  /**
   * Info level log
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  info(message, meta = {}) {
    if (getMinLevel() <= LOG_LEVELS.info) {
      console.log(formatLogEntry('info', message, meta));
    }
  },

  /**
   * Warning level log
   * @param {string} message - Log message
   * @param {Object} meta - Additional metadata
   */
  warn(message, meta = {}) {
    if (getMinLevel() <= LOG_LEVELS.warn) {
      console.warn(formatLogEntry('warn', message, meta));
    }
  },

  /**
   * Error level log
   * @param {string} message - Log message
   * @param {Object|Error} metaOrError - Additional metadata or Error object
   */
  error(message, metaOrError = {}) {
    if (getMinLevel() <= LOG_LEVELS.error) {
      let meta = metaOrError;

      // Handle Error objects
      if (metaOrError instanceof Error) {
        meta = {
          error: {
            name: metaOrError.name,
            message: metaOrError.message,
            stack: metaOrError.stack,
          },
        };
      }

      console.error(formatLogEntry('error', message, meta));

      // Add breadcrumb to Sentry for correlation
      addBreadcrumb({
        category: 'error',
        message,
        level: 'error',
        data: meta,
      });
    }
  },

  /**
   * Log HTTP request (for middleware)
   * @param {Object} req - Express request object
   * @param {Object} res - Express response object
   * @param {number} duration - Request duration in ms
   */
  request(req, res, duration) {
    const meta = {
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration,
      userAgent: req.get('user-agent'),
      ip: req.ip || req.connection?.remoteAddress,
    };

    // Add query params if present (but not sensitive data)
    if (req.query && Object.keys(req.query).length > 0) {
      // Filter out potentially sensitive params
      const safeQuery = { ...req.query };
      delete safeQuery.sig;
      delete safeQuery.signature;
      delete safeQuery.token;
      if (Object.keys(safeQuery).length > 0) {
        meta.query = safeQuery;
      }
    }

    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    this[level]('HTTP request', meta);
  },

  /**
   * Create a child logger with additional default metadata
   * @param {Object} defaultMeta - Default metadata to include in all logs
   * @returns {Object} Child logger instance
   */
  child(defaultMeta) {
    return {
      debug: (msg, meta = {}) => logger.debug(msg, { ...defaultMeta, ...meta }),
      info: (msg, meta = {}) => logger.info(msg, { ...defaultMeta, ...meta }),
      warn: (msg, meta = {}) => logger.warn(msg, { ...defaultMeta, ...meta }),
      error: (msg, meta = {}) => logger.error(msg, { ...defaultMeta, ...meta }),
    };
  },
};

export default logger;
