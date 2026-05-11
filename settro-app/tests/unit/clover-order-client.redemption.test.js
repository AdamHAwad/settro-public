import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverOrderTest } from '../../src/services/clover-order-client.js';

describe('Clover Order Client - redemption discounts', () => {
  it('maps amount_off to negative cents discount', () => {
    const discounts = __cloverOrderTest.buildCloverOrderDiscounts({
      campaignOffer: {
        title: 'Campaign Offer',
        reward_type: 'amount_off',
        reward_value: '$5.00',
        reward_value_cents: 500,
      },
      normalizedItems: [
        { name: 'Burger', quantity: 1, price_cents: 1200 },
      ],
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].name, 'Campaign Offer');
    assert.strictEqual(discounts[0].amount, -500);
  });

  it('maps percent_off using normalized items subtotal fallback', () => {
    const discounts = __cloverOrderTest.buildCloverOrderDiscounts({
      campaignOffer: {
        title: 'Percent Offer',
        reward_type: 'percent_off',
        reward_value: '20%',
      },
      normalizedItems: [
        { name: 'Burger', quantity: 1, price_cents: 1000 },
        { name: 'Fries', quantity: 1, price_cents: 500 },
      ],
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].name, 'Percent Offer');
    assert.strictEqual(discounts[0].amount, -300);
  });

  it('maps free_drink to negative cents discount', () => {
    const discounts = __cloverOrderTest.buildCloverOrderDiscounts({
      campaignOffer: {
        title: 'Free Drink',
        reward_type: 'free_drink',
        reward_value: 'drink',
        reward_value_cents: 275,
      },
      normalizedItems: [
        { name: 'Pizza', quantity: 1, price_cents: 1800 },
      ],
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].amount, -275);
  });

  it('injects discounts into atomic order payload', () => {
    const payload = __cloverOrderTest.buildAtomicOrderPayload({
      merchantId: 'MID_123',
      orderTypeId: 'OT_PICKUP',
      normalizedItems: [
        { name: 'Burger', quantity: 1, clover_item_id: 'ITEM_1' },
      ],
      discounts: [{ name: 'Offer', amount: -200 }],
    });

    assert.ok(payload.orderCart);
    assert.ok(Array.isArray(payload.orderCart.discounts));
    assert.strictEqual(payload.orderCart.discounts.length, 1);
    assert.strictEqual(payload.orderCart.discounts[0].amount, -200);
  });
});
