/**
 * SMS Webhook Routes
 *
 * Handles inbound SMS messages from Twilio.
 * Uses BullMQ for reliable webhook processing with retry and dead letter queue.
 */

import express from 'express';
import twilio from 'twilio';
import verifyTwilioSignature from '../middleware/twilio-signature.js';
import { normalizePhoneE164 } from '../utils/phone.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';

const router = express.Router();

/**
 * POST /sms/incoming
 *
 * Handles inbound SMS to the Settro number.
 * Immediately returns 200 to Twilio and enqueues the webhook for processing.
 */
router.post('/incoming', verifyTwilioSignature, async (req, res) => {
  try {
    const { From: rawFrom, To: rawTo, Body, MessageSid } = req.body;

    // Normalize phone numbers for logging
    const From = normalizePhoneE164(rawFrom);
    const To = normalizePhoneE164(rawTo);

    logger.info('Inbound SMS received', {
      from: From,
      to: To,
      messageSid: MessageSid,
      bodyPreview: Body.substring(0, 50),
    });

    // Return empty TwiML immediately to avoid Twilio's 15-second timeout
    // We send replies via the API, not inline TwiML
    const response = new twilio.twiml.MessagingResponse();
    res.type('text/xml').send(response.toString());

    // Enqueue the webhook for reliable processing with retry
    const idempotencyKey = `sms_${MessageSid}`;
    enqueueWebhook({
      type: 'sms',
      source: From,
      payload: {
        From: rawFrom,
        To: rawTo,
        Body,
        MessageSid,
      },
      metadata: {
        originalTimestamp: new Date().toISOString(),
        idempotencyKey,
      },
    }).catch(error => {
      // Log but don't throw - we already responded to Twilio
      logger.error('Failed to enqueue SMS webhook', {
        messageSid: MessageSid,
        error: error.message,
      });
      captureException(error, { route: 'sms/incoming', messageSid: MessageSid, context: 'enqueue_failed' });
    });
  } catch (error) {
    logger.error('Error handling inbound SMS', error);
    captureException(error, { route: 'sms/incoming' });

    // Return empty response on error
    const response = new twilio.twiml.MessagingResponse();
    res.type('text/xml').send(response.toString());
  }
});

export default router;
