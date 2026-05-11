/**
 * Sentry Client-Side SDK Initialization
 * This file configures Sentry for the browser/client environment.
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

  // Session Replay configuration
  // Capture 10% of all sessions, 100% of sessions with errors
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,

  integrations: [
    Sentry.replayIntegration({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    }),
  ],

  // Only send errors in production if DSN is configured
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
});

// Instrument router navigations for performance monitoring
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
