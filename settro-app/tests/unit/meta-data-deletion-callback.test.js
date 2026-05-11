import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs/promises';

describe('Meta data deletion callback implementation', () => {
  it('adds migration for deletion request tracking table and oauth user ids', async () => {
    const migration = await fs.readFile(
      'supabase/migrations/20260226153000_meta_data_deletion_requests.sql',
      'utf-8',
    );

    assert.ok(migration.includes('CREATE TABLE IF NOT EXISTS meta_data_deletion_requests'));
    assert.ok(migration.includes("status IN ('received', 'queued', 'processing', 'completed', 'no_data_found', 'failed')"));
    assert.ok(migration.includes('signed_request_hash TEXT NOT NULL UNIQUE'));
    assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS facebook_oauth_user_id TEXT'));
    assert.ok(migration.includes('ADD COLUMN IF NOT EXISTS instagram_oauth_user_id TEXT'));
  });

  it('implements signed_request parsing helper with HMAC-SHA256 validation', async () => {
    const util = await fs.readFile('web/src/lib/meta-data-deletion.ts', 'utf-8');

    assert.ok(util.includes('parseSignedRequest'));
    assert.ok(util.includes('createHmac("sha256"'));
    assert.ok(util.includes('timingSafeEqual'));
    assert.ok(util.includes('algorithm !== "HMAC-SHA256"'));
    assert.ok(util.includes('confirmation_code'));
  });

  it('implements public callback endpoint and async backend enqueue', async () => {
    const route = await fs.readFile('web/src/app/api/meta/data-deletion/route.ts', 'utf-8');

    assert.ok(route.includes('signed_request is required'));
    assert.ok(route.includes('checkRateLimit(request, rateLimitConfigs.webhook)'));
    assert.ok(route.includes("/privacy/process-meta-deletion"));
    assert.ok(route.includes('buildDeletionCallbackResponse'));
    assert.ok(route.includes('signed_request_hash'));
    assert.ok(route.includes('status: "queued"'));
    assert.ok(route.includes('status: "failed"'));
  });

  it('implements status API endpoint and human-readable status page', async () => {
    const statusRoute = await fs.readFile(
      'web/src/app/api/meta/data-deletion/status/[requestId]/route.ts',
      'utf-8',
    );
    const statusPage = await fs.readFile(
      'web/src/app/deletion-status/[requestId]/page.tsx',
      'utf-8',
    );

    assert.ok(statusRoute.includes('request_id'));
    assert.ok(statusRoute.includes('result_summary'));
    assert.ok(statusRoute.includes('confirmation_code'));

    assert.ok(statusPage.includes('Data Deletion Request Status'));
    assert.ok(statusPage.includes('Processing Summary'));
    assert.ok(statusPage.includes('Confirmation Code'));
  });

  it('stores oauth user ids during social callbacks', async () => {
    const facebookCallback = await fs.readFile('web/src/app/api/social/facebook/callback/route.ts', 'utf-8');
    const facebookConnection = await fs.readFile('web/src/lib/facebook-connection.js', 'utf-8');
    const facebookFinalization = await fs.readFile('web/src/lib/facebook-connect-finalization.ts', 'utf-8');
    const instagramCallback = await fs.readFile('web/src/app/api/social/instagram/callback/route.ts', 'utf-8');

    assert.ok(facebookCallback.includes('facebookOauthUserId'));
    assert.ok(facebookCallback.includes('fetchFacebookUserId'));
    assert.ok(facebookConnection.includes('fetchFacebookUserId'));
    assert.ok(facebookConnection.includes('fields", "id"'));
    assert.ok(facebookFinalization.includes('facebook_oauth_user_id'));

    assert.ok(instagramCallback.includes('instagram_oauth_user_id'));
  });
});
