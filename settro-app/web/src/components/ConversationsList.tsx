"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatPhoneNumber, formatDateTime, cn } from "@/lib/utils";
import { getConversationStateBadgeClass, getConversationStateLabel } from "@/lib/conversation-state";
import { ConversationDetail } from "./ConversationDetail";
import type { LucideIcon } from "lucide-react";
import { Search, Filter, MessageCircle, MessageSquareOff } from "lucide-react";
import { ContactAvatar } from "./ContactAvatar";
import { EmptyState } from "./ui/EmptyState";
import { createClient } from "@/lib/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import {
  bumpConversationActivity,
  ConversationRecord as Conversation,
  ConversationRealtimeRow,
  ConversationRow,
  isConversationMessageType,
  mergeConversationRealtimeRow,
  MessageChannel,
  normalizeConversationRow,
  removeConversation,
  upsertConversation,
} from "@/lib/conversations";

const DETAIL_EXIT_DURATION_MS = 240;

interface FilterOption {
  value: string;
  label: string;
}

interface FilterSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  icon: LucideIcon;
  options: FilterOption[];
}

function FilterSelect({
  value,
  onValueChange,
  placeholder,
  ariaLabel,
  icon: Icon,
  options,
}: FilterSelectProps) {
  return (
    <div className="relative min-w-[180px]">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-4 text-text-muted">
        <Icon className="h-4 w-4" />
      </div>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger aria-label={ariaLabel} className={cn("min-w-[180px] pl-11")}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

async function fetchConversationById(
  supabase: SupabaseClient,
  conversationId: string
): Promise<Conversation | null> {
  const { data, error } = await supabase
    .from("conversations")
    .select(
      `
      id,
      state,
      last_trigger_source,
      channel,
      created_at,
      updated_at,
      contacts(id, name, phone_e164, facebook_user_id, instagram_user_id, profile_picture_url)
    `
    )
    .eq("id", conversationId)
    .maybeSingle();

  if (error) {
    console.error("[ConversationsList] Failed to fetch conversation", error);
    return null;
  }

  if (!data) {
    return null;
  }

  return normalizeConversationRow(data as ConversationRow);
}

/**
 * Get a display name for a contact based on available data.
 * Priority: name > formatted phone (SMS) > platform ID (social)
 */
function getContactDisplayName(contact: Conversation["contacts"], channel: MessageChannel | null): string {
  if (!contact) return "Unknown";
  if (contact.name) return contact.name;

  // For social channels, show a slightly more identifiable fallback than a generic label
  if (channel === "facebook" && contact.facebook_user_id) {
    const id = contact.facebook_user_id;
    return `FB User (...${id.slice(-4)})`;
  }
  if (channel === "instagram" && contact.instagram_user_id) {
    const id = contact.instagram_user_id;
    return `IG User (...${id.slice(-4)})`;
  }

  return formatPhoneNumber(contact.phone_e164);
}

/**
 * Get a subtitle/secondary identifier for a contact.
 */
function getContactSubtitle(contact: Conversation["contacts"], channel: MessageChannel | null): string | null {
  if (!contact) return null;

  // If contact has a name, show the platform-specific identifier as subtitle
  if (contact.name) {
    if (channel === "sms") {
      return formatPhoneNumber(contact.phone_e164);
    }
    if (channel === "facebook" && contact.facebook_user_id) {
      return `ID: ${contact.facebook_user_id}`;
    }
    if (channel === "instagram" && contact.instagram_user_id) {
      return `ID: ${contact.instagram_user_id}`;
    }
  }

  return null;
}

interface ConversationsListProps {
  conversations: Conversation[];
  restaurantId: string;
}

export function ConversationsList({
  conversations,
  restaurantId,
}: ConversationsListProps) {
  const [liveConversations, setLiveConversations] = useState<Conversation[]>(() => conversations);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [renderedConversation, setRenderedConversation] = useState<Conversation | null>(null);
  const [isDetailVisible, setIsDetailVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const liveConversationsRef = useRef<Conversation[]>(conversations);
  const detailAnimationFrameRef = useRef<number | null>(null);
  const detailExitTimeoutRef = useRef<number | null>(null);
  const previousSelectionIdRef = useRef<string | null>(null);

  useEffect(() => {
    setLiveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    liveConversationsRef.current = liveConversations;
  }, [liveConversations]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    const syncConversation = async (conversationId: string) => {
      const conversation = await fetchConversationById(supabase, conversationId);
      if (cancelled) return;

      if (!conversation) {
        setLiveConversations((current) =>
          removeConversation(current, conversationId)
        );
        return;
      }

      setLiveConversations((current) =>
        upsertConversation(current, conversation)
      );
    };

    const channel = supabase
      .channel(`dashboard-conversations:${restaurantId}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "conversations",
      }, (payload) => {
        if (payload.eventType === "DELETE") {
          const deletedId =
            typeof payload.old.id === "string" ? payload.old.id : null;
          if (!deletedId) return;

          setLiveConversations((current) =>
            removeConversation(current, deletedId)
          );
          return;
        }

        const nextId =
          typeof payload.new.id === "string" ? payload.new.id : null;
        if (!nextId) return;

        const conversationExists = liveConversationsRef.current.some(
          (conversation) => conversation.id === nextId
        );

        const nextRecord = payload.new as Record<string, unknown>;
        const previousRecord = payload.old as Record<string, unknown>;
        const payloadRestaurantId =
          typeof nextRecord.restaurant_id === "string"
            ? nextRecord.restaurant_id
            : typeof previousRecord.restaurant_id === "string"
              ? previousRecord.restaurant_id
              : null;

        if (
          payloadRestaurantId &&
          payloadRestaurantId !== restaurantId &&
          !conversationExists
        ) {
          return;
        }

        if (payload.eventType === "UPDATE") {
          const nextRow = payload.new as Partial<ConversationRealtimeRow>;
          const hasCoreFields =
            typeof nextRow.state === "string" &&
            typeof nextRow.created_at === "string" &&
            typeof nextRow.updated_at === "string";

          if (!hasCoreFields) {
            void syncConversation(nextId);
            return;
          }

          const updatedConversation: ConversationRealtimeRow = {
            id: nextId,
            state: nextRow.state!,
            last_trigger_source:
              typeof nextRow.last_trigger_source === "string"
                ? nextRow.last_trigger_source
                : null,
            channel:
              nextRow.channel === "sms" ||
              nextRow.channel === "instagram" ||
              nextRow.channel === "facebook"
                ? nextRow.channel
                : null,
            created_at: nextRow.created_at!,
            updated_at: nextRow.updated_at!,
          };

          setLiveConversations((current) =>
            mergeConversationRealtimeRow(current, updatedConversation)
          );

          if (!conversationExists) {
            void syncConversation(nextId);
          }
          return;
        }

        void syncConversation(nextId);
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "events",
        filter: `restaurant_id=eq.${restaurantId}`,
      }, (payload) => {
        const nextType =
          typeof payload.new.type === "string" ? payload.new.type : "";
        const conversationId =
          typeof payload.new.conversation_id === "string"
            ? payload.new.conversation_id
            : null;
        const createdAt =
          typeof payload.new.created_at === "string"
            ? payload.new.created_at
            : null;

        if (!conversationId || !createdAt || !isConversationMessageType(nextType)) {
          return;
        }

        setLiveConversations((current) =>
          bumpConversationActivity(current, conversationId, createdAt)
        );

        const conversationExists = liveConversationsRef.current.some(
          (conversation) => conversation.id === conversationId
        );

        if (!conversationExists) {
          void syncConversation(conversationId);
        }
      });

    channel.subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [restaurantId]);

  const selectedConversation = selectedConversationId
    ? liveConversations.find((conversation) => conversation.id === selectedConversationId) || null
    : null;

  useEffect(() => {
    const clearPendingDetailWork = () => {
      if (detailAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(detailAnimationFrameRef.current);
        detailAnimationFrameRef.current = null;
      }

      if (detailExitTimeoutRef.current !== null) {
        window.clearTimeout(detailExitTimeoutRef.current);
        detailExitTimeoutRef.current = null;
      }
    };

    const previousSelectionId = previousSelectionIdRef.current;
    previousSelectionIdRef.current = selectedConversation?.id ?? null;

    clearPendingDetailWork();

    if (selectedConversation) {
      setRenderedConversation(selectedConversation);

      if (!previousSelectionId) {
        setIsDetailVisible(false);
        detailAnimationFrameRef.current = window.requestAnimationFrame(() => {
          setIsDetailVisible(true);
          detailAnimationFrameRef.current = null;
        });
      } else {
        setIsDetailVisible(true);
      }

      return;
    }

    if (!previousSelectionId) {
      setRenderedConversation(null);
      setIsDetailVisible(false);
      return;
    }

    setIsDetailVisible(false);
    detailExitTimeoutRef.current = window.setTimeout(() => {
      setRenderedConversation(null);
      detailExitTimeoutRef.current = null;
    }, DETAIL_EXIT_DURATION_MS);

    return clearPendingDetailWork;
  }, [selectedConversation]);

  useEffect(() => {
    return () => {
      if (detailAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(detailAnimationFrameRef.current);
      }

      if (detailExitTimeoutRef.current !== null) {
        window.clearTimeout(detailExitTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (
      selectedConversationId &&
      !liveConversations.some((conversation) => conversation.id === selectedConversationId)
    ) {
      setSelectedConversationId(null);
    }
  }, [liveConversations, selectedConversationId]);

  const filteredConversations = liveConversations.filter((conv) => {
    const matchesSearch =
      !searchQuery ||
      conv.contacts?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      conv.contacts?.phone_e164.includes(searchQuery) ||
      conv.contacts?.facebook_user_id?.includes(searchQuery) ||
      conv.contacts?.instagram_user_id?.includes(searchQuery);

    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && conv.state !== "IDLE") ||
      (statusFilter === "completed" && conv.state === "IDLE");

    const matchesChannel =
      channelFilter === "all" ||
      (conv.channel || "sms") === channelFilter;

    return matchesSearch && matchesStatus && matchesChannel;
  });

  return (
    <div className="flex items-start gap-6">
      {/* Conversations List */}
      <div className="flex-1 card">
        {/* Filters */}
        <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by phone or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input pl-10"
            />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <FilterSelect
              value={statusFilter}
              onValueChange={setStatusFilter}
              placeholder="All Status"
              ariaLabel="Filter conversations by status"
              icon={Filter}
              options={[
                { value: "all", label: "All Status" },
                { value: "active", label: "Active" },
                { value: "completed", label: "Completed" },
              ]}
            />
            <FilterSelect
              value={channelFilter}
              onValueChange={setChannelFilter}
              placeholder="All Channels"
              ariaLabel="Filter conversations by channel"
              icon={MessageCircle}
              options={[
                { value: "all", label: "All Channels" },
                { value: "sms", label: "SMS" },
                { value: "facebook", label: "Facebook" },
                { value: "instagram", label: "Instagram" },
              ]}
            />
          </div>
        </div>

        {/* List */}
        {filteredConversations.length === 0 ? (
          <EmptyState
            icon={MessageSquareOff}
            title="No conversations found"
            description="Conversations will appear here when customers reach out via SMS, Facebook, or Instagram."
          />
        ) : (
          <div className="space-y-2">
            {filteredConversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => setSelectedConversationId(conv.id)}
                className={cn(
                  "w-full text-left p-4 rounded-lg transition-all duration-150",
                  selectedConversationId === conv.id
                    ? "bg-primary/[0.06] border-l-2 border-primary border-r border-t border-b border-r-transparent border-t-transparent border-b-transparent"
                    : "hover:bg-surface-hover border-l-2 border-transparent",
                )}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <ContactAvatar
                      name={conv.contacts?.name ?? null}
                      profilePictureUrl={conv.contacts?.profile_picture_url ?? null}
                      size="sm"
                      channelBadge={conv.channel}
                    />
                    <div>
                      <p className="font-medium text-text-primary">
                        {getContactDisplayName(conv.contacts, conv.channel)}
                      </p>
                      {getContactSubtitle(conv.contacts, conv.channel) && (
                        <p className="text-sm text-text-muted">
                          {getContactSubtitle(conv.contacts, conv.channel)}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={cn("badge", getConversationStateBadgeClass(conv.state))}>
                      {getConversationStateLabel(conv.state)}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-text-muted mt-2">
                  {formatDateTime(conv.updated_at)}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Conversation Detail */}
      {renderedConversation && (
        <div
          className={cn(
            "shrink-0 transition-[opacity,transform] duration-300 ease-out",
            isDetailVisible ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-4 opacity-0",
          )}
        >
          <div key={renderedConversation.id} className="page-transition-enter">
            <ConversationDetail
              conversationId={renderedConversation.id}
              contact={renderedConversation.contacts}
              channel={renderedConversation.channel}
              state={renderedConversation.state}
              onClose={() => setSelectedConversationId(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
