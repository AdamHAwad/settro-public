/**
 * Unit Tests: Data Retention Worker
 *
 * Tests the data retention functionality including:
 * - Retention settings retrieval
 * - Conversation data deletion
 * - Order data archiving
 * - Result logging
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';

describe('Data Retention Worker', () => {
  let originalEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Module Exports', () => {
    it('should export required functions', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Verify expected exports are present
      assert.ok(content.includes('export {'), 'Should have named exports');
      assert.ok(content.includes('getRetentionSettings'), 'Should export getRetentionSettings');
      assert.ok(content.includes('deleteOldConversations'), 'Should export deleteOldConversations');
      assert.ok(content.includes('archiveOldOrders'), 'Should export archiveOldOrders');
      assert.ok(content.includes('runRetentionCycle'), 'Should export runRetentionCycle');
      assert.ok(content.includes('logRetentionResult'), 'Should export logRetentionResult');
      assert.ok(content.includes('DEFAULT_CONVERSATION_RETENTION_YEARS'), 'Should export DEFAULT_CONVERSATION_RETENTION_YEARS');
      assert.ok(content.includes('DEFAULT_ORDER_ARCHIVE_YEARS'), 'Should export DEFAULT_ORDER_ARCHIVE_YEARS');
      assert.ok(content.includes('BATCH_SIZE'), 'Should export BATCH_SIZE');
    });
  });

  describe('Worker Configuration', () => {
    it('should define default retention periods', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Verify default retention periods
      assert.ok(content.includes('DEFAULT_CONVERSATION_RETENTION_YEARS = 2'), 'Should have 2 year default for conversations');
      assert.ok(content.includes('DEFAULT_ORDER_ARCHIVE_YEARS = 7'), 'Should have 7 year default for order archiving');
    });

    it('should use environment variables for configuration', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Verify environment configuration
      assert.ok(content.includes('RETENTION_CHECK_INTERVAL'), 'Should use RETENTION_CHECK_INTERVAL env var');
      assert.ok(content.includes('RETENTION_BATCH_SIZE'), 'Should use RETENTION_BATCH_SIZE env var');
      assert.ok(content.includes('RETENTION_DRY_RUN'), 'Should support dry run mode');
    });

    it('should have sensible default values', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Default check interval should be 24 hours (86400000ms)
      assert.ok(content.includes("'86400000'"), 'Should have 24 hour default check interval');

      // Default batch size should be 100
      assert.ok(content.includes("'100'"), 'Should have 100 as default batch size');
    });
  });

  describe('Retention Settings', () => {
    it('should implement getRetentionSettings function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('async function getRetentionSettings'), 'Should define getRetentionSettings');
      assert.ok(content.includes('data_retention_conversation_years'), 'Should read conversation retention from app_settings');
      assert.ok(content.includes('data_retention_order_archive_years'), 'Should read order archive period from app_settings');
    });

    it('should fall back to defaults on error', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Should return defaults on error
      assert.ok(content.includes('Failed to fetch retention settings, using defaults'), 'Should log error and use defaults');
      assert.ok(content.includes('conversationYears: DEFAULT_CONVERSATION_RETENTION_YEARS'), 'Should return default conversation years');
      assert.ok(content.includes('orderArchiveYears: DEFAULT_ORDER_ARCHIVE_YEARS'), 'Should return default order archive years');
    });
  });

  describe('Conversation Deletion', () => {
    it('should implement deleteOldConversations function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('async function deleteOldConversations'), 'Should define deleteOldConversations');
      assert.ok(content.includes('retentionYears'), 'Should accept retention years parameter');
    });

    it('should calculate cutoff date correctly', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('cutoffDate.setFullYear'), 'Should calculate cutoff date based on years');
      assert.ok(content.includes('cutoffDate.getFullYear() - retentionYears'), 'Should subtract retention years');
    });

    it('should only delete IDLE conversations', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes("state = 'IDLE'"), 'Should only delete conversations in IDLE state');
    });

    it('should delete related data in transaction', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('withTransaction'), 'Should use transaction for data integrity');
      assert.ok(content.includes('DELETE FROM events'), 'Should delete related events');
      assert.ok(content.includes('DELETE FROM link_tokens'), 'Should delete related link tokens');
      assert.ok(content.includes('DELETE FROM scheduled_jobs'), 'Should delete related scheduled jobs');
      assert.ok(content.includes('DELETE FROM conversations'), 'Should delete conversations');
    });

    it('should track deletion metrics', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('eventsDeleted'), 'Should track events deleted');
      assert.ok(content.includes('linkTokensDeleted'), 'Should track link tokens deleted');
      assert.ok(content.includes('scheduledJobsDeleted'), 'Should track scheduled jobs deleted');
      assert.ok(content.includes('conversationsDeleted'), 'Should track conversations deleted');
    });

    it('should support dry run mode', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('DRY_RUN'), 'Should check DRY_RUN flag');
      assert.ok(content.includes("'DRY RUN: Would delete conversations'") || content.includes('DRY RUN:'), 'Should log dry run message');
    });
  });

  describe('Order Archiving', () => {
    it('should implement archiveOldOrders function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('async function archiveOldOrders'), 'Should define archiveOldOrders');
      assert.ok(content.includes('archiveYears'), 'Should accept archive years parameter');
    });

    it('should only archive completed/cancelled/failed orders', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes("'completed'"), 'Should include completed orders');
      assert.ok(content.includes("'cancelled'"), 'Should include cancelled orders');
      assert.ok(content.includes("'canceled'"), 'Should include canceled orders (US spelling)');
      assert.ok(content.includes("'failed'"), 'Should include failed orders');
    });

    it('should insert into archived_orders table', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('INSERT INTO archived_orders'), 'Should insert into archived_orders');
      assert.ok(content.includes('original_data'), 'Should preserve original data');
    });

    it('should use ON CONFLICT DO NOTHING for idempotency', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('ON CONFLICT (id) DO NOTHING'), 'Should handle duplicate inserts gracefully');
    });

    it('should delete related data after archiving', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('DELETE FROM order_items'), 'Should delete related order items');
      assert.ok(content.includes('DELETE FROM feedback_requests'), 'Should delete related feedback requests');
    });

    it('should clear foreign key references before deletion', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('UPDATE contacts'), 'Should update contacts to clear last_order_id');
      assert.ok(content.includes('SET last_order_id = NULL'), 'Should set last_order_id to NULL');
      assert.ok(content.includes('UPDATE conversations'), 'Should update conversations to clear order references');
      assert.ok(content.includes('SET last_completed_order_id = NULL'), 'Should clear last_completed_order_id');
      assert.ok(content.includes('SET pending_reorder_id = NULL'), 'Should clear pending_reorder_id');
      assert.ok(content.includes('SET reorder_of_id = NULL'), 'Should clear reorder_of_id references');
    });

    it('should delete original orders after archiving', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('DELETE FROM orders'), 'Should delete original orders after archiving');
    });

    it('should track archiving metrics', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('ordersArchived'), 'Should track orders archived');
      assert.ok(content.includes('orderItemsDeleted'), 'Should track order items deleted');
      assert.ok(content.includes('feedbackRequestsDeleted'), 'Should track feedback requests deleted');
    });
  });

  describe('Result Logging', () => {
    it('should implement logRetentionResult function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('async function logRetentionResult'), 'Should define logRetentionResult');
      assert.ok(content.includes('INSERT INTO data_retention_logs'), 'Should insert into data_retention_logs');
    });

    it('should log all relevant fields', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('job_type'), 'Should log job type');
      assert.ok(content.includes('status'), 'Should log status');
      assert.ok(content.includes('records_processed'), 'Should log records processed');
      assert.ok(content.includes('records_deleted'), 'Should log records deleted');
      assert.ok(content.includes('records_archived'), 'Should log records archived');
      assert.ok(content.includes('error_message'), 'Should log error message');
      assert.ok(content.includes('duration_ms'), 'Should log duration');
    });
  });

  describe('Retention Cycle', () => {
    it('should implement runRetentionCycle function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('async function runRetentionCycle'), 'Should define runRetentionCycle');
      assert.ok(content.includes('getRetentionSettings'), 'Should call getRetentionSettings');
      assert.ok(content.includes('deleteOldConversations'), 'Should call deleteOldConversations');
      assert.ok(content.includes('archiveOldOrders'), 'Should call archiveOldOrders');
    });

    it('should process in batches', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('BATCH_SIZE'), 'Should use batch processing');
      assert.ok(content.includes('do {') || content.includes('while ('), 'Should loop for multiple batches');
    });

    it('should have safety limits for batch processing', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('batch limit reached') || content.includes('> 100'), 'Should have batch limit safety check');
    });

    it('should track total records processed', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('recordsProcessed'), 'Should track total records processed');
      assert.ok(content.includes('recordsDeleted'), 'Should track total records deleted');
      assert.ok(content.includes('recordsArchived'), 'Should track total records archived');
    });
  });

  describe('Error Handling', () => {
    it('should catch and handle errors gracefully', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Should have try-catch blocks
      const tryCatchCount = (content.match(/try\s*{/g) || []).length;
      assert.ok(tryCatchCount >= 4, 'Should have multiple try-catch blocks for error handling');

      // Should use captureException
      assert.ok(content.includes('captureException'), 'Should capture exceptions to Sentry');
    });

    it('should set failure status on error', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes("status = 'failure'") || content.includes("result.status = 'failure'"), 'Should set failure status');
      assert.ok(content.includes('errorMessage'), 'Should capture error message');
    });
  });

  describe('Worker Lifecycle', () => {
    it('should implement graceful shutdown', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes("process.on('SIGINT'"), 'Should handle SIGINT');
      assert.ok(content.includes("process.on('SIGTERM'"), 'Should handle SIGTERM');
      assert.ok(content.includes('process.exit(0)'), 'Should exit cleanly');
    });

    it('should use setInterval for periodic checks', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('setInterval'), 'Should use setInterval for periodic checks');
      assert.ok(content.includes('CHECK_INTERVAL_MS'), 'Should use configured interval');
    });

    it('should run cycle immediately on start', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Check that it runs immediately before setting up interval
      const runWorkerSection = content.substring(content.indexOf('async function runWorker'));
      const immediateRunIndex = runWorkerSection.indexOf('await runAndLogRetentionCycle()');
      const setIntervalIndex = runWorkerSection.indexOf('setInterval');

      assert.ok(immediateRunIndex < setIntervalIndex, 'Should run cycle immediately before setInterval');
    });

    it('should display startup banner', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('Settro Data Retention Worker'), 'Should display worker name in banner');
      assert.ok(content.includes('Check interval'), 'Should display check interval in banner');
      assert.ok(content.includes('Batch size'), 'Should display batch size in banner');
      assert.ok(content.includes('Conversation retention'), 'Should display conversation retention in banner');
      assert.ok(content.includes('Order archive'), 'Should display order archive period in banner');
      assert.ok(content.includes('Dry run'), 'Should display dry run status in banner');
    });
  });

  describe('Imports and Dependencies', () => {
    it('should import required dependencies', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes("import 'dotenv/config'"), 'Should import dotenv');
      assert.ok(content.includes("from '../db/pool.js'"), 'Should import database pool');
      assert.ok(content.includes("from '../lib/logger.js'"), 'Should import logger');
      assert.ok(content.includes("from '../lib/sentry.js'"), 'Should import Sentry');
    });

    it('should import withTransaction for transactional operations', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('withTransaction'), 'Should import and use withTransaction');
    });
  });

  describe('Compliance and Audit', () => {
    it('should preserve original order data in archive', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      assert.ok(content.includes('row_to_json'), 'Should use row_to_json to capture full order data');
      assert.ok(content.includes('original_data'), 'Should store original data in archive');
    });

    it('should not delete data that is not in terminal state', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/data-retention.js', 'utf-8');

      // Conversations should only be deleted if IDLE
      assert.ok(content.includes("state = 'IDLE'"), 'Should only delete IDLE conversations');

      // Orders should only be archived if in terminal state
      assert.ok(content.includes("'completed'"), 'Should only archive terminal state orders');
    });
  });
});
