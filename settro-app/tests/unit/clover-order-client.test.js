/**
 * Unit Tests: Clover atomic order payload builder
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverOrderTest } from '../../src/services/clover-order-client.js';

describe('Clover Order Client', () => {
  it('should expand quantities into repeated lineItems and attach modifications', () => {
    const payload = __cloverOrderTest.buildAtomicOrderPayload({
      merchantId: 'MERCH_1',
      orderTypeId: 'OT_PICKUP',
      normalizedItems: [
        {
          name: 'Wings',
          quantity: 2,
          clover_item_id: 'ITEM_1',
          clover_modifiers: [
            { clover_modifier_id: 'MOD_SPICY', clover_modifier_group_id: 'MG_1' },
          ],
        },
      ],
    });

    assert.ok(payload.orderCart);
    assert.strictEqual(payload.orderCart.orderType.id, 'OT_PICKUP');
    assert.strictEqual(payload.orderCart.lineItems.length, 2);
    assert.strictEqual(payload.orderCart.lineItems[0].item.id, 'ITEM_1');
    assert.ok(Array.isArray(payload.orderCart.lineItems[0].modifications));
    assert.strictEqual(payload.orderCart.lineItems[0].modifications[0].modifier.id, 'MOD_SPICY');
  });

  it('should derive tax from total when tax fields are missing', () => {
    const checkout = {
      orderCart: {
        total: 763,
        lineItems: [
          { price: 700 },
        ],
      },
    };

    const normalizedItems = [
      { name: 'Kids Meal', quantity: 1, clover_item_id: 'ITEM_1', modifiers: ['Hot'] },
    ];

    const cartData = __cloverOrderTest.buildCartDataFromCloverCheckout(checkout, normalizedItems);
    assert.strictEqual(cartData.subtotal_cents, 700);
    assert.strictEqual(cartData.tax_cents, 63);
    assert.strictEqual(cartData.total_cents, 763);
  });
});
