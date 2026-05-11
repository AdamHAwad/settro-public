import express from 'express';
import { randomUUID } from 'crypto';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import {
  enqueueWebsiteCrawlJob,
  getLatestWebsiteCrawlJob,
  getWebsiteCrawlJobById,
  normalizeWebsiteCrawlPurpose,
  normalizeWebsiteCrawlUrl,
  serializeWebsiteCrawlJob,
} from '../services/website-crawl-jobs.js';

const router = express.Router();
const WEBSITE_CRAWL_POLL_AFTER_MS = 1500;

function getInternalApiKey() {
  const value = String(process.env.INTERNAL_API_KEY || '').trim();
  return value || null;
}

function validateInternalApiKey(req, res) {
  const internalApiKey = getInternalApiKey();
  const apiKey = String(req.headers['x-internal-api-key'] || '').trim();

  if (!internalApiKey) {
    logger.error('Website crawl INTERNAL_API_KEY not configured - rejecting request');
    res.status(503).json({ error: 'Website crawl endpoint unavailable' });
    return false;
  }

  if (apiKey !== internalApiKey) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }

  return true;
}

async function getRestaurantForWebsiteCrawl(restaurantId) {
  const result = await query(
    'SELECT id, name, dba_name, legal_business_name FROM restaurants WHERE id = $1 LIMIT 1',
    [restaurantId],
  );
  return result.rows[0] || null;
}

function buildWebsiteCrawlAcceptedResponse(job) {
  return {
    jobId: job.id,
    status: job.status,
    pollAfterMs: WEBSITE_CRAWL_POLL_AFTER_MS,
  };
}

async function handleWebsiteCrawlStart(req, res) {
  const {
    restaurantId,
    requestedByUserId,
    websiteUrl,
    purpose = 'activation_assets',
    force = false,
  } = req.body || {};

  if (!restaurantId || !websiteUrl) {
    return res.status(400).json({ error: 'Missing restaurantId or websiteUrl' });
  }

  try {
    normalizeWebsiteCrawlUrl(websiteUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid website URL' });
  }

  const restaurant = await getRestaurantForWebsiteCrawl(restaurantId);
  if (!restaurant) {
    return res.status(404).json({ error: 'Restaurant not found' });
  }

  const correlationId = randomUUID();
  const normalizedPurpose = normalizeWebsiteCrawlPurpose(purpose);
  const forceValue = force === true || String(force).toLowerCase() === 'true';
  const job = await enqueueWebsiteCrawlJob({
    restaurantId,
    requestedByUserId,
    websiteUrl,
    purpose: normalizedPurpose,
    force: forceValue,
    correlationId,
  });

  logger.info('website_crawl_enqueued', {
    restaurantId,
    website_crawl_job_id: job.id,
    requested_by_user_id: requestedByUserId || null,
    purpose: normalizedPurpose,
    correlationId,
    force: forceValue,
  });

  return res.status(202).json(buildWebsiteCrawlAcceptedResponse(job));
}

router.post('/website-crawl/start', async (req, res) => {
  if (!validateInternalApiKey(req, res)) {
    return;
  }

  try {
    return await handleWebsiteCrawlStart(req, res);
  } catch (error) {
    logger.error('Website crawl enqueue error', error);
    captureException(error, { route: 'onboarding/website-crawl/start', restaurantId: req.body?.restaurantId });
    return res.status(500).json({
      error: error.message || 'Failed to start website crawl',
    });
  }
});

router.get('/website-crawl/status/:jobId', async (req, res) => {
  if (!validateInternalApiKey(req, res)) {
    return;
  }

  try {
    const job = await getWebsiteCrawlJobById(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: 'Website crawl job not found' });
    }

    return res.json(serializeWebsiteCrawlJob(job));
  } catch (error) {
    logger.error('Website crawl status error', error);
    captureException(error, { route: 'onboarding/website-crawl/status', jobId: req.params.jobId });
    return res.status(500).json({
      error: error.message || 'Failed to load website crawl status',
    });
  }
});

router.get('/website-crawl/latest', async (req, res) => {
  if (!validateInternalApiKey(req, res)) {
    return;
  }

  try {
    const restaurantId = String(req.query.restaurantId || '').trim();
    const purpose = normalizeWebsiteCrawlPurpose(req.query.purpose || 'activation_assets');

    if (!restaurantId) {
      return res.status(400).json({ error: 'Missing restaurantId' });
    }

    const job = await getLatestWebsiteCrawlJob({
      restaurantId,
      purpose,
    });

    if (!job) {
      return res.status(404).json({ error: 'Website crawl job not found' });
    }

    return res.json(serializeWebsiteCrawlJob(job));
  } catch (error) {
    logger.error('Website crawl latest error', error);
    captureException(error, { route: 'onboarding/website-crawl/latest', restaurantId: req.query?.restaurantId });
    return res.status(500).json({
      error: error.message || 'Failed to load latest website crawl',
    });
  }
});

router.post('/scrape-website', async (req, res) => {
  if (!validateInternalApiKey(req, res)) {
    return;
  }

  try {
    req.body = {
      ...req.body,
      purpose: req.body?.purpose || 'activation_assets',
    };
    return await handleWebsiteCrawlStart(req, res);
  } catch (error) {
    logger.error('Website crawl enqueue alias error', error);
    captureException(error, { route: 'onboarding/scrape-website', restaurantId: req.body?.restaurantId });
    return res.status(500).json({
      error: error.message || 'Failed to start website crawl',
    });
  }
});

export default router;
