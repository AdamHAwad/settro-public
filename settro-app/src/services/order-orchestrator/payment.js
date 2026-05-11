import crypto from 'crypto';
import logger from '../../lib/logger.js';
import { schedulePaymentLinkExpiration } from '../payment-link-expiration.js';

export async function generatePaymentUrl(
  orderId,
  repository,
  baseUrl = process.env.WEB_BASE_URL || 'https://settro.com',
  scheduleExpiration = schedulePaymentLinkExpiration,
) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  const orderContext = await repository.setPaymentPending(orderId, token, expiresAt);

  if (typeof scheduleExpiration === 'function') {
    try {
      await scheduleExpiration({
        orderId,
        conversationId: orderContext?.conversation_id || orderContext?.conversationId || null,
        restaurantId: orderContext?.restaurant_id || orderContext?.restaurantId || null,
        contactId: orderContext?.contact_id || orderContext?.contactId || null,
        paymentToken: token,
        expiresAt: orderContext?.payment_token_expires_at || expiresAt,
      });
    } catch (error) {
      logger.warn('Failed to schedule payment link expiration job', {
        orderId,
        error: error?.message || String(error),
      });
    }
  }

  return `${baseUrl}/pay/${token}`;
}
