/**
 * Voice Webhook Routes
 *
 * Handles inbound calls and dial results from Twilio.
 */

import express from 'express';
import twilio from 'twilio';
import { query } from '../db/pool.js';
import { v4 as uuidv4 } from 'uuid';
import stateMachine from '../services/state-machine.js';
import verifyTwilioSignature from '../middleware/twilio-signature.js';
import { normalizePhoneE164 } from '../utils/phone.js';
import { isServiceActive } from '../utils/subscription.js';
import logger from '../lib/logger.js';
import { captureException } from '../lib/sentry.js';

const router = express.Router();

/**
 * POST /voice/incoming
 *
 * Handles inbound calls to the Settro number.
 * Responds with TwiML to dial the restaurant's forward number.
 */
router.post('/incoming', verifyTwilioSignature, async (req, res) => {
  try {
    const { From: rawFrom, To: rawTo, CallSid } = req.body;

    // Normalize phone numbers to E.164 format
    const From = normalizePhoneE164(rawFrom);
    const To = normalizePhoneE164(rawTo);

    logger.info('Inbound call', { from: From, to: To, callSid: CallSid });

    // Find the restaurant by Twilio number
    const restaurant = await query(`
      SELECT * FROM restaurants WHERE twilio_number = $1
    `, [To]);

    if (restaurant.rows.length === 0) {
      logger.warn('No restaurant found for Twilio number', { twilioNumber: To });
      const response = new twilio.twiml.VoiceResponse();
      response.say('Sorry, this number is not configured correctly. Please try again later.');
      return res.type('text/xml').send(response.toString());
    }

    const r = restaurant.rows[0];

    // Check if services are active (subscription + grace period check)
    if (!isServiceActive(r)) {
      logger.info('Service suspended for restaurant', { restaurantId: r.id, subscriptionStatus: r.subscription_status });
      const response = new twilio.twiml.VoiceResponse();
      response.say('We apologize, but this service is temporarily unavailable. Please try again later.');
      return res.type('text/xml').send(response.toString());
    }

    // Log the inbound call event
    await query(`
      INSERT INTO events (id, restaurant_id, type, payload, idempotency_key)
      VALUES ($1, $2, 'inbound_call', $3, $4)
    `, [
      uuidv4(),
      r.id,
      JSON.stringify({ from: From, to: To, callSid: CallSid }),
      `call_${CallSid}`,
    ]);

    // Generate TwiML to forward the call
    const response = new twilio.twiml.VoiceResponse();

    const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    const actionUrl = `${baseUrl}/voice/dial-result?restaurantId=${r.id}&callerPhone=${encodeURIComponent(From)}`;

    const dial = response.dial({
      action: actionUrl,
      timeout: 12, // Ring for 12 seconds before considering it missed
      callerId: From, // Pass through the original caller ID
    });

    dial.number(r.primary_forward_number);

    res.type('text/xml').send(response.toString());
  } catch (error) {
    logger.error('Error handling inbound call', error);
    captureException(error, { route: 'voice/incoming' });

    const response = new twilio.twiml.VoiceResponse();
    response.say('Sorry, we encountered an error. Please try again later.');
    res.type('text/xml').send(response.toString());
  }
});

/**
 * POST /voice/dial-result
 *
 * Handles the dial result callback to detect missed calls.
 */
router.post('/dial-result', verifyTwilioSignature, async (req, res) => {
  try {
    logger.debug('Dial result webhook received', {
      body: req.body,
      query: req.query,
    });

    const { DialCallStatus, DialCallDuration, CallSid } = req.body;
    const { restaurantId, callerPhone: rawCallerPhone } = req.query;

    if (!restaurantId || !rawCallerPhone) {
      logger.warn('Missing required query params', { restaurantId, rawCallerPhone });
      const response = new twilio.twiml.VoiceResponse();
      return res.type('text/xml').send(response.toString());
    }

    // Normalize phone number to E.164 format
    const callerPhone = normalizePhoneE164(rawCallerPhone);

    logger.info('Dial result', { dialCallStatus: DialCallStatus, duration: DialCallDuration, callSid: CallSid, restaurantId });

    // Log the dial result event
    const idempotencyKey = `dial_result_${CallSid}`;
    const existing = await query(`
      SELECT id FROM events WHERE idempotency_key = $1
    `, [idempotencyKey]);

    if (existing.rows.length > 0) {
      // Already processed
      const response = new twilio.twiml.VoiceResponse();
      return res.type('text/xml').send(response.toString());
    }

    // Get restaurant
    const restaurant = await query(`SELECT * FROM restaurants WHERE id = $1`, [restaurantId]);

    if (restaurant.rows.length === 0) {
      logger.warn('Restaurant not found', { restaurantId });
      const response = new twilio.twiml.VoiceResponse();
      return res.type('text/xml').send(response.toString());
    }

    const r = restaurant.rows[0];

    // Log the event
    await query(`
      INSERT INTO events (id, restaurant_id, type, payload, idempotency_key)
      VALUES ($1, $2, 'dial_result', $3, $4)
    `, [
      uuidv4(),
      r.id,
      JSON.stringify({
        dialCallStatus: DialCallStatus,
        dialCallDuration: DialCallDuration,
        callSid: CallSid,
        callerPhone,
      }),
      idempotencyKey,
    ]);

    // Check if services are active before processing missed call SMS
    if (!isServiceActive(r)) {
      logger.info('Service suspended - skipping missed call SMS flow', { restaurantId: r.id });
      const response = new twilio.twiml.VoiceResponse();
      return res.type('text/xml').send(response.toString());
    }

    // Determine if call was missed
    const missedStatuses = ['busy', 'no-answer', 'failed', 'canceled'];
    const isMissed = missedStatuses.includes(DialCallStatus?.toLowerCase());

    if (isMissed) {
      logger.info('Missed call detected', { callerPhone, restaurantName: r.name, restaurantId: r.id });

      // Get or create contact
      const { contact } = await stateMachine.getOrCreateContact(r.id, callerPhone);

      if (r.twilio_number_status && r.twilio_number_status !== 'active') {
        logger.info('Missed call recovery blocked because Twilio number is not active', {
          restaurantId: r.id,
          twilioNumberStatus: r.twilio_number_status,
        });
        const response = new twilio.twiml.VoiceResponse();
        return res.type('text/xml').send(response.toString());
      }

      // Check if contact opted out
      if (contact.opted_out) {
        logger.info('Contact opted out - skipping missed call flow', { callerPhone });
      } else {
        // Return empty TwiML immediately to avoid Twilio's 15-second timeout
        // We process the missed call asynchronously (after responding to Twilio)
        const response = new twilio.twiml.VoiceResponse();
        res.type('text/xml').send(response.toString());

        // Trigger missed call flow asynchronously
        stateMachine.handleMissedCall(r, contact, callerPhone)
          .then(() => {
            logger.info('Missed call flow completed', { callerPhone });
          })
          .catch(error => {
            logger.error('Error processing missed call', { callerPhone, error: error.message });
            captureException(error, { route: 'voice/dial-result', callerPhone, context: 'missed_call_flow' });
          });

        return; // Exit early since we already sent response
      }
    }

    // Return empty TwiML (call ends after this)
    const response = new twilio.twiml.VoiceResponse();
    res.type('text/xml').send(response.toString());
  } catch (error) {
    logger.error('Error handling dial result', error);
    captureException(error, { route: 'voice/dial-result' });

    const response = new twilio.twiml.VoiceResponse();
    res.type('text/xml').send(response.toString());
  }
});

export default router;
