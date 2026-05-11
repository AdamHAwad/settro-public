import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

// Pool configuration
const POOL_CONFIG = {
  connectionString: process.env.DATABASE_URL,
  max: parseInt(process.env.DB_POOL_MAX, 10) || 20,
  min: parseInt(process.env.DB_POOL_MIN, 10) || 2,
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT, 10) || 30000,
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT, 10) || 5000,
  allowExitOnIdle: false,
};

// Query timeout configuration (in milliseconds)
const DEFAULT_QUERY_TIMEOUT = parseInt(process.env.DB_QUERY_TIMEOUT, 10) || 30000;
const EMA_ALPHA = 0.1;

// Health check configuration
const HEALTH_CHECK_INTERVAL = parseInt(process.env.DB_HEALTH_CHECK_INTERVAL, 10) || 30000;

// Pool metrics tracking
const poolMetrics = {
  totalConnections: 0,
  idleConnections: 0,
  waitingClients: 0,
  healthChecksPassed: 0,
  healthChecksFailed: 0,
  lastHealthCheck: null,
  lastHealthCheckStatus: null,
  queriesExecuted: 0,
  queriesTimedOut: 0,
  queryErrors: 0,
  avgQueryTimeMs: 0,
  reconnections: 0,
};

function updateAverageQueryTime(queryTimeMs) {
  if (poolMetrics.queriesExecuted === 1 || poolMetrics.avgQueryTimeMs === 0) {
    poolMetrics.avgQueryTimeMs = Math.round(queryTimeMs);
    return;
  }

  poolMetrics.avgQueryTimeMs = Math.round(
    EMA_ALPHA * queryTimeMs + (1 - EMA_ALPHA) * poolMetrics.avgQueryTimeMs
  );
}

// Create the pool
export const pool = new Pool(POOL_CONFIG);

// Pool event handlers for metrics and automatic reconnection
pool.on('connect', (client) => {
  poolMetrics.totalConnections = pool.totalCount;
  poolMetrics.idleConnections = pool.idleCount;
});

pool.on('acquire', () => {
  poolMetrics.idleConnections = pool.idleCount;
  poolMetrics.waitingClients = pool.waitingCount;
});

pool.on('release', () => {
  poolMetrics.idleConnections = pool.idleCount;
  poolMetrics.waitingClients = pool.waitingCount;
});

pool.on('remove', () => {
  poolMetrics.totalConnections = pool.totalCount;
  poolMetrics.idleConnections = pool.idleCount;
});

pool.on('error', (err, client) => {
  console.error('Unexpected pool error:', err.message);
  poolMetrics.queryErrors++;
});

/**
 * Perform a health check on the database connection
 * @returns {Promise<{healthy: boolean, latencyMs: number, error?: string}>}
 */
export async function checkHealth() {
  const startTime = Date.now();
  try {
    const result = await pool.query('SELECT 1 as health_check');
    const latencyMs = Date.now() - startTime;

    if (result.rows[0]?.health_check === 1) {
      poolMetrics.healthChecksPassed++;
      poolMetrics.lastHealthCheck = new Date().toISOString();
      poolMetrics.lastHealthCheckStatus = 'healthy';
      return { healthy: true, latencyMs };
    }

    throw new Error('Health check query returned unexpected result');
  } catch (error) {
    const latencyMs = Date.now() - startTime;
    poolMetrics.healthChecksFailed++;
    poolMetrics.lastHealthCheck = new Date().toISOString();
    poolMetrics.lastHealthCheckStatus = 'unhealthy';
    return { healthy: false, latencyMs, error: error.message };
  }
}

/**
 * Get current pool metrics
 * @returns {Object} Current pool metrics
 */
export function getPoolMetrics() {
  return {
    ...poolMetrics,
    totalConnections: pool.totalCount,
    idleConnections: pool.idleCount,
    waitingClients: pool.waitingCount,
  };
}

/**
 * Execute a query with timeout handling
 * @param {string} text - SQL query text
 * @param {Array} params - Query parameters
 * @param {number} timeoutMs - Query timeout in milliseconds (optional)
 * @returns {Promise<pg.QueryResult>}
 */
export async function query(text, params, timeoutMs = DEFAULT_QUERY_TIMEOUT) {
  const startTime = Date.now();
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.floor(timeoutMs)
    : DEFAULT_QUERY_TIMEOUT;
  let client;

  try {
    client = await pool.connect();

    // Set statement timeout for this query
    await client.query("SELECT set_config('statement_timeout', $1, false)", [`${safeTimeoutMs}`]);

    const result = await client.query(text, params);

    // Track query metrics
    const queryTimeMs = Date.now() - startTime;
    poolMetrics.queriesExecuted++;
    updateAverageQueryTime(queryTimeMs);

    return result;
  } catch (error) {
    const queryTimeMs = Date.now() - startTime;

    // Check if it's a timeout error
    if (error.message?.includes('statement timeout') || error.code === '57014') {
      poolMetrics.queriesTimedOut++;
      const timeoutError = new Error(`Query timed out after ${safeTimeoutMs}ms`);
      timeoutError.code = 'QUERY_TIMEOUT';
      timeoutError.originalError = error;
      throw timeoutError;
    }

    poolMetrics.queryErrors++;
    throw error;
  } finally {
    if (client) {
      // Reset statement timeout before releasing
      try {
        await client.query('RESET statement_timeout');
      } catch (resetError) {
        // Ignore reset errors, client will be released anyway
      }
      client.release();
    }
  }
}

/**
 * Helper for transactions with timeout handling
 * @param {Function} callback - Transaction callback receiving client
 * @param {number} timeoutMs - Transaction timeout in milliseconds (optional)
 * @returns {Promise<*>}
 */
export async function withTransaction(callback, timeoutMs = DEFAULT_QUERY_TIMEOUT) {
  const client = await pool.connect();
  const startTime = Date.now();
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.floor(timeoutMs)
    : DEFAULT_QUERY_TIMEOUT;

  try {
    // Set statement timeout for the transaction
    await client.query("SELECT set_config('statement_timeout', $1, false)", [`${safeTimeoutMs}`]);
    await client.query('BEGIN');

    const result = await callback(client);

    await client.query('COMMIT');

    // Track query metrics
    const queryTimeMs = Date.now() - startTime;
    poolMetrics.queriesExecuted++;
    updateAverageQueryTime(queryTimeMs);

    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    // Check if it's a timeout error
    if (error.message?.includes('statement timeout') || error.code === '57014') {
      poolMetrics.queriesTimedOut++;
      const timeoutError = new Error(`Transaction timed out after ${safeTimeoutMs}ms`);
      timeoutError.code = 'QUERY_TIMEOUT';
      timeoutError.originalError = error;
      throw timeoutError;
    }

    poolMetrics.queryErrors++;
    throw error;
  } finally {
    // Reset statement timeout before releasing
    try {
      await client.query('RESET statement_timeout');
    } catch (resetError) {
      // Ignore reset errors
    }
    client.release();
  }
}

/**
 * Gracefully close the pool
 * @returns {Promise<void>}
 */
export async function closePool() {
  await pool.end();
}

// Background health check interval (can be started if needed)
let healthCheckIntervalId = null;

/**
 * Start periodic health checks
 * @param {number} intervalMs - Interval between health checks
 */
export function startHealthChecks(intervalMs = HEALTH_CHECK_INTERVAL) {
  if (healthCheckIntervalId) {
    return; // Already running
  }

  healthCheckIntervalId = setInterval(async () => {
    const result = await checkHealth();
    if (!result.healthy) {
      console.error('Database health check failed:', result.error);
    }
  }, intervalMs);

  // Don't prevent process exit
  if (healthCheckIntervalId.unref) {
    healthCheckIntervalId.unref();
  }
}

/**
 * Stop periodic health checks
 */
export function stopHealthChecks() {
  if (healthCheckIntervalId) {
    clearInterval(healthCheckIntervalId);
    healthCheckIntervalId = null;
  }
}

export default pool;
