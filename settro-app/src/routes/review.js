/**
 * Review Link Tracking Route
 *
 * GET /review/:token
 * - Marks the associated review_request as clicked (idempotent)
 * - Redirects to the stored review_url (Google review page)
 */

import express from 'express';
import { query } from '../db/pool.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

const router = express.Router();

router.get('/:token', async (req, res) => {
  const token = req.params.token;

  try {
    const found = await query(
      `
        SELECT id, review_url, clicked_at, status
        FROM review_requests
        WHERE token = $1
        LIMIT 1
      `,
      [token]
    );

    if (found.rows.length === 0) {
      return res.status(404).send('Review link not found');
    }

    const rr = found.rows[0];
    const reviewUrl = rr.review_url;

    // Idempotently mark clicked.
    if (!rr.clicked_at) {
      await query(
        `
          UPDATE review_requests
          SET clicked_at = NOW(), status = 'clicked'
          WHERE id = $1 AND clicked_at IS NULL
        `,
        [rr.id]
      );
    }

    if (!reviewUrl) {
      return res.status(404).send('Review URL missing');
    }

    logger.info('Review link click', { reviewRequestId: rr.id });
    return res.redirect(302, reviewUrl);
  } catch (error) {
    logger.error('Error handling review link click', { error: error.message, stack: error.stack });
    captureException(error, { route: '/review/:token', token });
    return res.status(500).send('An error occurred');
  }
});

export default router;

