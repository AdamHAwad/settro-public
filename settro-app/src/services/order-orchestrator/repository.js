import { query, withTransaction } from '../../db/pool.js';
import { v4 as uuidv4 } from 'uuid';

export async function createProcessingOrder({
  orderId,
  restaurantId,
  contactId,
  conversationId,
  orderText,
  normalizedItems,
  fulfillmentType,
  deliveryAddress,
}) {
  await query(`
      INSERT INTO orders (id, restaurant_id, contact_id, conversation_id, order_text, normalized_items, fulfillment_type, delivery_address, status, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'processing', NOW(), NOW())
    `, [
    orderId,
    restaurantId,
    contactId,
    conversationId,
    orderText,
    normalizedItems ? JSON.stringify(normalizedItems) : null,
    fulfillmentType,
    deliveryAddress,
  ]);
}

export async function createReorder({
  orderId,
  restaurantId,
  contactId,
  conversationId,
  orderText,
  previousOrderId,
  fulfillmentType,
  deliveryAddress,
}) {
  await query(`
      INSERT INTO orders (id, restaurant_id, contact_id, conversation_id, order_text, status, reorder_of_id, fulfillment_type, delivery_address, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, 'processing', $6, $7, $8, NOW(), NOW())
    `, [
    orderId,
    restaurantId,
    contactId,
    conversationId,
    orderText,
    previousOrderId,
    fulfillmentType,
    deliveryAddress,
  ]);
}

export async function getOrderLaunchData(orderId) {
  const result = await query(`
      SELECT
             o.id,
             o.restaurant_id,
             o.contact_id,
             o.conversation_id,
             o.status,
             o.order_text,
             o.normalized_items,
             o.campaign_offer_id,
             o.fulfillment_type,
             o.delivery_address,
             r.ordering_url,
             r.name AS restaurant_name,
             r.ordering_site_type,
             r.ordering_site_config,
             c.phone_e164, c.name AS contact_name
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      JOIN contacts c ON c.id = o.contact_id
      WHERE o.id = $1
    `, [orderId]);

  return result.rows[0] || null;
}

export async function getOrderModificationData(orderId) {
  const result = await query(`
      SELECT
             o.id,
             o.status,
             o.fulfillment_type,
             o.delivery_address,
             r.ordering_url,
             r.name AS restaurant_name,
             r.ordering_site_type,
             r.ordering_site_config,
             c.phone_e164, c.name AS contact_name
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      JOIN contacts c ON c.id = o.contact_id
      WHERE o.id = $1
    `, [orderId]);

  return result.rows[0] || null;
}

export async function getPreviousOrderItems(previousOrderId) {
  const result = await query(`
      SELECT item_name, item_description, quantity, modifiers, search_term
      FROM order_items WHERE order_id = $1
    `, [previousOrderId]);

  return result.rows;
}

export async function setOrderCartReady(orderId, cartData) {
  await query(`
      UPDATE orders
      SET status = 'cart_ready',
          cart_summary = $1,
          total_cents = $2,
          updated_at = NOW()
      WHERE id = $3
    `, [JSON.stringify(cartData), cartData.total_cents, orderId]);
}

export async function setOrderClarificationNeeded(orderId, question) {
  await query(`
      UPDATE orders
      SET error_message = $1,
          updated_at = NOW()
      WHERE id = $2
    `, [`Clarification needed: ${question}`, orderId]);
}

export async function setOrderCompleted(orderId, completionData) {
  await withTransaction(async (client) => {
    await client.query(`
        UPDATE orders
        SET status = 'completed',
            pos_confirmation = $1,
            estimated_pickup_time = $2,
            confirmation_screenshot_url = $3,
            completed_at = NOW(),
            updated_at = NOW()
        WHERE id = $4
      `, [
      completionData.confirmation_number,
      completionData.estimated_pickup,
      completionData.screenshot_url,
      orderId,
    ]);

    if (completionData.items && completionData.items.length > 0) {
      for (const item of completionData.items) {
        await client.query(`
            INSERT INTO order_items (id, order_id, item_name, item_description, quantity, unit_price_cents, modifiers, total_price_cents, search_term)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          `, [
          uuidv4(),
          orderId,
          item.name,
          item.description || null,
          item.quantity || 1,
          item.unit_price_cents || null,
          JSON.stringify(item.modifiers || []),
          item.total_price_cents || null,
          item.search_term || null,
        ]);
      }
    }

    const orderResult = await client.query(`SELECT contact_id FROM orders WHERE id = $1`, [orderId]);
    if (orderResult.rows.length > 0) {
      await client.query(`
          UPDATE contacts SET last_order_id = $1, updated_at = NOW() WHERE id = $2
        `, [orderId, orderResult.rows[0].contact_id]);
    }
  });
}

export async function setOrderAgentError(orderId, errorData) {
  await query(`
      UPDATE orders
      SET status = 'failed',
          error_message = $1,
          error_code = $2,
          updated_at = NOW()
      WHERE id = $3
    `, [errorData.message, errorData.code, orderId]);
}

export async function setOrderCancelled(orderId, reason) {
  await query(`
      UPDATE orders
      SET status = 'cancelled',
          error_message = $1,
          updated_at = NOW()
      WHERE id = $2
    `, [reason, orderId]);
}

export async function getOrderWithContext(orderId) {
  const result = await query(`
      SELECT
        o.*,
        r.name as restaurant_name,
        r.twilio_number as restaurant_twilio_number,
        r.facebook_page_access_token as restaurant_facebook_page_access_token,
        r.instagram_access_token as restaurant_instagram_access_token,
        r.google_review_url,
        c.phone_e164 as contact_phone,
        c.name as contact_name,
        c.facebook_user_id as contact_facebook_psid,
        c.instagram_user_id as contact_instagram_psid,
        conv.channel as conversation_channel,
        conv.is_demo as conversation_is_demo
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      JOIN contacts c ON c.id = o.contact_id
      JOIN conversations conv ON conv.id = o.conversation_id
      WHERE o.id = $1
    `, [orderId]);

  return result.rows[0] || null;
}

export async function getOrderByPaymentToken(token) {
  const result = await query(`
      SELECT
        o.*,
        r.name as restaurant_name
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      WHERE o.payment_token = $1
        AND o.payment_token_expires_at > NOW()
        AND o.status = 'payment_pending'
    `, [token]);

  return result.rows[0] || null;
}

export async function getPayableOrder(paymentToken) {
  const result = await query(`
      SELECT
        o.id,
        o.restaurant_id,
        o.payment_processed,
        o.total_cents,
        o.pos_confirmation,
        o.normalized_items,
        o.fulfillment_type,
        r.name as restaurant_name,
        r.ordering_site_type,
        r.ordering_site_config,
        c.name as contact_name,
        c.phone_e164 as contact_phone
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      JOIN contacts c ON c.id = o.contact_id
      WHERE o.payment_token = $1
        AND o.payment_token_expires_at > NOW()
        AND o.status = 'payment_pending'
    `, [paymentToken]);

  return result.rows[0] || null;
}

export async function setPaymentPending(orderId, token, expiresAt) {
  const result = await query(`
      UPDATE orders
      SET payment_token = $1,
          payment_token_expires_at = $2,
          payment_processed = FALSE,
          payment_processed_at = NULL,
          status = 'payment_pending',
          updated_at = NOW()
      WHERE id = $3
      RETURNING id, conversation_id, restaurant_id, contact_id, payment_token_expires_at
    `, [token, expiresAt, orderId]);

  return result.rows[0] || null;
}

export async function consumePaymentToken(orderId) {
  await query(`
      UPDATE orders
      SET payment_token = NULL,
          payment_token_expires_at = NULL,
          payment_submitted_at = NOW(),
          payment_processed = TRUE,
          payment_processed_at = NOW(),
          status = 'placing',
          updated_at = NOW()
      WHERE id = $1
    `, [orderId]);
}
