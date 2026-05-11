/**
 * Execution Tool: increment_order_counter_idempotent
 *
 * Increments a contact's order counter idempotently (once per order).
 *
 * Input (JSON via stdin):
 *   - contactId: string (UUID)
 *   - conversationId: string (UUID)
 *   - orderId: string (UUID, unique identifier for this order)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - newCount: number (updated order counter)
 *   - alreadyIncremented: boolean (true if this orderId was already processed)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import { pool, withTransaction } from '../src/db/pool.js';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { contactId, conversationId, orderId } = JSON.parse(input);

    if (!contactId || !conversationId || !orderId) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: contactId, conversationId, orderId' }));
      process.exit(1);
    }

    const result = await withTransaction(async (client) => {
      // Check if this order was already completed (idempotency check)
      const conversation = await client.query(`
        SELECT last_completed_order_id FROM conversations WHERE id = $1 FOR UPDATE
      `, [conversationId]);

      if (conversation.rows.length === 0) {
        return { success: false, error: 'Conversation not found' };
      }

      if (conversation.rows[0].last_completed_order_id === orderId) {
        // Already processed this order
        const contact = await client.query(`
          SELECT order_counter FROM contacts WHERE id = $1
        `, [contactId]);

        return {
          success: true,
          newCount: contact.rows[0]?.order_counter || 0,
          alreadyIncremented: true,
        };
      }

      // Increment the counter
      const updated = await client.query(`
        UPDATE contacts
        SET order_counter = order_counter + 1, updated_at = NOW()
        WHERE id = $1
        RETURNING order_counter
      `, [contactId]);

      // Mark this order as completed in the conversation
      await client.query(`
        UPDATE conversations
        SET last_completed_order_id = $1
        WHERE id = $2
      `, [orderId, conversationId]);

      return {
        success: true,
        newCount: updated.rows[0].order_counter,
        alreadyIncremented: false,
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
