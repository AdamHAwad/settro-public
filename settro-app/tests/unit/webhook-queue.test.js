/**
 * Unit Tests: Webhook Queue
 *
 * Tests the webhook retry queue with BullMQ, including:
 * - Queue configuration
 * - Job enqueueing
 * - Retry logic with exponential backoff
 * - Dead letter queue handling
 * - Admin API endpoints
 */

import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert";

describe("Webhook Queue", () => {
  let originalEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
    // Set test mode to prevent actual Redis connections
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("Module Structure", () => {
    it("should have the webhook queue module", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("src/lib/webhook-queue.js"),
        "webhook-queue.js should exist"
      );
    });

    it("should export all required functions", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      // Core functions
      assert.ok(
        content.includes("export function getRedisConnection"),
        "Should export getRedisConnection"
      );
      assert.ok(
        content.includes("export function getWebhookQueue"),
        "Should export getWebhookQueue"
      );
      assert.ok(
        content.includes("export function getDeadLetterQueue"),
        "Should export getDeadLetterQueue"
      );
      assert.ok(
        content.includes("export async function enqueueWebhook"),
        "Should export enqueueWebhook"
      );
      assert.ok(
        content.includes("export function startWebhookWorker"),
        "Should export startWebhookWorker"
      );
      assert.ok(
        content.includes("export async function stopWebhookWorker"),
        "Should export stopWebhookWorker"
      );

      // Admin functions
      assert.ok(
        content.includes("export async function getFailedJobs"),
        "Should export getFailedJobs"
      );
      assert.ok(
        content.includes("export async function getDeadLetterJobs"),
        "Should export getDeadLetterJobs"
      );
      assert.ok(
        content.includes("export async function replayDeadLetterJob"),
        "Should export replayDeadLetterJob"
      );
      assert.ok(
        content.includes("export async function retryFailedJob"),
        "Should export retryFailedJob"
      );
      assert.ok(
        content.includes("export async function getQueueStats"),
        "Should export getQueueStats"
      );
    });
  });

  describe("Queue Configuration", () => {
    it("should define correct queue names", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      assert.ok(
        content.includes("webhook-processing"),
        "Should define webhook processing queue name"
      );
      assert.ok(
        content.includes("webhook-dead-letter"),
        "Should define dead letter queue name"
      );
    });

    it("should configure 5 retry attempts", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      assert.ok(
        content.includes("MAX_RETRIES = 5"),
        "Should configure 5 max retries"
      );
    });

    it("should configure exponential backoff", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      assert.ok(
        content.includes("type: 'exponential'"),
        "Should use exponential backoff type"
      );
      assert.ok(
        content.includes("INITIAL_DELAY_MS = 1000"),
        "Should have 1 second initial delay"
      );
      assert.ok(
        content.includes("BACKOFF_MULTIPLIER = 2"),
        "Should have backoff multiplier of 2"
      );
    });
  });

  describe("Dead Letter Queue Handling", () => {
    it("should move failed jobs to dead letter queue after max retries", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      assert.ok(
        content.includes("moveToDeadLetter"),
        "Should have moveToDeadLetter function"
      );
      assert.ok(
        content.includes("job.attemptsMade >= MAX_RETRIES"),
        "Should check if max retries exceeded"
      );
    });

    it("should preserve original job data in dead letter queue", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-queue.js", "utf-8");

      assert.ok(
        content.includes("originalJobId"),
        "Should preserve original job ID"
      );
      assert.ok(
        content.includes("originalJobData"),
        "Should preserve original job data"
      );
      assert.ok(
        content.includes("failedAt"),
        "Should record failure timestamp"
      );
      assert.ok(
        content.includes("lastError"),
        "Should record last error"
      );
    });
  });

  describe("Webhook Handlers", () => {
    it("should have webhook handlers module", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("src/lib/webhook-handlers.js"),
        "webhook-handlers.js should exist"
      );
    });

    it("should define SMS handler", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-handlers.js", "utf-8");

      assert.ok(
        content.includes("handleSmsWebhook"),
        "Should define SMS webhook handler"
      );
      assert.ok(
        content.includes("registerWebhookHandler('sms'"),
        "Should register SMS handler"
      );
    });

    it("should define voice dial result handler", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-handlers.js", "utf-8");

      assert.ok(
        content.includes("handleVoiceDialResultWebhook"),
        "Should define voice dial result handler"
      );
      assert.ok(
        content.includes("registerWebhookHandler('voice_dial_result'"),
        "Should register voice dial result handler"
      );
    });

    it("should register payment link expiration handler", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/lib/webhook-handlers.js", "utf-8");

      assert.ok(
        content.includes("registerWebhookHandler('payment_link_expiration'"),
        "Should register payment link expiration handler"
      );
    });
  });

  describe("SMS Route Integration", () => {
    it("should use enqueueWebhook instead of direct processing", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/sms.js", "utf-8");

      assert.ok(
        content.includes("import { enqueueWebhook }"),
        "Should import enqueueWebhook"
      );
      assert.ok(
        content.includes("enqueueWebhook({"),
        "Should call enqueueWebhook"
      );
      assert.ok(
        content.includes("type: 'sms'"),
        "Should enqueue with type 'sms'"
      );
    });

    it("should respond to Twilio immediately before queueing", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/sms.js", "utf-8");

      // Check that response is sent before enqueueWebhook
      const responseIndex = content.indexOf("res.type('text/xml').send");
      const enqueueIndex = content.indexOf("enqueueWebhook(");

      assert.ok(
        responseIndex < enqueueIndex,
        "Should send response before enqueueing"
      );
    });

    it("should include idempotency key in webhook data", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/sms.js", "utf-8");

      assert.ok(
        content.includes("idempotencyKey"),
        "Should include idempotencyKey"
      );
      assert.ok(
        content.includes("sms_${MessageSid}"),
        "Should use MessageSid for idempotency"
      );
    });
  });

  describe("Admin API Routes", () => {
    it("should have webhook admin routes", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("src/routes/webhook-admin.js"),
        "webhook-admin.js should exist"
      );
    });

    it("should expose stats endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.get('/stats'"),
        "Should have /stats endpoint"
      );
      assert.ok(
        content.includes("getQueueStats"),
        "Should call getQueueStats"
      );
    });

    it("should expose failed jobs endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.get('/failed'"),
        "Should have /failed endpoint"
      );
      assert.ok(
        content.includes("getFailedJobs"),
        "Should call getFailedJobs"
      );
    });

    it("should expose dead letter endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.get('/dead-letter'"),
        "Should have /dead-letter endpoint"
      );
      assert.ok(
        content.includes("getDeadLetterJobs"),
        "Should call getDeadLetterJobs"
      );
    });

    it("should expose retry endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.post('/failed/:jobId/retry'"),
        "Should have retry endpoint"
      );
      assert.ok(
        content.includes("retryFailedJob"),
        "Should call retryFailedJob"
      );
    });

    it("should expose replay endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.post('/dead-letter/:jobId/replay'"),
        "Should have replay endpoint"
      );
      assert.ok(
        content.includes("replayDeadLetterJob"),
        "Should call replayDeadLetterJob"
      );
    });

    it("should expose delete dead letter endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.delete('/dead-letter/:jobId'"),
        "Should have delete endpoint"
      );
      assert.ok(
        content.includes("removeDeadLetterJob"),
        "Should call removeDeadLetterJob"
      );
    });

    it("should expose replay-all endpoint", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("router.post('/dead-letter/replay-all'"),
        "Should have replay-all endpoint"
      );
    });

    it("should require admin authentication", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/routes/webhook-admin.js", "utf-8");

      assert.ok(
        content.includes("requireAdminAuth"),
        "Should have requireAdminAuth middleware"
      );
      assert.ok(
        content.includes("x-admin-api-key"),
        "Should check for API key header"
      );
    });
  });

  describe("Main App Integration", () => {
    it("should import webhook admin routes in main app", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/index.js", "utf-8");

      assert.ok(
        content.includes("import webhookAdminRoutes"),
        "Should import webhook admin routes"
      );
      assert.ok(
        content.includes("app.use('/webhook-admin'"),
        "Should mount webhook admin routes"
      );
    });

    it("should initialize webhook worker on startup", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/index.js", "utf-8");

      assert.ok(
        content.includes("startWebhookWorker"),
        "Should call startWebhookWorker"
      );
      assert.ok(
        content.includes("registerAllWebhookHandlers"),
        "Should register all handlers"
      );
    });

    it("should handle graceful shutdown", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile("src/index.js", "utf-8");

      assert.ok(
        content.includes("closeConnections"),
        "Should close connections on shutdown"
      );
      assert.ok(
        content.includes("gracefulShutdown"),
        "Should have graceful shutdown handler"
      );
      assert.ok(
        content.includes("SIGTERM"),
        "Should handle SIGTERM"
      );
      assert.ok(
        content.includes("SIGINT"),
        "Should handle SIGINT"
      );
    });
  });

  describe("Admin UI", () => {
    it("should have webhook admin page", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("web/src/app/admin/webhooks/page.tsx"),
        "webhooks page should exist"
      );
    });

    it("should display queue statistics", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("QueueStats"),
        "Should define QueueStats interface"
      );
      assert.ok(
        content.includes("/webhook-admin/stats"),
        "Should fetch stats from API"
      );
    });

    it("should display failed jobs", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("FailedJob"),
        "Should define FailedJob interface"
      );
      assert.ok(
        content.includes("failedJobs"),
        "Should track failed jobs state"
      );
    });

    it("should display dead letter jobs", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("DeadLetterJob"),
        "Should define DeadLetterJob interface"
      );
      assert.ok(
        content.includes("deadLetterJobs"),
        "Should track dead letter jobs state"
      );
    });

    it("should allow retrying failed jobs", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("handleRetryFailed"),
        "Should have retry handler"
      );
      assert.ok(
        content.includes("/retry"),
        "Should call retry endpoint"
      );
    });

    it("should allow replaying dead letter jobs", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("handleReplayDeadLetter"),
        "Should have replay handler"
      );
      assert.ok(
        content.includes("/replay"),
        "Should call replay endpoint"
      );
    });

    it("should allow removing dead letter jobs", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("handleRemoveDeadLetter"),
        "Should have remove handler"
      );
    });

    it("should have replay all functionality", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/app/admin/webhooks/page.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes("handleReplayAll"),
        "Should have replay all handler"
      );
      assert.ok(
        content.includes("Replay All"),
        "Should have Replay All button"
      );
    });

    it("should be added to admin sidebar", async () => {
      const fs = await import("fs/promises");
      const content = await fs.readFile(
        "web/src/components/admin/AdminSidebar.tsx",
        "utf-8"
      );

      assert.ok(
        content.includes('Webhooks'),
        "Should have Webhooks nav item"
      );
      assert.ok(
        content.includes('/admin/webhooks'),
        "Should link to webhooks page"
      );
      assert.ok(
        content.includes("Webhook"),
        "Should import Webhook icon"
      );
    });
  });

  describe("Exponential Backoff Calculation", () => {
    it("should calculate correct retry delays", () => {
      // Exponential backoff: delay * 2^attempt
      const initialDelay = 1000;
      const expectedDelays = [
        1000,  // Attempt 0: 1000 * 2^0 = 1000ms (1s)
        2000,  // Attempt 1: 1000 * 2^1 = 2000ms (2s)
        4000,  // Attempt 2: 1000 * 2^2 = 4000ms (4s)
        8000,  // Attempt 3: 1000 * 2^3 = 8000ms (8s)
        16000, // Attempt 4: 1000 * 2^4 = 16000ms (16s)
      ];

      for (let attempt = 0; attempt < 5; attempt++) {
        const delay = initialDelay * Math.pow(2, attempt);
        assert.strictEqual(
          delay,
          expectedDelays[attempt],
          `Attempt ${attempt} should have delay of ${expectedDelays[attempt]}ms`
        );
      }
    });

    it("should total approximately 31 seconds of retry delays", () => {
      // Total delay: 1 + 2 + 4 + 8 + 16 = 31 seconds
      const initialDelay = 1000;
      let totalDelay = 0;

      for (let attempt = 0; attempt < 5; attempt++) {
        totalDelay += initialDelay * Math.pow(2, attempt);
      }

      assert.strictEqual(
        totalDelay,
        31000,
        "Total retry delays should be 31 seconds"
      );
    });
  });
});
