/**
 * Execution Tool: db_append_event
 *
 * Appends an event to the audit log with idempotency support.
 *
 * Input (JSON via stdin):
 *   - restaurantId: string (UUID)
 *   - conversationId: string (UUID, optional)
 *   - contactId: string (UUID, optional)
 *   - type: string (event type)
 *   - payload: object (event data)
 *   - idempotencyKey: string (optional, for deduplication)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - eventId: string (UUID)
 *   - duplicate: boolean (true if idempotency key already exists)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import { pool } from '../src/db/pool.js';
import { v4 as uuidv4 } from 'uuid';

const VALID_EVENT_TYPES = [
  'inbound_sms',
  'outbound_sms',
  'inbound_call',
  'dial_result',
  'link_click',
  'timeout',
  'ai_classification',
  'staff_notified',
  'state_transition',
];

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { restaurantId, conversationId, contactId, type, payload, idempotencyKey } = JSON.parse(input);

    if (!restaurantId || !type) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: restaurantId, type' }));
      process.exit(1);
    }

    if (!VALID_EVENT_TYPES.includes(type)) {
      console.log(JSON.stringify({ success: false, error: `Invalid event type: ${type}` }));
      process.exit(1);
    }

    // Check for duplicate idempotency key
    if (idempotencyKey) {
      const existing = await pool.query(`
        SELECT id FROM events WHERE idempotency_key = $1
      `, [idempotencyKey]);

      if (existing.rows.length > 0) {
        console.log(JSON.stringify({
          success: true,
          eventId: existing.rows[0].id,
          duplicate: true,
        }));
        process.exit(0);
      }
    }

    // Insert new event
    const eventId = uuidv4();
    await pool.query(`
      INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload, idempotency_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [eventId, restaurantId, conversationId || null, contactId || null, type, JSON.stringify(payload || {}), idempotencyKey || null]);

    console.log(JSON.stringify({
      success: true,
      eventId,
      duplicate: false,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  }
}

main();
