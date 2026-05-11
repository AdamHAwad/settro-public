import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Studio Webhook Handlers Wiring', () => {
  it('registers studio webhook handlers with queue registry', async () => {
    const fs = await import('fs/promises');
    const content = await fs.readFile('src/lib/webhook-handlers.js', 'utf-8');

    assert.ok(
      content.includes("registerWebhookHandler('studio_generate'"),
      'Should register studio_generate handler'
    );

    assert.ok(
      content.includes("registerWebhookHandler('studio_publish'"),
      'Should register studio_publish handler'
    );

    assert.ok(
      content.includes("registerWebhookHandler('studio_retention_cleanup'"),
      'Should register studio_retention_cleanup handler'
    );
  });

  it('exposes backend studio enqueue routes', async () => {
    const fs = await import('fs/promises');
    const content = await fs.readFile('src/routes/studio.js', 'utf-8');

    assert.ok(content.includes("router.post('/generate'"), 'Should expose /studio/generate');
    assert.ok(content.includes("router.post('/publish'"), 'Should expose /studio/publish');
  });
});
