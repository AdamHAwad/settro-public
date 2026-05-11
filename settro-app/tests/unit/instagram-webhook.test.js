/**
 * Unit Tests: Instagram Webhook Handler
 *
 * Tests the Instagram webhook verification and message processing.
 */

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import crypto from "crypto";

describe("Instagram Webhook Handler", () => {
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
    it("should have Facebook/Instagram env vars in web/.env.example", async () => {
      const fs = await import("fs/promises");
      const envExample = await fs.readFile("web/.env.example", "utf-8");

      assert.ok(
        envExample.includes("INSTAGRAM_CLIENT_ID"),
        ".env.example should declare INSTAGRAM_CLIENT_ID for native Instagram OAuth"
      );
      assert.ok(
        envExample.includes("INSTAGRAM_APP_SECRET"),
        ".env.example should declare INSTAGRAM_APP_SECRET for native Instagram OAuth"
      );
    });

    it("should not fall back to Facebook app id for native Instagram OAuth", async () => {
      const fs = await import("fs/promises");
      const configContent = await fs.readFile(
        "web/src/lib/meta-app-config.ts",
        "utf-8"
      );

      assert.ok(
        !configContent.includes("LEGACY_INSTAGRAM_CLIENT_ID"),
        "Instagram OAuth config should not use a hardcoded legacy client ID"
      );
      assert.ok(
        !configContent.includes("const facebookAppId = normalize(process.env.FACEBOOK_APP_ID)"),
        "Instagram OAuth config should not use FACEBOOK_APP_ID as client_id fallback"
      );
    });
  });

  describe("Webhook Route", () => {
    it("should have the webhook route file", async () => {
      const fs = await import("fs/promises");

      await assert.doesNotReject(
        fs.access("web/src/app/api/webhooks/instagram/route.ts"),
        "Instagram webhook route.ts should exist"
      );
    });

    it("should export GET and POST handlers", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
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
        object: "instagram",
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
        fs.readFile("web/src/app/api/webhooks/instagram/route.ts", "utf-8"),
        fs.readFile("web/src/app/api/webhooks/_shared/signature.ts", "utf-8"),
      ]);

      assert.ok(
        routeContent.includes("verifyInstagramSignature"),
        "Route should delegate signature verification to shared helper"
      );
      assert.ok(
        routeContent.includes("verifyLegacyMetaSignature"),
        "Route should support legacy SHA1 webhook signature verification"
      );
      assert.ok(
        routeContent.includes("getInstagramWebhookSecrets"),
        "Route should verify against all configured Meta app secrets"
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
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("hub.mode"),
        "Route should check hub.mode parameter"
      );
    });

    it("should check for hub.verify_token parameter", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("hub.verify_token"),
        "Route should check hub.verify_token parameter"
      );
    });

    it("should return hub.challenge on successful verification", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("hub.challenge"),
        "Route should return hub.challenge"
      );
    });
  });

  describe("Message Processing", () => {
    it("should handle incoming messages", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("event.message"),
        "Route should handle message events"
      );
      assert.ok(
        routeContent.includes("x-hub-signature"),
        "Route should read legacy x-hub-signature header when needed"
      );
    });

    it("should skip echo messages", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("is_echo"),
        "Route should check for echo messages"
      );
    });

    it("should skip deleted messages", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("is_deleted"),
        "Route should check for deleted messages"
      );
    });

    it("should use idempotency keys to prevent duplicate processing", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("idempotency_key") ||
          routeContent.includes("idempotencyKey"),
        "Route should use idempotency keys"
      );
      assert.ok(
        routeContent.includes("Failed to reserve Instagram message event"),
        "Route should reserve idempotency before creating conversations"
      );
      assert.ok(
        routeContent.includes("reserveEventError.code === \"23505\""),
        "Route should treat idempotency unique-conflicts as duplicates"
      );
    });
  });

  describe("Contact Management", () => {
    it("should get or create contacts for Instagram users", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("getOrCreateInstagramContact") ||
          routeContent.includes("instagram_user_id"),
        "Route should handle Instagram contact management"
      );
    });

    it("should recover from duplicate contact insert conflicts", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('error?.code === "23505"'),
        "Route should handle unique-constraint races for Instagram contacts"
      );
      assert.ok(
        routeContent.includes("Contact insert conflict"),
        "Route should log and recover from duplicate contact insert conflicts"
      );
    });

    it("should respect opted-out contacts", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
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
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("getOrCreateConversation"),
        "Route should have conversation management"
      );
    });

    it("should use instagram channel for conversations", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes('"instagram"') ||
          routeContent.includes("'instagram'"),
        "Route should use 'instagram' channel"
      );
    });
  });

  describe("Event Logging", () => {
    it("should log inbound Instagram events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("inbound_instagram"),
        "Route should log inbound_instagram events"
      );
    });

    it("should include message payload in events", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("payload"),
        "Route should include payload in events"
      );
    });
  });

  describe("Service Status Check", () => {
    it("should check restaurant service status", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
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
        "web/src/app/api/webhooks/instagram/route.ts",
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

    it("should check both instagram_account_id and instagram_business_account_id before forwarding", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("instagram_business_account_id"),
        "Route should check instagram_business_account_id fallback before forwarding"
      );
    });
  });

  describe("Type Definitions", () => {
    it("should define InstagramWebhookPayload type", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("InstagramWebhookPayload"),
        "Route should define InstagramWebhookPayload type"
      );
    });

    it("should define InstagramMessagingEvent type", async () => {
      const fs = await import("fs/promises");
      const routeContent = await fs.readFile(
        "web/src/app/api/webhooks/instagram/route.ts",
        "utf-8"
      );

      assert.ok(
        routeContent.includes("InstagramMessagingEvent"),
        "Route should define InstagramMessagingEvent type"
      );
    });
  });
});
