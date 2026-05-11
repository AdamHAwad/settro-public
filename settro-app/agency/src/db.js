import { Pool } from 'pg';
import logger from './logger.js';

const connectionString = process.env.DATABASE_URL;
const poolMax = Math.max(
  1,
  Number.isFinite(Number(process.env.AGENCY_DB_POOL_MAX))
    ? Number(process.env.AGENCY_DB_POOL_MAX)
    : 5,
);
const poolIdleTimeoutMs = Math.max(
  5_000,
  Number.isFinite(Number(process.env.AGENCY_DB_POOL_IDLE_TIMEOUT_MS))
    ? Number(process.env.AGENCY_DB_POOL_IDLE_TIMEOUT_MS)
    : 30_000,
);
const poolConnectionTimeoutMs = Math.max(
  1_000,
  Number.isFinite(Number(process.env.AGENCY_DB_POOL_CONNECTION_TIMEOUT_MS))
    ? Number(process.env.AGENCY_DB_POOL_CONNECTION_TIMEOUT_MS)
    : 10_000,
);

if (!connectionString) {
  throw new Error('DATABASE_URL is required for @settro/agency');
}

const pool = new Pool({
  connectionString,
  max: poolMax,
  idleTimeoutMillis: poolIdleTimeoutMs,
  connectionTimeoutMillis: poolConnectionTimeoutMs,
  ssl:
    process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: false }
      : undefined,
});

logger.info('agency_db_pool_config', {
  pool_max: poolMax,
  idle_timeout_ms: poolIdleTimeoutMs,
  connection_timeout_ms: poolConnectionTimeoutMs,
});

export async function query(text, params = []) {
  const started = Date.now();
  try {
    const result = await pool.query(text, params);
    logger.debug('agency_db_query_ok', {
      sql: text.slice(0, 160),
      duration_ms: Date.now() - started,
      row_count: result.rowCount,
    });
    return result;
  } catch (error) {
    logger.error('agency_db_query_failed', {
      sql: text.slice(0, 160),
      params_count: Array.isArray(params) ? params.length : 0,
      duration_ms: Date.now() - started,
      error: error?.message || 'database_query_failed',
      code: error?.code,
    });
    throw error;
  }
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDb() {
  await pool.end();
}
