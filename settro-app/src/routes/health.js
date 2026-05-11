/**
 * Health Check Routes
 *
 * Provides detailed health status of all system dependencies:
 * - Database (PostgreSQL)
 * - Redis
 * - Twilio API
 * - OpenRouter API
 */

import express from 'express';
import { pool } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

const router = express.Router();

/**
 * Check database connectivity
 */
async function checkDatabase() {
  const start = Date.now();
  try {
    const result = await pool.query('SELECT 1 as health_check');
    const latency = Date.now() - start;
    return {
      status: 'healthy',
      latency_ms: latency,
    };
  } catch (error) {
    logger.error('Database health check failed', error);
    captureException(error, { healthCheck: 'database' });
    return {
      status: 'unhealthy',
      error: error.message,
    };
  }
}

/**
 * Check Redis connectivity
 */
async function checkRedis() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    return {
      status: 'unconfigured',
      error: 'REDIS_URL not set',
    };
  }

  const start = Date.now();
  try {
    // Dynamically import ioredis to avoid issues if not used
    const Redis = (await import('ioredis')).default;
    const redis = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      commandTimeout: 5000,
    });

    await redis.ping();
    const latency = Date.now() - start;
    await redis.quit();

    return {
      status: 'healthy',
      latency_ms: latency,
    };
  } catch (error) {
    logger.error('Redis health check failed', error);
    captureException(error, { healthCheck: 'redis' });
    return {
      status: 'unhealthy',
      error: error.message,
    };
  }
}

/**
 * Check Twilio API status
 */
async function checkTwilio() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    return {
      status: 'unconfigured',
      error: 'Twilio credentials not set',
    };
  }

  const start = Date.now();
  try {
    // Use Twilio API to fetch account info (lightweight check)
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}.json`,
      {
        method: 'GET',
        headers: {
          Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'),
        },
      }
    );

    const latency = Date.now() - start;

    if (!response.ok) {
      const error = await response.text();
      return {
        status: 'unhealthy',
        error: `HTTP ${response.status}: ${error}`,
        latency_ms: latency,
      };
    }

    const data = await response.json();
    return {
      status: data.status === 'active' ? 'healthy' : 'degraded',
      account_status: data.status,
      latency_ms: latency,
    };
  } catch (error) {
    logger.error('Twilio health check failed', error);
    captureException(error, { healthCheck: 'twilio' });
    return {
      status: 'unhealthy',
      error: error.message,
    };
  }
}

/**
 * Check OpenRouter API status
 */
async function checkOpenRouter() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return {
      status: 'unconfigured',
      error: 'OPENROUTER_API_KEY not set',
    };
  }

  const start = Date.now();
  try {
    // Use OpenRouter's models endpoint as a lightweight health check
    const response = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    const latency = Date.now() - start;

    if (!response.ok) {
      const error = await response.text();
      return {
        status: 'unhealthy',
        error: `HTTP ${response.status}: ${error}`,
        latency_ms: latency,
      };
    }

    return {
      status: 'healthy',
      latency_ms: latency,
    };
  } catch (error) {
    logger.error('OpenRouter health check failed', error);
    captureException(error, { healthCheck: 'openrouter' });
    return {
      status: 'unhealthy',
      error: error.message,
    };
  }
}

/**
 * GET /health/detailed
 * Returns detailed health status for all dependencies
 */
router.get('/detailed', async (req, res) => {
  const startTime = Date.now();

  // Run all health checks in parallel
  const [database, redis, twilio, openrouter] = await Promise.all([
    checkDatabase(),
    checkRedis(),
    checkTwilio(),
    checkOpenRouter(),
  ]);

  const checks = {
    database,
    redis,
    twilio,
    openrouter,
  };

  // Determine overall status
  const statuses = Object.values(checks).map((c) => c.status);
  let overallStatus = 'healthy';

  if (statuses.some((s) => s === 'unhealthy')) {
    overallStatus = 'unhealthy';
  } else if (statuses.some((s) => s === 'degraded' || s === 'unconfigured')) {
    overallStatus = 'degraded';
  }

  const response = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    total_latency_ms: Date.now() - startTime,
    checks,
  };

  // Return appropriate HTTP status code
  const httpStatus = overallStatus === 'unhealthy' ? 503 : 200;
  res.status(httpStatus).json(response);
});

/**
 * GET /health
 * Simple health check (backward compatible)
 */
router.get('/', async (req, res) => {
  // Quick database check only for simple health endpoint
  const dbCheck = await checkDatabase();

  if (dbCheck.status === 'healthy') {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  } else {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: dbCheck.error,
    });
  }
});

export default router;
