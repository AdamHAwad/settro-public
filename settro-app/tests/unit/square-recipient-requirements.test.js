import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Square Pickup Recipient Requirements', () => {
  it('includes recipient phone in square order payload for pickup', async () => {
    const content = await readFile('src/services/square-order-client.js', 'utf-8');

    assert.ok(
      content.includes('phoneNumber: recipientPhone'),
      'Square pickup recipient should include a phoneNumber field'
    );
    assert.ok(
      content.includes('displayName: recipientName'),
      'Square pickup recipient should include a displayName field'
    );
  });

  it('accepts contactPhone input when creating square orders', async () => {
    const content = await readFile('src/services/square-order-client.js', 'utf-8');

    assert.ok(
      content.includes('contactPhone = null'),
      'createSquareOrder should accept contactPhone for recipient fallback'
    );
    assert.ok(
      content.includes('normalizeProviderPhone(contactPhone)'),
      'createSquareOrder should normalize contactPhone before sending to Square'
    );
  });
});
