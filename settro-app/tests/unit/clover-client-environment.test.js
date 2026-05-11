import { describe, it } from 'node:test';
import assert from 'node:assert';
import { __cloverClientTest } from '../../src/services/clover-client.js';

describe('Clover client environment selection', () => {
  it('uses the stored restaurant Clover environment for API base URLs', () => {
    assert.strictEqual(
      __cloverClientTest.getCloverPlatformApiBaseUrl({ clover_environment: 'sandbox' }),
      'https://apisandbox.dev.clover.com',
    );
    assert.strictEqual(
      __cloverClientTest.getCloverEcomApiBaseUrl({ clover_environment: 'sandbox' }),
      'https://scl-sandbox.dev.clover.com',
    );
    assert.strictEqual(
      __cloverClientTest.getCloverPlatformApiBaseUrl({ clover_environment: 'production' }),
      'https://api.clover.com',
    );
  });

  it('falls back to deployment environment when restaurant config has no Clover environment', () => {
    const originalEnv = process.env.CLOVER_ENVIRONMENT;
    process.env.CLOVER_ENVIRONMENT = 'production';

    assert.strictEqual(__cloverClientTest.getCloverEnvironment({}), 'production');
    assert.strictEqual(
      __cloverClientTest.getCloverPlatformApiBaseUrl({}),
      'https://api.clover.com',
    );
    process.env.CLOVER_ENVIRONMENT = originalEnv;
  });
});
