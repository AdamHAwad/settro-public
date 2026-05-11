/**
 * Cron Routes
 *
 * Internal endpoints triggered by Supabase pg_cron via net.http_post.
 */

import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { processPendingFeedbackRequests } from '../services/feedback.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';
import { processDueCampaigns } from '../services/campaign-service.js';

const router = express.Router();

const CRON_SECRET = process.env.CRON_SECRET;

function validateCronSecret(req, res, next) {
  const auth = req.headers.authorization || '';
  if (!CRON_SECRET) {
    logger.warn('[Cron] CRON_SECRET not configured - allowing request');
    return next();
  }
  if (auth !== `Bearer ${CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

/**
 * POST /cron/process-feedback-requests
 *
 * Sends 1-5 rating prompts for due feedback_requests across channels (SMS/FB/IG).
 */
router.post('/process-feedback-requests', validateCronSecret, async (req, res) => {
  try {
    const limit = typeof req.body?.limit === 'number' ? Math.max(1, Math.min(200, req.body.limit)) : 50;
    const result = await processPendingFeedbackRequests({ limit });
    return res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[Cron] process-feedback-requests failed', { error: error.message, stack: error.stack });
    captureException(error, { route: '/cron/process-feedback-requests' });
    return res.status(500).json({ error: 'Cron job failed' });
  }
});

/**
 * POST /cron/process-studio-retention
 *
 * Enqueues the studio retention cleanup job.
 */
router.post('/process-studio-retention', validateCronSecret, async (req, res) => {
  try {
    const limit = typeof req.body?.limit === 'number' ? Math.max(1, Math.min(200, req.body.limit)) : 50;
    const job = await enqueueWebhook({
      type: 'studio_retention_cleanup',
      source: 'cron',
      payload: { limit },
      metadata: {
        originalTimestamp: new Date().toISOString(),
        idempotencyKey: `studio_retention_${Date.now()}`,
      },
    }, { attempts: 1 });

    return res.json({ success: true, queued: true, jobId: job.id });
  } catch (error) {
    logger.error('[Cron] process-studio-retention failed', { error: error.message, stack: error.stack });
    captureException(error, { route: '/cron/process-studio-retention' });
    return res.status(500).json({ error: 'Cron job failed' });
  }
});

/**
 * POST /cron/process-campaigns
 *
 * Claims due scheduled campaigns and enqueues async dispatch jobs.
 */
router.post('/process-campaigns', validateCronSecret, async (req, res) => {
  try {
    const limit = typeof req.body?.limit === 'number' ? Math.max(1, Math.min(500, req.body.limit)) : 25;
    const result = await processDueCampaigns({ limit });
    return res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[Cron] process-campaigns failed', { error: error.message, stack: error.stack });
    captureException(error, { route: '/cron/process-campaigns' });
    return res.status(500).json({ error: 'Cron job failed' });
  }
});

export default router;
