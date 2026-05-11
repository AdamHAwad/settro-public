/**
 * Webhook Admin API Routes
 *
 * Admin endpoints for managing the webhook queue, viewing failed jobs,
 * and replaying dead letter queue items.
 */

import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import {
  getQueueStats,
  getFailedJobs,
  getDeadLetterJobs,
  retryFailedJob,
  replayDeadLetterJob,
  removeDeadLetterJob,
} from '../lib/webhook-queue.js';

const router = express.Router();

/**
 * Simple API key authentication for admin endpoints
 * In production, this should be more robust
 */
function requireAdminAuth(req, res, next) {
  const apiKey = req.headers['x-admin-api-key'];
  const expectedKey = process.env.ADMIN_API_KEY;

  if (!expectedKey) {
    // Allow if no key is configured (development)
    logger.warn('ADMIN_API_KEY not configured - allowing unauthenticated access');
    return next();
  }

  if (!apiKey || apiKey !== expectedKey) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

/**
 * GET /webhook-admin/stats
 *
 * Get queue statistics
 */
router.get('/stats', requireAdminAuth, async (req, res) => {
  try {
    const stats = await getQueueStats();
    res.json(stats);
  } catch (error) {
    logger.error('Error getting queue stats', error);
    captureException(error, { route: 'webhook-admin/stats' });
    res.status(500).json({ error: 'Failed to get queue stats' });
  }
});

/**
 * GET /webhook-admin/failed
 *
 * Get failed jobs from the main queue
 */
router.get('/failed', requireAdminAuth, async (req, res) => {
  try {
    const { start = 0, end = 100 } = req.query;
    const jobs = await getFailedJobs(parseInt(start), parseInt(end));
    res.json({ jobs, count: jobs.length });
  } catch (error) {
    logger.error('Error getting failed jobs', error);
    captureException(error, { route: 'webhook-admin/failed' });
    res.status(500).json({ error: 'Failed to get failed jobs' });
  }
});

/**
 * GET /webhook-admin/dead-letter
 *
 * Get jobs from the dead letter queue
 */
router.get('/dead-letter', requireAdminAuth, async (req, res) => {
  try {
    const { start = 0, end = 100 } = req.query;
    const jobs = await getDeadLetterJobs(parseInt(start), parseInt(end));
    res.json({ jobs, count: jobs.length });
  } catch (error) {
    logger.error('Error getting dead letter jobs', error);
    captureException(error, { route: 'webhook-admin/dead-letter' });
    res.status(500).json({ error: 'Failed to get dead letter jobs' });
  }
});

/**
 * POST /webhook-admin/failed/:jobId/retry
 *
 * Retry a failed job from the main queue
 */
router.post('/failed/:jobId/retry', requireAdminAuth, async (req, res) => {
  try {
    const { jobId } = req.params;
    await retryFailedJob(jobId);

    logger.info('Admin retried failed job', { jobId, admin: req.ip });
    res.json({ success: true, message: `Job ${jobId} queued for retry` });
  } catch (error) {
    logger.error('Error retrying failed job', { jobId: req.params.jobId, error: error.message });
    captureException(error, { route: 'webhook-admin/failed/retry', jobId: req.params.jobId });

    if (error.message.includes('not found')) {
      return res.status(404).json({ error: error.message });
    }

    res.status(500).json({ error: 'Failed to retry job' });
  }
});

/**
 * POST /webhook-admin/dead-letter/:jobId/replay
 *
 * Replay a job from the dead letter queue
 */
router.post('/dead-letter/:jobId/replay', requireAdminAuth, async (req, res) => {
  try {
    const { jobId } = req.params;
    const newJob = await replayDeadLetterJob(jobId);

    logger.info('Admin replayed dead letter job', {
      deadLetterJobId: jobId,
      newJobId: newJob.id,
      admin: req.ip,
    });

    res.json({
      success: true,
      message: `Dead letter job ${jobId} replayed as job ${newJob.id}`,
      newJobId: newJob.id,
    });
  } catch (error) {
    logger.error('Error replaying dead letter job', { jobId: req.params.jobId, error: error.message });
    captureException(error, { route: 'webhook-admin/dead-letter/replay', jobId: req.params.jobId });

    if (error.message.includes('not found')) {
      return res.status(404).json({ error: error.message });
    }

    res.status(500).json({ error: 'Failed to replay job' });
  }
});

/**
 * DELETE /webhook-admin/dead-letter/:jobId
 *
 * Remove a job from the dead letter queue
 */
router.delete('/dead-letter/:jobId', requireAdminAuth, async (req, res) => {
  try {
    const { jobId } = req.params;
    await removeDeadLetterJob(jobId);

    logger.info('Admin removed dead letter job', { jobId, admin: req.ip });
    res.json({ success: true, message: `Dead letter job ${jobId} removed` });
  } catch (error) {
    logger.error('Error removing dead letter job', { jobId: req.params.jobId, error: error.message });
    captureException(error, { route: 'webhook-admin/dead-letter/remove', jobId: req.params.jobId });

    if (error.message.includes('not found')) {
      return res.status(404).json({ error: error.message });
    }

    res.status(500).json({ error: 'Failed to remove job' });
  }
});

/**
 * POST /webhook-admin/dead-letter/replay-all
 *
 * Replay all jobs from the dead letter queue
 */
router.post('/dead-letter/replay-all', requireAdminAuth, async (req, res) => {
  try {
    const jobs = await getDeadLetterJobs(0, 1000);
    const results = [];

    for (const job of jobs) {
      try {
        const newJob = await replayDeadLetterJob(job.id);
        results.push({ originalId: job.id, newId: newJob.id, success: true });
      } catch (error) {
        results.push({ originalId: job.id, success: false, error: error.message });
      }
    }

    const succeeded = results.filter(r => r.success).length;
    const failed = results.filter(r => !r.success).length;

    logger.info('Admin replayed all dead letter jobs', {
      total: jobs.length,
      succeeded,
      failed,
      admin: req.ip,
    });

    res.json({
      success: true,
      message: `Replayed ${succeeded} jobs, ${failed} failed`,
      results,
    });
  } catch (error) {
    logger.error('Error replaying all dead letter jobs', error);
    captureException(error, { route: 'webhook-admin/dead-letter/replay-all' });
    res.status(500).json({ error: 'Failed to replay all jobs' });
  }
});

export default router;
