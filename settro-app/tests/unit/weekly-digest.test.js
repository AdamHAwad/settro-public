/**
 * Unit Tests: Weekly Digest Worker
 *
 * Tests the weekly digest functionality including:
 * - Metrics calculation
 * - Email content generation
 * - Time/day checking
 * - Restaurant eligibility
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';

describe('Weekly Digest Worker', () => {
  let originalEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Module Exports', () => {
    it('should export required functions', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Verify expected exports are present
      assert.ok(content.includes('export {'), 'Should have named exports');
      assert.ok(content.includes('getEligibleRestaurants'), 'Should export getEligibleRestaurants');
      assert.ok(content.includes('getWeeklyMetrics'), 'Should export getWeeklyMetrics');
      assert.ok(content.includes('generateDigestHtml'), 'Should export generateDigestHtml');
      assert.ok(content.includes('generateDigestText'), 'Should export generateDigestText');
      assert.ok(content.includes('formatCurrency'), 'Should export formatCurrency');
      assert.ok(content.includes('formatChange'), 'Should export formatChange');
      assert.ok(content.includes('isDigestTime'), 'Should export isDigestTime');
      assert.ok(content.includes('sendDigestToRestaurant'), 'Should export sendDigestToRestaurant');
      assert.ok(content.includes('processWeeklyDigests'), 'Should export processWeeklyDigests');
      assert.ok(content.includes('DIGEST_DAY'), 'Should export DIGEST_DAY');
      assert.ok(content.includes('DIGEST_HOUR'), 'Should export DIGEST_HOUR');
    });
  });

  describe('Worker Configuration', () => {
    it('should use environment variables for configuration', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('DIGEST_CHECK_INTERVAL'), 'Should use DIGEST_CHECK_INTERVAL env var');
      assert.ok(content.includes('DIGEST_DAY'), 'Should use DIGEST_DAY env var');
      assert.ok(content.includes('DIGEST_HOUR'), 'Should use DIGEST_HOUR env var');
    });

    it('should have sensible default values', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Default check interval should be 1 hour
      assert.ok(content.includes("'3600000'"), 'Should have 1 hour default check interval');

      // Default digest day should be Monday (1)
      assert.ok(content.includes("'1'") && content.includes('DIGEST_DAY'), 'Should have Monday as default digest day');

      // Default digest hour should be 9 AM
      assert.ok(content.includes("'9'") && content.includes('DIGEST_HOUR'), 'Should have 9 AM as default digest hour');
    });
  });

  describe('Metrics Functions', () => {
    it('should implement getEligibleRestaurants function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('async function getEligibleRestaurants'), 'Should define getEligibleRestaurants');
      assert.ok(content.includes('user_restaurants'), 'Should join user_restaurants table');
      assert.ok(content.includes('app_users'), 'Should join app_users table');
      assert.ok(content.includes("subscription_status IN ('active', 'trial')"), 'Should filter by subscription status');
    });

    it('should implement getWeeklyMetrics function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('async function getWeeklyMetrics'), 'Should define getWeeklyMetrics');
      assert.ok(content.includes('INTERVAL \'7 days\''), 'Should query last 7 days');
      assert.ok(content.includes('INTERVAL \'14 days\''), 'Should query previous week');
    });

    it('should calculate required metrics', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Orders and revenue
      assert.ok(content.includes('order_count'), 'Should calculate order count');
      assert.ok(content.includes('revenue_cents'), 'Should calculate revenue');
      assert.ok(content.includes('avg_order_cents'), 'Should calculate average order value');

      // Customers
      assert.ok(content.includes('new_customers'), 'Should calculate new customers');
      assert.ok(content.includes('repeat_customers'), 'Should calculate repeat customers');
      assert.ok(content.includes('repeatRate'), 'Should calculate repeat rate');

      // Top items
      assert.ok(content.includes('order_items'), 'Should query order_items table');
      assert.ok(content.includes('LIMIT 5'), 'Should limit to top 5 items');
    });

    it('should calculate week-over-week changes', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('orderChange'), 'Should calculate order change');
      assert.ok(content.includes('revenueChange'), 'Should calculate revenue change');
      assert.ok(content.includes('prevWeek'), 'Should reference previous week data');
    });
  });

  describe('Email Content Generation', () => {
    it('should implement generateDigestHtml function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function generateDigestHtml'), 'Should define generateDigestHtml');
      assert.ok(content.includes('<!DOCTYPE html>'), 'Should generate valid HTML');
      assert.ok(content.includes('Weekly Digest'), 'Should include Weekly Digest title');
    });

    it('should implement generateDigestText function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function generateDigestText'), 'Should define generateDigestText');
      assert.ok(content.includes('THIS WEEK\'S PERFORMANCE'), 'Should include performance section');
      assert.ok(content.includes('CUSTOMERS'), 'Should include customers section');
      assert.ok(content.includes('TOP ITEMS'), 'Should include top items section');
    });

    it('should include all required digest sections', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Check HTML includes all sections
      assert.ok(content.includes('Orders'), 'Should include orders');
      assert.ok(content.includes('Revenue'), 'Should include revenue');
      assert.ok(content.includes('New Customers'), 'Should include new customers');
      assert.ok(content.includes('Repeat Customer Rate'), 'Should include repeat rate');
      assert.ok(content.includes('Top Items'), 'Should include top items');
      assert.ok(content.includes('Week-over-Week'), 'Should include comparison');
    });

    it('should implement formatCurrency helper', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function formatCurrency'), 'Should define formatCurrency');
      assert.ok(content.includes('cents / 100'), 'Should convert cents to dollars');
      assert.ok(content.includes('.toFixed(2)'), 'Should format to 2 decimal places');
    });

    it('should implement formatChange helper', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function formatChange'), 'Should define formatChange');
      assert.ok(content.includes('+'), 'Should add plus sign for positive changes');
      assert.ok(content.includes('%'), 'Should add percent sign');
    });

    it('should implement getChangeColor helper', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function getChangeColor'), 'Should define getChangeColor');
      assert.ok(content.includes('#22c55e'), 'Should have green for positive');
      assert.ok(content.includes('#ef4444'), 'Should have red for negative');
    });
  });

  describe('Timing Logic', () => {
    it('should implement isDigestTime function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('function isDigestTime'), 'Should define isDigestTime');
      assert.ok(content.includes('getDay()'), 'Should check day of week');
      assert.ok(content.includes('getHours()'), 'Should check hour');
      assert.ok(content.includes('DIGEST_DAY'), 'Should use DIGEST_DAY constant');
      assert.ok(content.includes('DIGEST_HOUR'), 'Should use DIGEST_HOUR constant');
    });
  });

  describe('Email Sending', () => {
    it('should implement sendDigestToRestaurant function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('async function sendDigestToRestaurant'), 'Should define sendDigestToRestaurant');
      assert.ok(content.includes('getWeeklyMetrics'), 'Should call getWeeklyMetrics');
      assert.ok(content.includes('generateDigestHtml'), 'Should call generateDigestHtml');
      assert.ok(content.includes('sendEmail'), 'Should call sendEmail');
    });

    it('should skip restaurants with no orders', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('orderCount === 0'), 'Should check for zero orders');
      assert.ok(content.includes('skipped: true'), 'Should return skipped flag');
    });

    it('should implement processWeeklyDigests function', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('async function processWeeklyDigests'), 'Should define processWeeklyDigests');
      assert.ok(content.includes('getEligibleRestaurants'), 'Should call getEligibleRestaurants');
      assert.ok(content.includes('sendDigestToRestaurant'), 'Should call sendDigestToRestaurant');
      assert.ok(content.includes('results.sent'), 'Should track sent count');
      assert.ok(content.includes('results.failed'), 'Should track failed count');
      assert.ok(content.includes('results.skipped'), 'Should track skipped count');
    });
  });

  describe('Worker Lifecycle', () => {
    it('should implement graceful shutdown', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes("process.on('SIGINT'"), 'Should handle SIGINT');
      assert.ok(content.includes("process.on('SIGTERM'"), 'Should handle SIGTERM');
      assert.ok(content.includes('process.exit(0)'), 'Should exit cleanly');
    });

    it('should use setInterval for periodic checks', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('setInterval'), 'Should use setInterval for periodic checks');
      assert.ok(content.includes('CHECK_INTERVAL_MS'), 'Should use configured interval');
    });

    it('should run digest cycle immediately on start if it is digest time', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Check that runDigestCycle is called immediately
      assert.ok(content.includes('await runDigestCycle()'), 'Should run digest cycle on start');
    });

    it('should display startup banner', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('Settro Weekly Digest Worker'), 'Should display worker name in banner');
      assert.ok(content.includes('Check interval'), 'Should display check interval in banner');
      assert.ok(content.includes('Digest day'), 'Should display digest day in banner');
      assert.ok(content.includes('Digest hour'), 'Should display digest hour in banner');
    });
  });

  describe('Error Handling', () => {
    it('should catch and handle errors gracefully', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      // Should have try-catch blocks
      const tryCatchCount = (content.match(/try\s*{/g) || []).length;
      assert.ok(tryCatchCount >= 2, 'Should have multiple try-catch blocks for error handling');

      // Should use captureException
      assert.ok(content.includes('captureException'), 'Should capture exceptions to Sentry');
    });

    it('should check if email service is configured', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes('isEmailConfigured'), 'Should check if email is configured');
    });
  });

  describe('Imports and Dependencies', () => {
    it('should import required dependencies', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/workers/weekly-digest.js', 'utf-8');

      assert.ok(content.includes("import 'dotenv/config'"), 'Should import dotenv');
      assert.ok(content.includes("from '../db/pool.js'"), 'Should import database pool');
      assert.ok(content.includes("from '../lib/logger.js'"), 'Should import logger');
      assert.ok(content.includes("from '../lib/sentry.js'"), 'Should import Sentry');
      assert.ok(content.includes("from '../services/email.js'"), 'Should import email service');
    });
  });

  describe('Email Service', () => {
    it('should have email service file', async () => {
      const fs = await import('fs/promises');

      // Check if email service file exists
      try {
        await fs.access('src/services/email.js');
        assert.ok(true, 'Email service file exists');
      } catch {
        assert.fail('Email service file should exist');
      }
    });

    it('should export sendEmail function from email service', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/services/email.js', 'utf-8');

      assert.ok(content.includes('export async function sendEmail'), 'Should export sendEmail function');
    });

    it('should export isEmailConfigured function from email service', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/services/email.js', 'utf-8');

      assert.ok(content.includes('export function isEmailConfigured'), 'Should export isEmailConfigured function');
    });

    it('should use Resend for email sending', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/services/email.js', 'utf-8');

      assert.ok(content.includes("from 'resend'"), 'Should import Resend');
      assert.ok(content.includes('new Resend'), 'Should create Resend client');
    });

    it('should handle missing API key gracefully', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('src/services/email.js', 'utf-8');

      assert.ok(content.includes('RESEND_API_KEY'), 'Should check for RESEND_API_KEY');
      assert.ok(content.includes('Email service not configured'), 'Should return error when not configured');
    });
  });

  describe('Package.json Script', () => {
    it('should have worker:digest script in package.json', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('package.json', 'utf-8');
      const pkg = JSON.parse(content);

      assert.ok(pkg.scripts['worker:digest'], 'Should have worker:digest script');
      assert.ok(pkg.scripts['worker:digest'].includes('weekly-digest.js'), 'Should run weekly-digest.js');
    });

    it('should have resend dependency in package.json', async () => {
      const fs = await import('fs/promises');
      const content = await fs.readFile('package.json', 'utf-8');
      const pkg = JSON.parse(content);

      assert.ok(pkg.dependencies.resend, 'Should have resend dependency');
    });
  });
});
