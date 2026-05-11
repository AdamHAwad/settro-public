import { createAdminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
import Link from "next/link";
import { cn, formatCurrency } from "@/lib/utils";
import { getConversationStateBadgeClass, getConversationStateLabel } from "@/lib/conversation-state";
import {
  ArrowLeft,
  Store,
  Phone,
  Globe,
  Clock,
  Users,
  MessageSquare,
  ShoppingBag,
  ExternalLink,
  CreditCard,
  Settings,
  FileCheck,
} from "lucide-react";
import DetectFulfillmentButton from "./components/DetectFulfillmentButton";
import BusinessHoursEditor from "./components/BusinessHoursEditor";

async function getRestaurantDetails(id: string) {
  const supabase = createAdminClient();

  // Get restaurant
  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", id)
    .single();

  if (!restaurant) return null;

  // Get users associated with this restaurant
  const { data: users } = await supabase
    .from("user_restaurants")
    .select("*, user_id")
    .eq("restaurant_id", id);

  // Get conversation stats
  const { count: totalConversations } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", id);

  const { count: activeConversations } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", id)
    .neq("state", "IDLE");

  // Get order stats
  const { count: totalOrders } = await supabase
    .from("orders")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", id);

  // Get contact count
  const { count: totalContacts } = await supabase
    .from("contacts")
    .select("*", { count: "exact", head: true })
    .eq("restaurant_id", id);

  // Get recent conversations
  const { data: recentConversations } = await supabase
    .from("conversations")
    .select(`
      id,
      state,
      created_at,
      updated_at,
      contacts(phone_e164, name)
    `)
    .eq("restaurant_id", id)
    .order("updated_at", { ascending: false })
    .limit(10);

  // Get recent events
  const { data: recentEvents } = await supabase
    .from("events")
    .select(`
      id,
      type,
      payload,
      created_at,
      contacts(phone_e164)
    `)
    .eq("restaurant_id", id)
    .order("created_at", { ascending: false })
    .limit(20);

  return {
    restaurant,
    users: users || [],
    stats: {
      totalConversations: totalConversations || 0,
      activeConversations: activeConversations || 0,
      totalOrders: totalOrders || 0,
      totalContacts: totalContacts || 0,
    },
    recentConversations: recentConversations || [],
    recentEvents: recentEvents || [],
  };
}

function getStatusBadge(status: string | null, trialEndsAt: string | null) {
  if (status === "active") {
    return <span className="badge badge-success">Active</span>;
  }
  if (status === "trial") {
    const daysLeft = trialEndsAt
      ? Math.ceil(
          (new Date(trialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        )
      : 0;
    return (
      <span className="badge badge-primary">
        Trial ({daysLeft > 0 ? `${daysLeft}d left` : "Expired"})
      </span>
    );
  }
  if (status === "past_due") {
    return <span className="badge badge-error">Past Due</span>;
  }
  if (status === "canceled") {
    return <span className="badge badge-neutral">Canceled</span>;
  }
  return <span className="badge badge-neutral">Unknown</span>;
}

function getStateBadge(state: string) {
  return (
    <span className={cn("badge", getConversationStateBadgeClass(state))}>
      {getConversationStateLabel(state)}
    </span>
  );
}

export default async function RestaurantDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getRestaurantDetails(id);

  if (!data) {
    notFound();
  }

  const { restaurant, users, stats, recentConversations, recentEvents } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/admin/restaurants"
            className="p-2 rounded-lg hover:bg-surface-light transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-text-secondary" />
          </Link>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-surface-light flex items-center justify-center">
              <Store className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-text-primary">
                {restaurant.name}
              </h1>
              <div className="flex items-center gap-2 mt-1">
                {getStatusBadge(
                  restaurant.subscription_status,
                  restaurant.trial_ends_at
                )}
                {restaurant.onboarding_completed && (
                  <span className="badge badge-success">Onboarded</span>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/admin/restaurants/${id}/a2p`}
            className="btn btn-primary text-sm"
          >
            <FileCheck className="w-4 h-4 mr-2" />
            A2P Registration
          </Link>
          {restaurant.stripe_customer_id && (
            <a
              href={`https://dashboard.stripe.com/customers/${restaurant.stripe_customer_id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary text-sm"
            >
              <CreditCard className="w-4 h-4 mr-2" />
              Stripe
              <ExternalLink className="w-3 h-3 ml-1" />
            </a>
          )}
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-surface-light flex items-center justify-center text-primary">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-text-primary">
                {stats.totalConversations}
              </p>
              <p className="text-xs text-text-muted">Total Conversations</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-surface-light flex items-center justify-center text-accent">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-text-primary">
                {stats.activeConversations}
              </p>
              <p className="text-xs text-text-muted">Active Conversations</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-surface-light flex items-center justify-center text-success">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-text-primary">
                {stats.totalOrders}
              </p>
              <p className="text-xs text-text-muted">Total Orders</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-surface-light flex items-center justify-center text-primary">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-text-primary">
                {stats.totalContacts}
              </p>
              <p className="text-xs text-text-muted">Total Contacts</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Restaurant Info */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <Settings className="w-5 h-5 text-text-muted" />
            Restaurant Details
          </h3>
          <div className="space-y-4">
            <div className="flex items-center gap-3 py-2 border-b border-border">
              <Phone className="w-4 h-4 text-text-muted" />
              <div>
                <p className="text-xs text-text-muted">Twilio Number</p>
                <p className="text-sm text-text-primary">
                  {restaurant.twilio_number || "Not assigned"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 py-2 border-b border-border">
              <Phone className="w-4 h-4 text-text-muted" />
              <div>
                <p className="text-xs text-text-muted">Forward Number</p>
                <p className="text-sm text-text-primary">
                  {restaurant.primary_forward_number || "Not set"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 py-2 border-b border-border">
              <Globe className="w-4 h-4 text-text-muted" />
              <div>
                <p className="text-xs text-text-muted">Ordering URL</p>
                <p className="text-sm text-text-primary truncate max-w-[250px]">
                  {restaurant.ordering_url || "Not set"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 py-2 border-b border-border">
              <Clock className="w-4 h-4 text-text-muted" />
              <div>
                <p className="text-xs text-text-muted">Timezone</p>
                <p className="text-sm text-text-primary">
                  {restaurant.timezone}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 py-2 border-b border-border">
              <CreditCard className="w-4 h-4 text-text-muted" />
              <div>
                <p className="text-xs text-text-muted">Avg Order Value</p>
                <p className="text-sm text-text-primary">
                  {formatCurrency(restaurant.average_order_value || 35)}
                </p>
              </div>
            </div>
            <div className="py-2">
              <DetectFulfillmentButton
                restaurantId={restaurant.id}
                orderingUrl={restaurant.ordering_url}
                currentModes={restaurant.fulfillment_modes}
              />
            </div>
          </div>
        </div>

        {/* Users */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-text-muted" />
            Users ({users.length})
          </h3>
          {users.length === 0 ? (
            <p className="text-text-muted text-sm">No users assigned</p>
          ) : (
            <div className="space-y-3">
              {users.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center justify-between py-2 border-b border-border last:border-0"
                >
                  <div>
                    <p className="text-sm text-text-primary font-mono">
                      {user.user_id}
                    </p>
                    <p className="text-xs text-text-muted capitalize">
                      {user.role}
                    </p>
                  </div>
                  <Link
                    href={`/admin/users?search=${user.user_id}`}
                    className="text-xs text-primary hover:underline"
                  >
                    View
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Business Hours */}
      <div className="card">
        <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
          <Clock className="w-5 h-5 text-text-muted" />
          Business Hours
        </h3>
        <BusinessHoursEditor
          restaurantId={restaurant.id}
          timezone={restaurant.timezone}
          initialOpenHours={restaurant.open_hours}
        />
      </div>

      {/* Recent Conversations */}
      <div className="card">
        <h3 className="text-lg font-semibold text-text-primary mb-4">
          Recent Conversations
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-2 px-3 text-xs font-medium text-text-muted uppercase">
                  Contact
                </th>
                <th className="text-left py-2 px-3 text-xs font-medium text-text-muted uppercase">
                  State
                </th>
                <th className="text-left py-2 px-3 text-xs font-medium text-text-muted uppercase">
                  Last Updated
                </th>
                <th className="text-right py-2 px-3 text-xs font-medium text-text-muted uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recentConversations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-text-muted">
                    No conversations yet
                  </td>
                </tr>
              ) : (
                recentConversations.map((conv) => {
                  const contactsData = conv.contacts as { phone_e164: string; name: string | null } | { phone_e164: string; name: string | null }[] | null;
                  const contact = Array.isArray(contactsData)
                    ? contactsData[0]
                    : contactsData;

                  return (
                    <tr key={conv.id} className="hover:bg-surface-light/50">
                      <td className="py-3 px-3">
                        <div>
                          <p className="text-sm text-text-primary">
                            {contact?.phone_e164 || "Unknown"}
                          </p>
                          {contact?.name && (
                            <p className="text-xs text-text-muted">
                              {contact.name}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">{getStateBadge(conv.state)}</td>
                      <td className="py-3 px-3 text-sm text-text-muted">
                        {new Date(conv.updated_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Link
                          href={`/admin/conversations?id=${conv.id}`}
                          className="text-xs text-primary hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Events */}
      <div className="card">
        <h3 className="text-lg font-semibold text-text-primary mb-4">
          Recent Events
        </h3>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {recentEvents.length === 0 ? (
            <p className="text-text-muted text-sm">No events yet</p>
          ) : (
            recentEvents.map((event) => {
              const payload = event.payload as Record<string, unknown>;
              const contactsData = event.contacts as { phone_e164: string } | { phone_e164: string }[] | null;
              const contact = Array.isArray(contactsData)
                ? contactsData[0]
                : contactsData;

              return (
                <div
                  key={event.id}
                  className="flex items-start gap-3 py-2 border-b border-border last:border-0"
                >
                  <div className="w-8 h-8 rounded-lg bg-surface-light flex items-center justify-center flex-shrink-0">
                    <MessageSquare className="w-4 h-4 text-text-muted" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-text-primary uppercase">
                        {event.type.replace(/_/g, " ")}
                      </span>
                      <span className="text-xs text-text-muted">
                        {new Date(event.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted mt-0.5">
                      {contact?.phone_e164 || "System"}
                    </p>
                    {payload?.body ? (
                      <p className="text-xs text-text-secondary mt-1 truncate">
                        {String(payload.body).substring(0, 100)}
                      </p>
                    ) : null}
                    {payload?.message ? (
                      <p className="text-xs text-text-secondary mt-1 truncate">
                        {String(payload.message).substring(0, 100)}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
