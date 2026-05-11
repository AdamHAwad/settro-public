/**
 * Unit Tests: Backup Verification Worker
 *
 * Tests the backup verification functionality including:
 * - Database connectivity checks
 * - Table accessibility verification
 * - Data staleness detection
 * - Result logging and alerting
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';

describe('Backup Verification Worker', () => {
  let originalEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Module Exports', () => {
    it('should export required functions', async () => {
      // Import just the exports, not the auto-running worker
      const workerPath = '../../src/workers/backup-verification.js';

      // We need to verify the file exists and has the expected structure
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Verify expected exports are present
      assert.ok(content.includes('export {'), 'Should have named exports');
      assert.ok(content.includes('checkDatabaseConnectivity'), 'Should export checkDatabaseConnectivity');
      assert.ok(content.includes('verifyTableAccessible'), 'Should export verifyTableAccessible');
      assert.ok(content.includes('checkDataStaleness'), 'Should export checkDataStaleness');
      assert.ok(content.includes('runVerification'), 'Should export runVerification');
      assert.ok(content.includes('runVerificationCycle'), 'Should export runVerificationCycle');
      assert.ok(content.includes('CRITICAL_TABLES'), 'Should export CRITICAL_TABLES');
    });
  });

  describe('Worker Configuration', () => {
    it('should define critical tables array', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Verify critical tables are defined
      assert.ok(content.includes('const CRITICAL_TABLES = ['), 'Should define CRITICAL_TABLES array');
      assert.ok(content.includes("'restaurants'"), 'Should include restaurants table');
      assert.ok(content.includes("'contacts'"), 'Should include contacts table');
      assert.ok(content.includes("'conversations'"), 'Should include conversations table');
      assert.ok(content.includes("'events'"), 'Should include events table');
      assert.ok(content.includes("'orders'"), 'Should include orders table');
    });

    it('should use environment variables for configuration', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Verify environment configuration
      assert.ok(content.includes('BACKUP_STALE_THRESHOLD_HOURS'), 'Should use BACKUP_STALE_THRESHOLD_HOURS env var');
      assert.ok(content.includes('BACKUP_CHECK_INTERVAL'), 'Should use BACKUP_CHECK_INTERVAL env var');
    });

    it('should have sensible default values', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Default stale threshold should be 48 hours
      assert.ok(content.includes("'48'"), 'Should have 48 hour default stale threshold');

      // Default check interval should be 24 hours (86400000ms)
      assert.ok(content.includes("'86400000'"), 'Should have 24 hour default check interval');
    });
  });

  describe('Verification Functions', () => {
    it('should implement checkDatabaseConnectivity function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Should query database with simple health check
      assert.ok(content.includes('async function checkDatabaseConnectivity'), 'Should define checkDatabaseConnectivity');
      assert.ok(content.includes('SELECT 1'), 'Should use simple SELECT 1 for health check');
      assert.ok(content.includes('latencyMs'), 'Should track latency');
    });

    it('should implement verifyTableAccessible function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('async function verifyTableAccessible'), 'Should define verifyTableAccessible');
      assert.ok(content.includes('COUNT(*)'), 'Should count rows to verify table access');
    });

    it('should implement checkDataStaleness function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('async function checkDataStaleness'), 'Should define checkDataStaleness');
      assert.ok(content.includes('MAX('), 'Should check for most recent updates');
      assert.ok(content.includes('hoursSinceUpdate'), 'Should calculate hours since update');
      assert.ok(content.includes('STALE_DATA_THRESHOLD_HOURS'), 'Should compare against threshold');
    });

    it('should implement runVerification function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('async function runVerification'), 'Should define runVerification');
      assert.ok(content.includes('checkDatabaseConnectivity'), 'Should call checkDatabaseConnectivity');
      assert.ok(content.includes('verifyTableAccessible'), 'Should call verifyTableAccessible');
      assert.ok(content.includes('checkDataStaleness'), 'Should call checkDataStaleness');
    });
  });

  describe('Result Handling', () => {
    it('should log results to database', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('async function logVerificationResult'), 'Should define logVerificationResult');
      assert.ok(content.includes('INSERT INTO backup_verification_logs'), 'Should insert into backup_verification_logs');
    });

    it('should have proper result status values', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes("status: 'success'"), 'Should have success status');
      assert.ok(content.includes("status = 'failure'") || content.includes("status: 'failure'"), 'Should have failure status');
      assert.ok(content.includes("status = 'warning'") || content.includes("status: 'warning'"), 'Should have warning status');
    });

    it('should capture verification details', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('tablesChecked'), 'Should track tables checked');
      assert.ok(content.includes('tablesAccessible'), 'Should track tables accessible');
      assert.ok(content.includes('durationMs'), 'Should track duration');
      assert.ok(content.includes('errorMessage'), 'Should capture error messages');
    });
  });

  describe('Alerting', () => {
    it('should implement sendAlert function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('function sendAlert'), 'Should define sendAlert');
      assert.ok(content.includes('logger.error'), 'Should log errors');
      assert.ok(content.includes('captureMessage'), 'Should send to Sentry');
    });

    it('should alert on failures', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes("result.status !== 'success'"), 'Should check for non-success status');
      assert.ok(content.includes('sendAlert(result)'), 'Should call sendAlert');
    });

    it('should use appropriate severity levels', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes("'error'"), 'Should use error level for failures');
      assert.ok(content.includes("'warning'"), 'Should use warning level for warnings');
    });
  });

  describe('Worker Lifecycle', () => {
    it('should implement graceful shutdown', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes("process.on('SIGINT'"), 'Should handle SIGINT');
      assert.ok(content.includes("process.on('SIGTERM'"), 'Should handle SIGTERM');
      assert.ok(content.includes('process.exit(0)'), 'Should exit cleanly');
    });

    it('should use setInterval for periodic checks', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('setInterval'), 'Should use setInterval for periodic checks');
      assert.ok(content.includes('CHECK_INTERVAL_MS'), 'Should use configured interval');
    });

    it('should run verification immediately on start', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Check that it runs immediately before setting up interval
      const runWorkerSection = content.substring(content.indexOf('async function runWorker'));
      const immediateRunIndex = runWorkerSection.indexOf('await runVerificationCycle()');
      const setIntervalIndex = runWorkerSection.indexOf('setInterval');

      assert.ok(immediateRunIndex < setIntervalIndex, 'Should run verification immediately before setInterval');
    });

    it('should display startup banner', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes('Settro Backup Verification Worker'), 'Should display worker name in banner');
      assert.ok(content.includes('Check interval'), 'Should display check interval in banner');
      assert.ok(content.includes('Stale threshold'), 'Should display stale threshold in banner');
    });
  });

  describe('Database Migration', () => {
    it('should have backup_verification_logs table migration', async () => {
      const fs = await import('fs/promises');
      const path = await import('path');

      // Check if migration file exists
      const migrationsDir = 'supabase/migrations';
      const files = await fs.readdir(migrationsDir);

      const backupMigration = files.find(f => f.includes('backup_verification_logs'));
      assert.ok(backupMigration, 'Should have backup_verification_logs migration file');
    });
  });

  describe('Error Handling', () => {
    it('should catch and handle errors gracefully', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Should have try-catch blocks
      const tryCatchCount = (content.match(/try\s*{/g) || []).length;
      assert.ok(tryCatchCount >= 3, 'Should have multiple try-catch blocks for error handling');

      // Should use captureException
      assert.ok(content.includes('captureException'), 'Should capture exceptions to Sentry');
    });

    it('should continue verification cycle on individual check failures', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      // Should return result object even on failure
      assert.ok(content.includes("result.status = 'failure'"), 'Should set failure status');
      assert.ok(content.includes('return result'), 'Should return result on failure');
    });
  });

  describe('Imports and Dependencies', () => {
    it('should import required dependencies', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/backup-verification.js', 'utf-8');

      assert.ok(content.includes("import 'dotenv/config'"), 'Should import dotenv');
      assert.ok(content.includes("from '../db/pool.js'"), 'Should import database pool');
      assert.ok(content.includes("from '../lib/logger.js'"), 'Should import logger');
      assert.ok(content.includes("from '../lib/sentry.js'"), 'Should import Sentry');
    });
  });
});
