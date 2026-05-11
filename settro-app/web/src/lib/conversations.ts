export const CONVERSATION_EVENT_TYPES = [
  "inbound_sms",
  "outbound_sms",
  "inbound_facebook",
  "outbound_facebook",
  "inbound_instagram",
  "outbound_instagram",
  "dial_result",
  "link_click",
] as const;

export type ConversationEventType = (typeof CONVERSATION_EVENT_TYPES)[number];
export type MessageChannel = "sms" | "instagram" | "facebook";

export interface ConversationContact {
  id: string;
  name: string | null;
  phone_e164: string;
  facebook_user_id: string | null;
  instagram_user_id: string | null;
  profile_picture_url: string | null;
}

export interface ConversationRecord {
  id: string;
  state: string;
  last_trigger_source: string | null;
  channel: MessageChannel | null;
  created_at: string;
  updated_at: string;
  contacts: ConversationContact | null;
}

export type ConversationRealtimeRow = Omit<ConversationRecord, "contacts">;

export interface ConversationMessage {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
  conversation_id?: string | null;
}

export interface ConversationRow
  extends Omit<ConversationRecord, "contacts"> {
  contacts: ConversationContact | ConversationContact[] | null;
}

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function normalizeConversationRow(
  conversation: ConversationRow
): ConversationRecord {
  return {
    ...conversation,
    contacts: Array.isArray(conversation.contacts)
      ? conversation.contacts[0] || null
      : conversation.contacts,
  };
}

export function sortConversationsByUpdatedAt<T extends { updated_at: string }>(
  conversations: T[]
): T[] {
  return [...conversations].sort(
    (left, right) => toTimestamp(right.updated_at) - toTimestamp(left.updated_at)
  );
}

export function upsertConversation(
  conversations: ConversationRecord[],
  conversation: ConversationRecord
): ConversationRecord[] {
  return sortConversationsByUpdatedAt([
    conversation,
    ...conversations.filter((item) => item.id !== conversation.id),
  ]);
}

export function mergeConversationRealtimeRow(
  conversations: ConversationRecord[],
  row: ConversationRealtimeRow
): ConversationRecord[] {
  let didUpdate = false;

  const nextConversations = conversations.map((conversation) => {
    if (conversation.id !== row.id) {
      return conversation;
    }

    didUpdate = true;

    return {
      ...conversation,
      ...row,
    };
  });

  return didUpdate ? sortConversationsByUpdatedAt(nextConversations) : conversations;
}

export function removeConversation(
  conversations: ConversationRecord[],
  conversationId: string
): ConversationRecord[] {
  return conversations.filter((conversation) => conversation.id !== conversationId);
}

export function bumpConversationActivity(
  conversations: ConversationRecord[],
  conversationId: string,
  updatedAt: string
): ConversationRecord[] {
  let didUpdate = false;
  const nextConversations = conversations.map((conversation) => {
    if (conversation.id !== conversationId) {
      return conversation;
    }

    didUpdate = true;

    if (toTimestamp(updatedAt) <= toTimestamp(conversation.updated_at)) {
      return conversation;
    }

    return {
      ...conversation,
      updated_at: updatedAt,
    };
  });

  return didUpdate ? sortConversationsByUpdatedAt(nextConversations) : conversations;
}

export function isConversationMessageType(
  value: string
): value is ConversationEventType {
  return CONVERSATION_EVENT_TYPES.includes(value as ConversationEventType);
}

export function upsertConversationMessage(
  messages: ConversationMessage[],
  message: ConversationMessage
): ConversationMessage[] {
  const nextMessages = [...messages];
  const existingIndex = nextMessages.findIndex((item) => item.id === message.id);

  if (existingIndex >= 0) {
    nextMessages[existingIndex] = message;
  } else {
    nextMessages.push(message);
  }

  return nextMessages.sort(
    (left, right) => toTimestamp(left.created_at) - toTimestamp(right.created_at)
  );
}
