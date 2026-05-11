import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import {
  CONVERSATION_STATES_FOR_FILTER,
  getConversationStateBadgeClass,
  getConversationStateLabel,
} from "@/lib/conversation-state";
import Link from "next/link";
import { Search, MessageSquare, Phone, Store } from "lucide-react";
import { StateFilter } from "@/components/admin/StateFilter";

interface Conversation {
  id: string;
  state: string;
  last_trigger_source: string | null;
  created_at: string;
  updated_at: string;
  restaurants: { id: string; name: string } | { id: string; name: string }[] | null;
  contacts: { phone_e164: string; name: string | null } | { phone_e164: string; name: string | null }[] | null;
}

interface ConversationEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
  contacts: { phone_e164: string } | { phone_e164: string }[] | null;
}

async function searchConversations(
  search?: string,
  state?: string,
  conversationId?: string
): Promise<{ conversations: Conversation[]; selectedConversation: Conversation | null; events: ConversationEvent[] }> {
  const supabase = createAdminClient();

  // If specific conversation ID is provided
  if (conversationId) {
    const { data: conversation } = await supabase
      .from("conversations")
      .select(`
        id,
        state,
        last_trigger_source,
        created_at,
        updated_at,
        restaurants(id, name),
        contacts(phone_e164, name)
      `)
      .eq("id", conversationId)
      .single();

    const { data: events } = await supabase
      .from("events")
      .select(`
        id,
        type,
        payload,
        created_at,
        contacts(phone_e164)
      `)
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    return {
      conversations: conversation ? [conversation] : [],
      selectedConversation: conversation,
      events: events || [],
    };
  }

  // Build query
  let query = supabase
    .from("conversations")
    .select(`
      id,
      state,
      last_trigger_source,
      created_at,
      updated_at,
      restaurants(id, name),
      contacts(phone_e164, name)
    `)
    .order("updated_at", { ascending: false })
    .limit(50);

  // Filter by state
  if (state && state !== "all") {
    query = query.eq("state", state);
  }

  const { data: conversations } = await query;

  // If search term provided, filter by phone number
  let filtered = conversations || [];
  if (search) {
    const searchLower = search.toLowerCase();
    filtered = filtered.filter((conv) => {
      const contact = Array.isArray(conv.contacts) ? conv.contacts[0] : conv.contacts;
      const phoneMatch = contact?.phone_e164?.includes(search) ?? false;
      const nameMatch = contact?.name?.toLowerCase()?.includes(searchLower) ?? false;
      return phoneMatch || nameMatch;
    });
  }

  return {
    conversations: filtered,
    selectedConversation: null,
    events: [],
  };
}

function getStateBadge(state: string) {
  return (
    <span className={cn("badge text-xs", getConversationStateBadgeClass(state))}>
      {getConversationStateLabel(state)}
    </span>
  );
}

function getEventIcon(type: string) {
  switch (type) {
    case "inbound_sms":
      return "bg-primary/20 text-primary";
    case "outbound_sms":
      return "bg-success/20 text-success";
    case "dial_result":
      return "bg-accent/20 text-accent";
    case "state_transition":
      return "bg-surface-light text-text-muted";
    case "link_click":
      return "bg-primary/20 text-primary";
    default:
      return "bg-surface-light text-text-muted";
  }
}

export default async function AdminConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; state?: string; id?: string }>;
}) {
  const { search, state, id } = await searchParams;
  const { conversations, selectedConversation, events } = await searchConversations(search, state, id);

  const states = ["all", ...CONVERSATION_STATES_FOR_FILTER];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Conversations</h1>
        <p className="text-text-secondary mt-1">
          Search and view conversations across all restaurants
        </p>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <form className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
          <input
            type="text"
            name="search"
            defaultValue={search}
            placeholder="Search by phone number or name..."
            className="input pl-10"
          />
          {state && <input type="hidden" name="state" value={state} />}
        </form>
        <StateFilter currentState={state} search={search} states={states} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Conversations List */}
        <div className="card p-0 overflow-hidden">
          <div className="p-4 border-b border-border bg-surface-light">
            <h3 className="font-medium text-text-primary">
              {conversations.length} conversation(s)
            </h3>
          </div>
          <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
            {conversations.length === 0 ? (
              <div className="py-12 text-center text-text-muted">
                <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No conversations found</p>
              </div>
            ) : (
              conversations.map((conv) => {
                const restaurant = Array.isArray(conv.restaurants)
                  ? conv.restaurants[0]
                  : conv.restaurants;
                const contact = Array.isArray(conv.contacts)
                  ? conv.contacts[0]
                  : conv.contacts;
                const isSelected = selectedConversation?.id === conv.id;

                return (
                  <Link
                    key={conv.id}
                    href={`/admin/conversations?id=${conv.id}`}
                    className={cn(
                      "block p-4 hover:bg-surface-light/50 transition-colors",
                      isSelected && "bg-primary/5 border-l-2 border-primary"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3 h-3 text-text-muted flex-shrink-0" />
                          <span className="text-sm font-medium text-text-primary">
                            {contact?.phone_e164 || "Unknown"}
                          </span>
                        </div>
                        {contact?.name && (
                          <p className="text-xs text-text-muted mt-0.5 truncate">
                            {contact.name}
                          </p>
                        )}
                        <div className="flex items-center gap-2 mt-2">
                          <Store className="w-3 h-3 text-text-muted" />
                          <span className="text-xs text-text-muted truncate">
                            {restaurant?.name || "Unknown Restaurant"}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {getStateBadge(conv.state)}
                        <span className="text-xs text-text-muted">
                          {new Date(conv.updated_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Conversation Detail */}
        <div className="card p-0 overflow-hidden">
          <div className="p-4 border-b border-border bg-surface-light">
            <h3 className="font-medium text-text-primary">
              {selectedConversation ? "Conversation Events" : "Select a conversation"}
            </h3>
          </div>
          {selectedConversation ? (
            <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
              {events.length === 0 ? (
                <div className="py-12 text-center text-text-muted">
                  <p>No events</p>
                </div>
              ) : (
                events.map((event) => {
                  const payload = event.payload;
                  const contact = Array.isArray(event.contacts)
                    ? event.contacts[0]
                    : event.contacts;

                  let content = "";
                  if (event.type === "inbound_sms") {
                    content = (payload?.message || payload?.body || "") as string;
                  } else if (event.type === "outbound_sms") {
                    content = (payload?.body || "") as string;
                  } else if (event.type === "state_transition") {
                    content = `${payload?.from || "?"} → ${payload?.to || "?"}`;
                  } else if (event.type === "dial_result") {
                    content = `Call status: ${payload?.dialCallStatus || "unknown"}`;
                  }

                  return (
                    <div key={event.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <div
                          className={cn(
                            "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
                            getEventIcon(event.type)
                          )}
                        >
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-text-primary uppercase">
                              {event.type.replace(/_/g, " ")}
                            </span>
                            <span className="text-xs text-text-muted">
                              {new Date(event.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                          {contact?.phone_e164 && (
                            <p className="text-xs text-text-muted mt-0.5">
                              {contact.phone_e164}
                            </p>
                          )}
                          {content && (
                            <p className="text-sm text-text-secondary mt-2 whitespace-pre-wrap break-words">
                              {content}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-text-muted">
              <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p>Click a conversation to view details</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
