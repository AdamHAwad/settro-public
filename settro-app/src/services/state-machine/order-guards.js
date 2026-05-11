import { query } from '../../db/pool.js';

export const ORDER_RELATED_STATES = [
  'WAITING_CART_CONFIRM',
  'WAITING_MODIFICATION',
  'WAITING_PAYMENT',
  'PROCESSING_ORDER',
  'PLACING_ORDER',
];

/**
 * Check if the active order for a conversation has failed.
 * This guards against race conditions where the error callback has updated
 * the order status but the conversation state transition hasn't completed yet.
 */
export async function hasActiveOrderFailed(conversationId) {
  const result = await query(
    `
    SELECT id, status FROM orders
    WHERE conversation_id = $1
    ORDER BY created_at DESC
    LIMIT 1
  `,
    [conversationId]
  );

  if (result.rows.length === 0) {
    return false;
  }

  const order = result.rows[0];
  return order.status === 'failed' || order.status === 'cancelled';
}
