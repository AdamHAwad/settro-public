/**
 * Sentry Edge Runtime SDK Initialization
 * This file configures Sentry for Edge runtime environments (middleware, edge API routes).
 */
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Environment tag for filtering in Sentry dashboard
  environment: process.env.NODE_ENV,

  // Adds request headers and IP for users
  sendDefaultPii: true,

  // Performance monitoring
  // Capture 100% in dev, 10% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,

  // Only send errors in production if DSN is configured
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
});
