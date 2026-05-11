/**
 * Execution Tool: db_get_or_create_conversation
 *
 * Gets an existing active conversation or creates a new one.
 *
 * Input (JSON via stdin):
 *   - restaurantId: string (UUID)
 *   - contactId: string (UUID)
 *   - triggerSource: string ("missed_call" | "inbound_sms" | "link_click")
 *
 * Output (JSON to stdout):
 *   - conversation: object (conversation record)
 *   - created: boolean (true if new conversation was created)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import { pool } from '../src/db/pool.js';
import { v4 as uuidv4 } from 'uuid';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { restaurantId, contactId, triggerSource } = JSON.parse(input);

    if (!restaurantId || !contactId) {
      console.log(JSON.stringify({ error: 'Missing required fields: restaurantId, contactId' }));
      process.exit(1);
    }

    // Find existing non-IDLE conversation for this contact
    const existing = await pool.query(`
      SELECT * FROM conversations
      WHERE restaurant_id = $1 AND contact_id = $2 AND state != 'IDLE'
      ORDER BY updated_at DESC
      LIMIT 1
    `, [restaurantId, contactId]);

    if (existing.rows.length > 0) {
      // Update trigger source if provided
      if (triggerSource) {
        await pool.query(`
          UPDATE conversations SET last_trigger_source = $1 WHERE id = $2
        `, [triggerSource, existing.rows[0].id]);
        existing.rows[0].last_trigger_source = triggerSource;
      }

      console.log(JSON.stringify({
        conversation: existing.rows[0],
        created: false,
      }));
      process.exit(0);
    }

    // Create new conversation
    const conversationId = uuidv4();
    const result = await pool.query(`
      INSERT INTO conversations (id, restaurant_id, contact_id, last_trigger_source)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [conversationId, restaurantId, contactId, triggerSource || null]);

    console.log(JSON.stringify({
      conversation: result.rows[0],
      created: true,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ error: error.message }));
    process.exit(1);
  }
}

main();
