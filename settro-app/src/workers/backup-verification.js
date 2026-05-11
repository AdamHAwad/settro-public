/**
 * Backup Verification Worker
 *
 * Runs daily verification that Supabase backups are working by:
 * 1. Checking database connectivity
 * 2. Verifying all critical tables are accessible and have expected structure
 * 3. Checking for data staleness (no updates in extended period could indicate backup issues)
 * 4. Logging results and alerting on failures
 *
 * Runs as a separate process from the main server via cron.
 */

import 'dotenv/config';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException, captureMessage } from '../lib/sentry.js';

// Configuration
const STALE_DATA_THRESHOLD_HOURS = parseInt(process.env.BACKUP_STALE_THRESHOLD_HOURS || '48', 10);
const CHECK_INTERVAL_MS = parseInt(process.env.BACKUP_CHECK_INTERVAL || '86400000', 10); // 24 hours default

// Critical tables that must be accessible for backup to be considered valid
const CRITICAL_TABLES = [
  'restaurants',
  'contacts',
  'conversations',
  'events',
  'orders',
  'link_tokens',
  'scheduled_jobs',
  'daily_stats',
];

/**
 * Check if database is accessible
 * @returns {Promise<{success: boolean, latencyMs: number, error?: string}>}
 */
async function checkDatabaseConnectivity() {
  const start = Date.now();
  try {
    await query('SELECT 1 AS health_check');
    return {
      success: true,
      latencyMs: Date.now() - start,
    };
  } catch (error) {
    return {
      success: false,
      latencyMs: Date.now() - start,
      error: error.message,
    };
  }
}

/**
 * Verify a table is accessible and can be read from
 * @param {string} tableName - Name of the table to check
 * @returns {Promise<{accessible: boolean, rowCount?: number, error?: string}>}
 */
async function verifyTableAccessible(tableName) {
  try {
    const result = await query(`SELECT COUNT(*) AS count FROM ${tableName} LIMIT 1`);
    return {
      accessible: true,
      rowCount: parseInt(result.rows[0].count, 10),
    };
  } catch (error) {
    return {
      accessible: false,
      error: error.message,
    };
  }
}

/**
 * Check for data staleness - if no updates have occurred in a long time,
 * it could indicate the backup is stale or there's an issue
 * @returns {Promise<{isStale: boolean, lastUpdate?: string, hoursSinceUpdate?: number}>}
 */
async function checkDataStaleness() {
  try {
    // Check the most recently updated record across key tables
    const result = await query(`
      SELECT MAX(last_update) AS last_update FROM (
        SELECT MAX(updated_at) AS last_update FROM restaurants
        UNION ALL
        SELECT MAX(updated_at) AS last_update FROM contacts
        UNION ALL
        SELECT MAX(updated_at) AS last_update FROM conversations
        UNION ALL
        SELECT MAX(created_at) AS last_update FROM events
      ) AS updates
    `);

    const lastUpdate = result.rows[0]?.last_update;

    if (!lastUpdate) {
      // No data in tables - could be fresh install
      return {
        isStale: false,
        lastUpdate: null,
        hoursSinceUpdate: null,
      };
    }

    const hoursSinceUpdate = (Date.now() - new Date(lastUpdate).getTime()) / (1000 * 60 * 60);

    return {
      isStale: hoursSinceUpdate > STALE_DATA_THRESHOLD_HOURS,
      lastUpdate: lastUpdate,
      hoursSinceUpdate: Math.round(hoursSinceUpdate * 10) / 10,
    };
  } catch (error) {
    logger.error('Failed to check data staleness', error);
    return {
      isStale: false,
      error: error.message,
    };
  }
}

/**
 * Log verification result to database
 * @param {Object} result - Verification result
 */
async function logVerificationResult(result) {
  try {
    await query(`
      INSERT INTO backup_verification_logs
        (verification_type, status, details, tables_checked, tables_accessible, error_message, duration_ms)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [
      result.verificationType,
      result.status,
      JSON.stringify(result.details),
      result.tablesChecked,
      result.tablesAccessible,
      result.errorMessage,
      result.durationMs,
    ]);
  } catch (error) {
    logger.error('Failed to log verification result', error);
  }
}

/**
 * Send alert for backup verification failure
 * @param {Object} result - Verification result
 */
function sendAlert(result) {
  const message = `Backup verification ${result.status}: ${result.errorMessage || 'Check details'}`;

  // Log to structured logger (goes to log aggregation)
  logger.error('Backup verification alert', {
    status: result.status,
    details: result.details,
    tablesChecked: result.tablesChecked,
    tablesAccessible: result.tablesAccessible,
  });

  // Send to Sentry for monitoring
  if (result.status === 'failure') {
    captureMessage(message, 'error');
  } else if (result.status === 'warning') {
    captureMessage(message, 'warning');
  }
}

/**
 * Run full backup verification
 * @returns {Promise<Object>} Verification result
 */
async function runVerification() {
  const startTime = Date.now();
  const result = {
    verificationType: 'daily_backup_check',
    status: 'success',
    details: {},
    tablesChecked: 0,
    tablesAccessible: 0,
    errorMessage: null,
    durationMs: 0,
  };

  try {
    logger.info('Starting backup verification');

    // Step 1: Check database connectivity
    const connectivity = await checkDatabaseConnectivity();
    result.details.connectivity = connectivity;

    if (!connectivity.success) {
      result.status = 'failure';
      result.errorMessage = `Database connectivity failed: ${connectivity.error}`;
      return result;
    }

    // Step 2: Verify all critical tables are accessible
    const tableResults = {};
    for (const table of CRITICAL_TABLES) {
      const tableCheck = await verifyTableAccessible(table);
      tableResults[table] = tableCheck;
      result.tablesChecked++;
      if (tableCheck.accessible) {
        result.tablesAccessible++;
      }
    }
    result.details.tables = tableResults;

    // Check if any tables are inaccessible
    const inaccessibleTables = CRITICAL_TABLES.filter(t => !tableResults[t].accessible);
    if (inaccessibleTables.length > 0) {
      result.status = 'failure';
      result.errorMessage = `Tables inaccessible: ${inaccessibleTables.join(', ')}`;
      return result;
    }

    // Step 3: Check for data staleness
    const staleness = await checkDataStaleness();
    result.details.staleness = staleness;

    if (staleness.isStale) {
      result.status = 'warning';
      result.errorMessage = `Data appears stale: last update was ${staleness.hoursSinceUpdate} hours ago`;
    }

    // Step 4: Get last successful verification for comparison
    try {
      const lastVerification = await query(`
        SELECT created_at, status
        FROM backup_verification_logs
        WHERE status = 'success'
        ORDER BY created_at DESC
        LIMIT 1
      `);
      if (lastVerification.rows.length > 0) {
        result.details.lastSuccessfulVerification = lastVerification.rows[0].created_at;
      }
    } catch {
      // Table might not exist yet, ignore
    }

    logger.info('Backup verification completed', {
      status: result.status,
      tablesChecked: result.tablesChecked,
      tablesAccessible: result.tablesAccessible,
    });

    return result;
  } catch (error) {
    result.status = 'failure';
    result.errorMessage = `Verification error: ${error.message}`;
    result.details.error = {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
    captureException(error, { context: 'backup_verification' });
    return result;
  } finally {
    result.durationMs = Date.now() - startTime;
  }
}

/**
 * Main verification cycle
 */
async function runVerificationCycle() {
  const result = await runVerification();

  // Log result to database
  await logVerificationResult(result);

  // Send alert if not successful
  if (result.status !== 'success') {
    sendAlert(result);
  }

  return result;
}

/**
 * Start the worker
 */
async function runWorker() {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   Settro Backup Verification Worker                       ║
║                                                           ║
║   Check interval: ${CHECK_INTERVAL_MS}ms                         ║
║   Stale threshold: ${STALE_DATA_THRESHOLD_HOURS} hours                           ║
║   Critical tables: ${CRITICAL_TABLES.length}                                    ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  // Run immediately on start
  const result = await runVerificationCycle();
  console.log(`Initial verification: ${result.status}`);
  if (result.errorMessage) {
    console.log(`  Message: ${result.errorMessage}`);
  }

  // Then run at interval
  setInterval(async () => {
    const cycleResult = await runVerificationCycle();
    console.log(`Verification completed: ${cycleResult.status}`);
    if (cycleResult.errorMessage) {
      console.log(`  Message: ${cycleResult.errorMessage}`);
    }
  }, CHECK_INTERVAL_MS);
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down backup verification worker...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down backup verification worker...');
  process.exit(0);
});

// Export for testing
export {
  checkDatabaseConnectivity,
  verifyTableAccessible,
  checkDataStaleness,
  runVerification,
  runVerificationCycle,
  CRITICAL_TABLES,
};

// Run worker if executed directly
runWorker();
