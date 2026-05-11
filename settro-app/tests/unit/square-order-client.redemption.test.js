import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __squareOrderClientTest } from '../../src/services/square-order-client.js';

describe('Square Order Client - redemption discounts', () => {
  it('maps percent_off to ORDER percentage discount', () => {
    const discounts = __squareOrderClientTest.buildSquareOrderDiscounts({
      title: 'Campaign Percent',
      reward_type: 'percent_off',
      reward_value: '15%',
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].name, 'Campaign Percent');
    assert.strictEqual(discounts[0].scope, 'ORDER');
    assert.strictEqual(discounts[0].percentage, '15');
  });

  it('maps amount_off to ORDER fixed amount using reward_value_cents', () => {
    const discounts = __squareOrderClientTest.buildSquareOrderDiscounts({
      title: 'Five Dollars Off',
      reward_type: 'amount_off',
      reward_value: '$5.00',
      reward_value_cents: 500,
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].scope, 'ORDER');
    assert.strictEqual(discounts[0].amountMoney.amount, 500);
    assert.strictEqual(discounts[0].amountMoney.currency, 'USD');
  });

  it('maps free_drink to ORDER fixed amount using reward_value_cents', () => {
    const discounts = __squareOrderClientTest.buildSquareOrderDiscounts({
      title: 'Free Drink',
      reward_type: 'free_drink',
      reward_value: '1 drink',
      reward_value_cents: 350,
    });

    assert.strictEqual(discounts.length, 1);
    assert.strictEqual(discounts[0].name, 'Free Drink');
    assert.strictEqual(discounts[0].amountMoney.amount, 350);
  });

  it('returns empty array for invalid discount values', () => {
    const invalidPercent = __squareOrderClientTest.buildSquareOrderDiscounts({
      reward_type: 'percent_off',
      reward_value: '0%',
    });
    const invalidAmount = __squareOrderClientTest.buildSquareOrderDiscounts({
      reward_type: 'amount_off',
      reward_value: '$0.00',
    });

    assert.deepStrictEqual(invalidPercent, []);
    assert.deepStrictEqual(invalidAmount, []);
  });
});
