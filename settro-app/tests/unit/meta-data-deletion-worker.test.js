import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs/promises';

describe('Meta data deletion backend worker wiring', () => {
  it('adds internal backend enqueue route under /privacy', async () => {
    const route = await fs.readFile('src/routes/privacy.js', 'utf-8');
    const index = await fs.readFile('src/index.js', 'utf-8');

    assert.ok(route.includes("router.post('/process-meta-deletion'"));
    assert.ok(route.includes("type: 'meta_data_deletion'"));
    assert.ok(route.includes('meta_delete_'));

    assert.ok(index.includes("import privacyRoutes from './routes/privacy.js'"));
    assert.ok(index.includes("app.use('/privacy', webhookLimiter, privacyRoutes)"));
  });

  it('registers queue handler for meta_data_deletion', async () => {
    const handlers = await fs.readFile('src/lib/webhook-handlers.js', 'utf-8');

    assert.ok(handlers.includes('handleMetaDataDeletionWebhook'));
    assert.ok(handlers.includes("registerWebhookHandler('meta_data_deletion'"));
    assert.ok(handlers.includes('processMetaDeletionRequest'));
  });

  it('implements hard-delete processor behavior and terminal statuses', async () => {
    const service = await fs.readFile('src/services/meta-data-deletion.js', 'utf-8');

    assert.ok(service.includes("status = 'processing'"));
    assert.ok(service.includes('facebook_oauth_user_id = NULL'));
    assert.ok(service.includes('instagram_oauth_user_id = NULL'));
    assert.ok(service.includes('DELETE FROM events'));
    assert.ok(service.includes('DELETE FROM orders'));
    assert.ok(service.includes('DELETE FROM contacts'));
    assert.ok(service.includes("finalStatus = changedCount > 0 ? 'completed' : 'no_data_found'"));
    assert.ok(service.includes("status = 'failed'"));
  });

  it('documents required env vars and callback URL', async () => {
    const rootEnv = await fs.readFile('.env.example', 'utf-8');
    const webEnv = await fs.readFile('web/.env.example', 'utf-8');
    const doc = await fs.readFile('docs/integrations/meta-data-deletion-callback.md', 'utf-8');

    assert.ok(rootEnv.includes('META_APP_SECRET'));
    assert.ok(rootEnv.includes('INTERNAL_API_KEY'));
    assert.ok(webEnv.includes('META_APP_SECRET'));
    assert.ok(webEnv.includes('INTERNAL_API_KEY'));

    assert.ok(doc.includes('https://app.settro.net/api/meta/data-deletion'));
    assert.ok(doc.includes('confirmation_code'));
    assert.ok(doc.includes('/api/meta/data-deletion/status/:requestId'));
  });
});
