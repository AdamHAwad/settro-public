/**
 * Settro - Main Application Entry Point
 *
 * A programmable phone+SMS ordering assistant for restaurants.
 */

import 'dotenv/config';
// Initialize Sentry before any other imports to capture all errors
import { initSentry, setupSentryErrorHandler, captureException } from './lib/sentry.js';
initSentry();

import express from 'express';
import cors from 'cors';
import { requestTracingMiddleware } from './middleware/request-tracing.js';
import { publicLimiter, webhookLimiter } from './middleware/rate-limit.js';
import logger from './lib/logger.js';
import voiceRoutes from './routes/voice.js';
import smsRoutes from './routes/sms.js';
import linkRoutes from './routes/links.js';
import onboardingRoutes from './routes/onboarding.js';
import onboardingWebsiteCrawlRoutes from './routes/onboarding-website-crawl.js';
import { startHealthChecks } from './db/pool.js';
import healthRoutes from './routes/health.js';
import webhookAdminRoutes from './routes/webhook-admin.js';
import facebookRoutes from './routes/facebook.js';
import instagramRoutes from './routes/instagram.js';
import squareRoutes from './routes/square.js';
import cloverRoutes from './routes/clover.js';
import demoRoutes from './routes/demo.js';
import cronRoutes from './routes/cron.js';
import reviewRoutes from './routes/review.js';
import studioRoutes from './routes/studio.js';
import campaignRoutes from './routes/campaigns.js';
import privacyRoutes from './routes/privacy.js';
import { startWebhookWorker, closeConnections } from './lib/webhook-queue.js';
import { registerAllWebhookHandlers } from './lib/webhook-handlers.js';

const app = express();
const PORT = process.env.PORT || 3000;
const defaultWebUrl = process.env.WEB_BASE_URL || process.env.FRONTEND_URL || process.env.NEXT_PUBLIC_APP_URL;
const API_BODY_LIMIT = process.env.API_BODY_LIMIT || '6mb';

// Middleware
app.use(cors({
  origin: [
    defaultWebUrl,
    'http://localhost:3001',
    process.env.FRONTEND_URL,
    process.env.WEB_BASE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
  ].filter(Boolean),
  credentials: true,
}));
app.use(express.urlencoded({ extended: true, limit: API_BODY_LIMIT })); // For Twilio webhooks
app.use(express.json({
  limit: API_BODY_LIMIT,
  // Square webhook signature verification requires the exact raw JSON string.
  // Capture it for that endpoint only (to avoid extra memory for all requests).
  verify: (req, res, buf) => {
    try {
      if (typeof req?.originalUrl === 'string' && req.originalUrl.startsWith('/api/square/webhooks')) {
        req.rawBody = buf?.toString('utf8') || '';
      }
    } catch {
      // ignore
    }
  },
})); // For API requests

// Request tracing middleware - generates/extracts X-Request-ID and enables structured logging
app.use(requestTracingMiddleware());

// Health check - basic (no rate limiting)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// Routes with rate limiting
// Webhook routes - high limit (1000 req/min) for trusted services like Twilio
app.use('/voice', webhookLimiter, voiceRoutes);
app.use('/sms', webhookLimiter, smsRoutes);

// Public routes - standard limit (20 req/min)
// TODO(remove-legacy-link-flow-v2): remove /l route after compatibility soak window.
app.use('/l', publicLimiter, linkRoutes);
app.use('/onboarding', onboardingWebsiteCrawlRoutes);
app.use('/onboarding', publicLimiter, onboardingRoutes);
app.use('/review', publicLimiter, reviewRoutes);
app.use('/cron', webhookLimiter, cronRoutes);
app.use('/studio', webhookLimiter, studioRoutes);
app.use('/campaigns', webhookLimiter, campaignRoutes);
app.use('/privacy', webhookLimiter, privacyRoutes);

app.use('/api/square', webhookLimiter, squareRoutes);
app.use('/api/clover', webhookLimiter, cloverRoutes);
app.use('/demo', webhookLimiter, demoRoutes);
// Health check routes (detailed health at /health/detailed)
app.use('/health', healthRoutes);

// Routes
app.use('/voice', voiceRoutes);
app.use('/sms', smsRoutes);
app.use('/facebook', facebookRoutes);
app.use('/instagram', instagramRoutes);
app.use('/demo', demoRoutes);
app.use('/l', linkRoutes);
app.use('/review', reviewRoutes);
app.use('/onboarding', onboardingRoutes);
app.use('/cron', cronRoutes);
app.use('/studio', studioRoutes);
app.use('/campaigns', campaignRoutes);
app.use('/privacy', privacyRoutes);
app.use('/webhook-admin', webhookAdminRoutes);

// Sentry error handler - must be before other error handlers (v8+ API)
setupSentryErrorHandler(app);

// Error handling
app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    logger.warn('Request payload too large', {
      path: req.path,
      method: req.method,
      limit: API_BODY_LIMIT,
    });
    return res.status(413).json({
      error: 'Request payload too large',
      code: 'payload_too_large',
    });
  }

  logger.error('Unhandled error', {
    error: { name: err.name, message: err.message, stack: err.stack },
    path: req.path,
    method: req.method,
  });
  // Also capture to Sentry manually for additional context
  captureException(err, { path: req.path, method: req.method, requestId: req.requestId });
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Initialize webhook queue and handlers
function initializeWebhookQueue() {
  try {
    if (process.env.REDIS_URL || process.env.NODE_ENV !== 'test') {
      registerAllWebhookHandlers();
      startWebhookWorker({ concurrency: 5 });
      logger.info('Webhook queue initialized');
    } else {
      logger.info('Webhook queue skipped (no REDIS_URL or test mode)');
    }
  } catch (error) {
    logger.error('Failed to initialize webhook queue', error);
    // Don't crash the app if Redis is unavailable
  }
}

// Graceful shutdown handler
async function gracefulShutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully...`);

  try {
    await closeConnections();
    logger.info('Webhook queue connections closed');
  } catch (error) {
    logger.error('Error closing webhook queue connections', error);
  }

  process.exit(0);
}

// Register shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
app.listen(PORT, () => {
  logger.info('Server started', { port: PORT, env: process.env.NODE_ENV || 'development' });

  // Start periodic database health checks
  startHealthChecks();
  logger.info('Database health checks started');
  // Initialize webhook queue after server starts
  initializeWebhookQueue();

  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   Settro - Restaurant Phone & SMS Ordering System         ║
║                                                           ║
║   Server running on port ${PORT}                            ║
║                                                           ║
║   Webhooks:                                               ║
║   - Voice: POST /voice/incoming                           ║
║   - Dial Result: POST /voice/dial-result                  ║
║   - SMS: POST /sms/incoming                               ║
║   - Link Tracking: GET /l/:token                          ║
║                                                           ║
║   API Endpoints:                                          ║
║   - POST /onboarding/website-crawl/start                  ║
║   - GET  /onboarding/website-crawl/status/:jobId          ║
║   - GET  /onboarding/website-crawl/latest                 ║
║   - POST /onboarding/scrape-website (deprecated alias)    ║
║   - POST /onboarding/generate-website                     ║
║   - GET /health/detailed                                  ║
║   - GET  /webhook-admin/stats                             ║
║   - GET  /webhook-admin/failed                            ║
║   - GET  /webhook-admin/dead-letter                       ║
║                                                           ║
║   Webhook Queue: BullMQ with Redis                        ║
║   - Dead Letter Queue enabled                             ║
║   - 5 retries with exponential backoff                    ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

export default app;
