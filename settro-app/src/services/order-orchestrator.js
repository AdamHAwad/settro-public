/**
 * Order Orchestrator (API POS only)
 *
 * Legacy browser-automation ordering has been removed. This orchestrator supports:
 * - Square (direct API)
 * - Clover (direct API)
 *
 * Responsibilities:
 * - Create order records
 * - Build cart totals via provider APIs (calculate) and message the customer
 * - Generate hosted payment URLs
 */

import { v4 as uuidv4 } from 'uuid';
import * as repository from './order-orchestrator/repository.js';
import { query } from '../db/pool.js';
import stateMachine from './state-machine.js';
import { sendToCustomer } from './customer-messaging.js';
import squareOrderClient from './square-order-client.js';
import cloverOrderClient from './clover-order-client.js';
import { generatePaymentUrl as buildPaymentUrl } from './order-orchestrator/payment.js';
import { applyRedemptionToOrderContext } from './campaign-redemption-service.js';
import logger from '../lib/logger.js';

function bigIntAmountToCents(value) {
  if (value == null) return 0;
  if (typeof value === 'bigint') return Number(value);
  return Number(value) || 0;
}

function formatCartReadyMessage(cartData) {
  const itemLines = (cartData.items || [])
    .map((item) => {
      const qty = item.quantity || 1;
      const name = item.name;
      const modifiers = item.modifiers && item.modifiers.length > 0
        ? ` (${item.modifiers.join(', ')})`
        : '';
      const price = ((item.price_cents || 0) / 100).toFixed(2);
      return `  - ${qty}x ${name}${modifiers} - $${price}`;
    })
    .join('\n');

  const subtotal = ((cartData.subtotal_cents || 0) / 100).toFixed(2);
  const tax = ((cartData.tax_cents || 0) / 100).toFixed(2);

  const deliveryFee = cartData.delivery_fee_cents
    ? ((cartData.delivery_fee_cents || 0) / 100).toFixed(2)
    : null;

  const total = ((cartData.total_cents || 0) / 100).toFixed(2);

  let feeLines = `Subtotal: $${subtotal}\nTax: $${tax}`;
  if (deliveryFee) {
    feeLines += `\nDelivery: $${deliveryFee}`;
  }
  feeLines += `\nTotal: $${total}`;

  return `Here's your order:\n${itemLines}\n\n${feeLines}\n\nReply OK to continue or CHANGE to modify.`;
}

function buildCartDataFromSquareOrder(squareOrder, fallbackNormalizedItems = []) {
  const lineItems = Array.isArray(squareOrder?.lineItems) ? squareOrder.lineItems : [];

  const items = lineItems.map((li, idx) => {
    const qty = parseInt(li.quantity || '1', 10) || 1;
    const name = li.name || fallbackNormalizedItems?.[idx]?.name || 'Item';
    const total = bigIntAmountToCents(li.totalMoney?.amount);
    const modifiersFromSquare = Array.isArray(li.modifiers)
      ? li.modifiers.map((m) => m?.name).filter(Boolean)
      : [];
    const modifiersFromNormalized = Array.isArray(fallbackNormalizedItems?.[idx]?.modifiers)
      ? fallbackNormalizedItems[idx].modifiers
      : [];
    const modifiers = modifiersFromSquare.length > 0 ? modifiersFromSquare : modifiersFromNormalized;
    return {
      name,
      quantity: qty,
      price_cents: total,
      ...(modifiers.length > 0 ? { modifiers } : {}),
    };
  });

  const total = bigIntAmountToCents(squareOrder?.totalMoney?.amount);
  const tax = bigIntAmountToCents(squareOrder?.totalTaxMoney?.amount);
  const serviceCharges = bigIntAmountToCents(squareOrder?.totalServiceChargeMoney?.amount);
  const tip = bigIntAmountToCents(squareOrder?.totalTipMoney?.amount);

  const subtotalFromApi = bigIntAmountToCents(squareOrder?.subtotalMoney?.amount);
  let subtotal = subtotalFromApi;
  if (!subtotal) {
    const derived = total - tax - serviceCharges - tip;
    subtotal = derived > 0 ? derived : total;
  }

  return {
    items,
    subtotal_cents: subtotal,
    tax_cents: tax,
    total_cents: total,
  };
}

function buildCartDataFromCloverCheckout(checkout, fallbackNormalizedItems = []) {
  return cloverOrderClient.buildCartDataFromCloverCheckout(checkout, fallbackNormalizedItems);
}

async function loadCampaignOffer(offerId) {
  if (!offerId) return null;

  const result = await query(
    `
    SELECT
      id,
      title,
      reward_type,
      reward_value,
      reward_value_cents,
      cta_keyword,
      cta_token_prefix
    FROM campaign_offers
    WHERE id = $1
    LIMIT 1
    `,
    [offerId],
  );

  return result.rows[0] || null;
}

class OrderOrchestrator {
  async startOrder(restaurant, contact, conversation, orderText, options = {}) {
    const {
      spawnAgent = true,
      normalizedItems = null,
      fulfillmentType = 'pickup',
      deliveryAddress = null,
    } = options;

    const orderId = uuidv4();
    const orderLogger = logger.child({
      component: 'order-orchestrator',
      orderId,
      restaurantId: restaurant?.id,
      contactId: contact?.id,
      conversationId: conversation?.id,
      provider: restaurant?.ordering_site_type || 'unknown',
      fulfillmentType,
      normalizedItemsCount: Array.isArray(normalizedItems) ? normalizedItems.length : 0,
    });

    orderLogger.info('Starting order orchestration');

    await repository.createProcessingOrder({
      orderId,
      restaurantId: restaurant.id,
      contactId: contact.id,
      conversationId: conversation.id,
      orderText,
      normalizedItems,
      fulfillmentType,
      deliveryAddress,
    });

    try {
      await applyRedemptionToOrderContext({
        orderId,
        restaurantId: restaurant.id,
        contactId: contact.id,
        channel: conversation?.channel || 'sms',
      });
    } catch (error) {
      console.warn('[OrderOrchestrator] Failed applying campaign redemption to order context', {
        orderId,
        error: error?.message || String(error),
      });
    }

    if (!spawnAgent) {
      return { orderId };
    }

    const siteType = restaurant.ordering_site_type;
    if (siteType === 'square') {
      this._buildSquareCartAndNotify(orderId).catch((err) => {
        orderLogger.error('Square cart build failed', {
          error: err?.message || String(err),
        });
      });
      return { orderId, provider: 'square' };
    }

    if (siteType === 'clover') {
      this._buildCloverCartAndNotify(orderId).catch((err) => {
        orderLogger.error('Clover cart build failed', {
          error: err?.message || String(err),
        });
      });
      return { orderId, provider: 'clover' };
    }

    // Safety: caller should not invoke AI ordering for unsupported providers.
    await query(
      `UPDATE orders SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2`,
      ['Unsupported POS for AI ordering', orderId],
    );

    return { orderId, skipped: true, reason: 'unsupported_pos' };
  }

  async _buildSquareCartAndNotify(orderId) {
    const orderLogger = logger.child({
      component: 'order-orchestrator',
      provider: 'square',
      orderId,
    });

    try {
      const order = await repository.getOrderLaunchData(orderId);
      if (!order) throw new Error('Order not found');

      if (order.status !== 'processing') {
        console.log(`[OrderOrchestrator] Square cart build skipped for order ${orderId} - status=${order.status}`);
        return;
      }

      let normalizedItems = order.normalized_items || [];
      if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
        const { matchOrderToMenu } = await import('./order-matcher.js');
        const matchResult = await matchOrderToMenu({
          orderingUrl: order.ordering_url,
          orderText: order.order_text,
          restaurantName: order.restaurant_name,
          restaurantId: order.restaurant_id,
        });
        normalizedItems = matchResult?.normalized_items || matchResult || [];

        await query(
          `UPDATE orders SET normalized_items = $1, updated_at = NOW() WHERE id = $2`,
          [JSON.stringify(normalizedItems), orderId],
        );
      }

      const calcResult = await squareOrderClient.calculateSquareOrder({
        restaurantId: order.restaurant_id,
        normalizedItems,
        campaignOffer: await loadCampaignOffer(order.campaign_offer_id),
      });

      const cartData = buildCartDataFromSquareOrder(calcResult.order, normalizedItems);
      await repository.setOrderCartReady(orderId, cartData);

      const orderContext = await repository.getOrderWithContext(orderId);
      orderLogger.info('Square cart ready; sending customer confirmation', {
        conversationId: orderContext?.conversation_id,
        restaurantId: orderContext?.restaurant_id,
        totalCents: cartData?.total_cents,
        itemCount: Array.isArray(cartData?.items) ? cartData.items.length : 0,
      });
      await sendToCustomer(orderContext, formatCartReadyMessage(cartData));
      await stateMachine.transitionState(orderContext.conversation_id, 'WAITING_CART_CONFIRM');
      orderLogger.info('Square cart confirmation delivered', {
        conversationId: orderContext?.conversation_id,
        stateAfter: 'WAITING_CART_CONFIRM',
      });
    } catch (err) {
      orderLogger.error('Square cart build failed during notify path', {
        error: err?.message || String(err),
      });
      try {
        const orderContext = await repository.getOrderWithContext(orderId);
        await query(
          `UPDATE orders SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2`,
          [err?.message || 'Square order failed', orderId],
        );
        await sendToCustomer(
          orderContext,
          `Sorry, something went wrong with your order. Please try again or order directly from ${orderContext.restaurant_name}.`,
        );
        await stateMachine.transitionState(orderContext.conversation_id, 'IDLE');
      } catch (inner) {
        orderLogger.error('Failed to notify Square cart build error', {
          error: inner?.message || String(inner),
        });
      }
      throw err;
    }
  }

  async _buildCloverCartAndNotify(orderId) {
    const orderLogger = logger.child({
      component: 'order-orchestrator',
      provider: 'clover',
      orderId,
    });

    try {
      const order = await repository.getOrderLaunchData(orderId);
      if (!order) throw new Error('Order not found');

      if (order.status !== 'processing') {
        console.log(`[OrderOrchestrator] Clover cart build skipped for order ${orderId} - status=${order.status}`);
        return;
      }

      let normalizedItems = order.normalized_items || [];
      if (!Array.isArray(normalizedItems) || normalizedItems.length === 0) {
        const { matchOrderToMenu } = await import('./order-matcher.js');
        const matchResult = await matchOrderToMenu({
          orderingUrl: order.ordering_url,
          orderText: order.order_text,
          restaurantName: order.restaurant_name,
          restaurantId: order.restaurant_id,
        });
        normalizedItems = matchResult?.normalized_items || matchResult || [];

        await query(
          `UPDATE orders SET normalized_items = $1, updated_at = NOW() WHERE id = $2`,
          [JSON.stringify(normalizedItems), orderId],
        );
      }

      const checkout = await cloverOrderClient.calculateCloverCheckout({
        restaurantId: order.restaurant_id,
        normalizedItems,
        fulfillmentType: order.fulfillment_type || 'pickup',
        campaignOffer: await loadCampaignOffer(order.campaign_offer_id),
      });

      const cartData = buildCartDataFromCloverCheckout(checkout, normalizedItems);
      await repository.setOrderCartReady(orderId, cartData);

      const orderContext = await repository.getOrderWithContext(orderId);
      orderLogger.info('Clover cart ready; sending customer confirmation', {
        conversationId: orderContext?.conversation_id,
        restaurantId: orderContext?.restaurant_id,
        isDemoConversation: orderContext?.conversation_is_demo === true,
        totalCents: cartData?.total_cents,
        itemCount: Array.isArray(cartData?.items) ? cartData.items.length : 0,
      });
      await sendToCustomer(orderContext, formatCartReadyMessage(cartData));
      await stateMachine.transitionState(orderContext.conversation_id, 'WAITING_CART_CONFIRM');
      orderLogger.info('Clover cart confirmation delivered', {
        conversationId: orderContext?.conversation_id,
        stateAfter: 'WAITING_CART_CONFIRM',
      });
    } catch (err) {
      orderLogger.error('Clover cart build failed during notify path', {
        error: err?.message || String(err),
      });
      try {
        const orderContext = await repository.getOrderWithContext(orderId);
        const rawMsg = String(err?.message || '');
        const isSetupError =
          rawMsg.includes('Clover order type required') ||
          rawMsg.includes('Clover order type missing') ||
          /\border[\s_-]*type\b/i.test(rawMsg);
        const isMenuMatchError =
          rawMsg.includes('Missing clover_item_id') ||
          rawMsg.includes('normalizedItems required');

        const customerMessage = isSetupError
          ? `Sorry, this restaurant's Clover setup needs attention. Please order directly from ${orderContext.restaurant_name} for now.`
          : isMenuMatchError
            ? `Sorry, I couldn't match one or more items on the menu. Please reply with the exact item name(s) you'd like to order.`
            : `Sorry, something went wrong with your order. Please try again or order directly from ${orderContext.restaurant_name}.`;

        await query(
          `UPDATE orders SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2`,
          [err?.message || 'Clover order failed', orderId],
        );
        await sendToCustomer(orderContext, customerMessage);
        await stateMachine.transitionState(
          orderContext.conversation_id,
          isMenuMatchError ? 'WAITING_ORDER_DETAILS' : 'IDLE',
        );
        orderLogger.warn('Clover cart flow transitioned after failure', {
          conversationId: orderContext?.conversation_id,
          isDemoConversation: orderContext?.conversation_is_demo === true,
          stateAfter: isMenuMatchError ? 'WAITING_ORDER_DETAILS' : 'IDLE',
          error: err?.message || String(err),
        });
      } catch (inner) {
        orderLogger.error('Failed to notify Clover cart build error', {
          error: inner?.message || String(inner),
        });
      }
      throw err;
    }
  }

  async rebuildSquareCartAndNotify(orderId, options = {}) {
    const { normalizedItemsOverride = null } = options;
    if (!orderId) throw new Error('orderId required');

    if (normalizedItemsOverride) {
      await query(
        `UPDATE orders SET normalized_items = $1, status = 'processing', updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(normalizedItemsOverride), orderId],
      );
    } else {
      await query(
        `UPDATE orders SET status = 'processing', updated_at = NOW() WHERE id = $1`,
        [orderId],
      );
    }

    return this._buildSquareCartAndNotify(orderId);
  }

  async rebuildCloverCartAndNotify(orderId, options = {}) {
    const { normalizedItemsOverride = null } = options;
    if (!orderId) throw new Error('orderId required');

    if (normalizedItemsOverride) {
      await query(
        `UPDATE orders SET normalized_items = $1, status = 'processing', updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(normalizedItemsOverride), orderId],
      );
    } else {
      await query(
        `UPDATE orders SET status = 'processing', updated_at = NOW() WHERE id = $1`,
        [orderId],
      );
    }

    return this._buildCloverCartAndNotify(orderId);
  }

  async generatePaymentUrl(orderId) {
    return buildPaymentUrl(orderId, repository);
  }

  async cancelOrder(orderId, reason = 'User cancelled') {
    await repository.setOrderCancelled(orderId, reason);
    return { action: 'cancelled', orderId };
  }

  async getOrder(orderId) {
    return repository.getOrderWithContext(orderId);
  }

  async getOrderByPaymentToken(token) {
    return repository.getOrderByPaymentToken(token);
  }
}

export default new OrderOrchestrator();
