/**
 * Execution Tool: db_get_or_create_contact
 *
 * Gets an existing contact or creates a new one.
 *
 * Input (JSON via stdin):
 *   - restaurantId: string (UUID)
 *   - phoneE164: string (E.164 format phone number)
 *
 * Output (JSON to stdout):
 *   - contact: object (contact record)
 *   - created: boolean (true if new contact was created)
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
    const { restaurantId, phoneE164 } = JSON.parse(input);

    if (!restaurantId || !phoneE164) {
      console.log(JSON.stringify({ error: 'Missing required fields: restaurantId, phoneE164' }));
      process.exit(1);
    }

    // Try to find existing contact
    const existing = await pool.query(`
      SELECT * FROM contacts
      WHERE restaurant_id = $1 AND phone_e164 = $2
    `, [restaurantId, phoneE164]);

    if (existing.rows.length > 0) {
      console.log(JSON.stringify({
        contact: existing.rows[0],
        created: false,
      }));
      process.exit(0);
    }

    // Create new contact
    const contactId = uuidv4();
    const result = await pool.query(`
      INSERT INTO contacts (id, restaurant_id, phone_e164)
      VALUES ($1, $2, $3)
      RETURNING *
    `, [contactId, restaurantId, phoneE164]);

    console.log(JSON.stringify({
      contact: result.rows[0],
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
