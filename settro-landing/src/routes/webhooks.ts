import express, { Request, Response } from 'express';
import { config } from '../config';
import { logger } from '../lib/logger';
import { db } from '../lib/db';
import { instagramService } from '../services/instagram';
import { stateMachine } from '../services/state-machine';
import * as subscriptionService from '../services/subscription';
import type { Client, Contact, CalendlyWebhookPayload } from '../types';

const router = express.Router();

/**
 * Instagram Webhook Verification (GET)
 */
router.get('/instagram', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  logger.info({ mode, token }, 'Instagram webhook verification request');

  if (mode === 'subscribe' && token === config.instagram.webhookVerifyToken) {
    logger.info('Instagram webhook verified successfully');
    res.status(200).send(challenge);
  } else {
    logger.warn('Instagram webhook verification failed');
    res.status(403).send('Forbidden');
  }
});

/**
 * Instagram Webhook Handler (POST)
 */
router.post('/instagram', async (req: Request, res: Response) => {
  // Immediately respond 200 to Instagram to prevent retries
  res.status(200).send('EVENT_RECEIVED');

  try {
    // Verify signature
    const signature = req.headers['x-hub-signature-256'] as string;
    if (!signature) {
      logger.warn('Missing webhook signature');
      return;
    }

    const isValid = instagramService.verifyWebhookSignature(
      JSON.stringify(req.body),
      signature
    );

    if (!isValid) {
      logger.warn('Invalid webhook signature');
      return;
    }

    // Parse payload
    const payload = instagramService.parseWebhookPayload(req.body);
    if (!payload) {
      logger.warn('Invalid webhook payload');
      return;
    }

    // Extract messages
    const messages = instagramService.extractMessages(payload);

    logger.info({
      messageCount: messages.length,
    }, 'Processing Instagram webhook messages');

    // Process each message
    for (const message of messages) {
      await processIncomingMessage(message);
    }
  } catch (error) {
    logger.error({ error }, 'Error processing Instagram webhook');
  }
});

/**
 * Calendly Webhook Handler (POST)
 */
router.post('/calendly', async (req: Request, res: Response) => {
  res.status(200).send('OK');

  try {
    const payload: CalendlyWebhookPayload = req.body;

    logger.info({
      event: payload.event,
      eventUuid: payload.payload?.event?.uuid,
    }, 'Processing Calendly webhook');

    // Handle event.created (booking created)
    if (payload.event === 'invitee.created') {
      await processCalendlyBooking(payload);
    }

    // Handle event.canceled (booking canceled)
    if (payload.event === 'invitee.canceled') {
      await processCalendlyCancellation(payload);
    }
  } catch (error) {
    logger.error({ error }, 'Error processing Calendly webhook');
  }
});

async function attemptSelfHeal(recipientId: string): Promise<Client | null> {
  try {
    const candidates = await db.query<Client>(
      `SELECT * FROM clients
       WHERE is_active = true
         AND (instagram_account_id IS NULL OR instagram_account_id != $1)
         AND long_lived_token IS NOT NULL
       ORDER BY updated_at DESC
       LIMIT 5`,
      [recipientId]
    );

    for (const candidate of candidates) {
      if (!candidate.long_lived_token) continue;

      const details = await instagramService.getAccountDetails(candidate.long_lived_token);
      if (!details) continue;

      if (details.instagramAccountId !== recipientId) {
        logger.debug({
          candidateId: candidate.id,
          resolvedAccountId: details.instagramAccountId,
          recipientId,
        }, 'Self-heal candidate did not match webhook recipient');
        continue;
      }

      await db.query(
        `UPDATE clients SET
          instagram_account_id = $1,
          instagram_id = $1,
          instagram_scoped_user_id = $2,
          instagram_username = COALESCE($3, instagram_username),
          updated_at = NOW(),
          is_active = true
         WHERE id = $4`,
        [
          recipientId,
          details.appScopedId,
          details.username,
          candidate.id,
        ]
      );

      const refreshed = await db.queryOne<Client>(
        `SELECT * FROM clients WHERE id = $1`,
        [candidate.id]
      );

      if (refreshed) {
        logger.info({
          clientId: candidate.id,
          newAccountId: recipientId,
          previousAccountId: candidate.instagram_account_id,
        }, 'Auto-fixed Instagram account ID from webhook');

        await db.query(
          `UPDATE clients
             SET is_active = false,
                 updated_at = NOW()
           WHERE id <> $1
             AND (
               instagram_account_id = $2
               OR instagram_id = $2
               OR instagram_scoped_user_id = $3
               OR (user_id = $4 AND $4 IS NOT NULL)
             )`,
          [
            candidate.id,
            recipientId,
            details.appScopedId,
            refreshed.user_id ?? null,
          ]
        );
      }

      return refreshed;
    }
  } catch (error) {
    logger.error({ error, recipientId }, 'Instagram webhook self-healing failed');
  }

  return null;
}

/**
 * Process incoming Instagram message
 */
async function processIncomingMessage(message: {
  senderId: string;
  recipientId: string;
  messageId: string;
  text: string;
  timestamp: Date;
}) {
  try {
    // Find client by Instagram Page/Account ID or Instagram User ID
    // The recipientId in webhook is the Instagram Page/Account ID
    // which might be stored in either page_id or instagram_account_id field
    let client = await db.queryOne<Client>(
      `SELECT * FROM clients
       WHERE is_active = true
         AND (instagram_account_id = $1
              OR instagram_id = $1
              OR instagram_scoped_user_id = $1
              OR page_id = $1)
       ORDER BY updated_at DESC
       LIMIT 1`,
      [message.recipientId]
    );

    if (!client) {
      client = await attemptSelfHeal(message.recipientId);

      if (!client) {
        logger.warn({
          recipientId: message.recipientId,
          senderId: message.senderId,
          messageId: message.messageId,
        }, 'No active client found for Instagram Page/Account ID - unable to self-heal');
        return;
      }
    }

    // Find or create contact
    let contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE client_id = $1 AND instagram_user_id = $2`,
      [client.id, message.senderId]
    );

    if (!contact) {
      // Fetch profile info from Instagram
      const profileInfo = await instagramService.getUserProfile(
        message.senderId,
        client.access_token
      );

      // Create new contact with profile info
      // Note: Instagram API doesn't provide profile pictures for DM users
      const result = await db.query<Contact>(
        `INSERT INTO contacts (client_id, instagram_user_id, username, full_name, state, language)
         VALUES ($1, $2, $3, $4, 'prospect', 'en')
         RETURNING *`,
        [
          client.id,
          message.senderId,
          profileInfo?.username || null,
          profileInfo?.name || null,
        ]
      );
      contact = result[0];

      logger.info({
        contactId: contact.id,
        senderId: message.senderId,
        username: profileInfo?.username,
        fullName: profileInfo?.name,
      }, 'New contact created with profile info');

      // Track conversation started
      await db.query(
        `INSERT INTO analytics_events (client_id, contact_id, event_type)
         VALUES ($1, $2, 'conversation_started')`,
        [client.id, contact.id]
      );
    }

    // Save incoming message
    await stateMachine.saveMessage(
      contact.id,
      'user',
      message.text,
      message.messageId
    );

    // Check rate limits
    const canSend = await checkRateLimit(client.id);
    if (!canSend) {
      logger.warn({
        clientId: client.id,
      }, 'Rate limit exceeded, skipping message');
      return;
    }

    // Check subscription limits
    const subscriptionCheck = await subscriptionService.canSendMessage(client.id);
    if (!subscriptionCheck.allowed) {
      logger.warn({
        clientId: client.id,
        reason: subscriptionCheck.reason,
      }, 'Subscription limit check failed, skipping message');
      return;
    }

    // Send typing indicator
    await instagramService.sendTypingIndicator(
      message.senderId,
      client.access_token
    );

    // Process through state machine
    const result = await stateMachine.processMessage(
      contact,
      client,
      message.text
    );

    // Update contact state and lead score
    if (result.new_state !== contact.state || result.lead_score_delta) {
      const newScore = contact.lead_score + (result.lead_score_delta || 0);
      await db.query(
        `UPDATE contacts
         SET state = $1, lead_score = $2, updated_at = NOW()
         WHERE id = $3`,
        [result.new_state, newScore, contact.id]
      );
    }

    // Send response if appropriate
    if (result.should_send_message && result.message) {
      // Add delay to appear more human
      await delay(config.rateLimit.igMessageDelayMs);

      const sendResponse = await instagramService.sendMessage({
        recipientId: message.senderId,
        text: result.message,
        accessToken: client.access_token,
      });

      // Save bot message with Instagram message_id
      await stateMachine.saveMessage(
        contact.id,
        'bot',
        result.message,
        sendResponse.message_id
      );

      // Increment rate limit counter
      await incrementRateLimitCounter(client.id);

      // Increment subscription message counter
      await subscriptionService.incrementMessageCount(client.id);
    }

    // Mark message as seen
    await instagramService.markAsSeen(message.senderId, client.access_token);
  } catch (error) {
    logger.error({
      error,
      messageId: message.messageId,
    }, 'Failed to process incoming message');
  }
}

/**
 * Process Calendly booking
 */
async function processCalendlyBooking(payload: CalendlyWebhookPayload) {
  try {
    const { invitee, event } = payload.payload;

    // Try to find contact by email
    let contactId: string | undefined;

    // Check custom questions for Instagram handle
    if (invitee.custom_questions_answers) {
      const igHandleQuestion = invitee.custom_questions_answers.find(
        q => q.question.toLowerCase().includes('instagram')
      );

      if (igHandleQuestion) {
        const igHandle = igHandleQuestion.answer.replace('@', '');
        const contact = await db.queryOne<Contact>(
          `SELECT id, client_id FROM contacts WHERE username = $1`,
          [igHandle]
        );

        contactId = contact?.id;
      }
    }

    if (!contactId) {
      logger.warn({
        inviteeEmail: invitee.email,
      }, 'Could not match Calendly booking to contact');
      return;
    }

    // Create booking record
    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [contactId]
    );

    if (!contact) return;

    await db.query(
      `INSERT INTO bookings (contact_id, client_id, scheduled_at, calendly_event_id)
       VALUES ($1, $2, $3, $4)`,
      [contactId, contact.client_id, event.start_time, event.uuid]
    );

    // Get client
    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [contact.client_id]
    );

    if (!client) return;

    // Handle booking confirmation
    await stateMachine.handleBookingConfirmed(contact, client);
  } catch (error) {
    logger.error({ error }, 'Failed to process Calendly booking');
  }
}

/**
 * Process Calendly cancellation
 */
async function processCalendlyCancellation(payload: CalendlyWebhookPayload) {
  try {
    const { event } = payload.payload;

    // Find and update booking
    const booking = await db.queryOne<{
      id: string;
      contact_id: string;
    }>(
      `SELECT id, contact_id FROM bookings WHERE calendly_event_id = $1`,
      [event.uuid]
    );

    if (booking) {
      // Mark as canceled (we could add a canceled column)
      await db.query(
        `DELETE FROM bookings WHERE id = $1`,
        [booking.id]
      );

      logger.info({
        bookingId: booking.id,
      }, 'Booking canceled');
    }
  } catch (error) {
    logger.error({ error }, 'Failed to process Calendly cancellation');
  }
}

/**
 * Check if client is within rate limits
 */
async function checkRateLimit(clientId: string): Promise<boolean> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - config.rateLimit.windowMs);

  const result = await db.queryOne<{ message_count: number }>(
    `SELECT message_count FROM rate_limit_tracking
     WHERE client_id = $1 AND window_start > $2
     ORDER BY window_start DESC LIMIT 1`,
    [clientId, windowStart]
  );

  if (!result) return true;

  return result.message_count < config.rateLimit.maxMessagesPerDay;
}

/**
 * Increment rate limit counter
 */
async function incrementRateLimitCounter(clientId: string): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.setHours(0, 0, 0, 0)); // Start of day

  await db.query(
    `INSERT INTO rate_limit_tracking (client_id, window_start, message_count)
     VALUES ($1, $2, 1)
     ON CONFLICT (client_id, window_start)
     DO UPDATE SET message_count = rate_limit_tracking.message_count + 1`,
    [clientId, windowStart]
  );
}

/**
 * Utility: delay function
 */
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default router;
