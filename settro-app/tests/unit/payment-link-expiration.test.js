import { describe, it } from 'node:test';
import assert from 'node:assert';

import {
  PAYMENT_LINK_EXPIRATION_JOB_TYPE,
  buildPaymentLinkExpirationJobId,
  classifyExpiredPaymentContinuation,
  expirePaymentLinkOrder,
  schedulePaymentLinkExpiration,
} from '../../src/services/payment-link-expiration.js';

describe('Payment link expiration', () => {
  it('builds deterministic BullMQ job ids from order id and payment token', () => {
    const jobId = buildPaymentLinkExpirationJobId('order-123', 'token-abc');

    assert.strictEqual(jobId, 'payment_link_expiration:order-123:token-abc');
  });

  it('schedules delayed queue jobs with a stable job id and idempotency key', async () => {
    const jobs = [];
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await schedulePaymentLinkExpiration(
      {
        orderId: 'order-123',
        conversationId: 'conversation-123',
        restaurantId: 'restaurant-123',
        contactId: 'contact-123',
        paymentToken: 'token-abc',
        expiresAt,
      },
      async (jobData, options) => {
        jobs.push({ jobData, options });
        return { id: options.jobId };
      },
    );

    assert.strictEqual(jobs.length, 1);
    assert.strictEqual(jobs[0].jobData.type, PAYMENT_LINK_EXPIRATION_JOB_TYPE);
    assert.strictEqual(jobs[0].jobData.metadata.idempotencyKey, 'payment_link_expiration:order-123:token-abc');
    assert.strictEqual(jobs[0].options.jobId, 'payment_link_expiration:order-123:token-abc');
    assert.ok(jobs[0].options.delay > 14 * 60 * 1000);
  });

  it('classifies post-expiry rebuild vs start-fresh follow-ups deterministically', () => {
    assert.strictEqual(classifyExpiredPaymentContinuation('please rebuild that order'), 'rebuild');
    assert.strictEqual(classifyExpiredPaymentContinuation('same order please'), 'rebuild');
    assert.strictEqual(classifyExpiredPaymentContinuation('start fresh'), 'new_order');
    assert.strictEqual(classifyExpiredPaymentContinuation('new order'), 'new_order');
    assert.strictEqual(classifyExpiredPaymentContinuation('hello'), 'ambiguous');
  });

  it('cancels still-active expired payment orders, marks the contact, and sends the closure message', async () => {
    const statements = [];
    const sentMessages = [];
    const transitioned = [];

    const result = await expirePaymentLinkOrder(
      {
        orderId: 'order-123',
        paymentToken: 'token-abc',
      },
      {
        queryImpl: async (text, params) => {
          statements.push({ text, params });

          if (text.includes('FROM orders') && text.includes('LIMIT 1')) {
            return {
              rows: [{
                id: 'order-123',
                status: 'payment_pending',
                payment_token: 'token-abc',
                payment_token_expires_at: new Date(Date.now() - 1000).toISOString(),
                conversation_id: 'conversation-123',
                restaurant_id: 'restaurant-123',
                contact_id: 'contact-123',
              }],
            };
          }

          if (text.includes("SET status = 'cancelled'")) {
            return {
              rows: [{
                id: 'order-123',
                conversation_id: 'conversation-123',
                restaurant_id: 'restaurant-123',
                contact_id: 'contact-123',
              }],
            };
          }

          return { rows: [] };
        },
        getOrderWithContextFn: async () => ({
          id: 'order-123',
          conversation_id: 'conversation-123',
          restaurant_id: 'restaurant-123',
          contact_id: 'contact-123',
          restaurant_name: 'Test Restaurant',
          restaurant_twilio_number: '+15550000000',
          contact_phone: '+15550000001',
          conversation_channel: 'sms',
        }),
        sendToCustomerFn: async (order, messageBody) => {
          sentMessages.push({ order, messageBody });
          return { success: true };
        },
        transitionStateFn: async (conversationId, state) => {
          transitioned.push({ conversationId, state });
          return { conversationId, state };
        },
      },
    );

    assert.strictEqual(result.action, 'payment_link_expired');
    assert.strictEqual(sentMessages.length, 1);
    assert.ok(sentMessages[0].messageBody.includes('payment link expired'));
    assert.ok(transitioned.some((entry) => entry.state === 'IDLE'));
    assert.ok(statements.some((entry) => entry.text.includes('last_expired_payment_order_id')));
  });

  it('no-ops when the payment token is no longer active', async () => {
    const result = await expirePaymentLinkOrder(
      {
        orderId: 'order-123',
        paymentToken: 'token-abc',
      },
      {
        queryImpl: async () => ({ rows: [] }),
        getOrderWithContextFn: async () => {
          throw new Error('should not load order context for a no-op');
        },
        sendToCustomerFn: async () => {
          throw new Error('should not send when nothing expired');
        },
      },
    );

    assert.strictEqual(result.action, 'no_action');
    assert.strictEqual(result.reason, 'payment_not_expired_or_replaced');
  });
});
