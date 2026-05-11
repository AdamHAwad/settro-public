/**
 * Sentry SDK Configuration for Node.js Backend
 * This module initializes Sentry for error monitoring and performance tracking.
 */

import * as Sentry from '@sentry/node';

/**
 * Initialize Sentry SDK
 * Should be called at the very beginning of the application startup.
 */
export function initSentry() {
  // Only initialize if DSN is configured
  if (!process.env.SENTRY_DSN) {
    console.log('Sentry DSN not configured, skipping initialization');
    return;
  }

  Sentry.init({
    dsn: process.env.SENTRY_DSN,

    // Environment tag for filtering in Sentry dashboard
    environment: process.env.NODE_ENV || 'development',

    // Adds request headers and IP for users
    sendDefaultPii: true,

    // Performance monitoring
    // Capture 100% in dev, 10% in production
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

    // Set the release version (can be set via CI/CD)
    release: process.env.SENTRY_RELEASE || undefined,
  });

  console.log('Sentry initialized for environment:', process.env.NODE_ENV || 'development');
}

/**
 * Setup Sentry error handler for Express app (v8+ API)
 * Should be called after all routes are registered.
 * @param {import('express').Express} app - The Express app instance
 */
export function setupSentryErrorHandler(app) {
  if (process.env.SENTRY_DSN) {
    Sentry.setupExpressErrorHandler(app);
  }
}

/**
 * Sentry error handler middleware for Express (legacy fallback)
 * This is a no-op middleware that allows the app to continue if Sentry isn't configured.
 */
export function sentryErrorHandler(err, req, res, next) {
  next(err);
}

/**
 * Capture an exception manually
 * @param {Error} error - The error to capture
 * @param {Object} context - Additional context to attach
 */
export function captureException(error, context = {}) {
  Sentry.captureException(error, { extra: context });
}

/**
 * Capture a message manually
 * @param {string} message - The message to capture
 * @param {string} level - The severity level (fatal, error, warning, log, info, debug)
 */
export function captureMessage(message, level = 'info') {
  Sentry.captureMessage(message, level);
}

/**
 * Set user context for Sentry events
 * @param {Object} user - User information (id, email, username, etc.)
 */
export function setUser(user) {
  Sentry.setUser(user);
}

/**
 * Clear user context
 */
export function clearUser() {
  Sentry.setUser(null);
}

/**
 * Add breadcrumb for debugging
 * @param {Object} breadcrumb - Breadcrumb data
 */
export function addBreadcrumb(breadcrumb) {
  Sentry.addBreadcrumb(breadcrumb);
}

/**
 * Start a new Sentry span for performance monitoring
 * @param {Object} context - Span context (name, op, etc.)
 * @param {Function} callback - Function to execute within the span
 */
export async function startSpan(context, callback) {
  return Sentry.startSpan(context, callback);
}

export { Sentry };
