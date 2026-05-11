import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';

describe('Clover Apple Pay integration wiring', () => {
  it('exposes Clover Apple Pay session identifiers to the payment page contract', async () => {
    const apiContent = await fs.readFile('web/src/app/api/pay/[token]/route.ts', 'utf-8');

    assert.ok(apiContent.includes('apple_pay_session_identifier'));
    assert.ok(apiContent.includes('process.env.CLOVER_APP_ID'));
  });

  it('wires Clover Apple Pay button creation and payment session updates on the payment page', async () => {
    const pageContent = await fs.readFile('web/src/app/pay/[token]/page.tsx', 'utf-8');

    assert.ok(pageContent.includes('PAYMENT_REQUEST_BUTTON_APPLE_PAY'));
    assert.ok(pageContent.includes('createApplePaymentRequest'));
    assert.ok(pageContent.includes('updateApplePaymentRequest'));
    assert.ok(pageContent.includes('window.addEventListener("paymentMethod"'));
    assert.ok(pageContent.includes('updateApplePaymentStatus("success")'));
    assert.ok(pageContent.includes('updateApplePaymentStatus("failed")'));
    assert.ok(pageContent.includes('clover_wallet: "apple_pay"'));
  });

  it('normalizes wallet billing fields for Clover Apple Pay payment requests', async () => {
    const pageContent = await fs.readFile('web/src/app/pay/[token]/page.tsx', 'utf-8');
    const apiContent = await fs.readFile('web/src/app/api/pay/[token]/route.ts', 'utf-8');
    const routeContent = await fs.readFile('src/routes/clover.js', 'utf-8');

    assert.ok(pageContent.includes('normalizeCloverWalletBillingAddress'));
    assert.ok(pageContent.includes('address_line1'));
    assert.ok(apiContent.includes('const addressLine1 = toStringOrNull(value.addressLine1)'));
    assert.ok(apiContent.includes('const postalCode = toStringOrNull(value.postalCode)'));
    assert.ok(routeContent.includes('const addressLine1 = toStringOrNull(value.addressLine1)'));
    assert.ok(routeContent.includes('const postalCode = toStringOrNull(value.postalCode)'));
  });
});
