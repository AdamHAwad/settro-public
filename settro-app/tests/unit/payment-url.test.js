import { describe, it } from 'node:test';
import assert from 'node:assert';

import { generatePaymentUrl } from '../../src/services/order-orchestrator/payment.js';

describe('Payment URL', () => {
  it('generates a /pay/{token} URL and persists the token via repository', async () => {
    const calls = [];

    const repository = {
      setPaymentPending: async (orderId, token, expiresAt) => {
        calls.push({ orderId, token, expiresAt });
      },
    };

    const url = await generatePaymentUrl('order-123', repository, 'https://example.test', async () => {});
    const parsed = new URL(url);

    assert.strictEqual(parsed.origin, 'https://example.test');
    assert.ok(parsed.pathname.startsWith('/pay/'));

    const token = parsed.pathname.replace('/pay/', '');
    assert.ok(token.length > 0);
    assert.match(token, /^[A-Za-z0-9_-]+$/);

    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].orderId, 'order-123');
    assert.strictEqual(calls[0].token, token);
    assert.ok(calls[0].expiresAt instanceof Date);
  });
});
