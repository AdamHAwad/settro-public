import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFile } from 'fs/promises';

describe('Vercel client', () => {
  it('implements registrar endpoints and order polling helpers', async () => {
    const content = await readFile('agency/src/vercel-client.js', 'utf-8');

    assert.ok(
      content.includes('/v1/registrar/domains/availability'),
      'client should call bulk availability endpoint',
    );
    assert.ok(
      content.includes('/v1/registrar/domains/${encodeURIComponent(normalized)}/buy'),
      'client should implement buy domain endpoint',
    );
    assert.ok(
      content.includes('/v1/registrar/orders/${encodeURIComponent(normalized)}'),
      'client should implement domain order lookup',
    );
    assert.ok(
      content.includes('/v13/deployments?skipAutoDetectionConfirmation=1'),
      'client should support deployment create with skipAutoDetectionConfirmation for new projects',
    );
    assert.ok(
      content.includes('parseOrderStatus'),
      'client should expose order status normalization',
    );
  });
});
