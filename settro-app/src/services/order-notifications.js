import { query } from '../db/pool.js';
import stateMachine from './state-machine.js';
import logger from '../lib/logger.js';
import { enqueueWebhook } from '../lib/webhook-queue.js';
import { sendToCustomer } from './customer-messaging.js';

/**
 * Send a post-order completion message and schedule (optional) feedback request.
 *
 * This is used by API POS providers (Square/Clover) once the order is paid + confirmed.
 */
export async function handleOrderCompleteCallback(order, completionData) {
  const eta = completionData?.estimated_pickup || '20 minutes';
  const messageBody = `Order confirmed!\nPickup in about ${eta}.\n\nThanks for ordering with Settro AI!`;

  try {
    await sendToCustomer(order, messageBody);
  } catch (msgError) {
    logger.error('Error sending completion message', { orderId: order?.id, error: msgError?.message || String(msgError) });
  }

  try {
    await stateMachine.transitionState(order.conversation_id, 'IDLE');
  } catch (stateError) {
    logger.error('Error transitioning state', { conversationId: order?.conversation_id, error: stateError?.message || String(stateError) });
  }

  try {
    await query(
      `
        UPDATE conversations
        SET last_order_status = 'done',
            last_completed_order_id = $1,
            updated_at = NOW()
        WHERE id = $2
      `,
      [order.id, order.conversation_id],
    );
  } catch (dbError) {
    logger.error('Error updating conversation completion status', { conversationId: order?.conversation_id, error: dbError?.message || String(dbError) });
  }

  try {
    if (!order.google_review_url) return;

    const feedbackDelayMinutes = parseInt(process.env.FEEDBACK_DELAY_MINUTES || '180', 10);
    const feedbackDelayMs = feedbackDelayMinutes * 60 * 1000;

    const feedbackResult = await query(
      `
        INSERT INTO feedback_requests (id, order_id, restaurant_id, contact_id, scheduled_for, created_at)
        VALUES (gen_random_uuid(), $1, $2, $3, NOW() + INTERVAL '1 minute' * $4, NOW())
        RETURNING id
      `,
      [order.id, order.restaurant_id, order.contact_id, feedbackDelayMinutes],
    );

    const feedbackRequestId = feedbackResult.rows[0].id;

    await enqueueWebhook(
      {
        type: 'feedback_request',
        payload: { orderId: order.id, feedbackRequestId },
        metadata: { idempotencyKey: `feedback_${order.id}` },
      },
      { delay: feedbackDelayMs },
    );

    logger.info('Feedback request scheduled', { orderId: order.id, feedbackRequestId });
  } catch (feedbackError) {
    logger.error('Error scheduling feedback request', { orderId: order?.id, error: feedbackError?.message || String(feedbackError) });
  }
}

