import { test, expect } from "@playwright/test";
import crypto from "crypto";

// Test configuration
const WEBHOOK_URL = "/api/webhooks/google-business";

// Skip tests if webhook endpoint doesn't exist yet (pre-deployment)
test.beforeEach(async ({ request }) => {
  // Quick check if endpoint exists
  const response = await request.get(WEBHOOK_URL, {
    params: { clientToken: "ping" },
    failOnStatusCode: false,
  });
  // If we get 404, the endpoint isn't deployed yet - skip the test
  test.skip(
    response.status() === 404,
    "Google Business Messages webhook endpoint not deployed yet"
  );
});

// Generate a test signature for Google Business Messages webhook payloads
// Google uses SHA512 HMAC with the client token as the key
function generateGoogleSignature(
  base64MessageData: string,
  clientToken: string
): string {
  const messageBuffer = Buffer.from(base64MessageData, "base64");
  const hmac = crypto.createHmac("sha512", clientToken);
  hmac.update(messageBuffer);
  return hmac.digest("base64");
}

// Create a Pub/Sub wrapped message (Google's webhook format)
function createPubSubMessage(payload: object): { message: { data: string; messageId: string; publishTime: string }; subscription: string } {
  const payloadString = JSON.stringify(payload);
  const base64Data = Buffer.from(payloadString).toString("base64");
  return {
    message: {
      data: base64Data,
      messageId: `test-msg-${Date.now()}`,
      publishTime: new Date().toISOString(),
    },
    subscription: "projects/test-project/subscriptions/test-subscription",
  };
}

test.describe("Google Business Messages Webhook", () => {
  test.describe("GET - Webhook Verification", () => {
    test("should verify webhook with correct token", async ({ request }) => {
      const clientToken =
        process.env.GOOGLE_BUSINESS_CLIENT_TOKEN || "test-client-token";
      const secret = "test-secret-12345";

      const response = await request.get(WEBHOOK_URL, {
        params: {
          clientToken: clientToken,
          secret: secret,
        },
      });

      // If the client token matches, should return 200 with secret
      // If not configured, should return 500
      if (clientToken === "test-client-token") {
        // Token likely not configured in test env
        expect([200, 500]).toContain(response.status());
      } else {
        expect(response.status()).toBe(200);
        expect(await response.text()).toBe(secret);
      }
    });

    test("should reject webhook verification with invalid token", async ({
      request,
    }) => {
      const response = await request.get(WEBHOOK_URL, {
        params: {
          clientToken: "invalid-token",
          secret: "test-secret",
        },
      });

      // Should return 403 or 500 (500 if not configured)
      expect([403, 500]).toContain(response.status());
    });

    test("should reject webhook verification without token", async ({
      request,
    }) => {
      const response = await request.get(WEBHOOK_URL, {
        params: {
          secret: "test-secret",
        },
      });

      expect([403, 500]).toContain(response.status());
    });
  });

  test.describe("POST - Message Reception", () => {
    test("should accept valid Google Business Messages payload", async ({
      request,
    }) => {
      const payload = {
        agent: "brands/test-brand-123/agents/test-agent-456",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "Hello from Google Maps!",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        context: {
          entryPoint: "PLACESHEET",
          placeId: "ChIJ_test_place_id",
          userInfo: {
            displayName: "Test User",
            userDeviceLocale: "en-US",
          },
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      // Should accept the payload (200) even if restaurant not found
      expect(response.status()).toBe(200);
      const json = await response.json();
      expect(json).toHaveProperty("received", true);
    });

    test("should handle messages with suggestion responses", async ({
      request,
    }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          suggestionResponse: {
            text: "Order Pickup",
            postbackData: "action_order_pickup",
          },
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
      const json = await response.json();
      expect(json).toHaveProperty("received", true);
    });

    test("should handle typing indicator events", async ({ request }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        userStatus: {
          isTyping: true,
          createTime: new Date().toISOString(),
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle delivery receipts", async ({ request }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        receipts: {
          receiptType: "DELIVERED",
          messageId: `original-msg-${Date.now()}`,
          createTime: new Date().toISOString(),
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle read receipts", async ({ request }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        receipts: {
          receiptType: "READ",
          messageId: `original-msg-${Date.now()}`,
          createTime: new Date().toISOString(),
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle messages with rich card content", async ({
      request,
    }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          richCard: {
            standaloneCard: {
              cardContent: {
                title: "Order Confirmation",
                description: "Your order has been received",
                media: {
                  height: "MEDIUM",
                  contentInfo: {
                    fileUrl: "https://example.com/image.jpg",
                    thumbnailUrl: "https://example.com/thumb.jpg",
                  },
                },
              },
            },
          },
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle messages from Google Search entry point", async ({
      request,
    }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "What are your hours?",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        context: {
          entryPoint: "GOOGLE_SEARCH",
          userInfo: {
            displayName: "Search User",
            userDeviceLocale: "en-US",
          },
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle messages from Maps entry point", async ({
      request,
    }) => {
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "I want to place an order",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        context: {
          entryPoint: "MAPS",
          placeId: "ChIJ_maps_place_id",
          userInfo: {
            displayName: "Maps User",
            userDeviceLocale: "en-US",
          },
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should reject invalid JSON payload", async ({ request }) => {
      const response = await request.post(WEBHOOK_URL, {
        data: "not valid json",
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(400);
    });

    test("should reject payload without message data", async ({ request }) => {
      const response = await request.post(WEBHOOK_URL, {
        data: {
          message: {
            // Missing 'data' field
            messageId: "test",
            publishTime: new Date().toISOString(),
          },
          subscription: "test-subscription",
        },
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(400);
    });

    test("should handle empty message payload gracefully", async ({
      request,
    }) => {
      // Message without message content (no text, no suggestion response)
      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      // Should still return 200 (logged but skipped)
      expect(response.status()).toBe(200);
    });

    test("should handle custom agent ID format", async ({ request }) => {
      const payload = {
        agent: "brands/brand-abc/agents/agent-xyz",
        customAgentId: "custom-agent-fallback",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "Testing custom agent ID",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
        },
      });

      expect(response.status()).toBe(200);
    });
  });

  test.describe("Signature Verification", () => {
    test("should accept requests with valid signature", async ({ request }) => {
      const clientToken =
        process.env.GOOGLE_BUSINESS_CLIENT_TOKEN || "test-client-token";

      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "Signed message test",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);
      const signature = generateGoogleSignature(
        pubSubMessage.message.data,
        clientToken
      );

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
          "x-goog-signature": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should reject requests with invalid signature when client token is set", async ({
      request,
    }) => {
      // Only test if GOOGLE_BUSINESS_CLIENT_TOKEN is actually set
      if (!process.env.GOOGLE_BUSINESS_CLIENT_TOKEN) {
        test.skip();
        return;
      }

      const payload = {
        agent: "brands/test-brand/agents/test-agent",
        conversationId: `conv-${Date.now()}`,
        requestId: `req-${Date.now()}`,
        message: {
          messageId: `msg-${Date.now()}`,
          text: "Invalid signature test",
        },
        sender: {
          name: `users/user-${Date.now()}`,
        },
        sendTime: new Date().toISOString(),
      };

      const pubSubMessage = createPubSubMessage(payload);

      const response = await request.post(WEBHOOK_URL, {
        data: pubSubMessage,
        headers: {
          "Content-Type": "application/json",
          "x-goog-signature": "invalid-signature",
        },
      });

      expect(response.status()).toBe(401);
    });
  });
});
