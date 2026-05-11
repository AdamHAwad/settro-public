/**
 * Link Tracking Routes
 *
 * Handles tracked link clicks and redirects.
 */

import express from 'express';
import { withTransaction } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

const router = express.Router();
const WEB_BASE_URL = (
  process.env.WEB_BASE_URL ||
  process.env.FRONTEND_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  'https://app.settro.net'
).replace(/\/+$/, '');

function renderOrderingMovedPage() {
  return `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Ordering Updated</title>
    <style>
      body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif; background: #0f1028; color: #f5f7ff; }
      .wrap { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
      .card { max-width: 560px; width: 100%; background: #191b3f; border: 1px solid #2a2d5d; border-radius: 16px; padding: 24px; }
      h1 { margin: 0 0 10px; font-size: 22px; }
      p { margin: 0; opacity: 0.9; line-height: 1.5; }
    </style>
  </head>
  <body>
    <main class="wrap">
      <section class="card">
        <h1>Ordering Has Moved</h1>
        <p>This restaurant now accepts orders directly in chat. Please return to your message thread and send your order details.</p>
      </section>
    </main>
  </body>
</html>
  `.trim();
}

/**
 * GET /l/:token
 *
 * Handles tracked link clicks.
 * Logs the click, then redirects to hosted menu when available.
 * TODO(remove-legacy-link-flow-v2): delete this route after 7-day soak with zero /l traffic.
 */
router.get('/:token', async (req, res) => {
  try {
    const { token } = req.params;

    logger.info('Link click', { token });

    // Find the link token
    const result = await withTransaction(async (client) => {
      const tokenResult = await client.query(`
        SELECT lt.*, r.website_slug
        FROM link_tokens lt
        JOIN restaurants r ON r.id = lt.restaurant_id
        WHERE lt.token = $1
      `, [token]);

      if (tokenResult.rows.length === 0) {
        return { error: 'not_found' };
      }

      const linkToken = tokenResult.rows[0];

      // Check if expired
      if (new Date(linkToken.expires_at) < new Date()) {
        return {
          expired: true,
          menuUrl: linkToken.website_slug ? `${WEB_BASE_URL}/m/${linkToken.website_slug}` : null,
        };
      }

      // Mark as clicked if not already
      const alreadyClicked = linkToken.clicked;

      if (!alreadyClicked) {
        await client.query(`
          UPDATE link_tokens
          SET clicked = true, clicked_at = NOW()
          WHERE id = $1
        `, [linkToken.id]);

        await client.query(
          `
          INSERT INTO events (id, restaurant_id, conversation_id, contact_id, type, payload)
          VALUES (uuid_generate_v4(), $1, $2, $3, 'link_click', $4)
          `,
          [
            linkToken.restaurant_id,
            linkToken.conversation_id,
            linkToken.contact_id,
            JSON.stringify({ token: linkToken.token, source: 'legacy_link_route' }),
          ],
        );
      }

      return {
        success: true,
        menuUrl: linkToken.website_slug ? `${WEB_BASE_URL}/m/${linkToken.website_slug}` : null,
        alreadyClicked,
      };
    });

    if (result.error === 'not_found') {
      return res.status(404).send('Link not found');
    }

    if (result.success && result.menuUrl) {
      return res.redirect(302, result.menuUrl);
    }

    return res.status(200).type('html').send(renderOrderingMovedPage());
  } catch (error) {
    logger.error('Error handling link click', error);
    captureException(error, { route: 'links/:token', token: req.params.token });
    res.status(500).send('An error occurred');
  }
});

export default router;
