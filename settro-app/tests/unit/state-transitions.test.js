/**
 * Unit Tests: State Transitions
 *
 * Tests the validity of state transitions in the conversation flow.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'node:fs/promises';

// Valid state transitions based on the spec
const VALID_TRANSITIONS = {
  'IDLE': ['WAITING_MISSEDCALL_YN', 'WAITING_GREETING_YN', 'WAITING_REORDER_YN', 'WAITING_PICKUP_INTENT', 'WAITING_FULFILLMENT_CHOICE', 'WAITING_REORDER_CONFIRM', 'WAITING_ORDER_DETAILS'],
  'WAITING_MISSEDCALL_YN': ['WAITING_REORDER_YN', 'WAITING_PICKUP_INTENT', 'WAITING_FULFILLMENT_CHOICE', 'WAITING_REORDER_CONFIRM', 'IDLE'],
  'WAITING_GREETING_YN': ['WAITING_REORDER_YN', 'WAITING_PICKUP_INTENT', 'WAITING_FULFILLMENT_CHOICE', 'WAITING_REORDER_CONFIRM', 'IDLE'],
  'WAITING_REORDER_YN': ['WAITING_LINK_CLICK', 'WAITING_PICKUP_INTENT', 'IDLE'],
  'WAITING_PICKUP_INTENT': ['WAITING_LINK_CLICK', 'IDLE'],
  'WAITING_LINK_CLICK': ['WAITING_NAME', 'WAITING_DONE', 'IDLE'],
  'WAITING_NAME': ['IDLE'],
  'WAITING_DONE': ['IDLE'],
  // Delivery & Reorder Flow states
  'WAITING_FULFILLMENT_CHOICE': ['WAITING_ORDER_DETAILS', 'WAITING_DELIVERY_ADDRESS', 'WAITING_LINK_CLICK', 'IDLE'],
  'WAITING_DELIVERY_ADDRESS': ['WAITING_ORDER_DETAILS', 'IDLE'],
  'WAITING_REORDER_CONFIRM': ['WAITING_FULFILLMENT_CHOICE', 'WAITING_DELIVERY_ADDRESS', 'WAITING_ORDER_DETAILS', 'PROCESSING_ORDER', 'WAITING_LINK_CLICK', 'IDLE'],
  // AI Ordering Flow states
  'WAITING_ORDER_DETAILS': ['WAITING_ORDER_CONFIRM', 'PROCESSING_ORDER', 'IDLE'],
  'WAITING_ORDER_CONFIRM': ['PROCESSING_ORDER', 'WAITING_ORDER_DETAILS', 'IDLE'],
  'PROCESSING_ORDER': ['WAITING_CART_CONFIRM', 'IDLE'],
  'WAITING_CART_CONFIRM': ['WAITING_PAYMENT', 'WAITING_MODIFICATION', 'WAITING_ORDER_DETAILS', 'IDLE'],
  'WAITING_MODIFICATION': ['PROCESSING_ORDER', 'WAITING_ORDER_DETAILS', 'IDLE'],
  'WAITING_PAYMENT': ['PLACING_ORDER', 'IDLE'],
  'PLACING_ORDER': ['IDLE'],
};

// All possible states
const ALL_STATES = Object.keys(VALID_TRANSITIONS);

function isValidTransition(fromState, toState) {
  const validTargets = VALID_TRANSITIONS[fromState];
  return validTargets && validTargets.includes(toState);
}

describe('State Transitions', () => {
  describe('Valid transitions', () => {
    it('should allow IDLE → WAITING_MISSEDCALL_YN', () => {
      assert.strictEqual(isValidTransition('IDLE', 'WAITING_MISSEDCALL_YN'), true);
    });

    it('should allow IDLE → WAITING_GREETING_YN', () => {
      assert.strictEqual(isValidTransition('IDLE', 'WAITING_GREETING_YN'), true);
    });

    it('should allow WAITING_MISSEDCALL_YN → WAITING_PICKUP_INTENT', () => {
      assert.strictEqual(isValidTransition('WAITING_MISSEDCALL_YN', 'WAITING_PICKUP_INTENT'), true);
    });

    it('should allow WAITING_PICKUP_INTENT → WAITING_LINK_CLICK', () => {
      assert.strictEqual(isValidTransition('WAITING_PICKUP_INTENT', 'WAITING_LINK_CLICK'), true);
    });

    it('should allow WAITING_LINK_CLICK → WAITING_NAME', () => {
      assert.strictEqual(isValidTransition('WAITING_LINK_CLICK', 'WAITING_NAME'), true);
    });

    it('should allow WAITING_NAME → IDLE', () => {
      assert.strictEqual(isValidTransition('WAITING_NAME', 'IDLE'), true);
    });

    it('should allow any state → IDLE (timeout)', () => {
      for (const state of ALL_STATES) {
        if (state !== 'IDLE') {
          assert.strictEqual(
            isValidTransition(state, 'IDLE'),
            true,
            `${state} should be able to transition to IDLE`
          );
        }
      }
    });
  });

  describe('Invalid transitions', () => {
    it('should not allow IDLE → WAITING_NAME directly', () => {
      assert.strictEqual(isValidTransition('IDLE', 'WAITING_NAME'), false);
    });

    it('should not allow IDLE → WAITING_DONE directly', () => {
      assert.strictEqual(isValidTransition('IDLE', 'WAITING_DONE'), false);
    });

    it('should not allow WAITING_NAME → WAITING_PICKUP_INTENT', () => {
      assert.strictEqual(isValidTransition('WAITING_NAME', 'WAITING_PICKUP_INTENT'), false);
    });

    it('should not allow WAITING_DONE → WAITING_NAME', () => {
      assert.strictEqual(isValidTransition('WAITING_DONE', 'WAITING_NAME'), false);
    });

    it('should not allow going backwards in the flow', () => {
      // Once in WAITING_NAME, can't go back to WAITING_LINK_CLICK
      assert.strictEqual(isValidTransition('WAITING_NAME', 'WAITING_LINK_CLICK'), false);
    });
  });

  describe('Conversation expiry defaults', () => {
    it('disables implicit state timeout scheduling in transitionState', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');

      assert.ok(content.includes('const timeout = expiresInMinutes;'));
      assert.ok(!content.includes("STATE_TIMEOUTS[newState]"));
    });

    it('clears state_expires_at when no explicit expiry override is supplied', async () => {
      const content = await readFile('src/services/state-machine.js', 'utf-8');

      assert.ok(content.includes("updates.push('state_expires_at = NULL')"));
    });
  });

  describe('Smart reorder flow transitions', () => {
    it('should allow IDLE → WAITING_REORDER_CONFIRM (returning customer with previous order)', () => {
      assert.strictEqual(isValidTransition('IDLE', 'WAITING_REORDER_CONFIRM'), true);
    });

    it('should allow WAITING_REORDER_CONFIRM → WAITING_FULFILLMENT_CHOICE (customer wants new order)', () => {
      assert.strictEqual(isValidTransition('WAITING_REORDER_CONFIRM', 'WAITING_FULFILLMENT_CHOICE'), true);
    });

    it('should allow WAITING_REORDER_CONFIRM → PROCESSING_ORDER (customer confirms reorder)', () => {
      assert.strictEqual(isValidTransition('WAITING_REORDER_CONFIRM', 'PROCESSING_ORDER'), true);
    });

    it('should allow WAITING_REORDER_CONFIRM → WAITING_DELIVERY_ADDRESS (customer wants delivery reorder)', () => {
      assert.strictEqual(isValidTransition('WAITING_REORDER_CONFIRM', 'WAITING_DELIVERY_ADDRESS'), true);
    });

    it('should allow WAITING_REORDER_CONFIRM → IDLE (customer declines or timeout)', () => {
      assert.strictEqual(isValidTransition('WAITING_REORDER_CONFIRM', 'IDLE'), true);
    });
  });
});
