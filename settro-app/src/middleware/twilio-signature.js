/**
 * Twilio Signature Verification Middleware
 *
 * Verifies that incoming webhooks are authentically from Twilio.
 */

import twilio from 'twilio';
import { query } from '../db/pool.js';
import { decryptString } from '../lib/agency-crypto.js';
import logger from '../lib/logger.js';

/**
 * Helper to return empty TwiML response (prevents Twilio "application error" message)
 */
function sendEmptyTwiml(res) {
  const response = new twilio.twiml.VoiceResponse();
  return res.type('text/xml').send(response.toString());
}

async function resolveAuthTokenForRequest(req) {
  const parentAccountSid = process.env.TWILIO_ACCOUNT_SID || null;
  const parentAuthToken = process.env.TWILIO_AUTH_TOKEN || null;

  const requestAccountSid =
    req.body?.AccountSid ||
    req.query?.AccountSid ||
    null;

  if (!requestAccountSid || requestAccountSid === parentAccountSid) {
    return parentAuthToken;
  }

  try {
    const result = await query(
      `SELECT twilio_subaccount_auth_token_enc
       FROM restaurants
       WHERE twilio_subaccount_sid = $1
         AND twilio_subaccount_auth_token_enc IS NOT NULL
       LIMIT 1`,
      [requestAccountSid],
    );

    const encrypted = result.rows?.[0]?.twilio_subaccount_auth_token_enc;
    if (!encrypted) return parentAuthToken;

    return decryptString(encrypted);
  } catch (error) {
    logger.warn('Failed to resolve subaccount auth token for signature verification', {
      accountSid: requestAccountSid,
      route: req?.route?.path || req?.path || 'unknown',
      error: error?.message,
    });
    return parentAuthToken;
  }
}

function logSignatureEvent(level, req, message, meta = {}) {
  const reqAccount = req.body?.AccountSid || req.query?.AccountSid || null;
  const payloadKeys = req.body && typeof req.body === 'object' ? Object.keys(req.body).slice(0, 20) : [];
  const logMeta = {
    route: req?.route?.path || req?.path || 'unknown',
    method: req.method,
    accountSid: reqAccount,
    signaturePresent: Boolean(req.headers['x-twilio-signature']),
    signatureHeader: req.headers['x-twilio-signature'] ? '[REDACTED]' : null,
    bodyKeyCount: payloadKeys.length,
    bodyKeys: payloadKeys,
    ...meta,
  };

  if (level === 'warn') {
    logger.warn(`twilio_signature_${message}`, logMeta);
    return;
  }
  if (level === 'error') {
    logger.error(`twilio_signature_${message}`, logMeta);
    return;
  }
  logger.info(`twilio_signature_${message}`, logMeta);
}

export async function verifyTwilioSignature(req, res, next) {
  // Skip in development/test mode if configured
  if (process.env.SKIP_TWILIO_VERIFICATION === 'true') {
    logSignatureEvent('info', req, 'verification_skipped', {
      reason: 'SKIP_TWILIO_VERIFICATION=true',
    });
    return next();
  }

  const authToken = await resolveAuthTokenForRequest(req);

  if (!authToken) {
    logSignatureEvent('error', req, 'auth_token_missing', {
      reason: 'TWILIO_AUTH_TOKEN missing',
    });
    return sendEmptyTwiml(res);
  }

  const signature = req.headers['x-twilio-signature'];

  if (!signature) {
    logSignatureEvent('warn', req, 'signature_missing');
    return sendEmptyTwiml(res);
  }

  // Build the full URL - use BASE_URL if set for consistent webhook validation
  const baseUrl = process.env.BASE_URL;
  let url;

  if (baseUrl) {
    // Use BASE_URL + path for consistent validation
    url = `${baseUrl}${req.originalUrl}`;
  } else {
    // Fall back to reconstructing from headers
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.headers['x-forwarded-host'] || req.get('host');
    url = `${protocol}://${host}${req.originalUrl}`;
  }

  const valid = twilio.validateRequest(authToken, signature, url, req.body);

  if (!valid) {
    logSignatureEvent('warn', req, 'validation_failed', {
      url,
      // eslint-disable-next-line @typescript-eslint/no-base-to-string
      requestBodyKeys: String(Object.keys(req.body || {}).join(', ')),
    });
    return sendEmptyTwiml(res);
  }
  logSignatureEvent('info', req, 'validation_passed', {
    url,
  });

  next();
}

export default verifyTwilioSignature;
