/**
 * Execution Tool: log_link_click_and_redirect
 *
 * Logs a link click event and returns the redirect URL.
 *
 * Input (JSON via stdin):
 *   - token: string (link token from URL)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - redirectUrl: string (restaurant's ordering URL)
 *   - linkToken: object (token details)
 *   - alreadyClicked: boolean (true if previously clicked)
 *   - expired: boolean (true if token expired)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error (invalid token, expired, etc.)
 */

import { pool, withTransaction } from '../src/db/pool.js';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { token } = JSON.parse(input);

    if (!token) {
      console.log(JSON.stringify({ success: false, error: 'Missing required field: token' }));
      process.exit(1);
    }

    const result = await withTransaction(async (client) => {
      // Find the token
      const tokenResult = await client.query(`
        SELECT lt.*, r.ordering_url
        FROM link_tokens lt
        JOIN restaurants r ON r.id = lt.restaurant_id
        WHERE lt.token = $1
      `, [token]);

      if (tokenResult.rows.length === 0) {
        return { success: false, error: 'Invalid token' };
      }

      const linkToken = tokenResult.rows[0];

      // Check if expired
      if (new Date(linkToken.expires_at) < new Date()) {
        return {
          success: false,
          expired: true,
          redirectUrl: linkToken.ordering_url,
          error: 'Token expired',
        };
      }

      // Check if already clicked
      const alreadyClicked = linkToken.clicked;

      // Mark as clicked if not already
      if (!alreadyClicked) {
        await client.query(`
          UPDATE link_tokens
          SET clicked = true, clicked_at = NOW()
          WHERE id = $1
        `, [linkToken.id]);
      }

      return {
        success: true,
        redirectUrl: linkToken.ordering_url,
        alreadyClicked,
        expired: false,
        linkToken: {
          id: linkToken.id,
          restaurantId: linkToken.restaurant_id,
          conversationId: linkToken.conversation_id,
          contactId: linkToken.contact_id,
        },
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
