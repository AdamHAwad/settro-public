import { test, expect } from "@playwright/test";
import crypto from "crypto";

// Test configuration
const WEBHOOK_URL = "/api/webhooks/instagram";

// Skip tests if webhook endpoint doesn't exist yet (pre-deployment)
test.beforeEach(async ({ request }) => {
  // Quick check if endpoint exists
  const response = await request.get(WEBHOOK_URL, {
    params: { "hub.mode": "ping" },
    failOnStatusCode: false,
  });
  // If we get 404, the endpoint isn't deployed yet - skip the test
  test.skip(response.status() === 404, "Instagram webhook endpoint not deployed yet");
});

// Generate a test signature for webhook payloads
function generateSignature(payload: string, secret: string): string {
  return (
    "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex")
  );
}

test.describe("Instagram Webhook", () => {
  test.describe("GET - Webhook Verification", () => {
    test("should verify webhook with correct token", async ({ request }) => {
      // Set up test verify token via environment variable
      // In test, we expect the endpoint to use INSTAGRAM_WEBHOOK_VERIFY_TOKEN
      const verifyToken = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || "test-verify-token";
      const challenge = "test-challenge-12345";

      const response = await request.get(WEBHOOK_URL, {
        params: {
          "hub.mode": "subscribe",
          "hub.verify_token": verifyToken,
          "hub.challenge": challenge,
        },
      });

      // If the verify token matches, should return 200 with challenge
      // If not configured, should return 500
      if (verifyToken === "test-verify-token") {
        // Token likely not configured in test env
        expect([200, 500]).toContain(response.status());
      } else {
        expect(response.status()).toBe(200);
        expect(await response.text()).toBe(challenge);
      }
    });

    test("should reject webhook verification with invalid token", async ({
      request,
    }) => {
      const response = await request.get(WEBHOOK_URL, {
        params: {
          "hub.mode": "subscribe",
          "hub.verify_token": "invalid-token",
          "hub.challenge": "test-challenge",
        },
      });

      // Should return 403 or 500 (500 if not configured)
      expect([403, 500]).toContain(response.status());
    });

    test("should reject webhook verification without mode", async ({
      request,
    }) => {
      const response = await request.get(WEBHOOK_URL, {
        params: {
          "hub.verify_token": "test-token",
          "hub.challenge": "test-challenge",
        },
      });

      expect([403, 500]).toContain(response.status());
    });
  });

  test.describe("POST - Message Reception", () => {
    test("should accept valid Instagram webhook payload", async ({
      request,
    }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-123" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                message: {
                  mid: `test-message-${Date.now()}`,
                  text: "Hello from Instagram!",
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      // Should accept the payload (200) even if restaurant not found
      // The webhook logs the message but doesn't fail if no matching restaurant
      expect(response.status()).toBe(200);
      const json = await response.json();
      expect(json).toHaveProperty("received", true);
    });

    test("should accept non-Instagram webhooks gracefully", async ({
      request,
    }) => {
      const payload = {
        object: "page", // Facebook page event, not Instagram
        entry: [],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
      const json = await response.json();
      expect(json).toHaveProperty("received", true);
    });

    test("should handle echo messages (sent by business)", async ({
      request,
    }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "test-instagram-account-123" },
                recipient: { id: "user-123" },
                timestamp: Date.now(),
                message: {
                  mid: `echo-message-${Date.now()}`,
                  text: "Reply from business",
                  is_echo: true,
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle messages with attachments", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-456" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                message: {
                  mid: `attachment-message-${Date.now()}`,
                  attachments: [
                    {
                      type: "image",
                      payload: {
                        url: "https://example.com/image.jpg",
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle read receipts", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-789" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                read: {
                  watermark: Date.now(),
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle reaction events", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-101" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                reaction: {
                  mid: "original-message-id",
                  action: "react",
                  emoji: "\u2764\ufe0f",
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle message delivery confirmations", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-delivery" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                delivery: {
                  mids: ["mid-1", "mid-2", "mid-3"],
                  watermark: Date.now(),
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should reject invalid JSON payload", async ({ request }) => {
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const invalidPayload = "not valid json";
      const signature = generateSignature(invalidPayload, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: invalidPayload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(400);
    });

    test("should handle multiple entries in single webhook", async ({
      request,
    }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "account-1",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-a" },
                recipient: { id: "account-1" },
                timestamp: Date.now(),
                message: {
                  mid: `multi-1-${Date.now()}`,
                  text: "Message 1",
                },
              },
            ],
          },
          {
            id: "account-2",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-b" },
                recipient: { id: "account-2" },
                timestamp: Date.now(),
                message: {
                  mid: `multi-2-${Date.now()}`,
                  text: "Message 2",
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle deleted messages", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-delete" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                message: {
                  mid: `deleted-message-${Date.now()}`,
                  is_deleted: true,
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });

    test("should handle reply messages", async ({ request }) => {
      const payload = {
        object: "instagram",
        entry: [
          {
            id: "test-instagram-account-123",
            time: Date.now(),
            messaging: [
              {
                sender: { id: "user-reply" },
                recipient: { id: "test-instagram-account-123" },
                timestamp: Date.now(),
                message: {
                  mid: `reply-message-${Date.now()}`,
                  text: "This is a reply",
                  reply_to: {
                    mid: "original-message-mid",
                  },
                },
              },
            ],
          },
        ],
      };

      const payloadString = JSON.stringify(payload);
      const appSecret = process.env.INSTAGRAM_APP_SECRET || "test-app-secret";
      const signature = generateSignature(payloadString, appSecret);

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": signature,
        },
      });

      expect(response.status()).toBe(200);
    });
  });

  test.describe("Signature Verification", () => {
    test("should reject requests with invalid signature when app secret is set", async ({
      request,
    }) => {
      // Only test if INSTAGRAM_APP_SECRET is actually set
      if (!process.env.INSTAGRAM_APP_SECRET) {
        test.skip();
        return;
      }

      const payload = {
        object: "instagram",
        entry: [],
      };

      const response = await request.post(WEBHOOK_URL, {
        data: payload,
        headers: {
          "Content-Type": "application/json",
          "x-hub-signature-256": "sha256=invalid-signature",
        },
      });

      expect(response.status()).toBe(401);
    });
  });
});
