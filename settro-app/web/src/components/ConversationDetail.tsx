"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { formatPhoneNumber, formatDateTime, cn } from "@/lib/utils";
import { getConversationStateBadgeClass, getConversationStateLabel } from "@/lib/conversation-state";
import { X, Phone, MessageSquare, MousePointer, CheckCircle, RefreshCw, Facebook, Instagram } from "lucide-react";
import { ContactAvatar } from "./ContactAvatar";
import { createClient } from "@/lib/supabase/client";
import {
  ConversationContact,
  ConversationMessage as Message,
  isConversationMessageType,
  MessageChannel,
  upsertConversationMessage,
} from "@/lib/conversations";

interface ConversationDetailProps {
  conversationId: string;
  contact: ConversationContact | null;
  channel: MessageChannel | null;
  state: string;
  onClose: () => void;
}

export function ConversationDetail({
  conversationId,
  contact,
  channel,
  state,
  onClose,
}: ConversationDetailProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [liveState, setLiveState] = useState(state);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLiveState(state);
  }, [conversationId, state]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Fetch messages via API route (uses server-side auth)
  const fetchMessages = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setMessages([]);
    }
    setError(null);

    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`);
      const data = await response.json();

      if (!response.ok) {
        console.error("[ConversationDetail] API error:", data.error);
        setError(data.error || "Failed to fetch messages");
        if (!isRefresh) {
          setMessages([]);
        }
      } else {
        const fetchedMessages = (data.messages || []) as Message[];
        setMessages((current) =>
          fetchedMessages.reduce(
            (nextMessages, message) =>
              upsertConversationMessage(nextMessages, message),
            current
          )
        );
      }
    } catch (err) {
      console.error("[ConversationDetail] Fetch error:", err);
      setError("Failed to load messages");
      if (!isRefresh) {
        setMessages([]);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [conversationId]);

  // Manual refresh handler
  const handleRefresh = () => {
    if (!refreshing) {
      fetchMessages(true);
    }
  };

  // Fetch messages on mount and when conversation changes
  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  useEffect(() => {
    const supabase = createClient();
    const realtimeChannel = supabase
      .channel(`dashboard-conversation-state:${conversationId}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "conversations",
        filter: `id=eq.${conversationId}`,
      }, (payload) => {
        if (typeof payload.new.state === "string") {
          setLiveState(payload.new.state);
        }
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "events",
        filter: `conversation_id=eq.${conversationId}`,
      }, (payload) => {
        const type = typeof payload.new.type === "string" ? payload.new.type : "";
        if (!isConversationMessageType(type)) {
          return;
        }

        setMessages((current) =>
          upsertConversationMessage(current, {
            id: String(payload.new.id || ""),
            type,
            payload:
              payload.new.payload &&
              typeof payload.new.payload === "object" &&
              !Array.isArray(payload.new.payload)
                ? (payload.new.payload as Record<string, unknown>)
                : {},
            created_at: String(payload.new.created_at || ""),
            conversation_id:
              typeof payload.new.conversation_id === "string"
                ? payload.new.conversation_id
                : null,
          })
        );
      });

    realtimeChannel.subscribe();

    return () => {
      void supabase.removeChannel(realtimeChannel);
    };
  }, [conversationId]);

  const renderMessage = (message: Message) => {
    const payload = message.payload;

    if (message.type === "dial_result") {
      return (
        <div className="flex items-center gap-2 text-text-muted">
          <Phone className="w-4 h-4" />
          <span>
            {payload.dialCallStatus === "no-answer"
              ? "Missed call detected"
              : `Call ${payload.dialCallStatus}`}
          </span>
        </div>
      );
    }

    if (message.type === "link_click") {
      return (
        <div className="flex items-center gap-2 text-primary">
          <MousePointer className="w-4 h-4" />
          <span>Customer clicked the ordering link</span>
        </div>
      );
    }

    if (message.type === "inbound_sms") {
      // Customer messages - left side, grey background
      // Note: inbound SMS uses 'message' field, not 'body'
      const messageText = (payload.message || payload.body || "") as string;
      return (
        <div className="flex justify-start">
          <div className="bg-surface-2 rounded-2xl rounded-bl-md px-4 py-3 max-w-[85%]">
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{messageText}</p>
          </div>
        </div>
      );
    }

    if (message.type === "outbound_sms") {
      // System/restaurant messages - right side, purple/blue background
      return (
        <div className="flex justify-end">
          <div className="bg-primary/15 rounded-2xl rounded-br-md px-4 py-3 max-w-[85%]">
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{payload.body as string}</p>
          </div>
        </div>
      );
    }

    if (message.type === "inbound_facebook") {
      // Customer Facebook messages - left side, with Facebook icon
      const messageText = (payload.text || payload.message || "") as string;
      return (
        <div className="flex justify-start">
          <div className="bg-surface-2 rounded-2xl rounded-bl-md px-4 py-3 max-w-[85%] border-l-2 border-[#1877F2]/30">
            <div className="flex items-center gap-1.5 mb-1">
              <Facebook className="w-3 h-3 text-[#1877F2]" />
              <span className="text-xs text-text-muted">Messenger</span>
            </div>
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{messageText}</p>
          </div>
        </div>
      );
    }

    if (message.type === "outbound_facebook") {
      // Outbound Facebook messages - right side
      const messageText = (payload.text || payload.message || payload.body || "") as string;
      return (
        <div className="flex justify-end">
          <div className="bg-[#1877F2]/15 rounded-2xl rounded-br-md px-4 py-3 max-w-[85%]">
            <div className="flex items-center justify-end gap-1.5 mb-1">
              <Facebook className="w-3 h-3 text-[#1877F2]" />
              <span className="text-xs text-text-muted">Messenger</span>
            </div>
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{messageText}</p>
          </div>
        </div>
      );
    }

    if (message.type === "inbound_instagram") {
      // Customer Instagram messages - left side, with Instagram icon
      const messageText = (payload.text || payload.message || "") as string;
      return (
        <div className="flex justify-start">
          <div className="bg-surface-2 rounded-2xl rounded-bl-md px-4 py-3 max-w-[85%] border-l-2 border-[#E4405F]/30">
            <div className="flex items-center gap-1.5 mb-1">
              <Instagram className="w-3 h-3 text-[#E4405F]" />
              <span className="text-xs text-text-muted">Instagram</span>
            </div>
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{messageText}</p>
          </div>
        </div>
      );
    }

    if (message.type === "outbound_instagram") {
      // Outbound Instagram messages - right side
      const messageText = (payload.text || payload.message || payload.body || "") as string;
      return (
        <div className="flex justify-end">
          <div className="bg-[#E4405F]/15 rounded-2xl rounded-br-md px-4 py-3 max-w-[85%]">
            <div className="flex items-center justify-end gap-1.5 mb-1">
              <Instagram className="w-3 h-3 text-[#E4405F]" />
              <span className="text-xs text-text-muted">Instagram</span>
            </div>
            <p className="text-text-primary whitespace-pre-wrap break-words overflow-hidden">{messageText}</p>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="w-[380px] min-w-[380px] max-w-[380px] h-[calc(100vh-10rem)] card flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between pb-4 border-b border-border flex-shrink-0">
        <div className="flex items-start gap-3">
          <ContactAvatar
            name={contact?.name ?? null}
            profilePictureUrl={contact?.profile_picture_url ?? null}
            size="md"
          />
          <div>
          <h3 className="font-semibold text-text-primary">
            {contact?.name || (
              channel === "facebook" && contact?.facebook_user_id
                ? `FB User (...${contact.facebook_user_id.slice(-4)})` :
              channel === "instagram" && contact?.instagram_user_id
                ? `IG User (...${contact.instagram_user_id.slice(-4)})` :
              channel === "facebook" ? "Facebook User" :
              channel === "instagram" ? "Instagram User" :
              "Unknown"
            )}
          </h3>
          <p className="text-sm text-text-muted">
            {contact?.name ? (
              channel === "sms" ? formatPhoneNumber(contact.phone_e164) :
              channel === "facebook" && contact.facebook_user_id ? `ID: ${contact.facebook_user_id}` :
              channel === "instagram" && contact.instagram_user_id ? `ID: ${contact.instagram_user_id}` :
              formatPhoneNumber(contact.phone_e164)
            ) : (
              channel === "facebook" && contact?.facebook_user_id ? `ID: ${contact.facebook_user_id}` :
              channel === "instagram" && contact?.instagram_user_id ? `ID: ${contact.instagram_user_id}` :
              formatPhoneNumber(contact?.phone_e164 || "")
            )}
          </p>
          <div className="flex items-center gap-2 mt-2">
            {liveState === "IDLE" ? (
              <span className="badge badge-success flex items-center gap-1">
                <CheckCircle className="w-3 h-3" />
                {getConversationStateLabel(liveState)}
              </span>
            ) : (
              <span className={cn("badge", getConversationStateBadgeClass(liveState))}>
                {getConversationStateLabel(liveState)}
              </span>
            )}
          </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1 rounded-lg hover:bg-surface-light text-text-muted hover:text-text-primary transition-colors disabled:opacity-50"
            title="Refresh messages"
          >
            <RefreshCw className={cn("w-5 h-5", refreshing && "animate-spin")} />
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-surface-light text-text-muted hover:text-text-primary transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-4 pr-3 space-y-4 min-h-0">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
          </div>
        ) : error ? (
          <div className="text-center py-8">
            <MessageSquare className="w-8 h-8 text-red-500 mx-auto mb-2" />
            <p className="text-red-500">{error}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-8">
            <MessageSquare className="w-8 h-8 text-text-muted mx-auto mb-2" />
            <p className="text-text-muted">No messages yet</p>
          </div>
        ) : (
          <>
            {messages.map((message) => {
              const isInbound = message.type === "inbound_sms" || message.type === "inbound_facebook" || message.type === "inbound_instagram";
              const isOutbound = message.type === "outbound_sms" || message.type === "outbound_facebook" || message.type === "outbound_instagram";
              const isEvent = message.type === "dial_result" || message.type === "link_click";

              return (
                <div key={message.id} className="space-y-1">
                  {renderMessage(message)}
                  <p className={cn(
                    "text-[11px] tabular-nums text-text-muted px-1",
                    isInbound && "text-left",
                    isOutbound && "text-right",
                    isEvent && "text-center"
                  )}>
                    {formatDateTime(message.created_at)}
                  </p>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>
    </div>
  );
}
