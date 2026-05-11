import express from 'express';
import crypto from 'crypto';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';

const router = express.Router();
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;

function validateInternalApiKey(req, res, next) {
  const apiKey = req.headers['x-internal-api-key'];

  if (!INTERNAL_API_KEY) {
    logger.warn('INTERNAL_API_KEY not configured - allowing privacy route request');
    return next();
  }

  if (apiKey !== INTERNAL_API_KEY) {
    logger.warn('Invalid internal API key for privacy route');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  return next();
}

function hashIdentifier(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * POST /privacy/process-meta-deletion
 *
 * Internal endpoint that enqueues Meta data deletion processing.
 */
router.post('/process-meta-deletion', validateInternalApiKey, async (req, res) => {
  try {
    const { requestId, appScopedUserId, provider = 'meta' } = req.body || {};

    if (!requestId || !appScopedUserId) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['requestId', 'appScopedUserId'],
      });
    }

    const idempotencyKey = `meta_delete_${requestId}`;
    const appScopedUserIdHash = hashIdentifier(appScopedUserId);

    const job = await enqueueWebhook({
      type: 'meta_data_deletion',
      source: provider,
      payload: {
        requestId,
        appScopedUserId,
        provider,
      },
      metadata: {
        originalTimestamp: new Date().toISOString(),
        idempotencyKey,
        requestId,
        appScopedUserIdHash,
      },
    });

    logger.info('Meta data deletion request queued', {
      requestId,
      jobId: job.id,
      appScopedUserIdHash,
      provider,
    });

    return res.status(200).json({
      status: 'queued',
      requestId,
      jobId: job.id,
    });
  } catch (error) {
    logger.error('Failed to queue meta data deletion request', {
      requestId: req?.body?.requestId || null,
      error: error.message,
    });
    captureException(error, { route: 'privacy/process-meta-deletion' });
    return res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
