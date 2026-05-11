import { createAdminClient } from "@/lib/supabase/admin";
import { StatsCard } from "@/components/StatsCard";
import { formatCurrency, PLAN_PRICES } from "@/lib/utils";
import {
  Store,
  Users,
  MessageSquare,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Phone,
  ShoppingBag,
} from "lucide-react";
import Link from "next/link";

async function getAdminOverviewData() {
  const supabase = createAdminClient();

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // Get total restaurants
  const { count: totalRestaurants } = await supabase
    .from("restaurants")
    .select("*", { count: "exact", head: true });

  // Get active subscriptions with plan breakdown
  const { data: activeRestaurants } = await supabase
    .from("restaurants")
    .select("subscription_plan")
    .eq("subscription_status", "active");

  const activeSubscriptions = activeRestaurants?.length || 0;

  // Get trial restaurants
  const { count: trialRestaurants } = await supabase
    .from("restaurants")
    .select("*", { count: "exact", head: true })
    .eq("subscription_status", "trial");

  // Get total users
  const { count: totalUsers } = await supabase
    .from("user_restaurants")
    .select("*", { count: "exact", head: true });

  // Get messages sent today (outbound_sms events)
  const { count: messagesToday } = await supabase
    .from("events")
    .select("*", { count: "exact", head: true })
    .eq("type", "outbound_sms")
    .gte("created_at", startOfToday.toISOString());

  // Get messages sent in last 24h
  const { count: messagesLast24h } = await supabase
    .from("events")
    .select("*", { count: "exact", head: true })
    .eq("type", "outbound_sms")
    .gte("created_at", last24Hours.toISOString());

  // Get active conversations (non-IDLE)
  const { count: activeConversations } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true })
    .neq("state", "IDLE");

  // Get orders this month
  const { count: ordersThisMonth } = await supabase
    .from("orders")
    .select("*", { count: "exact", head: true })
    .gte("created_at", startOfMonth.toISOString());

  // Get missed calls this month
  const { count: missedCallsThisMonth } = await supabase
    .from("events")
    .select("*", { count: "exact", head: true })
    .eq("type", "dial_result")
    .gte("created_at", startOfMonth.toISOString());

  // Calculate MRR (sum of plan-specific prices for active subscriptions)
  const mrr = (activeRestaurants || []).reduce((sum, r) => {
    if (r.subscription_plan === "minimal") return sum + PLAN_PRICES.minimal;
    if (r.subscription_plan === "growth" || r.subscription_plan === "minimum") return sum + PLAN_PRICES.growth;
    if (r.subscription_plan === "scale") return sum + PLAN_PRICES.scale;
    // Default to minimal for unknown plans
    return sum + PLAN_PRICES.minimal;
  }, 0);

  // Get recent restaurants with issues (past_due)
  const { data: restaurantsWithIssues } = await supabase
    .from("restaurants")
    .select("id, name, subscription_status")
    .eq("subscription_status", "past_due")
    .limit(5);

  // Get recent activity across all restaurants
  const { data: recentActivity } = await supabase
    .from("events")
    .select(`
      id,
      type,
      payload,
      created_at,
      restaurants(name),
      contacts(phone_e164)
    `)
    .in("type", ["dial_result", "inbound_sms", "outbound_sms"])
    .order("created_at", { ascending: false })
    .limit(10);

  return {
    totalRestaurants: totalRestaurants || 0,
    activeSubscriptions: activeSubscriptions || 0,
    trialRestaurants: trialRestaurants || 0,
    totalUsers: totalUsers || 0,
    messagesToday: messagesToday || 0,
    messagesLast24h: messagesLast24h || 0,
    activeConversations: activeConversations || 0,
    ordersThisMonth: ordersThisMonth || 0,
    missedCallsThisMonth: missedCallsThisMonth || 0,
    mrr,
    restaurantsWithIssues: restaurantsWithIssues || [],
    recentActivity: recentActivity || [],
  };
}

export default async function AdminOverviewPage() {
  const data = await getAdminOverviewData();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Admin Overview</h1>
        <p className="text-text-secondary mt-1">
          System-wide metrics and monitoring
        </p>
      </div>

      {/* Alerts Banner */}
      {data.restaurantsWithIssues.length > 0 && (
        <div className="bg-error/10 border border-error/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-error flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-error">Payment Issues Detected</h3>
              <p className="text-sm text-text-secondary mt-1">
                {data.restaurantsWithIssues.length} restaurant(s) have past due payments:
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {data.restaurantsWithIssues.map((r) => (
                  <Link
                    key={r.id}
                    href={`/admin/restaurants/${r.id}`}
                    className="badge badge-error hover:opacity-80"
                  >
                    {r.name}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Revenue & Business Metrics */}
      <div>
        <h2 className="text-lg font-semibold text-text-primary mb-4">
          Business Metrics
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatsCard
            title="MRR"
            value={formatCurrency(data.mrr)}
            icon={DollarSign}
            iconColor="text-success"
          />
          <StatsCard
            title="Active Subscriptions"
            value={data.activeSubscriptions}
            icon={TrendingUp}
            iconColor="text-primary"
          />
          <StatsCard
            title="Trial Restaurants"
            value={data.trialRestaurants}
            icon={Store}
            iconColor="text-accent"
          />
          <StatsCard
            title="Total Users"
            value={data.totalUsers}
            icon={Users}
            iconColor="text-primary"
          />
        </div>
      </div>

      {/* System Metrics */}
      <div>
        <h2 className="text-lg font-semibold text-text-primary mb-4">
          System Metrics (24h)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatsCard
            title="Messages Sent"
            value={data.messagesLast24h}
            icon={MessageSquare}
            iconColor="text-primary"
          />
          <StatsCard
            title="Active Conversations"
            value={data.activeConversations}
            icon={MessageSquare}
            iconColor="text-accent"
          />
          <StatsCard
            title="Missed Calls (MTD)"
            value={data.missedCallsThisMonth}
            icon={Phone}
            iconColor="text-error"
          />
          <StatsCard
            title="Orders (MTD)"
            value={data.ordersThisMonth}
            icon={ShoppingBag}
            iconColor="text-success"
          />
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Activity */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4">
            Recent Activity
          </h3>
          <div className="space-y-3">
            {data.recentActivity.length === 0 ? (
              <p className="text-text-muted text-sm">No recent activity</p>
            ) : (
              data.recentActivity.map((event) => {
                const payload = event.payload as Record<string, unknown>;
                const restaurantsData = event.restaurants as { name: string } | { name: string }[] | null;
                const restaurant = Array.isArray(restaurantsData)
                  ? restaurantsData[0]
                  : restaurantsData;
                const contactsData = event.contacts as { phone_e164: string } | { phone_e164: string }[] | null;
                const contact = Array.isArray(contactsData)
                  ? contactsData[0]
                  : contactsData;

                let icon = MessageSquare;
                let description = "";
                let color = "text-text-secondary";

                if (event.type === "dial_result") {
                  icon = Phone;
                  description = payload?.dialCallStatus === "no-answer"
                    ? "Missed call"
                    : "Call completed";
                  color = payload?.dialCallStatus === "no-answer"
                    ? "text-error"
                    : "text-success";
                } else if (event.type === "inbound_sms") {
                  description = "SMS received";
                  color = "text-primary";
                } else if (event.type === "outbound_sms") {
                  description = "SMS sent";
                  color = "text-success";
                }

                const Icon = icon;

                return (
                  <div
                    key={event.id}
                    className="flex items-center gap-3 py-2 border-b border-border last:border-0"
                  >
                    <div className={`w-8 h-8 rounded-lg bg-surface-light flex items-center justify-center ${color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-text-primary truncate">
                        {description}
                        {restaurant && (
                          <span className="text-text-muted"> - {restaurant.name}</span>
                        )}
                      </p>
                      <p className="text-xs text-text-muted">
                        {contact?.phone_e164 || "Unknown"} -{" "}
                        {new Date(event.created_at).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <Link
            href="/admin/logs"
            className="block text-sm text-primary hover:underline mt-4"
          >
            View all logs →
          </Link>
        </div>

        {/* Quick Actions */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4">
            Quick Actions
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/admin/restaurants"
              className="flex items-center gap-3 p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <Store className="w-5 h-5 text-primary" />
              <span className="text-sm font-medium text-text-primary">
                Manage Restaurants
              </span>
            </Link>
            <Link
              href="/admin/conversations"
              className="flex items-center gap-3 p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <MessageSquare className="w-5 h-5 text-primary" />
              <span className="text-sm font-medium text-text-primary">
                Search Conversations
              </span>
            </Link>
            <Link
              href="/admin/users"
              className="flex items-center gap-3 p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <Users className="w-5 h-5 text-primary" />
              <span className="text-sm font-medium text-text-primary">
                View Users
              </span>
            </Link>
            <Link
              href="/admin/billing"
              className="flex items-center gap-3 p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <DollarSign className="w-5 h-5 text-primary" />
              <span className="text-sm font-medium text-text-primary">
                Billing Overview
              </span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
