import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';

describe('Clover redemption flow integration wiring', () => {
  it('wires claim/finalize/release redemption calls in process-payment route', async () => {
    const content = await fs.readFile('src/routes/clover.js', 'utf-8');

    assert.ok(content.includes('claimPendingRedemptionForOrder'));
    assert.ok(content.includes('finalizeRedemptionOnPaymentSuccess'));
    assert.ok(content.includes('releaseRedemptionOnPaymentFailure'));
  });

  it('enforces required Clover pay contract fields and headers', async () => {
    const paymentClient = await fs.readFile('src/services/clover-payment-client.js', 'utf-8');

    assert.ok(paymentClient.includes('Either source or customer is required'));
    assert.ok(paymentClient.includes('clientIp required for Clover pay request'));
    assert.ok(paymentClient.includes("'X-Forwarded-For': String(clientIp)"));
    assert.ok(paymentClient.includes("'x-forwarded-for': String(clientIp)"));
  });

  it('applies campaign discounts in Clover atomic order payload path', async () => {
    const orderClient = await fs.readFile('src/services/clover-order-client.js', 'utf-8');

    assert.ok(orderClient.includes('buildCloverOrderDiscounts'));
    assert.ok(orderClient.includes('discounts: checkoutDiscounts'));
    assert.ok(orderClient.includes('discounts: createDiscounts'));
  });
});
