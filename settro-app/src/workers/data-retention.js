/**
 * Data Retention Worker
 *
 * Implements data retention policies:
 * 1. Auto-delete conversation data older than 2 years (configurable)
 * 2. Archive order data after 7 years (configurable)
 *
 * Runs as a separate process from the main server via cron.
 * Recommended schedule: Daily at 2 AM
 */

import 'dotenv/config';
import { query, withTransaction } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException, captureMessage } from '../lib/sentry.js';

// Configuration
const CHECK_INTERVAL_MS = parseInt(process.env.RETENTION_CHECK_INTERVAL || '86400000', 10); // 24 hours default
const BATCH_SIZE = parseInt(process.env.RETENTION_BATCH_SIZE || '100', 10);
const DRY_RUN = process.env.RETENTION_DRY_RUN === 'true';

// Default retention periods (can be overridden via app_settings)
const DEFAULT_CONVERSATION_RETENTION_YEARS = 2;
const DEFAULT_ORDER_ARCHIVE_YEARS = 7;

/**
 * Get retention settings from app_settings table
 * @returns {Promise<{conversationYears: number, orderArchiveYears: number}>}
 */
async function getRetentionSettings() {
  try {
    const result = await query(`
      SELECT key, value
      FROM app_settings
      WHERE key IN ('data_retention_conversation_years', 'data_retention_order_archive_years')
    `);

    const settings = {
      conversationYears: DEFAULT_CONVERSATION_RETENTION_YEARS,
      orderArchiveYears: DEFAULT_ORDER_ARCHIVE_YEARS,
    };

    for (const row of result.rows) {
      if (row.key === 'data_retention_conversation_years') {
        const parsed = parseInt(row.value, 10);
        if (!isNaN(parsed) && parsed > 0) {
          settings.conversationYears = parsed;
        }
      } else if (row.key === 'data_retention_order_archive_years') {
        const parsed = parseInt(row.value, 10);
        if (!isNaN(parsed) && parsed > 0) {
          settings.orderArchiveYears = parsed;
        }
      }
    }

    return settings;
  } catch (error) {
    logger.error('Failed to fetch retention settings, using defaults', error);
    return {
      conversationYears: DEFAULT_CONVERSATION_RETENTION_YEARS,
      orderArchiveYears: DEFAULT_ORDER_ARCHIVE_YEARS,
    };
  }
}

/**
 * Delete old conversation data (events, link_tokens, conversations)
 * @param {number} retentionYears - Number of years to retain data
 * @returns {Promise<{deleted: number, details: Object}>}
 */
async function deleteOldConversations(retentionYears) {
  const cutoffDate = new Date();
  cutoffDate.setFullYear(cutoffDate.getFullYear() - retentionYears);

  const details = {
    eventsDeleted: 0,
    linkTokensDeleted: 0,
    scheduledJobsDeleted: 0,
    conversationsDeleted: 0,
    cutoffDate: cutoffDate.toISOString(),
  };

  let totalDeleted = 0;

  try {
    // Find conversations older than the retention period that are in IDLE state
    const oldConversations = await query(`
      SELECT id
      FROM conversations
      WHERE state = 'IDLE'
        AND updated_at < $1
      LIMIT $2
    `, [cutoffDate, BATCH_SIZE]);

    if (oldConversations.rows.length === 0) {
      logger.info('No old conversations found for deletion', { cutoffDate });
      return { deleted: 0, details };
    }

    const conversationIds = oldConversations.rows.map(r => r.id);

    if (DRY_RUN) {
      logger.info('DRY RUN: Would delete conversations', {
        count: conversationIds.length,
        cutoffDate,
      });
      return { deleted: 0, details, dryRun: true };
    }

    // Delete in transaction to maintain data integrity
    await withTransaction(async (client) => {
      // Delete events for these conversations
      const eventsResult = await client.query(`
        DELETE FROM events
        WHERE conversation_id = ANY($1)
      `, [conversationIds]);
      details.eventsDeleted = eventsResult.rowCount;

      // Delete link_tokens for these conversations
      const linkTokensResult = await client.query(`
        DELETE FROM link_tokens
        WHERE conversation_id = ANY($1)
      `, [conversationIds]);
      details.linkTokensDeleted = linkTokensResult.rowCount;

      // Delete scheduled_jobs for these conversations
      const scheduledJobsResult = await client.query(`
        DELETE FROM scheduled_jobs
        WHERE conversation_id = ANY($1)
      `, [conversationIds]);
      details.scheduledJobsDeleted = scheduledJobsResult.rowCount;

      // Finally delete the conversations themselves
      const conversationsResult = await client.query(`
        DELETE FROM conversations
        WHERE id = ANY($1)
      `, [conversationIds]);
      details.conversationsDeleted = conversationsResult.rowCount;

      totalDeleted = conversationsResult.rowCount;
    });

    logger.info('Deleted old conversation data', details);
    return { deleted: totalDeleted, details };
  } catch (error) {
    logger.error('Error deleting old conversations', error);
    throw error;
  }
}

/**
 * Archive old orders (move to archived_orders table)
 * @param {number} archiveYears - Number of years before archiving
 * @returns {Promise<{archived: number, details: Object}>}
 */
async function archiveOldOrders(archiveYears) {
  const cutoffDate = new Date();
  cutoffDate.setFullYear(cutoffDate.getFullYear() - archiveYears);

  const details = {
    ordersArchived: 0,
    orderItemsDeleted: 0,
    feedbackRequestsDeleted: 0,
    cutoffDate: cutoffDate.toISOString(),
  };

  try {
    // Find orders older than the archive period that are completed or cancelled
    const oldOrders = await query(`
      SELECT id, restaurant_id, conversation_id, contact_id, customer_name,
             status, order_text, cart_summary, total_cents, pos_confirmation,
             estimated_pickup_time, fulfillment_type, delivery_address,
             created_at, completed_at,
             row_to_json(orders.*) AS original_data
      FROM orders
      WHERE status IN ('completed', 'cancelled', 'canceled', 'failed')
        AND created_at < $1
        AND id NOT IN (SELECT id FROM archived_orders)
      LIMIT $2
    `, [cutoffDate, BATCH_SIZE]);

    if (oldOrders.rows.length === 0) {
      logger.info('No old orders found for archiving', { cutoffDate });
      return { archived: 0, details };
    }

    if (DRY_RUN) {
      logger.info('DRY RUN: Would archive orders', {
        count: oldOrders.rows.length,
        cutoffDate,
      });
      return { archived: 0, details, dryRun: true };
    }

    const orderIds = oldOrders.rows.map(r => r.id);

    await withTransaction(async (client) => {
      // Insert into archived_orders
      for (const order of oldOrders.rows) {
        await client.query(`
          INSERT INTO archived_orders (
            id, restaurant_id, conversation_id, contact_id, customer_name,
            status, order_text, cart_summary, total_cents, pos_confirmation,
            estimated_pickup_time, fulfillment_type, delivery_address,
            created_at, completed_at, original_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
          ON CONFLICT (id) DO NOTHING
        `, [
          order.id,
          order.restaurant_id,
          order.conversation_id,
          order.contact_id,
          order.customer_name,
          order.status,
          order.order_text,
          order.cart_summary,
          order.total_cents,
          order.pos_confirmation,
          order.estimated_pickup_time,
          order.fulfillment_type,
          order.delivery_address,
          order.created_at,
          order.completed_at,
          order.original_data,
        ]);
      }
      details.ordersArchived = oldOrders.rows.length;

      // Delete order_items for these orders
      const orderItemsResult = await client.query(`
        DELETE FROM order_items
        WHERE order_id = ANY($1)
      `, [orderIds]);
      details.orderItemsDeleted = orderItemsResult.rowCount;

      // Delete feedback_requests for these orders
      const feedbackRequestsResult = await client.query(`
        DELETE FROM feedback_requests
        WHERE order_id = ANY($1)
      `, [orderIds]);
      details.feedbackRequestsDeleted = feedbackRequestsResult.rowCount;

      // Update contacts to clear last_order_id if it references archived orders
      await client.query(`
        UPDATE contacts
        SET last_order_id = NULL
        WHERE last_order_id = ANY($1)
      `, [orderIds]);

      // Update conversations to clear last_completed_order_id and pending_reorder_id
      await client.query(`
        UPDATE conversations
        SET last_completed_order_id = NULL
        WHERE last_completed_order_id = ANY($1)
      `, [orderIds]);

      await client.query(`
        UPDATE conversations
        SET pending_reorder_id = NULL
        WHERE pending_reorder_id = ANY($1)
      `, [orderIds]);

      // Clear reorder_of_id references in other orders
      await client.query(`
        UPDATE orders
        SET reorder_of_id = NULL
        WHERE reorder_of_id = ANY($1)
      `, [orderIds]);

      // Delete the original orders
      await client.query(`
        DELETE FROM orders
        WHERE id = ANY($1)
      `, [orderIds]);
    });

    logger.info('Archived old orders', details);
    return { archived: details.ordersArchived, details };
  } catch (error) {
    logger.error('Error archiving old orders', error);
    throw error;
  }
}

/**
 * Log retention job result to database
 * @param {Object} result - Job result
 */
async function logRetentionResult(result) {
  try {
    await query(`
      INSERT INTO data_retention_logs
        (job_type, status, records_processed, records_deleted, records_archived, error_message, details, duration_ms)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      result.jobType,
      result.status,
      result.recordsProcessed,
      result.recordsDeleted || 0,
      result.recordsArchived || 0,
      result.errorMessage || null,
      JSON.stringify(result.details || {}),
      result.durationMs,
    ]);
  } catch (error) {
    logger.error('Failed to log retention result', error);
  }
}

/**
 * Run the full data retention cycle
 * @returns {Promise<Object>} Cycle result
 */
async function runRetentionCycle() {
  const startTime = Date.now();
  const result = {
    jobType: 'full_cycle',
    status: 'success',
    recordsProcessed: 0,
    recordsDeleted: 0,
    recordsArchived: 0,
    errorMessage: null,
    details: {},
    durationMs: 0,
  };

  try {
    logger.info('Starting data retention cycle');

    // Get retention settings
    const settings = await getRetentionSettings();
    result.details.settings = settings;

    // Process conversation deletions (may need multiple batches)
    let conversationBatch = 0;
    let totalConversationsDeleted = 0;
    let conversationDetails = {};

    do {
      const conversationResult = await deleteOldConversations(settings.conversationYears);
      totalConversationsDeleted += conversationResult.deleted;
      conversationDetails = conversationResult.details;
      conversationBatch++;

      // Safety limit to prevent infinite loops
      if (conversationBatch > 100) {
        logger.warn('Conversation deletion batch limit reached');
        break;
      }
    } while (totalConversationsDeleted > 0 && totalConversationsDeleted % BATCH_SIZE === 0);

    result.recordsDeleted = totalConversationsDeleted;
    result.details.conversations = {
      deleted: totalConversationsDeleted,
      batches: conversationBatch,
      ...conversationDetails,
    };

    // Process order archiving (may need multiple batches)
    let orderBatch = 0;
    let totalOrdersArchived = 0;
    let orderDetails = {};

    do {
      const orderResult = await archiveOldOrders(settings.orderArchiveYears);
      totalOrdersArchived += orderResult.archived;
      orderDetails = orderResult.details;
      orderBatch++;

      // Safety limit to prevent infinite loops
      if (orderBatch > 100) {
        logger.warn('Order archiving batch limit reached');
        break;
      }
    } while (totalOrdersArchived > 0 && totalOrdersArchived % BATCH_SIZE === 0);

    result.recordsArchived = totalOrdersArchived;
    result.details.orders = {
      archived: totalOrdersArchived,
      batches: orderBatch,
      ...orderDetails,
    };

    result.recordsProcessed = result.recordsDeleted + result.recordsArchived;

    if (result.recordsProcessed > 0) {
      logger.info('Data retention cycle completed', {
        conversationsDeleted: totalConversationsDeleted,
        ordersArchived: totalOrdersArchived,
      });
    } else {
      logger.info('Data retention cycle completed - no records to process');
    }

    return result;
  } catch (error) {
    result.status = 'failure';
    result.errorMessage = error.message;
    result.details.error = {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };

    logger.error('Data retention cycle failed', error);
    captureException(error, { context: 'data_retention' });

    return result;
  } finally {
    result.durationMs = Date.now() - startTime;
  }
}

/**
 * Run retention cycle and log results
 */
async function runAndLogRetentionCycle() {
  const result = await runRetentionCycle();
  await logRetentionResult(result);

  if (result.status !== 'success') {
    captureMessage(`Data retention cycle ${result.status}: ${result.errorMessage}`, 'error');
  }

  return result;
}

/**
 * Start the worker
 */
async function runWorker() {
  const settings = await getRetentionSettings();

  console.log(`
+===============================================================+
|                                                               |
|   Settro Data Retention Worker                                |
|                                                               |
|   Check interval: ${CHECK_INTERVAL_MS}ms                             |
|   Batch size: ${BATCH_SIZE}                                            |
|   Conversation retention: ${settings.conversationYears} years                       |
|   Order archive after: ${settings.orderArchiveYears} years                           |
|   Dry run: ${DRY_RUN ? 'Yes' : 'No'}                                               |
|                                                               |
+===============================================================+
  `);

  // Run immediately on start
  const initialResult = await runAndLogRetentionCycle();
  console.log(`Initial run: ${initialResult.status}`);
  console.log(`  Conversations deleted: ${initialResult.recordsDeleted}`);
  console.log(`  Orders archived: ${initialResult.recordsArchived}`);
  if (initialResult.errorMessage) {
    console.log(`  Error: ${initialResult.errorMessage}`);
  }

  // Then run at interval
  setInterval(async () => {
    const cycleResult = await runAndLogRetentionCycle();
    console.log(`Retention cycle completed: ${cycleResult.status}`);
    console.log(`  Conversations deleted: ${cycleResult.recordsDeleted}`);
    console.log(`  Orders archived: ${cycleResult.recordsArchived}`);
    if (cycleResult.errorMessage) {
      console.log(`  Error: ${cycleResult.errorMessage}`);
    }
  }, CHECK_INTERVAL_MS);
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down data retention worker...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\nShutting down data retention worker...');
  process.exit(0);
});

// Export for testing
export {
  getRetentionSettings,
  deleteOldConversations,
  archiveOldOrders,
  runRetentionCycle,
  runAndLogRetentionCycle,
  logRetentionResult,
  DEFAULT_CONVERSATION_RETENTION_YEARS,
  DEFAULT_ORDER_ARCHIVE_YEARS,
  BATCH_SIZE,
};

// Run worker if executed directly
runWorker();
