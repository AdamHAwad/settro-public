import express from 'express';
import { randomUUID } from 'crypto';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { enqueueWebhook, getWebhookQueue } from '../lib/webhook-queue.js';
import { isStudioEnabled } from '../services/studio-config.js';

const router = express.Router();
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;
const STUDIO_AGENT_TRACE_MARKER = '🧭';

function validateInternalApiKey(req, res, next) {
  const apiKey = req.headers['x-internal-api-key'];

  if (!INTERNAL_API_KEY) {
    logger.warn('[Studio] INTERNAL_API_KEY not configured - allowing request');
    return next();
  }

  if (apiKey !== INTERNAL_API_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

function requireStudioEnabled(req, res, next) {
  if (!isStudioEnabled()) {
    return res.status(403).json({ error: 'Studio is disabled' });
  }

  next();
}

router.post('/generate', validateInternalApiKey, requireStudioEnabled, async (req, res) => {
  try {
    const projectId = String(req.body?.projectId || '').trim();
    const modelAlias = req.body?.modelAlias || undefined;

    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    const requestId = req.requestId || randomUUID();
    const idempotencyKey = `studio_generate_${projectId}_${Date.now()}`;

    const job = await enqueueWebhook(
      {
        type: 'studio_generate',
        source: `studio:${projectId}`,
        payload: {
          projectId,
          modelAlias,
        },
        metadata: {
          idempotencyKey,
          originalTimestamp: new Date().toISOString(),
          requestId,
        },
      },
      {
        attempts: 4,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
    );

    return res.json({
      status: 'queued',
      jobId: job.id,
      requestId,
    });
  } catch (error) {
    logger.error('[Studio] Failed to enqueue generation job', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/studio/generate', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to queue generation job' });
  }
});

router.post('/agent/start', validateInternalApiKey, requireStudioEnabled, async (req, res) => {
  try {
    const projectId = String(req.body?.projectId || '').trim();
    const locale = String(req.body?.locale || 'en-US').trim() || 'en-US';
    const startupToken = String(req.body?.startupToken || '').trim();
    const restoreAgentStatus = String(req.body?.restoreAgentStatus || 'idle').trim() || 'idle';
    const seededQuestionAnswers =
      req.body?.seededQuestionAnswers &&
      typeof req.body.seededQuestionAnswers === 'object'
        ? req.body.seededQuestionAnswers
        : {};
    const seededBriefSummary =
      typeof req.body?.seededBriefSummary === 'string'
        ? req.body.seededBriefSummary
        : null;
    const selectedCreativeMode =
      typeof req.body?.selectedCreativeMode === 'string'
        ? req.body.selectedCreativeMode
        : null;

    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    if (!startupToken) {
      return res.status(400).json({ error: 'startupToken is required' });
    }

    const requestId = req.requestId || randomUUID();
    const idempotencyKey = `studio_agent_start_${projectId}`;
    const queue = getWebhookQueue();
    const existingJob = await queue.getJob(idempotencyKey);

    logger.info(`${STUDIO_AGENT_TRACE_MARKER} [StudioAgentTrace] backend.enqueue_start.inspect`, {
      projectId,
      requestId,
      startupToken,
      idempotencyKey,
      hasExistingJob: Boolean(existingJob),
      existingJobId: existingJob?.id || null,
    });

    if (existingJob) {
      return res.json({
        status: 'queued',
        jobId: existingJob.id,
        requestId,
        duplicate: true,
      });
    }

    const job = await enqueueWebhook(
      {
        type: 'studio_agent_start',
        source: `studio:${projectId}`,
        payload: {
          projectId,
          locale,
          startupToken,
          restoreAgentStatus,
          seededQuestionAnswers,
          seededBriefSummary,
          selectedCreativeMode,
        },
        metadata: {
          idempotencyKey,
          originalTimestamp: new Date().toISOString(),
          requestId,
        },
      },
      {
        attempts: 4,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );

    logger.info(`${STUDIO_AGENT_TRACE_MARKER} [StudioAgentTrace] backend.enqueue_start.queued`, {
      projectId,
      requestId,
      startupToken,
      idempotencyKey,
      jobId: job.id,
    });

    return res.json({
      status: 'queued',
      jobId: job.id,
      requestId,
    });
  } catch (error) {
    logger.error('[Studio] Failed to enqueue startup job', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/studio/agent/start', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to queue startup job' });
  }
});

router.post('/publish', validateInternalApiKey, requireStudioEnabled, async (req, res) => {
  try {
    const projectId = String(req.body?.projectId || '').trim();
    const channels = Array.isArray(req.body?.channels) ? req.body.channels : undefined;

    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    const requestId = req.requestId || randomUUID();
    const idempotencyKey = `studio_publish_${projectId}_${Date.now()}`;

    const job = await enqueueWebhook(
      {
        type: 'studio_publish',
        source: `studio:${projectId}`,
        payload: {
          projectId,
          channels,
        },
        metadata: {
          idempotencyKey,
          originalTimestamp: new Date().toISOString(),
          requestId,
        },
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2500,
        },
      },
    );

    return res.json({
      status: 'queued',
      jobId: job.id,
      requestId,
    });
  } catch (error) {
    logger.error('[Studio] Failed to enqueue publish job', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/studio/publish', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to queue publish job' });
  }
});

router.post('/cleanup', validateInternalApiKey, async (req, res) => {
  try {
    const limit = Number.parseInt(String(req.body?.limit || '50'), 10);
    const requestId = req.requestId || randomUUID();

    const job = await enqueueWebhook(
      {
        type: 'studio_retention_cleanup',
        source: 'studio:retention',
        payload: {
          limit: Number.isFinite(limit) ? limit : 50,
        },
        metadata: {
          idempotencyKey: `studio_cleanup_${Date.now()}`,
          originalTimestamp: new Date().toISOString(),
          requestId,
        },
      },
      {
        attempts: 1,
      },
    );

    return res.json({
      status: 'queued',
      jobId: job.id,
      requestId,
    });
  } catch (error) {
    logger.error('[Studio] Failed to enqueue retention cleanup job', {
      error: error.message,
      requestId: req.requestId,
    });
    captureException(error, { route: '/studio/cleanup', requestId: req.requestId });
    return res.status(500).json({ error: 'Failed to queue retention cleanup job' });
  }
});

export default router;
