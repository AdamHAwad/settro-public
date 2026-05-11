/**
 * Instagram Webhook Routes
 *
 * Handles Instagram DM webhooks forwarded from the Next.js frontend.
 * Uses BullMQ for reliable webhook processing with retry and dead letter queue.
 */

import express from 'express';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';

const router = express.Router();

// Simple API key validation for internal communication
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;

function validateInternalApiKey(req, res, next) {
  const apiKey = req.headers['x-internal-api-key'];

  if (!INTERNAL_API_KEY) {
    logger.warn('INTERNAL_API_KEY not configured - allowing request');
    return next();
  }

  if (apiKey !== INTERNAL_API_KEY) {
    logger.warn('Invalid internal API key');
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

/**
 * POST /instagram/process-message
 *
 * Internal endpoint called by the Next.js frontend webhook handler
 * to process Instagram messages through the state machine.
 *
 * Expected body:
 * - restaurantId: Restaurant UUID
 * - contactId: Contact UUID
 * - conversationId: Conversation UUID
 * - instagramUserId: Instagram User ID (sender)
 * - message: Message text
 * - messageId: Instagram message ID
 */
router.post('/process-message', validateInternalApiKey, async (req, res) => {
  try {
    const { restaurantId, contactId, conversationId, instagramUserId, message, messageId } = req.body;

    // Validate required fields
    if (!restaurantId || !contactId || !instagramUserId || !message) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['restaurantId', 'contactId', 'instagramUserId', 'message'],
      });
    }

    logger.info('Instagram message received for processing', {
      restaurantId,
      contactId,
      instagramUserId,
      messageId,
      messagePreview: message.substring(0, 50),
    });

    // Return 200 immediately to avoid timeout
    res.status(200).json({ status: 'queued', messageId });

    // Enqueue the webhook for reliable processing with retry
    const idempotencyKey = `instagram_${messageId}`;
    enqueueWebhook({
      type: 'instagram',
      source: instagramUserId,
      payload: {
        restaurantId,
        contactId,
        conversationId,
        instagramUserId,
        message,
        messageId,
      },
      metadata: {
        originalTimestamp: new Date().toISOString(),
        idempotencyKey,
      },
    }).catch(error => {
      logger.error('Failed to enqueue Instagram webhook', {
        messageId,
        error: error.message,
      });
      captureException(error, { route: 'instagram/process-message', messageId, context: 'enqueue_failed' });
    });
  } catch (error) {
    logger.error('Error handling Instagram message', error);
    captureException(error, { route: 'instagram/process-message' });
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
