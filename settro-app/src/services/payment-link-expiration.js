import logger from '../lib/logger.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';
import { query } from '../db/pool.js';
import { getOrderWithContext } from './order-orchestrator/repository.js';
import { sendToCustomer } from './customer-messaging.js';

export const PAYMENT_LINK_EXPIRATION_JOB_TYPE = 'payment_link_expiration';

export function buildPaymentLinkExpirationJobId(orderId, paymentToken) {
  return `${PAYMENT_LINK_EXPIRATION_JOB_TYPE}:${orderId}:${paymentToken}`;
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeMessage(message) {
  return String(message || '').toLowerCase().trim();
}

export function classifyExpiredPaymentContinuation(message) {
  const normalized = normalizeMessage(message);

  if (
    normalized.includes('rebuild') ||
    normalized.includes('same order') ||
    normalized.includes('same one') ||
    normalized.includes('previous order') ||
    normalized.includes('recreate')
  ) {
    return 'rebuild';
  }

  if (
    normalized.includes('start fresh') ||
    normalized.includes('start over') ||
    normalized.includes('new order') ||
    normalized.includes('something else') ||
    normalized.includes('new one')
  ) {
    return 'new_order';
  }

  return 'ambiguous';
}

export async function schedulePaymentLinkExpiration(jobContext, enqueueWebhookFn = enqueueWebhook) {
  const {
    orderId,
    conversationId,
    restaurantId,
    contactId,
    paymentToken,
    expiresAt,
  } = jobContext || {};

  if (!orderId || !paymentToken) {
    throw new Error('orderId and paymentToken are required to schedule payment link expiration');
  }

  const expiresAtDate = toDate(expiresAt);
  if (!expiresAtDate) {
    throw new Error('A valid expiresAt timestamp is required to schedule payment link expiration');
  }

  const jobId = buildPaymentLinkExpirationJobId(orderId, paymentToken);
  const delay = Math.max(0, expiresAtDate.getTime() - Date.now());

  return enqueueWebhookFn(
    {
      type: PAYMENT_LINK_EXPIRATION_JOB_TYPE,
      source: `order:${orderId}`,
      payload: {
        orderId,
        conversationId: conversationId || null,
        restaurantId: restaurantId || null,
        contactId: contactId || null,
        paymentToken,
        expiresAt: expiresAtDate.toISOString(),
      },
      metadata: {
        idempotencyKey: jobId,
        orderId,
        conversationId: conversationId || null,
        restaurantId: restaurantId || null,
        contactId: contactId || null,
      },
    },
    {
      delay,
      jobId,
    },
  );
}

export async function expirePaymentLinkOrder(jobContext, deps = {}) {
  const { orderId, paymentToken } = jobContext || {};

  if (!orderId || !paymentToken) {
    return { action: 'no_action', reason: 'missing_payment_link_context' };
  }

  const queryImpl = deps.queryImpl || query;
  const getOrderWithContextFn = deps.getOrderWithContextFn || getOrderWithContext;
  const sendToCustomerFn = deps.sendToCustomerFn || sendToCustomer;
  const transitionStateFn = deps.transitionStateFn || (async (...args) => {
    const stateMachineModule = await import('./state-machine.js');
    return stateMachineModule.transitionState(...args);
  });
  const nowFn = deps.nowFn || (() => new Date());

  const rowResult = await queryImpl(
    `
      SELECT
        id,
        status,
        payment_token,
        payment_token_expires_at,
        conversation_id,
        restaurant_id,
        contact_id
      FROM orders
      WHERE id = $1
      LIMIT 1
    `,
    [orderId],
  );

  const orderRow = rowResult.rows[0];
  if (
    !orderRow ||
    orderRow.status !== 'payment_pending' ||
    orderRow.payment_token !== paymentToken
  ) {
    return { action: 'no_action', reason: 'payment_not_expired_or_replaced' };
  }

  const expiresAt = toDate(orderRow.payment_token_expires_at);
  if (expiresAt && expiresAt.getTime() > nowFn().getTime()) {
    return { action: 'no_action', reason: 'payment_not_expired_or_replaced' };
  }

  const closureMessage = "It looks like that payment link expired, so I've closed this order out. Message me again if you'd like me to rebuild it or start a new order.";

  const updateResult = await queryImpl(
    `
      UPDATE orders
      SET status = 'cancelled',
          error_code = 'payment_link_expired',
          error_message = $2,
          payment_token = NULL,
          payment_token_expires_at = NULL,
          updated_at = NOW()
      WHERE id = $1
        AND payment_token = $3
        AND status = 'payment_pending'
      RETURNING id, conversation_id, restaurant_id, contact_id
    `,
    [orderId, closureMessage, paymentToken],
  );

  const updatedOrder = updateResult.rows[0];
  if (!updatedOrder) {
    return { action: 'no_action', reason: 'payment_not_expired_or_replaced' };
  }

  if (updatedOrder.contact_id) {
    await queryImpl(
      `
        UPDATE contacts
        SET last_expired_payment_order_id = $1,
            updated_at = NOW()
        WHERE id = $2
      `,
      [orderId, updatedOrder.contact_id],
    );
  }

  let orderContext = await getOrderWithContextFn(orderId);
  if (!orderContext) {
    orderContext = {
      id: orderId,
      conversation_id: updatedOrder.conversation_id,
      restaurant_id: updatedOrder.restaurant_id,
      contact_id: updatedOrder.contact_id,
    };
  }

  try {
    await sendToCustomerFn(orderContext, closureMessage);
  } catch (error) {
    logger.error('Failed to send payment expiration notice', {
      orderId,
      error: error?.message || String(error),
    });
  }

  if (updatedOrder.conversation_id) {
    try {
      await transitionStateFn(updatedOrder.conversation_id, 'IDLE');
    } catch (error) {
      logger.error('Failed to transition conversation to IDLE after payment expiration', {
        orderId,
        conversationId: updatedOrder.conversation_id,
        error: error?.message || String(error),
      });
    }
  }

  return {
    action: 'payment_link_expired',
    orderId,
    conversationId: updatedOrder.conversation_id || null,
    contactId: updatedOrder.contact_id || null,
    restaurantId: updatedOrder.restaurant_id || null,
  };
}

export async function handlePaymentLinkExpirationWebhook(payload, metadata = {}) {
  void metadata;
  return expirePaymentLinkOrder(payload);
}
