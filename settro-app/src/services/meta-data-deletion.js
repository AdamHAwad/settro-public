import crypto from 'crypto';
import { query, withTransaction } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

function hashIdentifier(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function sanitizeErrorMessage(error) {
  const message = error?.message ? String(error.message) : 'Unknown error';
  return message.slice(0, 500);
}

async function markRequestFailed(requestId, errorMessage) {
  await query(
    `
      UPDATE meta_data_deletion_requests
      SET
        status = 'failed',
        error_message = $2,
        completed_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
    `,
    [requestId, errorMessage],
  );
}

export async function processMetaDeletionRequest(requestId, appScopedUserId) {
  const appScopedUserIdHash = hashIdentifier(appScopedUserId);

  try {
    const existing = await query(
      `
        SELECT id, status
        FROM meta_data_deletion_requests
        WHERE id = $1
        LIMIT 1
      `,
      [requestId],
    );

    if (existing.rows.length === 0) {
      throw new Error('Deletion request not found');
    }

    await query(
      `
        UPDATE meta_data_deletion_requests
        SET
          status = 'processing',
          started_at = COALESCE(started_at, NOW()),
          error_message = NULL,
          updated_at = NOW()
        WHERE id = $1
      `,
      [requestId],
    );

    const summary = await withTransaction(async (client) => {
      const resultSummary = {
        matched_restaurants: 0,
        restaurants_disconnected: 0,
        matched_contacts: 0,
        cleared_pending_reorder_refs: 0,
        cleared_last_completed_order_refs: 0,
        deleted_events: 0,
        deleted_orders: 0,
        deleted_contacts: 0,
      };

      const restaurants = await client.query(
        `
          SELECT id
          FROM restaurants
          WHERE facebook_oauth_user_id = $1
             OR instagram_oauth_user_id = $1
        `,
        [appScopedUserId],
      );

      const restaurantIds = restaurants.rows.map((row) => row.id);
      resultSummary.matched_restaurants = restaurantIds.length;

      if (restaurantIds.length > 0) {
        const disconnected = await client.query(
          `
            UPDATE restaurants
            SET
              facebook_page_id = NULL,
              facebook_page_access_token = NULL,
              facebook_page_name = NULL,
              instagram_account_id = NULL,
              instagram_business_account_id = NULL,
              instagram_access_token = NULL,
              instagram_account_name = NULL,
              facebook_oauth_user_id = NULL,
              instagram_oauth_user_id = NULL,
              updated_at = NOW()
            WHERE id = ANY($1::uuid[])
          `,
          [restaurantIds],
        );

        resultSummary.restaurants_disconnected = disconnected.rowCount;
      }

      const contacts = await client.query(
        `
          SELECT id
          FROM contacts
          WHERE facebook_user_id = $1
             OR instagram_user_id = $1
        `,
        [appScopedUserId],
      );

      const contactIds = contacts.rows.map((row) => row.id);
      resultSummary.matched_contacts = contactIds.length;

      if (contactIds.length > 0) {
        const orderRows = await client.query(
          `
            SELECT id
            FROM orders
            WHERE contact_id = ANY($1::uuid[])
          `,
          [contactIds],
        );

        const orderIds = orderRows.rows.map((row) => row.id);

        if (orderIds.length > 0) {
          const pendingReorderClear = await client.query(
            `
              UPDATE conversations
              SET pending_reorder_id = NULL, updated_at = NOW()
              WHERE pending_reorder_id = ANY($1::uuid[])
            `,
            [orderIds],
          );
          resultSummary.cleared_pending_reorder_refs = pendingReorderClear.rowCount;

          const lastCompletedClear = await client.query(
            `
              UPDATE conversations
              SET last_completed_order_id = NULL, updated_at = NOW()
              WHERE last_completed_order_id = ANY($1::uuid[])
            `,
            [orderIds],
          );
          resultSummary.cleared_last_completed_order_refs = lastCompletedClear.rowCount;
        }

        const deletedEvents = await client.query(
          `
            DELETE FROM events
            WHERE contact_id = ANY($1::uuid[])
          `,
          [contactIds],
        );
        resultSummary.deleted_events = deletedEvents.rowCount;

        const deletedOrders = await client.query(
          `
            DELETE FROM orders
            WHERE contact_id = ANY($1::uuid[])
          `,
          [contactIds],
        );
        resultSummary.deleted_orders = deletedOrders.rowCount;

        const deletedContacts = await client.query(
          `
            DELETE FROM contacts
            WHERE id = ANY($1::uuid[])
          `,
          [contactIds],
        );
        resultSummary.deleted_contacts = deletedContacts.rowCount;
      }

      return resultSummary;
    });

    const changedCount =
      summary.restaurants_disconnected +
      summary.deleted_events +
      summary.deleted_orders +
      summary.deleted_contacts +
      summary.cleared_pending_reorder_refs +
      summary.cleared_last_completed_order_refs;

    const finalStatus = changedCount > 0 ? 'completed' : 'no_data_found';

    await query(
      `
        UPDATE meta_data_deletion_requests
        SET
          status = $2,
          result_summary = $3::jsonb,
          error_message = NULL,
          completed_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [requestId, finalStatus, JSON.stringify(summary)],
    );

    logger.info('Meta data deletion processed', {
      requestId,
      appScopedUserIdHash,
      finalStatus,
      summary,
    });

    return {
      requestId,
      status: finalStatus,
      summary,
    };
  } catch (error) {
    const sanitizedError = sanitizeErrorMessage(error);

    captureException(error, {
      requestId,
      appScopedUserIdHash,
      context: 'meta_data_deletion_processing',
    });

    logger.error('Meta data deletion processing failed', {
      requestId,
      appScopedUserIdHash,
      error: sanitizedError,
    });

    try {
      await markRequestFailed(requestId, sanitizedError);
    } catch (updateError) {
      logger.error('Failed to persist meta deletion failure status', {
        requestId,
        error: sanitizeErrorMessage(updateError),
      });
    }

    throw error;
  }
}
