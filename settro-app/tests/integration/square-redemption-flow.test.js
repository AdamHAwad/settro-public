import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';

describe('Square redemption flow integration wiring', () => {
  it('wires claim/finalize/release redemption calls in process-payment route', async () => {
    const content = await fs.readFile('src/routes/square.js', 'utf-8');

    assert.ok(content.includes('claimPendingRedemptionForOrder'));
    assert.ok(content.includes('finalizeRedemptionOnPaymentSuccess'));
    assert.ok(content.includes('releaseRedemptionOnPaymentFailure'));
  });

  it('selects reward_value_cents and forwards campaign offer to Square order create', async () => {
    const content = await fs.readFile('src/routes/square.js', 'utf-8');

    assert.ok(content.includes('campaign_offer_reward_value_cents'));
    assert.ok(content.includes('campaignOffer: resolvedCampaignOffer'));
  });

  it('keeps Square payment contract fields for order association and idempotency', async () => {
    const content = await fs.readFile('src/services/square-payment-client.js', 'utf-8');

    assert.ok(content.includes('buildSquarePaymentIdempotencyKey'));
    assert.ok(content.includes('buildSquareOrderCloseIdempotencyKey'));
    assert.ok(content.includes('orderId: squareOrderId'));
    assert.ok(content.includes('referenceId: orderId'));
  });

  it('formats Square decline codes into customer-readable labels', async () => {
    const content = await fs.readFile('src/routes/square.js', 'utf-8');

    assert.ok(content.includes('toCustomerErrorLabel'));
    assert.ok(content.includes('Payment was declined ('));
    assert.ok(content.includes('billing ZIP/postal code'));
  });

  it('threads billing address into Square payment verification and CreatePayment payloads', async () => {
    const webContent = await fs.readFile('web/src/app/pay/[token]/page.tsx', 'utf-8');
    const apiContent = await fs.readFile('web/src/app/api/pay/[token]/route.ts', 'utf-8');
    const routeContent = await fs.readFile('src/routes/square.js', 'utf-8');
    const serviceContent = await fs.readFile('src/services/square-payment-client.js', 'utf-8');

    assert.ok(webContent.includes('billingAddress: {'));
    assert.ok(webContent.includes('billingContact'));
    assert.ok(apiContent.includes('normalizeSquareBillingAddress'));
    assert.ok(routeContent.includes('const billingAddress = normalizeSquareBillingAddress'));
    assert.ok(serviceContent.includes('billingAddress: normalizedBillingAddress'));
  });
});
