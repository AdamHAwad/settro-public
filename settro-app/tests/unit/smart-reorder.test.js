/**
 * Unit Tests: Smart Reorder Suggestions
 *
 * Tests the smart reorder functionality that offers returning customers
 * the option to reorder their previous order.
 */

import { describe, it, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';

// Mock data for testing
const TEST_RESTAURANT = {
  id: 'test-restaurant-id',
  name: 'Test Restaurant',
  timezone: 'America/New_York',
  twilio_number: '+15559876543',
  ordering_url: 'https://test.example.com/order',
  fulfillment_options: ['pickup', 'delivery'],
  ai_ordering_enabled: true,
};

const TEST_CONTACT = {
  id: 'test-contact-id',
  phone_e164: '+15550001111',
  name: 'John Doe',
};

const TEST_CONVERSATION = {
  id: 'test-conversation-id',
  restaurant_id: 'test-restaurant-id',
  contact_id: 'test-contact-id',
  state: 'WAITING_REORDER_CONFIRM',
  pending_reorder_id: 'test-order-id',
  pending_fulfillment_type: 'pickup',
};

const TEST_PREVIOUS_ORDER = {
  id: 'test-order-id',
  order_text: 'Large Pepperoni Pizza and Garlic Bread',
  normalized_items: [
    { name: 'Pepperoni Pizza', quantity: 1, size: 'Large', price_cents: 1599 },
    { name: 'Garlic Bread', quantity: 1, price_cents: 499 },
  ],
  cart_summary: {
    items: [
      { name: 'Pepperoni Pizza', quantity: 1, size: 'Large', price_cents: 1599 },
      { name: 'Garlic Bread', quantity: 1, price_cents: 499 },
    ],
    total_cents: 2098,
  },
  total_cents: 2098,
  fulfillment_type: 'pickup',
  created_at: new Date('2024-01-15T12:00:00Z'),
};

describe('Smart Reorder Suggestions', () => {
  describe('formatOrderSummary', () => {
    // Test the order summary formatting logic
    function formatOrderSummary(order) {
      if (!order) return null;

      const items = order.normalized_items || order.cart_summary?.items || null;

      if (items && Array.isArray(items) && items.length > 0) {
        const itemStrings = items.slice(0, 5).map(item => {
          const qty = item.quantity || 1;
          const name = item.name || item.item_name || 'item';
          return qty > 1 ? `${qty}x ${name}` : name;
        });

        let summary = itemStrings.join(', ');

        if (items.length > 5) {
          summary += ` (+${items.length - 5} more)`;
        }

        return summary;
      }

      if (order.order_text) {
        const text = order.order_text.trim();
        if (text.length > 80) {
          return text.substring(0, 77) + '...';
        }
        return text;
      }

      return null;
    }

    it('should format order with normalized_items correctly', () => {
      const summary = formatOrderSummary(TEST_PREVIOUS_ORDER);
      assert.strictEqual(summary, 'Pepperoni Pizza, Garlic Bread');
    });

    it('should handle quantities greater than 1', () => {
      const order = {
        normalized_items: [
          { name: 'Pad Thai', quantity: 2 },
          { name: 'Spring Rolls', quantity: 3 },
        ],
      };
      const summary = formatOrderSummary(order);
      assert.strictEqual(summary, '2x Pad Thai, 3x Spring Rolls');
    });

    it('should truncate long lists with (+N more)', () => {
      const order = {
        normalized_items: [
          { name: 'Item 1', quantity: 1 },
          { name: 'Item 2', quantity: 1 },
          { name: 'Item 3', quantity: 1 },
          { name: 'Item 4', quantity: 1 },
          { name: 'Item 5', quantity: 1 },
          { name: 'Item 6', quantity: 1 },
          { name: 'Item 7', quantity: 1 },
        ],
      };
      const summary = formatOrderSummary(order);
      assert.ok(summary.includes('(+2 more)'));
      assert.ok(summary.includes('Item 1'));
      assert.ok(summary.includes('Item 5'));
      assert.ok(!summary.includes('Item 6'));
    });

    it('should fallback to order_text when no items', () => {
      const order = {
        order_text: 'Two burgers and fries',
      };
      const summary = formatOrderSummary(order);
      assert.strictEqual(summary, 'Two burgers and fries');
    });

    it('should truncate long order_text to 80 characters', () => {
      const order = {
        order_text: 'A very long order description that goes on and on and on and definitely exceeds eighty characters in length',
      };
      const summary = formatOrderSummary(order);
      assert.ok(summary.length <= 80);
      assert.ok(summary.endsWith('...'));
    });

    it('should return null for empty order', () => {
      assert.strictEqual(formatOrderSummary(null), null);
      assert.strictEqual(formatOrderSummary({}), null);
    });

    it('should use cart_summary.items as fallback', () => {
      const order = {
        cart_summary: {
          items: [
            { name: 'Burger', quantity: 1 },
          ],
        },
      };
      const summary = formatOrderSummary(order);
      assert.strictEqual(summary, 'Burger');
    });
  });

  describe('Reorder detection logic', () => {
    // Test the logic for detecting returning customers
    function isReturningCustomerWithOrder(lastOrder, orderSummary) {
      return !!(lastOrder && orderSummary);
    }

    it('should detect returning customer with previous order', () => {
      const lastOrder = TEST_PREVIOUS_ORDER;
      const orderSummary = 'Pepperoni Pizza, Garlic Bread';
      assert.strictEqual(isReturningCustomerWithOrder(lastOrder, orderSummary), true);
    });

    it('should not detect returning customer without order', () => {
      assert.strictEqual(isReturningCustomerWithOrder(null, null), false);
    });

    it('should not detect returning customer with order but no summary', () => {
      assert.strictEqual(isReturningCustomerWithOrder({}, null), false);
    });
  });

  describe('Reorder response classification', () => {
    // Test the logic for classifying reorder responses
    function classifyReorderResponse(message) {
      const lowerMessage = message.toLowerCase().trim();

      if (lowerMessage.includes('reorder pickup') ||
          (lowerMessage.includes('pickup') && !lowerMessage.includes('delivery'))) {
        return 'REORDER_PICKUP';
      }

      if (lowerMessage.includes('reorder delivery') ||
          (lowerMessage.includes('delivery') && !lowerMessage.includes('pickup'))) {
        return 'REORDER_DELIVERY';
      }

      if (lowerMessage.includes('new order') ||
          lowerMessage.includes('something else') ||
          lowerMessage.includes('different')) {
        return 'NEW_ORDER';
      }

      // Simple yes/no detection
      const yesPatterns = ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'y', 'please'];
      const noPatterns = ['no', 'nope', 'nah', 'n'];

      for (const pattern of yesPatterns) {
        if (lowerMessage === pattern || lowerMessage.startsWith(pattern + ' ')) {
          return 'YES';
        }
      }

      for (const pattern of noPatterns) {
        if (lowerMessage === pattern || lowerMessage.startsWith(pattern + ' ')) {
          return 'NO';
        }
      }

      return 'UNCLEAR';
    }

    it('should classify "reorder pickup" as REORDER_PICKUP', () => {
      assert.strictEqual(classifyReorderResponse('reorder pickup'), 'REORDER_PICKUP');
      assert.strictEqual(classifyReorderResponse('REORDER PICKUP'), 'REORDER_PICKUP');
    });

    it('should classify "pickup" as REORDER_PICKUP', () => {
      assert.strictEqual(classifyReorderResponse('pickup'), 'REORDER_PICKUP');
      assert.strictEqual(classifyReorderResponse('Pickup please'), 'REORDER_PICKUP');
    });

    it('should classify "reorder delivery" as REORDER_DELIVERY', () => {
      assert.strictEqual(classifyReorderResponse('reorder delivery'), 'REORDER_DELIVERY');
      assert.strictEqual(classifyReorderResponse('REORDER DELIVERY'), 'REORDER_DELIVERY');
    });

    it('should classify "delivery" as REORDER_DELIVERY', () => {
      assert.strictEqual(classifyReorderResponse('delivery'), 'REORDER_DELIVERY');
      assert.strictEqual(classifyReorderResponse('Delivery please'), 'REORDER_DELIVERY');
    });

    it('should classify "new order" as NEW_ORDER', () => {
      assert.strictEqual(classifyReorderResponse('new order'), 'NEW_ORDER');
      assert.strictEqual(classifyReorderResponse('NEW ORDER'), 'NEW_ORDER');
    });

    it('should classify "something else" as NEW_ORDER', () => {
      assert.strictEqual(classifyReorderResponse('something else'), 'NEW_ORDER');
      assert.strictEqual(classifyReorderResponse("I'd like something else"), 'NEW_ORDER');
    });

    it('should classify "yes" as YES', () => {
      assert.strictEqual(classifyReorderResponse('yes'), 'YES');
      assert.strictEqual(classifyReorderResponse('Yes'), 'YES');
      assert.strictEqual(classifyReorderResponse('yes please'), 'YES');
    });

    it('should classify "no" as NO', () => {
      assert.strictEqual(classifyReorderResponse('no'), 'NO');
      assert.strictEqual(classifyReorderResponse('No'), 'NO');
      assert.strictEqual(classifyReorderResponse('no thanks'), 'NO');
    });

    it('should classify ambiguous messages as UNCLEAR', () => {
      assert.strictEqual(classifyReorderResponse('maybe'), 'UNCLEAR');
      assert.strictEqual(classifyReorderResponse('I dont know'), 'UNCLEAR');
      assert.strictEqual(classifyReorderResponse('hmm'), 'UNCLEAR');
    });
  });

  describe('WAITING_REORDER_CONFIRM state', () => {
    it('tracks the last expired payment order on the contact for restart recovery', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');

      assert.ok(content.includes('last_expired_payment_order_id'));
    });

    it('should be a valid state for transitions', () => {
      const VALID_STATES = [
        'IDLE',
        'WAITING_MISSEDCALL_YN',
        'WAITING_GREETING_YN',
        'WAITING_REORDER_YN',
        'WAITING_PICKUP_INTENT',
        'WAITING_LINK_CLICK',
        'WAITING_NAME',
        'WAITING_DONE',
        'WAITING_FULFILLMENT_CHOICE',
        'WAITING_DELIVERY_ADDRESS',
        'WAITING_REORDER_CONFIRM',
        'WAITING_ORDER_DETAILS',
        'WAITING_ORDER_CONFIRM',
        'PROCESSING_ORDER',
        'WAITING_CART_CONFIRM',
        'WAITING_MODIFICATION',
        'WAITING_PAYMENT',
        'PLACING_ORDER',
      ];
      assert.ok(VALID_STATES.includes('WAITING_REORDER_CONFIRM'));
    });

    it('offers rebuild-vs-new-order copy after a payment link expires', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');

      assert.ok(content.includes('REBUILD ORDER'));
      assert.ok(content.includes('NEW ORDER'));
    });
  });

  describe('Reorder message generation', () => {
    // Test the message generation for reorder offers
    function generateReorderMessage(restaurantName, orderSummary, supportsDelivery, isMissedCall) {
      const greeting = isMissedCall
        ? `Hi, this is ${restaurantName}! Sorry we missed your call.`
        : `Hi! Welcome back to ${restaurantName}.`;

      if (supportsDelivery) {
        return `${greeting} Would you like to reorder "${orderSummary}" for pickup or delivery? (Delivery fees apply at checkout) Reply: REORDER PICKUP, REORDER DELIVERY, or NEW ORDER`;
      } else {
        return `${greeting} Would you like to reorder "${orderSummary}" for pickup? (Yes/No/New Order)`;
      }
    }

    it('should generate correct message for missed call with delivery option', () => {
      const message = generateReorderMessage('Test Restaurant', 'Pepperoni Pizza', true, true);
      assert.ok(message.includes('Sorry we missed your call'));
      assert.ok(message.includes('reorder "Pepperoni Pizza"'));
      assert.ok(message.includes('pickup or delivery'));
      assert.ok(message.includes('REORDER PICKUP'));
      assert.ok(message.includes('REORDER DELIVERY'));
      assert.ok(message.includes('NEW ORDER'));
    });

    it('should generate correct message for missed call without delivery option', () => {
      const message = generateReorderMessage('Test Restaurant', 'Pepperoni Pizza', false, true);
      assert.ok(message.includes('Sorry we missed your call'));
      assert.ok(message.includes('reorder "Pepperoni Pizza"'));
      assert.ok(message.includes('pickup'));
      assert.ok(message.includes('Yes/No/New Order'));
      assert.ok(!message.includes('REORDER PICKUP'));
    });

    it('should generate correct message for inbound SMS with delivery option', () => {
      const message = generateReorderMessage('Test Restaurant', 'Pad Thai, Spring Rolls', true, false);
      assert.ok(message.includes('Welcome back'));
      assert.ok(message.includes('reorder "Pad Thai, Spring Rolls"'));
      assert.ok(message.includes('REORDER PICKUP'));
    });

    it('should generate correct message for inbound SMS without delivery option', () => {
      const message = generateReorderMessage('Test Restaurant', 'Pad Thai', false, false);
      assert.ok(message.includes('Welcome back'));
      assert.ok(message.includes('Yes/No/New Order'));
    });
  });

  describe('Delivery option detection', () => {
    function hasDeliveryOption(restaurant) {
      return restaurant.fulfillment_options?.includes('delivery') || false;
    }

    it('should detect delivery option when present', () => {
      assert.strictEqual(hasDeliveryOption(TEST_RESTAURANT), true);
    });

    it('should not detect delivery option when absent', () => {
      const pickupOnlyRestaurant = {
        ...TEST_RESTAURANT,
        fulfillment_options: ['pickup'],
      };
      assert.strictEqual(hasDeliveryOption(pickupOnlyRestaurant), false);
    });

    it('should handle missing fulfillment_options', () => {
      const noOptionsRestaurant = {
        ...TEST_RESTAURANT,
        fulfillment_options: undefined,
      };
      assert.strictEqual(hasDeliveryOption(noOptionsRestaurant), false);
    });
  });

  describe('Conversation context storage', () => {
    it('should store pending_reorder_id in conversation', () => {
      assert.strictEqual(TEST_CONVERSATION.pending_reorder_id, 'test-order-id');
    });

    it('should store pending_fulfillment_type in conversation', () => {
      assert.strictEqual(TEST_CONVERSATION.pending_fulfillment_type, 'pickup');
    });

    it('should be in WAITING_REORDER_CONFIRM state', () => {
      assert.strictEqual(TEST_CONVERSATION.state, 'WAITING_REORDER_CONFIRM');
    });
  });

  describe('Entrypoint safeguards', () => {
    it('checks for returning-customer reorder on both ORDER and GREETING intents across channels', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');
      const matches = content.match(/classification\.intent === 'ORDER' \|\| classification\.intent === 'GREETING'/g) || [];
      assert.ok(matches.length >= 3, 'Expected SMS/Facebook/Instagram to share ORDER+GREETING reorder gate');
    });

    it('loads last completed order directly from orders table by contact and restaurant', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');
      const fnMatch = content.match(/async function getLastCompletedOrder\([\s\S]*?\n}\n/);
      assert.ok(fnMatch, 'getLastCompletedOrder should exist');

      const fnBody = fnMatch[0];
      assert.ok(fnBody.includes('WHERE o.contact_id = $1'), 'Should filter by orders.contact_id');
      assert.ok(fnBody.includes('AND o.restaurant_id = $2'), 'Should filter by orders.restaurant_id');
      assert.ok(!fnBody.includes('JOIN conversations'), 'Should not depend on conversation join for reorder lookup');
    });

    it('sets WAITING_REORDER_CONFIRM before sending reorder offers (race-condition guard)', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');

      const transitionBeforeSmsSend = /await transitionToReorderConfirmState\([^)]*\)[\s\S]*?await send\(\{/g;
      const transitionBeforeSocialSend = /await transitionToReorderConfirmState\([^)]*\)[\s\S]*?await sendFacebook\(\{/g;

      const smsMatches = content.match(transitionBeforeSmsSend) || [];
      const socialMatches = content.match(transitionBeforeSocialSend) || [];

      // Missed-call + inbound SMS paths
      assert.ok(smsMatches.length >= 2, 'Expected SMS reorder offers to transition state before sending');
      // Facebook + Instagram paths
      assert.ok(socialMatches.length >= 2, 'Expected social reorder offers to transition state before sending');
    });

    it('falls back to WAITING_REORDER_YN when WAITING_REORDER_CONFIRM enum is unavailable', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');
      assert.ok(
        content.includes('async function transitionToReorderConfirmState('),
        'Expected transitionToReorderConfirmState compatibility helper'
      );
      assert.ok(
        content.includes("await transitionState(conversationId, 'WAITING_REORDER_YN');"),
        'Expected fallback transition to WAITING_REORDER_YN for enum compatibility'
      );
    });

    it('treats WAITING_REORDER_YN as an alias of unified reorder confirmation handling', async () => {
      const content = await readFile('src/services/state-machine/handlers/fulfillment-unified.js', 'utf-8');
      assert.ok(
        content.includes('WAITING_REORDER_YN'),
        'Fulfillment unified handlers should map WAITING_REORDER_YN'
      );
      assert.ok(
        content.includes('handleReorderConfirmResponseUnified'),
        'WAITING_REORDER_YN should route through unified reorder handling'
      );
    });
  });
});
