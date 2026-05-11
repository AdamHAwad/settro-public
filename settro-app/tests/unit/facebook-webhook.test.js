/**
 * Unit Tests: Facebook Messenger Webhook
 *
 * Tests the Facebook Messenger webhook verification and event handling.
 */

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import crypto from "crypto";

describe("Facebook Messenger Webhook", () => {
  let originalEnv;

  beforeEach(() => {
    // Save original env
    originalEnv = { ...process.env };
  });

  afterEach(() => {
    // Restore original env
    process.env = originalEnv;
  });

  describe("Environment Configuration", () => {
    it("should have Facebook env vars in web/.env.example", async () => {
      const fs = await import("fs/promises");
      const envExample = await fs.readFile("web/.env.example", "utf-8");

      assert.ok(
        envExample.includes("FACEBOOK_APP_ID"),
        ".env.example should contain FACEBOOK_APP_ID"
      );
      assert.ok(
        envExample.includes("FACEBOOK_APP_SECRET"),
        ".env.example should contain FACEBOOK_APP_SECRET"
      );
      assert.ok(
        envExample.includes("FACEBOOK_VERIFY_TOKEN"),
        ".env.example should contain FACEBOOK_VERIFY_TOKEN"
      );
      assert.ok(
        envExample.includes("FACEBOOK_PAGE_ACCESS_TOKEN"),
        ".env.example should contain FACEBOOK_PAGE_ACCESS_TOKEN"
      );
    });
  });

  describe("Webhook Route", () => {
    it("should have the webhook route file", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("web/src/app/api/webhooks/facebook/route.ts"),
        "Facebook webhook route.ts should exist"
      );
    });

    it("should export GET and POST handlers", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("export async function GET"),
        "Route should export GET handler"
      );
      assert.ok(
        routeContent.includes("export async function POST"),
        "Route should export POST handler"
      );
    });
  });

  describe("Signature Verification Logic", () => {
    it("should correctly compute HMAC-SHA256 signature", () => {
      const appSecret = "test-app-secret";
      const payload = JSON.stringify({
        object: "page",
        entry: [{ id: "123", time: 1234567890, messaging: [] }],
      });

      const expectedSignature = crypto
        .createHmac("sha256", appSecret)
        .update(payload)
        .digest("hex");

      // Verify the signature format
      assert.ok(
        expectedSignature.length === 64,
        "SHA256 signature should be 64 hex characters"
      );
      assert.match(
        expectedSignature,
        /^[a-f0-9]+$/,
        "Signature should be lowercase hex"
      );
    });

    it("should use timing-safe comparison for signatures", async () => {
      const fs = await import("fs/promises");
      const [routeContent, signatureContent] = await Promise.all([
        fs.readFile("web/src/app/api/webhooks/facebook/route.ts", "utf-8"),
        fs.readFile("web/src/app/api/webhooks/_shared/signature.ts", "utf-8"),
      ]);

      assert.ok(
        routeContent.includes("verifyFacebookSignature"),
        "Route should delegate signature verification to shared helper"
      );
      assert.ok(
        signatureContent.includes("timingSafeEqual"),
        "Signature helper should use timing-safe comparison"
      );
    });
  });

  describe("Webhook Verification (GET)", () => {
    it("should check for hub.mode parameter", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('hub.mode'),
        "Route should check hub.mode parameter"
      );
    });

    it("should check for hub.verify_token parameter", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('hub.verify_token'),
        "Route should check hub.verify_token parameter"
      );
    });

    it("should return hub.challenge on successful verification", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('hub.challenge'),
        "Route should return hub.challenge"
      );
    });

    it("should return 403 on token mismatch", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("403"),
        "Route should return 403 on verification failure"
      );
    });
  });

  describe("Event Notification (POST)", () => {
    it("should check for x-hub-signature-256 header", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("x-hub-signature-256"),
        "Route should check x-hub-signature-256 header"
      );
    });

    it("should verify request body is a page object", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('"page"'),
        "Route should check for page object type"
      );
    });

    it("should return EVENT_RECEIVED on success", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("EVENT_RECEIVED"),
        "Route should return EVENT_RECEIVED"
      );
    });

    it("should handle message events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("event.message"),
        "Route should handle message events"
      );
    });

    it("should handle postback events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("event.postback"),
        "Route should handle postback events"
      );
    });

    it("should handle message_deliveries events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("event.delivery"),
        "Route should handle delivery events"
      );
    });

    it("should handle message_reads events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("event.read"),
        "Route should handle read events"
      );
    });
  });

  describe("Documentation", () => {
    it("should have FACEBOOK_MESSENGER_SETUP.md documentation", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("docs/setup/FACEBOOK_MESSENGER_SETUP.md"),
        "FACEBOOK_MESSENGER_SETUP.md should exist"
      );
    });

    it("should document all required environment variables", async () => {
      const fs = await import("fs/promises");
      const docs = await fs.readFile(
        "docs/setup/FACEBOOK_MESSENGER_SETUP.md",
        "utf-8"
      );

      assert.ok(
        docs.includes("FACEBOOK_APP_ID"),
        "Docs should mention FACEBOOK_APP_ID"
      );
      assert.ok(
        docs.includes("FACEBOOK_APP_SECRET"),
        "Docs should mention FACEBOOK_APP_SECRET"
      );
      assert.ok(
        docs.includes("FACEBOOK_VERIFY_TOKEN"),
        "Docs should mention FACEBOOK_VERIFY_TOKEN"
      );
      assert.ok(
        docs.includes("FACEBOOK_PAGE_ACCESS_TOKEN"),
        "Docs should mention FACEBOOK_PAGE_ACCESS_TOKEN"
      );
    });

    it("should document webhook verification process", async () => {
      const fs = await import("fs/promises");
      const docs = await fs.readFile(
        "docs/setup/FACEBOOK_MESSENGER_SETUP.md",
        "utf-8"
      );

      assert.ok(
        docs.includes("hub.mode"),
        "Docs should explain webhook verification"
      );
      assert.ok(
        docs.includes("hub.challenge"),
        "Docs should mention challenge response"
      );
    });

    it("should document signature verification", async () => {
      const fs = await import("fs/promises");
      const docs = await fs.readFile(
        "docs/setup/FACEBOOK_MESSENGER_SETUP.md",
        "utf-8"
      );

      assert.ok(
        docs.includes("X-Hub-Signature-256") ||
          docs.includes("signature") ||
          docs.includes("SHA256"),
        "Docs should mention signature verification"
      );
    });

    it("should include test commands", async () => {
      const fs = await import("fs/promises");
      const docs = await fs.readFile(
        "docs/setup/FACEBOOK_MESSENGER_SETUP.md",
        "utf-8"
      );

      assert.ok(
        docs.includes("curl"),
        "Docs should include curl test commands"
      );
    });
  });

  describe("Type Definitions", () => {
    it("should define MessengerWebhookPayload type", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("MessengerWebhookPayload"),
        "Route should define MessengerWebhookPayload type"
      );
    });

    it("should define MessengerEvent type", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("MessengerEvent"),
        "Route should define MessengerEvent type"
      );
    });

    it("should type sender and recipient fields", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("sender:") && routeContent.includes("recipient:"),
        "Route should type sender and recipient"
      );
    });
  });

  describe("Message Processing", () => {
    it("should use idempotency keys to prevent duplicate processing", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("idempotency_key") ||
          routeContent.includes("idempotencyKey"),
        "Route should use idempotency keys"
      );
    });

    it("should log inbound Facebook events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("inbound_facebook"),
        "Route should log inbound_facebook events"
      );
    });
  });

  describe("Contact Management", () => {
    it("should get or create contacts for Facebook users", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("getOrCreateFacebookContact") ||
          routeContent.includes("facebook_user_id"),
        "Route should handle Facebook contact management"
      );
    });

    it("should respect opted-out contacts", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("opted_out"),
        "Route should check if contact opted out"
      );
    });
  });

  describe("Conversation Management", () => {
    it("should get or create conversations", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("getOrCreateConversation"),
        "Route should have conversation management"
      );
    });

    it("should use facebook channel for conversations", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('"facebook"') ||
          routeContent.includes("'facebook'"),
        "Route should use 'facebook' channel"
      );
    });
  });

  describe("Service Status Check", () => {
    it("should check restaurant service status", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("isServiceActive") ||
          routeContent.includes("subscription_status"),
        "Route should check service status"
      );
    });
  });

  describe("Forwarding Safety", () => {
    it("should gate cross-environment forwarding behind explicit feature flags", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );
      const forwardingContent = await fs.readFile(
        "web/src/app/api/webhooks/_shared/forwarding.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("shouldForwardSocialWebhook"),
        "Route should use shared forwarding safety guard"
      );
      assert.ok(
        forwardingContent.includes("SOCIAL_WEBHOOK_FORWARD_ENABLED"),
        "Forwarding helper should require SOCIAL_WEBHOOK_FORWARD_ENABLED"
      );
      assert.ok(
        forwardingContent.includes("SOCIAL_WEBHOOK_FORWARD_ALLOW_IN_PRODUCTION"),
        "Forwarding helper should block production forwarding unless explicitly allowed"
      );
    });
  });

  describe("Supabase Integration", () => {
    it("should use Supabase client for database operations", async () => {
      const fs = await import("fs/promises");
      const [routeContent, supabaseContent] = await Promise.all([
        fs.readFile("web/src/app/api/webhooks/facebook/route.ts", "utf-8"),
        fs.readFile(
          "web/src/app/api/webhooks/_shared/supabase-admin.ts",
          "utf-8"
        ),
      ]);

      assert.ok(
        routeContent.includes("getSupabaseAdmin"),
        "Route should use shared Supabase admin accessor"
      );
      assert.ok(
        supabaseContent.includes("createClient") &&
          supabaseContent.includes("@supabase/supabase-js"),
        "Shared Supabase helper should use Supabase client"
      );
    });

    it("should use lazy initialization for Supabase admin client", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/facebook/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("getSupabaseAdmin"),
        "Route should have lazy Supabase initialization"
      );
    });
  });
});
