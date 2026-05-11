# Sentry Setup Guide

This guide covers setting up Sentry error monitoring for all Settro services.

## Overview

Sentry is integrated across three services:
- **Frontend (Next.js)** - `@sentry/nextjs` for client and server-side error tracking
- **Backend (Node.js/Express)** - `@sentry/node` for API error monitoring
- **Modal Agent (Python)** - `sentry-sdk` for browser automation error tracking

## Prerequisites

1. Create a [Sentry account](https://sentry.io/signup/)
2. Create projects for each service in your Sentry organization:
   - `settro-web` (JavaScript/Next.js)
   - `settro-api` (Node.js)
   - `settro-agent` (Python)

## Environment Variables

### Frontend (web/.env.local)

```bash
# Required: Your Sentry DSN for the frontend project
NEXT_PUBLIC_SENTRY_DSN=https://your-public-key@o0.ingest.sentry.io/your-project-id

# Optional: For source map uploads (CI/CD only)
SENTRY_AUTH_TOKEN=replace-with-sentry-auth-token
```

### Backend (.env)

```bash
# Your Sentry DSN for the backend project
SENTRY_DSN=https://your-key@o0.ingest.sentry.io/your-project-id
```

### Modal Agent (Modal Secrets)

Add to your `settro-secrets` Modal secret:

```bash
SENTRY_DSN=https://your-key@o0.ingest.sentry.io/your-project-id
SENTRY_ENVIRONMENT=production
```

## Getting Your Sentry DSN

1. Go to your Sentry project
2. Navigate to **Settings** > **Projects** > **[Your Project]** > **Client Keys (DSN)**
3. Copy the DSN value

## Configuration Details

### Frontend (Next.js)

The frontend uses `@sentry/nextjs` with the following configuration:

**Files created:**
- `web/instrumentation-client.ts` - Client-side SDK initialization
- `web/sentry.server.config.ts` - Server-side SDK initialization
- `web/sentry.edge.config.ts` - Edge runtime SDK initialization
- `web/instrumentation.ts` - Next.js instrumentation file
- `web/src/app/global-error.tsx` - Global error boundary

**Features enabled:**
- Error monitoring
- Performance tracing (10% in production, 100% in development)
- Session replay (10% of sessions, 100% of sessions with errors)
- Tunnel route (`/monitoring`) to bypass ad blockers
- Source map uploads (when `SENTRY_AUTH_TOKEN` is set)

### Backend (Node.js/Express)

The backend uses `@sentry/node` with Express middleware:

**Files created:**
- `src/lib/sentry.js` - Sentry configuration and utilities

**Features:**
- Automatic error capture via Express error handler
- Performance tracing (10% in production, 100% in development)
- Request context (path, method) attached to errors

**Usage in code:**
```javascript
import { captureException, captureMessage, setUser } from './lib/sentry.js';

// Capture errors manually
captureException(error, { orderId: '123' });

// Capture messages
captureMessage('Order completed', 'info');

// Set user context
setUser({ id: userId, email: userEmail });
```

### Modal Agent (Python)

The Python agent uses `sentry-sdk` with automatic initialization:

**Features:**
- Automatic exception capture in main error handlers
- Context attached (order_id, restaurant_name, ordering_url)
- Performance tracing (10% of transactions)

## Environment Tags

All services are configured to send environment tags:
- `development` - Local development
- `production` - Production deployment

## Source Maps (Frontend)

For readable stack traces in production:

1. Generate an auth token in Sentry:
   - Go to **Settings** > **Developer Settings** > **Auth Tokens**
   - Create a token with `project:write` scope

2. Set `SENTRY_AUTH_TOKEN` in your CI/CD environment

3. Source maps are automatically uploaded during build

## Tunnel Route

The frontend uses `/monitoring` as a tunnel route to bypass ad blockers. This is automatically configured in `next.config.ts` and excluded from middleware.

## Verifying Setup

### Frontend

Add a test button to trigger an error:
```tsx
<button onClick={() => { throw new Error("Sentry Test Error"); }}>
  Test Sentry
</button>
```

### Backend

Test endpoint (temporary):
```javascript
app.get('/test-sentry', (req, res) => {
  throw new Error('Sentry Test Error');
});
```

### Modal Agent

The agent will automatically capture exceptions during order processing. Check Sentry after a failed order.

## Disabling Sentry

To disable Sentry in any service, simply don't set the DSN environment variable. All services check for the DSN and skip initialization if not configured.

## Troubleshooting

### Errors not appearing in Sentry

1. Verify the DSN is correct
2. Check the environment variable is loaded
3. For frontend, ensure the tunnel route is not blocked
4. Check browser console for Sentry initialization errors

### Source maps not working

1. Verify `SENTRY_AUTH_TOKEN` is set in CI/CD
2. Check build logs for source map upload messages
3. Ensure the release version matches between upload and runtime

### Performance impact

Sentry is configured with conservative sampling rates:
- 10% traces in production (adjust `tracesSampleRate` if needed)
- 10% session replays (adjust `replaysSessionSampleRate` if needed)

## Additional Resources

- [Sentry Next.js Documentation](https://docs.sentry.io/platforms/javascript/guides/nextjs/)
- [Sentry Node.js Documentation](https://docs.sentry.io/platforms/javascript/guides/node/)
- [Sentry Python Documentation](https://docs.sentry.io/platforms/python/)
