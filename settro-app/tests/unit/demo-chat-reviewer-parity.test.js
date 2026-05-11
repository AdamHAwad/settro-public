import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

test("demo reviewer timeline renders viewer messages on the right and assistant messages on the left across supported channels", async () => {
  const { buildDemoRenderableMessages } = await import(
    "../../web/src/lib/demo-chat.mjs"
  );

  const timeline = buildDemoRenderableMessages({
    messages: [
      {
        id: "viewer-sms",
        type: "inbound_sms",
        payload: { message: "hi" },
        created_at: "2026-03-19T12:00:00.000Z",
      },
      {
        id: "assistant-sms",
        type: "outbound_sms",
        payload: { body: "hello there" },
        created_at: "2026-03-19T12:00:01.000Z",
      },
      {
        id: "viewer-instagram",
        type: "inbound_instagram",
        payload: { message: "fries" },
        created_at: "2026-03-19T12:00:02.000Z",
      },
      {
        id: "assistant-facebook",
        type: "outbound_facebook",
        payload: { body: "cart ready" },
        created_at: "2026-03-19T12:00:03.000Z",
      },
    ],
  });

  assert.deepEqual(
    timeline.map((entry) => ({
      id: entry.id,
      side: entry.side,
      text: entry.text,
      pending: entry.pending,
    })),
    [
      { id: "viewer-sms", side: "viewer", text: "hi", pending: false },
      {
        id: "assistant-sms",
        side: "assistant",
        text: "hello there",
        pending: false,
      },
      {
        id: "viewer-instagram",
        side: "viewer",
        text: "fries",
        pending: false,
      },
      {
        id: "assistant-facebook",
        side: "assistant",
        text: "cart ready",
        pending: false,
      },
    ]
  );
});

test("demo reviewer timeline shows optimistic viewer messages immediately and drops them once the server persists the same inbound event", async () => {
  const {
    buildDemoRenderableMessages,
    pruneOptimisticDemoMessages,
  } = await import("../../web/src/lib/demo-chat.mjs");

  const optimisticViewerMessages = [
    {
      clientId: "pending-fries",
      text: "fries",
      submittedAt: "2026-03-19T12:00:05.000Z",
    },
  ];

  const optimisticTimeline = buildDemoRenderableMessages({
    messages: [
      {
        id: "assistant-greeting",
        type: "outbound_sms",
        payload: { body: "What would you like to order?" },
        created_at: "2026-03-19T12:00:00.000Z",
      },
    ],
    optimisticViewerMessages,
  });

  assert.deepEqual(
    optimisticTimeline.map((entry) => ({
      text: entry.text,
      side: entry.side,
      pending: entry.pending,
    })),
    [
      {
        text: "What would you like to order?",
        side: "assistant",
        pending: false,
      },
      { text: "fries", side: "viewer", pending: true },
    ]
  );

  const persistedMessages = [
    {
      id: "assistant-greeting",
      type: "outbound_sms",
      payload: { body: "What would you like to order?" },
      created_at: "2026-03-19T12:00:00.000Z",
    },
    {
      id: "viewer-fries",
      type: "inbound_sms",
      payload: { message: "fries" },
      created_at: "2026-03-19T12:00:06.000Z",
    },
    {
      id: "assistant-cart",
      type: "outbound_sms",
      payload: { body: "Here is your cart." },
      created_at: "2026-03-19T12:00:07.000Z",
    },
  ];

  assert.deepEqual(
    pruneOptimisticDemoMessages({
      messages: persistedMessages,
      optimisticViewerMessages,
    }),
    [],
    "persisted inbound messages should clear their matching optimistic placeholder"
  );

  const persistedTimeline = buildDemoRenderableMessages({
    messages: persistedMessages,
    optimisticViewerMessages,
  });

  assert.deepEqual(
    persistedTimeline.map((entry) => ({
      text: entry.text,
      side: entry.side,
      pending: entry.pending,
    })),
    [
      {
        text: "What would you like to order?",
        side: "assistant",
        pending: false,
      },
      { text: "fries", side: "viewer", pending: false },
      { text: "Here is your cart.", side: "assistant", pending: false },
    ]
  );
});

test("demo keeps a short hot refresh loop alive while an instant-pos cart reply is still catching up to the latest viewer message", async () => {
  const { shouldKeepDemoConversationHot } = await import(
    "../../web/src/lib/demo-chat.mjs"
  );

  assert.equal(
    shouldKeepDemoConversationHot({
      conversationState: "PROCESSING_ORDER",
      messages: [
        {
          id: "viewer-fries",
          type: "inbound_sms",
          payload: { message: "fries" },
          created_at: "2026-03-19T12:00:06.000Z",
        },
      ],
      optimisticViewerMessages: [],
    }),
    true,
    "the demo should keep refreshing quickly while the cart is still being built"
  );

  assert.equal(
    shouldKeepDemoConversationHot({
      conversationState: "WAITING_CART_CONFIRM",
      messages: [
        {
          id: "viewer-fries",
          type: "inbound_sms",
          payload: { message: "fries" },
          created_at: "2026-03-19T12:00:06.000Z",
        },
      ],
      optimisticViewerMessages: [],
    }),
    true,
    "the demo should keep refreshing quickly until the assistant catches up with the latest viewer message"
  );

  assert.equal(
    shouldKeepDemoConversationHot({
      conversationState: "WAITING_CART_CONFIRM",
      messages: [
        {
          id: "viewer-fries",
          type: "inbound_sms",
          payload: { message: "fries" },
          created_at: "2026-03-19T12:00:06.000Z",
        },
        {
          id: "assistant-cart",
          type: "outbound_sms",
          payload: { body: "Here is your cart." },
          created_at: "2026-03-19T12:00:07.000Z",
        },
      ],
      optimisticViewerMessages: [],
    }),
    false,
    "once the assistant reply lands, the demo can fall back to normal polling"
  );
});

test("demo can detect that a transient send failure already persisted on the server timeline", async () => {
  const { didDemoSendPersist } = await import("../../web/src/lib/demo-chat.mjs");

  assert.equal(
    didDemoSendPersist({
      messageText: "Yes",
      submittedAt: "2026-03-19T07:37:27.000Z",
      messages: [
        {
          id: "viewer-yes",
          type: "inbound_sms",
          payload: { message: "Yes" },
          created_at: "2026-03-19T07:37:27.015Z",
        },
        {
          id: "assistant-order-prompt",
          type: "outbound_sms",
          payload: {
            body: "Great! What would you like to order from Test Merchant for pickup?",
          },
          created_at: "2026-03-19T07:37:27.282Z",
        },
      ],
    }),
    true,
    "if the server already stored the viewer message after submit time, the demo should recover instead of surfacing a hard send error"
  );
});

test("demo client wires reviewer-oriented timeline rendering, optimistic sends, and hot refresh behavior into the dashboard page", async () => {
  const content = await fs.readFile(
    "web/src/app/(dashboard)/demo/DemoClient.tsx",
    "utf8"
  );

  assert.ok(
    content.includes("buildDemoRenderableMessages"),
    "the demo client should render through the reviewer timeline helper"
  );
  assert.ok(
    content.includes("optimisticViewerMessages"),
    "the demo client should keep optimistic local viewer messages"
  );
  assert.ok(
    content.includes("pruneOptimisticDemoMessages"),
    "the demo client should clear optimistic messages once the backend persists them"
  );
  assert.ok(
    content.includes("shouldKeepDemoConversationHot"),
    "the demo client should temporarily refresh faster while order responses are still catching up"
  );
  assert.ok(
    content.includes("didDemoSendPersist"),
    "the demo client should reconcile transient send failures against the persisted server timeline before showing an error"
  );
  assert.ok(
    content.includes("idempotencyKey: optimisticMessage.clientId"),
    "the demo client should reuse the optimistic client id as the stable demo send idempotency key"
  );
});

test("demo session route forwards the client-supplied idempotency key to the backend instead of generating a fresh retry key", async () => {
  const content = await fs.readFile(
    "web/src/app/api/demo/session/route.ts",
    "utf8"
  );

  assert.ok(
    content.includes("body?.idempotencyKey"),
    "the demo session route should accept a stable client-generated idempotency key"
  );
  assert.ok(
    content.includes("const forwardedIdempotencyKey") &&
      content.includes("idempotencyKey: forwardedIdempotencyKey"),
    "the backend demo proxy payload should forward the caller's idempotency key verbatim"
  );
});

test("demo session route reconciles transient backend failures against persisted demo events before returning an error", async () => {
  const content = await fs.readFile(
    "web/src/app/api/demo/session/route.ts",
    "utf8"
  );

  assert.ok(
    content.includes("reconcileFailedDemoSend"),
    "the demo session route should attempt a server-side reconciliation step before treating /demo/process-message as a hard failure"
  );
  assert.ok(
    content.includes('.from("events")'),
    "the reconciliation step should inspect persisted demo events instead of trusting only the synchronous backend status code"
  );
});
