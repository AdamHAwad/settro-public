import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { enqueueCampaignDispatch, processDueCampaigns } from '../services/campaign-service.js';

const router = express.Router();
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;

function validateInternalApiKey(req, res, next) {
  const apiKey = req.headers['x-internal-api-key'];

  if (!INTERNAL_API_KEY) {
    logger.warn('[Campaigns] INTERNAL_API_KEY not configured - allowing request');
    return next();
  }

  if (apiKey !== INTERNAL_API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  return next();
}

router.post('/dispatch', validateInternalApiKey, async (req, res) => {
  try {
    const campaignId = String(req.body?.campaignId || '').trim();
    const idempotencyKey = req.body?.idempotencyKey;
    const requestedBy = req.body?.requestedBy || null;
    const source = req.body?.source || 'api_send';

    if (!campaignId) {
      return res.status(400).json({ error: 'campaignId is required' });
    }

    const queued = await enqueueCampaignDispatch({
      campaignId,
      idempotencyKey,
      source,
      requestedBy,
    });

    return res.json({
      status: 'queued',
      campaignId,
      jobId: queued.jobId,
      idempotencyKey: queued.idempotencyKey,
    });
  } catch (error) {
    logger.error('[Campaigns] Failed to enqueue dispatch', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/campaigns/dispatch', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to queue campaign dispatch' });
  }
});

router.post('/process-due', validateInternalApiKey, async (req, res) => {
  try {
    const limit = Number.parseInt(String(req.body?.limit || '25'), 10);
    const result = await processDueCampaigns({ limit });
    return res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[Campaigns] Failed to process due campaigns', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/campaigns/process-due', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to process due campaigns' });
  }
});

export default router;
