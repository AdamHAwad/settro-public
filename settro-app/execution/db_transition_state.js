/**
 * Execution Tool: db_transition_state
 *
 * Transitions a conversation to a new state with transactional safety.
 * Uses advisory locks to prevent race conditions.
 *
 * Input (JSON via stdin):
 *   - conversationId: string (UUID)
 *   - newState: string (target state)
 *   - expiresInMinutes: number (optional, sets state_expires_at)
 *   - expectedCurrentState: string (optional, for optimistic locking)
 *   - additionalUpdates: object (optional, other fields to update)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - conversation: object (updated conversation)
 *   - previousState: string
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error or state mismatch
 */

import { pool, withTransaction } from '../src/db/pool.js';

const VALID_STATES = [
  'IDLE',
  'WAITING_MISSEDCALL_YN',
  'WAITING_GREETING_YN',
  'WAITING_REORDER_YN',
  'WAITING_PICKUP_INTENT',
  'WAITING_LINK_CLICK',
  'WAITING_NAME',
  'WAITING_DONE',
  // Delivery & Reorder Flow states
  'WAITING_FULFILLMENT_CHOICE',
  'WAITING_DELIVERY_ADDRESS',
  'WAITING_REORDER_CONFIRM',
  // AI Ordering Flow states
  'WAITING_ORDER_DETAILS',
  'WAITING_ORDER_CONFIRM',
  'PROCESSING_ORDER',
  'WAITING_CART_CONFIRM',
  'WAITING_MODIFICATION',
  'WAITING_PAYMENT',
  'PLACING_ORDER',
];

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { conversationId, newState, expiresInMinutes, expectedCurrentState, additionalUpdates } = JSON.parse(input);

    if (!conversationId || !newState) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: conversationId, newState' }));
      process.exit(1);
    }

    if (!VALID_STATES.includes(newState)) {
      console.log(JSON.stringify({ success: false, error: `Invalid state: ${newState}` }));
      process.exit(1);
    }

    const result = await withTransaction(async (client) => {
      // Acquire advisory lock based on conversation ID
      // This prevents concurrent updates to the same conversation
      const lockKey = parseInt(conversationId.replace(/-/g, '').slice(0, 15), 16);
      await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);

      // Get current conversation
      const current = await client.query(`
        SELECT * FROM conversations WHERE id = $1 FOR UPDATE
      `, [conversationId]);

      if (current.rows.length === 0) {
        return { success: false, error: 'Conversation not found' };
      }

      const conversation = current.rows[0];
      const previousState = conversation.state;

      // Check expected state if provided (optimistic locking)
      if (expectedCurrentState && conversation.state !== expectedCurrentState) {
        return {
          success: false,
          error: `State mismatch: expected ${expectedCurrentState}, got ${conversation.state}`,
          previousState,
        };
      }

      // Build update query
      const updates = ['state = $2', 'updated_at = NOW()'];
      const params = [conversationId, newState];
      let paramIndex = 3;

      // Handle expiration
      if (expiresInMinutes !== undefined && expiresInMinutes !== null) {
        if (expiresInMinutes > 0) {
          updates.push(`state_expires_at = NOW() + INTERVAL '${expiresInMinutes} minutes'`);
        } else {
          updates.push('state_expires_at = NULL');
        }
      } else if (newState === 'IDLE') {
        updates.push('state_expires_at = NULL');
      }

      // Handle additional updates
      if (additionalUpdates) {
        for (const [key, value] of Object.entries(additionalUpdates)) {
          const allowedFields = ['last_trigger_source', 'last_order_status', 'assigned_staff', 'last_completed_order_id'];
          if (allowedFields.includes(key)) {
            updates.push(`${key} = $${paramIndex}`);
            params.push(value);
            paramIndex++;
          }
        }
      }

      const updateResult = await client.query(`
        UPDATE conversations
        SET ${updates.join(', ')}
        WHERE id = $1
        RETURNING *
      `, params);

      return {
        success: true,
        conversation: updateResult.rows[0],
        previousState,
      };
    });

    console.log(JSON.stringify(result));
    process.exit(result.success ? 0 : 1);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  }
}

main();
