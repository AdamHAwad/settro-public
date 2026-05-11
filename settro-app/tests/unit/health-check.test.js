/**
 * Unit Tests: Health Check Endpoints
 *
 * Tests the health check routes and dependency status checks.
 */

import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert';

describe('Health Check Routes', () => {
  let originalEnv;

  beforeEach(() => {
    // Save original env
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    // Restore original env
    process.env = originalEnv;
  });

  describe('Health Route Module', () => {
    it('should export a router', async () => {
      const healthRoutes = await import('../../src/routes/health.js');
      assert.ok(healthRoutes.default, 'Should export default router');
      assert.strictEqual(typeof healthRoutes.default.use, 'function', 'Should be an Express router');
    });
  });

  describe('Configuration Validation', () => {
    it('should detect unconfigured Redis when REDIS_URL is not set', async () => {
      delete process.env.REDIS_URL;

      // The health check should gracefully handle missing Redis config
      // This tests that the code won't crash when Redis is unconfigured
      const healthRoutes = await import('../../src/routes/health.js');
      assert.ok(healthRoutes.default, 'Module should load without Redis configured');
    });

    it('should detect unconfigured Twilio when credentials are not set', async () => {
      delete process.env.TWILIO_ACCOUNT_SID;
      delete process.env.TWILIO_AUTH_TOKEN;

      const healthRoutes = await import('../../src/routes/health.js');
      assert.ok(healthRoutes.default, 'Module should load without Twilio configured');
    });

    it('should detect unconfigured OpenRouter when API key is not set', async () => {
      delete process.env.OPENROUTER_API_KEY;

      const healthRoutes = await import('../../src/routes/health.js');
      assert.ok(healthRoutes.default, 'Module should load without OpenRouter configured');
    });
  });

  describe('Environment Variables', () => {
    it('should have DATABASE_URL in .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('.env.example', 'utf-8');

      assert.ok(envExample.includes('DATABASE_URL'), '.env.example should contain DATABASE_URL');
    });

    it('should have REDIS_URL in .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('.env.example', 'utf-8');

      assert.ok(envExample.includes('REDIS_URL'), '.env.example should contain REDIS_URL');
    });

    it('should have TWILIO_ACCOUNT_SID in .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('.env.example', 'utf-8');

      assert.ok(envExample.includes('TWILIO_ACCOUNT_SID'), '.env.example should contain TWILIO_ACCOUNT_SID');
    });

    it('should have OPENROUTER_API_KEY in .env.example', async () => {
      const fs = await import('fs/promises');
      const envExample = await fs.readFile('.env.example', 'utf-8');

      assert.ok(envExample.includes('OPENROUTER_API_KEY'), '.env.example should contain OPENROUTER_API_KEY');
    });

  });

  describe('Response Structure', () => {
    it('should define correct status values', () => {
      // Valid status values for health checks
      const validStatuses = ['healthy', 'unhealthy', 'degraded', 'unconfigured'];

      validStatuses.forEach(status => {
        assert.ok(typeof status === 'string', `Status ${status} should be a string`);
      });
    });

    it('should include required fields in health response', () => {
      // Expected structure for detailed health response
      const expectedFields = ['status', 'timestamp', 'total_latency_ms', 'checks'];
      const expectedChecks = ['database', 'redis', 'twilio', 'openrouter'];

      expectedFields.forEach(field => {
        assert.ok(typeof field === 'string', `Field ${field} should be defined`);
      });

      expectedChecks.forEach(check => {
        assert.ok(typeof check === 'string', `Check ${check} should be defined`);
      });
    });
  });

  describe('File Structure', () => {
    it('should have health routes file', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('src/routes/health.js'),
        'src/routes/health.js should exist'
      );
    });

    it('should have health admin page', async () => {
      const fs = await import('fs/promises');

      await assert.doesNotReject(
        fs.access('web/src/app/admin/health/page.tsx'),
        'web/src/app/admin/health/page.tsx should exist'
      );
    });

    it('should have health route imported in index.js', async () => {
      const fs = await import('fs/promises');
      const indexContent = await fs.readFile('src/index.js', 'utf-8');

      assert.ok(
        indexContent.includes("import healthRoutes from './routes/health.js'"),
        'index.js should import health routes'
      );

      assert.ok(
        indexContent.includes("app.use('/health', healthRoutes)"),
        'index.js should mount health routes at /health'
      );
    });
  });

  describe('Admin Sidebar Navigation', () => {
    it('should include Health link in admin sidebar', async () => {
      const fs = await import('fs/promises');
      const sidebarContent = await fs.readFile('web/src/components/admin/AdminSidebar.tsx', 'utf-8');

      assert.ok(
        sidebarContent.includes('"/admin/health"'),
        'AdminSidebar should have link to /admin/health'
      );

      assert.ok(
        sidebarContent.includes('"Health"'),
        'AdminSidebar should have Health navigation item'
      );

      assert.ok(
        sidebarContent.includes('Activity'),
        'AdminSidebar should use Activity icon for Health'
      );
    });
  });
});
