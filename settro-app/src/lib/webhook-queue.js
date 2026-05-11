/**
 * Webhook Queue Service
 *
 * Provides robust webhook processing with Redis/BullMQ.
 * Features:
 * - Persistent queue for webhook jobs
 * - Exponential backoff retry with 5 attempts
 * - Dead letter queue for failed webhooks
 * - Job introspection and replay capabilities
 */

import { Queue, Worker, QueueEvents } from 'bullmq';
import Redis from 'ioredis';
import logger from './logger.js';

// Redis connection configuration
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

function sanitizeQueueNamespace(value) {
  if (!value) return null;
  const cleaned = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return cleaned || null;
}

function extractSupabaseProjectRefFromUrl(url) {
  if (!url) return null;

  const username = decodeURIComponent(url.username || '');
  if (username.includes('.')) {
    const usernameParts = username.split('.').filter(Boolean);
    // Supabase pooler usernames are usually postgres.<project_ref>.
    if (usernameParts.length >= 2) {
      const candidate = sanitizeQueueNamespace(usernameParts[1]);
      if (candidate) return candidate;
    }
  }

  const host = String(url.hostname || '').toLowerCase();
  // Direct connection pattern: db.<project_ref>.supabase.co
  const dbHostMatch = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
  if (dbHostMatch?.[1]) {
    const candidate = sanitizeQueueNamespace(dbHostMatch[1]);
    if (candidate) return candidate;
  }

  // API URL pattern: <project_ref>.supabase.co
  const apiHostMatch = host.match(/^([a-z0-9]+)\.supabase\.co$/);
  if (apiHostMatch?.[1]) {
    const candidate = sanitizeQueueNamespace(apiHostMatch[1]);
    if (candidate) return candidate;
  }

  return null;
}

export function deriveQueueNamespace({
  databaseUrl = process.env.DATABASE_URL,
  environmentName = process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV,
} = {}) {
  if (!databaseUrl) return sanitizeQueueNamespace(environmentName) || null;

  try {
    const url = new URL(databaseUrl);
    const host = url.hostname;
    const parts = host.split('.');
    const envNamespace = sanitizeQueueNamespace(environmentName);
    const projectRefNamespace = extractSupabaseProjectRefFromUrl(url);

    if (envNamespace && projectRefNamespace) {
      return sanitizeQueueNamespace(`${envNamespace}-${projectRefNamespace}`);
    }
    if (projectRefNamespace) return projectRefNamespace;
    if (envNamespace) return envNamespace;

    // Supabase default host format: db.<project_ref>.supabase.co
    if (parts.length >= 4 && parts[0] === 'db' && parts[2] === 'supabase' && parts[3] === 'co') {
      return sanitizeQueueNamespace(parts[1]);
    }

    // Fallback to first hostname label (stable enough for most environments).
    return sanitizeQueueNamespace(parts[0]);
  } catch {
    return sanitizeQueueNamespace(environmentName) || null;
  }
}

function withNamespace(baseName, namespace) {
  return namespace ? `${baseName}-${namespace}` : baseName;
}

// Queue names
// Allow per-environment isolation even if Redis is shared (staging vs production).
// Priority:
// 1) Explicit queue names (escape hatch)
// 2) Derived names using an environment namespace (preferred)
const QUEUE_NAMESPACE =
  sanitizeQueueNamespace(process.env.QUEUE_NAMESPACE) ||
  deriveQueueNamespace();

const WEBHOOK_QUEUE_NAME =
  process.env.WEBHOOK_QUEUE_NAME || withNamespace('webhook-processing', QUEUE_NAMESPACE);
const DEAD_LETTER_QUEUE_NAME =
  process.env.DEAD_LETTER_QUEUE_NAME || withNamespace('webhook-dead-letter', QUEUE_NAMESPACE);

// Retry configuration
const MAX_RETRIES = 5;
const INITIAL_DELAY_MS = 1000; // 1 second
const BACKOFF_MULTIPLIER = 2;

// Singleton instances
let redisConnection = null;
let webhookQueue = null;
let deadLetterQueue = null;
let webhookWorker = null;
let queueEvents = null;

/**
 * Get or create Redis connection
 * @returns {Redis} Redis connection instance
 */
export function getRedisConnection() {
  if (!redisConnection) {
    redisConnection = new Redis(REDIS_URL, {
      maxRetriesPerRequest: null, // Required for BullMQ
      enableReadyCheck: false,
    });

    redisConnection.on('error', (err) => {
      logger.error('Redis connection error', { error: err.message });
    });

    redisConnection.on('connect', () => {
      logger.info('Redis connected for webhook queue');
    });
  }
  return redisConnection;
}

/**
 * Get or create the main webhook processing queue
 * @returns {Queue} BullMQ Queue instance
 */
export function getWebhookQueue() {
  if (!webhookQueue) {
    webhookQueue = new Queue(WEBHOOK_QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: MAX_RETRIES,
        backoff: {
          type: 'exponential',
          delay: INITIAL_DELAY_MS,
        },
        removeOnComplete: {
          age: 24 * 60 * 60, // Keep completed jobs for 24 hours
          count: 1000, // Keep last 1000 completed jobs
        },
        removeOnFail: false, // Keep failed jobs for inspection
      },
    });

    logger.info('Webhook queue initialized', { queueName: WEBHOOK_QUEUE_NAME });
  }
  return webhookQueue;
}

/**
 * Get or create the dead letter queue
 * @returns {Queue} BullMQ Queue instance for dead letters
 */
export function getDeadLetterQueue() {
  if (!deadLetterQueue) {
    deadLetterQueue = new Queue(DEAD_LETTER_QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        removeOnComplete: false, // Always keep dead letter jobs
        removeOnFail: false,
      },
    });

    logger.info('Dead letter queue initialized', { queueName: DEAD_LETTER_QUEUE_NAME });
  }
  return deadLetterQueue;
}

/**
 * Get queue events for monitoring
 * @returns {QueueEvents} BullMQ QueueEvents instance
 */
export function getQueueEvents() {
  if (!queueEvents) {
    queueEvents = new QueueEvents(WEBHOOK_QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }
  return queueEvents;
}

/**
 * Webhook job data structure
 * @typedef {Object} WebhookJobData
 * @property {string} type - Webhook type (e.g., 'sms', 'facebook', 'instagram', 'voice')
 * @property {string} source - Source identifier (e.g., phone number, page ID)
 * @property {Object} payload - Original webhook payload
 * @property {Object} metadata - Additional metadata
 * @property {string} metadata.originalTimestamp - When webhook was received
 * @property {string} metadata.idempotencyKey - Key for deduplication
 * @property {string} [metadata.restaurantId] - Associated restaurant if known
 */

/**
 * Add a webhook job to the processing queue
 * @param {WebhookJobData} jobData - Webhook job data
 * @param {Object} [options] - Additional job options
 * @returns {Promise<import('bullmq').Job>} The created job
 */
export async function enqueueWebhook(jobData, options = {}) {
  const queue = getWebhookQueue();

  const jobId = jobData.metadata?.idempotencyKey || `${jobData.type}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const job = await queue.add(jobData.type, jobData, {
    jobId,
    ...options,
  });

  logger.info('Webhook job enqueued', {
    jobId: job.id,
    type: jobData.type,
    source: jobData.source,
    idempotencyKey: jobData.metadata?.idempotencyKey,
  });

  return job;
}

/**
 * Move a failed job to the dead letter queue
 * @param {import('bullmq').Job} job - The failed job
 * @param {Error} error - The error that caused the failure
 */
async function moveToDeadLetter(job, error) {
  const dlq = getDeadLetterQueue();

  const deadLetterData = {
    originalJobId: job.id,
    originalJobData: job.data,
    failedAt: new Date().toISOString(),
    attemptsMade: job.attemptsMade,
    lastError: {
      message: error.message,
      stack: error.stack,
      name: error.name,
    },
    failureHistory: job.stacktrace || [],
  };

  await dlq.add('dead-letter', deadLetterData, {
    jobId: `dlq_${job.id}`,
  });

  logger.warn('Webhook moved to dead letter queue', {
    originalJobId: job.id,
    type: job.data.type,
    attemptsMade: job.attemptsMade,
    error: error.message,
  });
}

/**
 * Process a webhook job
 * This is the main job processor that delegates to type-specific handlers
 * @param {import('bullmq').Job} job - The job to process
 */
async function processWebhookJob(job) {
  const { type, payload, metadata } = job.data;
  const attempt = job.attemptsMade + 1;
  const maxAttempts = Number.parseInt(String(job?.opts?.attempts ?? MAX_RETRIES), 10) || MAX_RETRIES;
  const queueWillRetry = attempt < maxAttempts;

  logger.info('Processing webhook job', {
    jobId: job.id,
    type,
    attempt,
    maxAttempts,
    queueWillRetry,
  });

  // Get the appropriate handler based on webhook type
  const handler = await resolveWebhookHandler(type);

  if (!handler) {
    throw new Error(`No handler registered for webhook type: ${type}`);
  }

  try {
    const result = await handler(payload, {
      ...(metadata || {}),
      queueAttempt: attempt,
      queueMaxAttempts: maxAttempts,
      queueWillRetry,
      queueJobId: String(job.id || ''),
      queueType: type,
    });

    logger.info('Webhook job completed', {
      jobId: job.id,
      type,
      result: result?.success !== false ? 'success' : 'failure',
      resultCode: result?.code || null,
      resultError: result?.error || null,
      attempt,
      maxAttempts,
    });

    return result;
  } catch (error) {
    logger.error('Webhook job failed', {
      jobId: job.id,
      type,
      attempt,
      error: error.message,
      willRetry: queueWillRetry,
      maxAttempts,
    });

    throw error;
  }
}

/**
 * Registry of webhook handlers by type
 * Handlers are registered via registerWebhookHandler()
 */
const webhookHandlers = {};

/**
 * Resolve a webhook handler for the job type.
 * If this process did not register handlers yet, try a late registration
 * so known job types do not fail as "unregistered" indefinitely.
 *
 * @param {string} type
 * @returns {Promise<Function | undefined>}
 */
async function resolveWebhookHandler(type) {
  if (webhookHandlers[type]) {
    return webhookHandlers[type];
  }

  try {
    const module = await import('./webhook-handlers.js');
    if (typeof module.registerAllWebhookHandlers === 'function') {
      module.registerAllWebhookHandlers();
    }
  } catch (error) {
    logger.error('Failed late webhook handler registration', {
      type,
      error: error?.message || String(error),
    });
  }

  if (webhookHandlers[type]) {
    logger.warn('Webhook handler resolved via late registration', { type });
  }

  return webhookHandlers[type];
}

/**
 * Register a handler for a specific webhook type
 * @param {string} type - Webhook type (e.g., 'sms', 'facebook')
 * @param {Function} handler - Async function to process the webhook
 */
export function registerWebhookHandler(type, handler) {
  webhookHandlers[type] = handler;
  logger.info('Webhook handler registered', { type });
}

/**
 * Start the webhook worker
 * @param {Object} [options] - Worker options
 * @returns {Worker} The worker instance
 */
export function startWebhookWorker(options = {}) {
  if (webhookWorker) {
    logger.warn('Webhook worker already running');
    return webhookWorker;
  }

  webhookWorker = new Worker(
    WEBHOOK_QUEUE_NAME,
    processWebhookJob,
    {
      connection: getRedisConnection(),
      concurrency: options.concurrency || 5,
      ...options,
    }
  );

  // Handle job completion
  webhookWorker.on('completed', (job, result) => {
    logger.debug('Webhook job completed successfully', {
      jobId: job.id,
      type: job.data.type,
    });
  });

  // Handle job failure
  webhookWorker.on('failed', async (job, error) => {
    if (job.attemptsMade >= MAX_RETRIES) {
      // Move to dead letter queue after exhausting retries
      await moveToDeadLetter(job, error);
    }
  });

  // Handle worker errors
  webhookWorker.on('error', (error) => {
    logger.error('Webhook worker error', { error: error.message });
  });

  logger.info('Webhook worker started', {
    queueName: WEBHOOK_QUEUE_NAME,
    concurrency: options.concurrency || 5,
  });

  return webhookWorker;
}

/**
 * Stop the webhook worker gracefully
 */
export async function stopWebhookWorker() {
  if (webhookWorker) {
    await webhookWorker.close();
    webhookWorker = null;
    logger.info('Webhook worker stopped');
  }
}

/**
 * Get failed jobs from the main queue
 * @param {number} [start=0] - Start index
 * @param {number} [end=100] - End index
 * @returns {Promise<Array>} Array of failed jobs
 */
export async function getFailedJobs(start = 0, end = 100) {
  const queue = getWebhookQueue();
  const jobs = await queue.getFailed(start, end);

  return jobs.map((job) => ({
    id: job.id,
    type: job.data.type,
    source: job.data.source,
    payload: job.data.payload,
    metadata: job.data.metadata,
    attemptsMade: job.attemptsMade,
    failedReason: job.failedReason,
    stacktrace: job.stacktrace,
    timestamp: job.timestamp,
    processedOn: job.processedOn,
    finishedOn: job.finishedOn,
  }));
}

/**
 * Get jobs from the dead letter queue
 * @param {number} [start=0] - Start index
 * @param {number} [end=100] - End index
 * @returns {Promise<Array>} Array of dead letter jobs
 */
export async function getDeadLetterJobs(start = 0, end = 100) {
  const dlq = getDeadLetterQueue();
  const jobs = await dlq.getJobs(['waiting', 'completed', 'failed'], start, end);

  return jobs.map((job) => ({
    id: job.id,
    originalJobId: job.data.originalJobId,
    type: job.data.originalJobData?.type,
    source: job.data.originalJobData?.source,
    payload: job.data.originalJobData?.payload,
    metadata: job.data.originalJobData?.metadata,
    failedAt: job.data.failedAt,
    attemptsMade: job.data.attemptsMade,
    lastError: job.data.lastError,
    failureHistory: job.data.failureHistory,
    timestamp: job.timestamp,
  }));
}

/**
 * Replay a failed job from the dead letter queue
 * @param {string} deadLetterJobId - The dead letter job ID to replay
 * @returns {Promise<import('bullmq').Job>} The new job
 */
export async function replayDeadLetterJob(deadLetterJobId) {
  const dlq = getDeadLetterQueue();
  const job = await dlq.getJob(deadLetterJobId);

  if (!job) {
    throw new Error(`Dead letter job not found: ${deadLetterJobId}`);
  }

  const originalData = job.data.originalJobData;

  // Create a new job with the original data
  const newJob = await enqueueWebhook({
    ...originalData,
    metadata: {
      ...originalData.metadata,
      replayedFrom: deadLetterJobId,
      replayedAt: new Date().toISOString(),
    },
  });

  // Remove from dead letter queue
  await job.remove();

  logger.info('Dead letter job replayed', {
    deadLetterJobId,
    newJobId: newJob.id,
    type: originalData.type,
  });

  return newJob;
}

/**
 * Retry a failed job from the main queue
 * @param {string} jobId - The failed job ID to retry
 * @returns {Promise<void>}
 */
export async function retryFailedJob(jobId) {
  const queue = getWebhookQueue();
  const job = await queue.getJob(jobId);

  if (!job) {
    throw new Error(`Job not found: ${jobId}`);
  }

  await job.retry();

  logger.info('Failed job retried', {
    jobId,
    type: job.data.type,
  });
}

/**
 * Remove a job from the dead letter queue
 * @param {string} jobId - The job ID to remove
 * @returns {Promise<void>}
 */
export async function removeDeadLetterJob(jobId) {
  const dlq = getDeadLetterQueue();
  const job = await dlq.getJob(jobId);

  if (!job) {
    throw new Error(`Dead letter job not found: ${jobId}`);
  }

  await job.remove();

  logger.info('Dead letter job removed', { jobId });
}

/**
 * Get queue statistics
 * @returns {Promise<Object>} Queue statistics
 */
export async function getQueueStats() {
  const queue = getWebhookQueue();
  const dlq = getDeadLetterQueue();

  const [
    waiting,
    active,
    completed,
    failed,
    delayed,
    dlqWaiting,
  ] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount(),
    dlq.getWaitingCount(),
  ]);

  return {
    webhookQueue: {
      name: WEBHOOK_QUEUE_NAME,
      waiting,
      active,
      completed,
      failed,
      delayed,
    },
    deadLetterQueue: {
      name: DEAD_LETTER_QUEUE_NAME,
      count: dlqWaiting,
    },
  };
}

/**
 * Close all connections gracefully
 */
export async function closeConnections() {
  await stopWebhookWorker();

  if (queueEvents) {
    await queueEvents.close();
    queueEvents = null;
  }

  if (webhookQueue) {
    await webhookQueue.close();
    webhookQueue = null;
  }

  if (deadLetterQueue) {
    await deadLetterQueue.close();
    deadLetterQueue = null;
  }

  if (redisConnection) {
    await redisConnection.quit();
    redisConnection = null;
  }

  logger.info('All webhook queue connections closed');
}

export {
  WEBHOOK_QUEUE_NAME,
  DEAD_LETTER_QUEUE_NAME,
  MAX_RETRIES,
  INITIAL_DELAY_MS,
  BACKOFF_MULTIPLIER,
};
