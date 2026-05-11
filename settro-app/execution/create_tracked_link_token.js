/**
 * Execution Tool: create_tracked_link_token
 *
 * Creates a unique token for tracking link clicks.
 *
 * Input (JSON via stdin):
 *   - restaurantId: string (UUID)
 *   - conversationId: string (UUID)
 *   - contactId: string (UUID)
 *   - expiresInHours: number (optional, default 2)
 *
 * Output (JSON to stdout):
 *   - token: string (unique token)
 *   - tokenId: string (UUID of link_tokens record)
 *   - expiresAt: string (ISO timestamp)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import { pool } from '../src/db/pool.js';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { restaurantId, conversationId, contactId, expiresInHours = 2 } = JSON.parse(input);

    if (!restaurantId || !conversationId || !contactId) {
      console.log(JSON.stringify({ error: 'Missing required fields: restaurantId, conversationId, contactId' }));
      process.exit(1);
    }

    // Generate a unique, URL-safe token
    const token = crypto.randomBytes(24).toString('base64url');
    const tokenId = uuidv4();
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    // Store in database
    await pool.query(`
      INSERT INTO link_tokens (id, restaurant_id, conversation_id, contact_id, token, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [tokenId, restaurantId, conversationId, contactId, token, expiresAt]);

    console.log(JSON.stringify({
      token,
      tokenId,
      expiresAt: expiresAt.toISOString(),
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ error: error.message }));
    process.exit(1);
  }
}

main();
