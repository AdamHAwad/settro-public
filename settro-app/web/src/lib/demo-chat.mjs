const VIEWER_MESSAGE_TYPES = new Set([
  "inbound_sms",
  "inbound_facebook",
  "inbound_instagram",
]);

const ASSISTANT_MESSAGE_TYPES = new Set([
  "outbound_sms",
  "outbound_facebook",
  "outbound_instagram",
]);

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function toTimestamp(value) {
  const timestamp = Date.parse(String(value || ""));
  return Number.isNaN(timestamp) ? null : timestamp;
}

const DEMO_SEND_CLOCK_SKEW_MS = 5_000;

export function extractDemoMessageText(message) {
  const payload = message?.payload || {};

  if (message?.type === "inbound_sms") {
    return String(payload.message || payload.body || "");
  }

  if (message?.type === "outbound_sms") {
    return String(payload.body || "");
  }

  if (message?.type === "inbound_facebook" || message?.type === "inbound_instagram") {
    return String(payload.message || payload.body || "");
  }

  if (message?.type === "outbound_facebook" || message?.type === "outbound_instagram") {
    return String(payload.body || "");
  }

  return "";
}

export function getDemoMessageSide(message) {
  if (VIEWER_MESSAGE_TYPES.has(message?.type)) {
    return "viewer";
  }

  if (ASSISTANT_MESSAGE_TYPES.has(message?.type)) {
    return "assistant";
  }

  return "assistant";
}

export function buildDemoRenderableMessages({
  messages = [],
  optimisticViewerMessages = [],
} = {}) {
  const remainingOptimisticViewerMessages = pruneOptimisticDemoMessages({
    messages,
    optimisticViewerMessages,
  });

  const renderableMessages = messages
    .map((message) => {
      const text = extractDemoMessageText(message);
      if (!text) {
        return null;
      }

      return {
        id: message.id,
        side: getDemoMessageSide(message),
        text,
        pending: false,
        createdAt: message.created_at || "",
      };
    })
    .filter(Boolean);

  for (const optimisticMessage of remainingOptimisticViewerMessages) {
    const text = String(optimisticMessage?.text || "").trim();
    if (!text) {
      continue;
    }

    renderableMessages.push({
      id: optimisticMessage.clientId,
      side: "viewer",
      text,
      pending: true,
      createdAt: optimisticMessage.submittedAt || "",
    });
  }

  return renderableMessages.sort((left, right) => {
    return String(left.createdAt || "").localeCompare(String(right.createdAt || ""));
  });
}

export function pruneOptimisticDemoMessages({
  messages = [],
  optimisticViewerMessages = [],
} = {}) {
  if (optimisticViewerMessages.length === 0) {
    return optimisticViewerMessages;
  }

  const viewerTextCounts = new Map();

  for (const message of messages) {
    if (!VIEWER_MESSAGE_TYPES.has(message?.type)) {
      continue;
    }

    const text = normalizeText(extractDemoMessageText(message));
    if (!text) {
      continue;
    }

    viewerTextCounts.set(text, (viewerTextCounts.get(text) || 0) + 1);
  }

  let changed = false;
  const remaining = [];

  for (const optimisticMessage of optimisticViewerMessages) {
    const text = normalizeText(optimisticMessage?.text);
    if (text && viewerTextCounts.get(text)) {
      viewerTextCounts.set(text, viewerTextCounts.get(text) - 1);
      changed = true;
      continue;
    }

    remaining.push(optimisticMessage);
  }

  return changed ? remaining : optimisticViewerMessages;
}

export function shouldKeepDemoConversationHot({
  messages = [],
  optimisticViewerMessages = [],
} = {}) {
  if (optimisticViewerMessages.length > 0) {
    return true;
  }

  let latestViewerAt = 0;
  let latestAssistantAt = 0;

  for (const message of messages) {
    const timestamp = Date.parse(message?.created_at || "");
    if (Number.isNaN(timestamp)) {
      continue;
    }

    if (VIEWER_MESSAGE_TYPES.has(message?.type)) {
      latestViewerAt = Math.max(latestViewerAt, timestamp);
    } else if (ASSISTANT_MESSAGE_TYPES.has(message?.type)) {
      latestAssistantAt = Math.max(latestAssistantAt, timestamp);
    }
  }

  if (latestViewerAt === 0) {
    return false;
  }

  return latestAssistantAt === 0 || latestViewerAt > latestAssistantAt;
}

export function didDemoSendPersist({
  messageText = "",
  submittedAt = "",
  messages = [],
} = {}) {
  const normalizedMessageText = normalizeText(messageText);
  const submittedTimestamp = toTimestamp(submittedAt);

  if (!normalizedMessageText || submittedTimestamp === null) {
    return false;
  }

  return messages.some((message) => {
    if (!VIEWER_MESSAGE_TYPES.has(message?.type)) {
      return false;
    }

    const text = normalizeText(extractDemoMessageText(message));
    const createdAt = toTimestamp(message?.created_at);

    return (
      text === normalizedMessageText &&
      createdAt !== null &&
      createdAt >= submittedTimestamp - DEMO_SEND_CLOCK_SKEW_MS
    );
  });
}

const demoChat = {
  extractDemoMessageText,
  getDemoMessageSide,
  buildDemoRenderableMessages,
  pruneOptimisticDemoMessages,
  shouldKeepDemoConversationHot,
  didDemoSendPersist,
};

export default demoChat;
