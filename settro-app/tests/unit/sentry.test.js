/**
 * Unit Tests: Sentry Integration
 *
 * Tests the Sentry error monitoring configuration and utilities.
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';

describe('Sentry Integration', () => {
  let originalEnv;

  beforeEach(() => {
    // Save original env
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    // Restore original env
    process.env = originalEnv;
  });

  describe('Backend Sentry Module', () => {
    it('should export required functions', async () => {
      const sentry = await import('../../src/lib/sentry.js');

      assert.strictEqual(typeof sentry.initSentry, 'function');
      assert.strictEqual(typeof sentry.setupSentryErrorHandler, 'function');
      assert.strictEqual(typeof sentry.sentryErrorHandler, 'function');
      assert.strictEqual(typeof sentry.captureException, 'function');
      assert.strictEqual(typeof sentry.captureMessage, 'function');
      assert.strictEqual(typeof sentry.setUser, 'function');
      assert.strictEqual(typeof sentry.clearUser, 'function');
      assert.strictEqual(typeof sentry.addBreadcrumb, 'function');
      assert.strictEqual(typeof sentry.startSpan, 'function');
    });

    it('should skip initialization when SENTRY_DSN is not set', async () => {
      delete process.env.SENTRY_DSN;

      // Re-import to test initialization behavior
      const { initSentry } = await import('../../src/lib/sentry.js');

      // Should not throw when DSN is missing
      assert.doesNotThrow(() => initSentry());
    });

    it('should handle captureException without throwing', async () => {
      delete process.env.SENTRY_DSN;

      const { captureException } = await import('../../src/lib/sentry.js');
      const testError = new Error('Test error');

      // Should not throw even without Sentry initialized
      assert.doesNotThrow(() => captureException(testError, { context: 'test' }));
    });

    it('should handle captureMessage without throwing', async () => {
      delete process.env.SENTRY_DSN;

      const { captureMessage } = await import('../../src/lib/sentry.js');

      // Should not throw even without Sentry initialized
      assert.doesNotThrow(() => captureMessage('Test message', 'info'));
    });

    it('should handle setUser and clearUser without throwing', async () => {
      delete process.env.SENTRY_DSN;

      const { setUser, clearUser } = await import('../../src/lib/sentry.js');

      // Should not throw even without Sentry initialized
      assert.doesNotThrow(() => setUser({ id: '123', email: 'test@example.com' }));
      assert.doesNotThrow(() => clearUser());
    });

    it('should handle addBreadcrumb without throwing', async () => {
      delete process.env.SENTRY_DSN;

      const { addBreadcrumb } = await import('../../src/lib/sentry.js');

      // Should not throw even without Sentry initialized
      assert.doesNotThrow(() => addBreadcrumb({
        category: 'test',
        message: 'Test breadcrumb',
        level: 'info',
      }));
    });
  });

  describe('Environment Configuration', () => {
    it('should have SENTRY_DSN in backend .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('.env.example', 'utf-8');

      assert.ok(envExample.includes('SENTRY_DSN'), 'Backend .env.example should contain SENTRY_DSN');
    });

    it('should have NEXT_PUBLIC_SENTRY_DSN in frontend .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('web/.env.example', 'utf-8');

      assert.ok(envExample.includes('NEXT_PUBLIC_SENTRY_DSN'), 'Frontend .env.example should contain NEXT_PUBLIC_SENTRY_DSN');
      assert.ok(envExample.includes('SENTRY_AUTH_TOKEN'), 'Frontend .env.example should contain SENTRY_AUTH_TOKEN');
    });
  });

  describe('Frontend Sentry Configuration Files', () => {
    it('should have instrumentation-client.ts', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/instrumentation-client.ts'),
        'instrumentation-client.ts should exist'
      );
    });

    it('should have sentry.server.config.ts', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/sentry.server.config.ts'),
        'sentry.server.config.ts should exist'
      );
    });

    it('should have sentry.edge.config.ts', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/sentry.edge.config.ts'),
        'sentry.edge.config.ts should exist'
      );
    });

    it('should have instrumentation.ts', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/instrumentation.ts'),
        'instrumentation.ts should exist'
      );
    });

    it('should have global-error.tsx', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/src/app/global-error.tsx'),
        'global-error.tsx should exist'
      );
    });
  });

  describe('Documentation', () => {
    it('should have SENTRY_SETUP.md documentation', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('docs/setup/SENTRY_SETUP.md'),
        'SENTRY_SETUP.md should exist'
      );
    });

    it('should document all required environment variables', async () => {
      const fs = await import('fs/promises');
      const docs = await fs.readFile('docs/setup/SENTRY_SETUP.md', 'utf-8');

      assert.ok(docs.includes('NEXT_PUBLIC_SENTRY_DSN'), 'Docs should mention NEXT_PUBLIC_SENTRY_DSN');
      assert.ok(docs.includes('SENTRY_DSN'), 'Docs should mention SENTRY_DSN');
      assert.ok(docs.includes('SENTRY_AUTH_TOKEN'), 'Docs should mention SENTRY_AUTH_TOKEN');
      assert.ok(docs.includes('SENTRY_ENVIRONMENT'), 'Docs should mention SENTRY_ENVIRONMENT');
    });
  });
});
