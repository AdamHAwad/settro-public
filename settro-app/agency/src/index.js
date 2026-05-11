import 'dotenv/config';
import express from 'express';
import { closeDb } from './db.js';
import logger, { newCorrelationId } from './logger.js';
import { getLogLevel } from './logger.js';
import {
  getOutboxHealthSnapshot,
  enqueueBackfill,
  getDomainStateForRestaurant,
  getSandboxPreviewForRestaurant,
  enqueueBrokenWebsiteRebuilds,
  processOutboxBatch,
  recheckDomainForRestaurant,
  runSandboxSimulation,
  processTwilioEventEnvelope,
  reconcilePendingApprovals,
} from './workflow.js';
import {
  getWebsiteCrawlHealthSnapshot,
  processWebsiteCrawlBatch,
} from './website-crawl.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

let workerTimer = null;
let workerBusy = false;
let lastApprovalPollAt = 0;
let workerDisabledLogged = false;
let runCount = 0;

function summarizeBody(body) {
  if (!body) return { body_present: false };
  if (Array.isArray(body)) {
    return {
      body_type: 'array',
      body_length: body.length,
    };
  }
  if (body && typeof body === 'object') {
    return {
      body_type: 'object',
      body_keys: Object.keys(body).slice(0, 15),
      body_key_count: Object.keys(body).length,
    };
  }
  return {
    body_type: typeof body,
  };
}

function summarizeTwilioEvents(body) {
  const events = Array.isArray(body) ? body : [body];
  return {
    event_count: events.length,
    event_types: events
      .map((event) => String(event?.type || event?.Type || 'unknown'))
      .filter((value, index, list) => value && list.indexOf(value) === index)
      .slice(0, 20),
    event_hints: events
      .map((event) => ({
        type: String(event?.type || event?.Type || 'unknown'),
        has_data: Boolean(event?.data || event?.Data),
      }))
      .slice(0, 5),
  };
}

function buildRequestMeta(req = {}) {
  const headers = req?.headers || {};
  return {
    request_id: req.requestId || headers['x-request-id'] || null,
    correlation_id: headers['x-correlation-id'] || headers['x-request-id'] || req.requestId || null,
    route: req.path || req.originalUrl || null,
    method: req.method || null,
    ip: req.ip || null,
    query_key_count: Object.keys(req.query || {}).length,
  };
}

function isComplianceV2Enabled() {
  return String(process.env.AGENCY_A2P_COMPLIANCE_V2_ENABLED || 'false') === 'true';
}

app.use((req, res, next) => {
  const requestId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
  req.headers['x-request-id'] = requestId;
  req.requestId = requestId;
  const startMs = Date.now();
  const requestLogMeta = {
    ...buildRequestMeta(req),
    query_keys: Object.keys(req.query || {}),
    body: summarizeBody(req.body),
  };
  if (getLogLevel() === 'debug') {
    logger.debug('agency_http_request_started', requestLogMeta);
  } else {
    logger.info('agency_http_request_started', requestLogMeta);
  }

  res.on('finish', () => {
    const completionMeta = {
      ...buildRequestMeta(req),
      status: res.statusCode,
      duration_ms: Date.now() - startMs,
    };
    if (getLogLevel() === 'debug') {
      logger.debug('agency_http_request_completed', completionMeta);
    } else {
      logger.info('agency_http_request_completed', completionMeta);
    }
  });

  next();
});

async function runWorkerTick() {
  if (workerBusy) return;
  workerBusy = true;
  const correlationId = newCorrelationId();
  runCount += 1;
  const workerContext = {
    correlation_id: correlationId,
    worker_run: runCount,
    worker_name: 'agency_outbox_worker',
  };
  try {
    const enabled = String(process.env.AGENCY_AUTOMATION_ENABLED || 'false') === 'true';
    if (!enabled) {
      if (!workerDisabledLogged) {
        logger.warn('agency_worker_disabled', {
          reason: 'AGENCY_AUTOMATION_ENABLED is false',
          ...workerContext,
        });
        workerDisabledLogged = true;
      }
      logger.info('agency_worker_tick_skipped', {
        ...workerContext,
        reason: 'automation disabled',
      });
      return;
    }
    const before = await getOutboxHealthSnapshot();
    const crawlBefore = await getWebsiteCrawlHealthSnapshot();
    logger.info('agency_worker_outbox_health_before', {
      ...workerContext,
      ...before,
      crawl_jobs: crawlBefore,
    });

    const outboxBatchSize = Number(process.env.AGENCY_OUTBOX_BATCH_SIZE || 5);
    const result = await processOutboxBatch(outboxBatchSize, { ...workerContext, trigger: 'interval' });
    const successCount = result.filter((entry) => entry?.ok).length;
    if (result.length === 0) {
      logger.info('agency_worker_tick_no_outbox_items', {
        ...workerContext,
        outbox_batch_size: outboxBatchSize,
      });
    }
    logger.info('agency_worker_tick_processed', {
      ...workerContext,
      outbox_batch_size: outboxBatchSize,
      processed_count: result.length,
      processed_success: successCount,
      processed_failed: result.length - successCount,
    });
    const websiteCrawlBatchSize = Number(process.env.WEBSITE_CRAWL_BATCH_SIZE || 1);
    const crawlResults = await processWebsiteCrawlBatch(websiteCrawlBatchSize, {
      ...workerContext,
      trigger: 'interval',
    });
    const crawlSuccessCount = crawlResults.filter((entry) => entry?.ok).length;
    logger.info('agency_worker_website_crawl_processed', {
      ...workerContext,
      website_crawl_batch_size: websiteCrawlBatchSize,
      processed_count: crawlResults.length,
      processed_success: crawlSuccessCount,
      processed_failed: crawlResults.length - crawlSuccessCount,
    });
    const after = await getOutboxHealthSnapshot();
    const crawlAfter = await getWebsiteCrawlHealthSnapshot();
    logger.info('agency_worker_outbox_health_after', {
      ...workerContext,
      ...after,
      crawl_jobs: crawlAfter,
    });

    const pollIntervalMs = Number(process.env.AGENCY_APPROVAL_POLL_INTERVAL_MS || 900000);
    const now = Date.now();
    if (!lastApprovalPollAt || now - lastApprovalPollAt >= Math.max(60000, pollIntervalMs)) {
      lastApprovalPollAt = now;
      const reconcileBatch = Number(process.env.AGENCY_APPROVAL_POLL_BATCH || 50);
      const reconcile = await reconcilePendingApprovals(reconcileBatch, { ...workerContext, trigger: 'poll' });
      logger.info('agency_worker_approval_poll', {
        ...workerContext,
        trigger: 'poll',
        reconcile_batch: reconcileBatch,
        reconcile_checked: reconcile?.checked || 0,
        reconcile_outcomes: reconcile?.outcomes?.length || 0,
      });
    }
  } catch (error) {
    logger.error('agency_worker_tick_failed', {
      ...workerContext,
      error: error?.message || 'worker_tick_failed',
    });
  } finally {
    workerBusy = false;
  }
}

app.get('/health', async (_req, res) => {
  const requestMeta = buildRequestMeta(_req);
  const fallbackRequestId = _req?.requestId || newCorrelationId();
  if (!requestMeta.request_id) requestMeta.request_id = fallbackRequestId;
  if (!requestMeta.correlation_id) requestMeta.correlation_id = requestMeta.request_id;
  try {
    const healthOutbox = await getOutboxHealthSnapshot();
    const crawlHealth = await getWebsiteCrawlHealthSnapshot();
    const payload = {
      ok: true,
      service: '@settro/agency',
      timestamp: new Date().toISOString(),
      workerBusy,
      automationEnabled: String(process.env.AGENCY_AUTOMATION_ENABLED || 'false') === 'true',
      complianceV2Enabled: isComplianceV2Enabled(),
      lastApprovalPollAt,
      logLevel: getLogLevel(),
      outbox: healthOutbox,
      websiteCrawlJobs: crawlHealth,
    };
    logger.info('agency_health_request_success', {
      ...requestMeta,
      outbox: healthOutbox,
      website_crawl_jobs: crawlHealth,
    });
    res.json(payload);
  } catch (error) {
    logger.error('agency_health_request_failed', {
      ...requestMeta,
      error: error?.message || 'health_check_failed',
    });
    res.status(500).json({
      ok: false,
      error: error?.message || 'health_check_failed',
    });
  }
});

app.post('/twilio/event-streams/:secret', async (req, res) => {
  const expected = process.env.AGENCY_EVENT_STREAM_SECRET;
  const got = String(req.params.secret || '');
  const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
  const eventContext = {
    ...buildRequestMeta(req),
    correlation_id: correlationId,
    source: 'twilio_event_stream',
    body: summarizeBody(req.body),
    ...summarizeTwilioEvents(req.body),
  };

  if (!expected || got !== expected) {
    logger.warn('agency_event_stream_auth_failed', {
      ...eventContext,
      secret_expected: Boolean(expected),
      secret_length: expected ? expected.length : 0,
      provided_secret: got || null,
    });
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    await processTwilioEventEnvelope(req.body, {
      ...eventContext,
      source: 'twilio_event_stream',
    });
    logger.info('agency_event_stream_processed', {
      ...eventContext,
      event_count: eventContext.event_count,
    });
    return res.json({ ok: true });
  } catch (error) {
    logger.error('agency_event_stream_processing_failed', {
      ...eventContext,
      error: error?.message || 'processing_failed',
    });
    return res.status(500).json({ error: 'Processing failed' });
  }
});

app.post('/internal/backfill', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_backfill',
    body: summarizeBody(req.body),
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_backfill_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const backfillEnabled = String(process.env.AGENCY_BACKFILL_ENABLED || 'false') === 'true';
  if (!backfillEnabled) {
    logger.warn('agency_backfill_blocked', {
      ...requestContext,
      reason: 'AGENCY_BACKFILL_ENABLED false',
    });
    return res.status(403).json({ error: 'Backfill disabled by AGENCY_BACKFILL_ENABLED' });
  }

  try {
    const force = Boolean(req.body?.force);
    const correlationId = newCorrelationId();
    logger.info('agency_backfill_requested', {
      ...requestContext,
      correlation_id: correlationId,
      force,
    });
    const result = await enqueueBackfill({ force });
    logger.info('agency_backfill_completed', {
      ...requestContext,
      correlation_id: correlationId,
      ...result,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_backfill_failed', {
      ...requestContext,
      error: error?.message || 'backfill_failed',
    });
    return res.status(500).json({ error: 'Backfill failed' });
  }
});

app.post('/internal/websites/rebuild-broken', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_websites_rebuild_broken',
    body: summarizeBody(req.body),
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_websites_rebuild_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const force = Boolean(req.body?.force);
    const correlationId = newCorrelationId();
    logger.info('agency_websites_rebuild_requested', {
      ...requestContext,
      correlation_id: correlationId,
      force,
    });
    const result = await enqueueBrokenWebsiteRebuilds({ force });
    logger.info('agency_websites_rebuild_completed', {
      ...requestContext,
      correlation_id: correlationId,
      ...result,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_websites_rebuild_failed', {
      ...requestContext,
      error: error?.message || 'websites_rebuild_failed',
    });
    return res.status(500).json({ error: 'Failed to enqueue broken website rebuilds' });
  }
});

app.get('/internal/sandbox/:restaurantId', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_sandbox_preview',
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_sandbox_preview_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const { restaurantId } = req.params;
    const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
    const result = await getSandboxPreviewForRestaurant(restaurantId, {
      ...requestContext,
      correlation_id: correlationId,
      restaurant_id: restaurantId,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_sandbox_preview_failed', {
      ...requestContext,
      restaurant_id: req.params?.restaurantId || null,
      error: error?.message || 'sandbox_preview_failed',
    });
    const status = String(error?.message || '').toLowerCase().includes('not found') ? 404 : 500;
    return res.status(status).json({ error: error?.message || 'Sandbox preview failed' });
  }
});

app.post('/internal/sandbox/:restaurantId/simulate', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_sandbox_simulate',
    body: summarizeBody(req.body),
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_sandbox_simulate_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const autoSubmitEnabled = String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || 'false') === 'true';
  if (autoSubmitEnabled) {
    logger.warn('agency_sandbox_simulate_blocked', {
      ...requestContext,
      restaurant_id: req.params?.restaurantId || null,
      reason: 'AGENCY_AUTO_SUBMIT_ENABLED true',
    });
    return res
      .status(403)
      .json({ error: 'Sandbox mode is only available when AGENCY_AUTO_SUBMIT_ENABLED=false' });
  }

  try {
    const { restaurantId } = req.params;
    const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
    const result = await runSandboxSimulation(restaurantId, {
      ...requestContext,
      correlation_id: correlationId,
      restaurant_id: restaurantId,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_sandbox_simulate_failed', {
      ...requestContext,
      restaurant_id: req.params?.restaurantId || null,
      error: error?.message || 'sandbox_simulation_failed',
    });
    const status = String(error?.message || '').toLowerCase().includes('not found') ? 404 : 500;
    return res.status(status).json({ error: error?.message || 'Sandbox simulation failed' });
  }
});

app.get('/internal/domain/:restaurantId', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_domain_state',
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_domain_state_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const { restaurantId } = req.params;
    const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
    const result = await getDomainStateForRestaurant(restaurantId, {
      ...requestContext,
      correlation_id: correlationId,
      restaurant_id: restaurantId,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_domain_state_failed', {
      ...requestContext,
      restaurant_id: req.params?.restaurantId || null,
      error: error?.message || 'domain_state_failed',
    });
    const status = String(error?.message || '').toLowerCase().includes('not found') ? 404 : 500;
    return res.status(status).json({ error: error?.message || 'Failed to load domain state' });
  }
});

app.post('/internal/domain/:restaurantId/recheck', async (req, res) => {
  const requestContext = {
    ...buildRequestMeta(req),
    source: 'internal_domain_recheck',
    body: summarizeBody(req.body),
  };

  const expected = process.env.AGENCY_INTERNAL_API_KEY;
  const auth = req.headers.authorization || '';
  if (!expected || auth !== `Bearer ${expected}`) {
    logger.warn('agency_domain_recheck_auth_failed', requestContext);
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const { restaurantId } = req.params;
    const correlationId = req.headers['x-correlation-id'] || req.headers['x-request-id'] || newCorrelationId();
    const result = await recheckDomainForRestaurant(restaurantId, {
      ...requestContext,
      correlation_id: correlationId,
      restaurant_id: restaurantId,
    });
    return res.json({ ok: true, ...result });
  } catch (error) {
    logger.error('agency_domain_recheck_failed', {
      ...requestContext,
      restaurant_id: req.params?.restaurantId || null,
      error: error?.message || 'domain_recheck_failed',
    });
    const status = String(error?.message || '').toLowerCase().includes('not found') ? 404 : 500;
    return res.status(status).json({ error: error?.message || 'Failed to recheck domain state' });
  }
});

const port = Number(process.env.PORT || 8080);
app.listen(port, () => {
  const envChecks = [
    'DATABASE_URL',
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'AGENCY_EVENT_STREAM_SECRET',
    'AGENCY_INTERNAL_API_KEY',
    'BACKEND_WEBHOOK_BASE_URL',
    'AGENCY_PUBLIC_BASE_URL',
    'VERCEL_API_TOKEN',
    'VERCEL_TEAM_ID',
  ];
  const envWarnings = envChecks.filter((name) => !process.env[name]);
  if (envWarnings.length > 0) {
    logger.warn('agency_env_missing', {
      missing_vars: envWarnings,
      count: envWarnings.length,
    });
  }
  logger.info('agency_config', {
    node_env: process.env.NODE_ENV || 'development',
    service: '@settro/agency',
    region: process.env.AGENCY_REGION || null,
    automation_enabled: String(process.env.AGENCY_AUTOMATION_ENABLED || 'false') === 'true',
    auto_submit_enabled: String(process.env.AGENCY_AUTO_SUBMIT_ENABLED || 'false') === 'true',
    compliance_v2_enabled: isComplianceV2Enabled(),
    auto_purchase_domain: String(process.env.AUTO_PURCHASE_DOMAIN || 'false') === 'true',
    backfill_enabled: String(process.env.AGENCY_BACKFILL_ENABLED || 'false') === 'true',
    log_level: getLogLevel(),
    worker_interval_ms: Number(process.env.AGENCY_WORKER_INTERVAL_MS || 10000),
    request_trace_mode: process.env.AGENCY_LOG_LEVEL || process.env.LOG_LEVEL || 'info',
  });

  logger.info('agency_service_started', {
    port,
    automationEnabled: String(process.env.AGENCY_AUTOMATION_ENABLED || 'false') === 'true',
    outboxBatch: Number(process.env.AGENCY_OUTBOX_BATCH_SIZE || 5),
    approvalPollMs: Number(process.env.AGENCY_APPROVAL_POLL_INTERVAL_MS || 900000),
    complianceV2Enabled: isComplianceV2Enabled(),
    intervalMs: Number(process.env.AGENCY_WORKER_INTERVAL_MS || 10000),
    logLevel: getLogLevel(),
    webhookBase: process.env.BACKEND_WEBHOOK_BASE_URL || process.env.BACKEND_BASE_URL || null,
    approvalPollInterval: Number(process.env.AGENCY_APPROVAL_RECONCILE_BATCH || 50),
  });

  const intervalMs = Number(process.env.AGENCY_WORKER_INTERVAL_MS || 10000);
  workerTimer = setInterval(() => {
    runWorkerTick().catch((error) => {
      logger.error('agency_worker_tick_unhandled', { error: error?.message || 'tick_error' });
    });
  }, intervalMs);

  runWorkerTick().catch((error) => {
    logger.error('agency_initial_worker_run_failed', { error: error?.message || 'worker_run_failed' });
  });
});

process.on('unhandledRejection', (error) => {
  logger.error('agency_unhandled_rejection', { error: error?.message || 'unhandled_rejection', stack: error?.stack });
});

process.on('uncaughtException', (error) => {
  logger.error('agency_unhandled_exception', { error: error?.message || 'uncaught_exception', stack: error?.stack });
});

async function shutdown(signal) {
  logger.info('agency_service_shutdown', { signal });
  if (workerTimer) clearInterval(workerTimer);
  await closeDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
