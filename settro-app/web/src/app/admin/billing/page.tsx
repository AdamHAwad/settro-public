import { createAdminClient } from "@/lib/supabase/admin";
import { StatsCard } from "@/components/StatsCard";
import { formatCurrency, PLAN_PRICES, getPlanDisplayName } from "@/lib/utils";
import Link from "next/link";
import {
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CreditCard,
  Store,
  ExternalLink,
  Clock,
} from "lucide-react";

interface Restaurant {
  id: string;
  name: string;
  subscription_status: string | null;
  subscription_plan: string | null;
  trial_ends_at: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
}

async function getBillingData() {
  const supabase = createAdminClient();

  // Get all restaurants with billing info
  const { data: restaurants } = await supabase
    .from("restaurants")
    .select(
      "id, name, subscription_status, subscription_plan, trial_ends_at, stripe_customer_id, stripe_subscription_id, created_at"
    )
    .order("created_at", { ascending: false });

  if (!restaurants) {
    return {
      restaurants: [],
      stats: {
        mrr: 0,
        activeCount: 0,
        trialCount: 0,
        pastDueCount: 0,
        canceledCount: 0,
        trialsEndingSoon: 0,
        minimalCount: 0,
        growthCount: 0,
        scaleCount: 0,
      },
    };
  }

  const now = new Date();
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const activeCount = restaurants.filter(
    (r) => r.subscription_status === "active"
  ).length;
  const trialCount = restaurants.filter(
    (r) => r.subscription_status === "trial"
  ).length;
  const pastDueCount = restaurants.filter(
    (r) => r.subscription_status === "past_due"
  ).length;
  const canceledCount = restaurants.filter(
    (r) => r.subscription_status === "canceled"
  ).length;

  const trialsEndingSoon = restaurants.filter((r) => {
    if (r.subscription_status !== "trial" || !r.trial_ends_at) return false;
    const trialEnd = new Date(r.trial_ends_at);
    return trialEnd <= sevenDaysFromNow && trialEnd > now;
  }).length;

  // Count by plan (legacy 'minimum' counts as 'growth')
  const activeRestaurants = restaurants.filter(
    (r) => r.subscription_status === "active"
  );
  const minimalCount = activeRestaurants.filter(
    (r) => r.subscription_plan === "minimal"
  ).length;
  const growthCount = activeRestaurants.filter(
    (r) => r.subscription_plan === "growth" || r.subscription_plan === "minimum"
  ).length;
  const scaleCount = activeRestaurants.filter(
    (r) => r.subscription_plan === "scale"
  ).length;

  // MRR = sum of plan-specific prices for active subscriptions
  const mrr = activeRestaurants.reduce((sum, r) => {
    if (r.subscription_plan === "minimal") return sum + PLAN_PRICES.minimal;
    if (r.subscription_plan === "growth" || r.subscription_plan === "minimum") return sum + PLAN_PRICES.growth;
    if (r.subscription_plan === "scale") return sum + PLAN_PRICES.scale;
    // Default to minimal for unknown plans
    return sum + PLAN_PRICES.minimal;
  }, 0);

  return {
    restaurants: restaurants as Restaurant[],
    stats: {
      mrr,
      activeCount,
      trialCount,
      pastDueCount,
      canceledCount,
      trialsEndingSoon,
      minimalCount,
      growthCount,
      scaleCount,
    },
  };
}

function getStatusBadge(status: string | null) {
  switch (status) {
    case "active":
      return <span className="badge badge-success">Active</span>;
    case "trial":
      return <span className="badge badge-primary">Trial</span>;
    case "past_due":
      return <span className="badge badge-error">Past Due</span>;
    case "canceled":
      return <span className="badge badge-neutral">Canceled</span>;
    default:
      return <span className="badge badge-neutral">Unknown</span>;
  }
}

function getDaysLeft(trialEndsAt: string | null) {
  if (!trialEndsAt) return null;
  const daysLeft = Math.ceil(
    (new Date(trialEndsAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );
  return daysLeft;
}

export default async function AdminBillingPage() {
  const { restaurants, stats } = await getBillingData();

  // Group restaurants by status
  const pastDueRestaurants = restaurants.filter(
    (r) => r.subscription_status === "past_due"
  );
  const trialRestaurants = restaurants
    .filter((r) => r.subscription_status === "trial")
    .sort((a, b) => {
      const aEnd = a.trial_ends_at ? new Date(a.trial_ends_at).getTime() : 0;
      const bEnd = b.trial_ends_at ? new Date(b.trial_ends_at).getTime() : 0;
      return aEnd - bEnd;
    });
  const activeRestaurants = restaurants.filter(
    (r) => r.subscription_status === "active"
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Billing</h1>
          <p className="text-text-secondary mt-1">
            Revenue metrics and subscription management
          </p>
        </div>
        <a
          href="https://dashboard.stripe.com"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
        >
          <CreditCard className="w-4 h-4 mr-2" />
          Stripe Dashboard
          <ExternalLink className="w-3 h-3 ml-1" />
        </a>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          title="Monthly Recurring Revenue"
          value={formatCurrency(stats.mrr)}
          icon={DollarSign}
          iconColor="text-success"
        />
        <StatsCard
          title="Active Subscriptions"
          value={stats.activeCount}
          icon={TrendingUp}
          iconColor="text-primary"
        />
        <StatsCard
          title="Active Trials"
          value={stats.trialCount}
          icon={Clock}
          iconColor="text-accent"
        />
        <StatsCard
          title="Past Due"
          value={stats.pastDueCount}
          icon={AlertTriangle}
          iconColor="text-error"
        />
      </div>

      {/* MRR Breakdown */}
      {stats.activeCount > 0 && (
        <div className="bg-surface-light border border-border rounded-xl p-4">
          <h3 className="text-sm font-medium text-text-secondary mb-3">MRR Breakdown</h3>
          <div className="flex flex-wrap gap-6">
            <div className="flex items-center gap-2">
              <span className="badge badge-neutral text-xs">Settro Minimal</span>
              <span className="text-text-primary font-medium">{stats.minimalCount}</span>
              <span className="text-text-muted">×</span>
              <span className="text-text-muted">${PLAN_PRICES.minimal}</span>
              <span className="text-text-muted">=</span>
              <span className="text-success font-medium">{formatCurrency(stats.minimalCount * PLAN_PRICES.minimal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-secondary text-xs">Settro Growth</span>
              <span className="text-text-primary font-medium">{stats.growthCount}</span>
              <span className="text-text-muted">×</span>
              <span className="text-text-muted">${PLAN_PRICES.growth}</span>
              <span className="text-text-muted">=</span>
              <span className="text-success font-medium">{formatCurrency(stats.growthCount * PLAN_PRICES.growth)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-primary text-xs">Settro Scale</span>
              <span className="text-text-primary font-medium">{stats.scaleCount}</span>
              <span className="text-text-muted">×</span>
              <span className="text-text-muted">${PLAN_PRICES.scale}</span>
              <span className="text-text-muted">=</span>
              <span className="text-success font-medium">{formatCurrency(stats.scaleCount * PLAN_PRICES.scale)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Past Due Alert */}
      {pastDueRestaurants.length > 0 && (
        <div className="bg-error/10 border border-error/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-error flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-error">
                {pastDueRestaurants.length} Past Due Payment(s)
              </h3>
              <p className="text-sm text-text-secondary mt-1">
                These restaurants have failed payments that need attention.
              </p>
              <div className="mt-3 space-y-2">
                {pastDueRestaurants.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between bg-background/50 rounded-lg p-3"
                  >
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-text-muted" />
                      <span className="text-sm text-text-primary">{r.name}</span>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href={`/admin/restaurants/${r.id}`}
                        className="text-xs text-primary hover:underline"
                      >
                        View
                      </Link>
                      {r.stripe_customer_id && (
                        <a
                          href={`https://dashboard.stripe.com/customers/${r.stripe_customer_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline"
                        >
                          Stripe
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trials Ending Soon */}
      {stats.trialsEndingSoon > 0 && (
        <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="font-medium text-accent">
                {stats.trialsEndingSoon} Trial(s) Ending Within 7 Days
              </h3>
              <p className="text-sm text-text-secondary mt-1">
                These restaurants may need a nudge to convert.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Subscriptions */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-success" />
            Active Subscriptions ({activeRestaurants.length})
          </h3>
          {activeRestaurants.length === 0 ? (
            <p className="text-text-muted text-sm">No active subscriptions</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {activeRestaurants.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between py-2 border-b border-border last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <Store className="w-4 h-4 text-text-muted" />
                    <span className="text-sm text-text-primary">{r.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-text-muted">
                      {getPlanDisplayName(r.subscription_plan)}
                    </span>
                    <span className="text-sm text-success font-medium">
                      ${r.subscription_plan === "minimal" ? PLAN_PRICES.minimal : (r.subscription_plan === "growth" || r.subscription_plan === "minimum") ? PLAN_PRICES.growth : PLAN_PRICES.scale}/mo
                    </span>
                    {r.stripe_customer_id && (
                      <a
                        href={`https://dashboard.stripe.com/customers/${r.stripe_customer_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-text-muted hover:text-primary"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Trials */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <Clock className="w-5 h-5 text-accent" />
            Active Trials ({trialRestaurants.length})
          </h3>
          {trialRestaurants.length === 0 ? (
            <p className="text-text-muted text-sm">No active trials</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {trialRestaurants.map((r) => {
                const daysLeft = getDaysLeft(r.trial_ends_at);
                const isUrgent = daysLeft !== null && daysLeft <= 3;

                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between py-2 border-b border-border last:border-0"
                  >
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-text-muted" />
                      <span className="text-sm text-text-primary">{r.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs ${
                          isUrgent ? "text-error" : "text-text-muted"
                        }`}
                      >
                        {daysLeft !== null
                          ? daysLeft > 0
                            ? `${daysLeft}d left`
                            : "Expired"
                          : "N/A"}
                      </span>
                      <Link
                        href={`/admin/restaurants/${r.id}`}
                        className="text-xs text-primary hover:underline"
                      >
                        View
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* All Restaurants Table */}
      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-border bg-surface-light">
          <h3 className="font-semibold text-text-primary">All Restaurants</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Restaurant
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Status
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Plan
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Trial Ends
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Stripe
                </th>
                <th className="text-right py-3 px-4 text-xs font-medium text-text-muted uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {restaurants.map((r) => (
                <tr
                  key={r.id}
                  className="hover:bg-surface-light/50 transition-colors"
                >
                  <td className="py-3 px-4">
                    <span className="text-sm text-text-primary">{r.name}</span>
                  </td>
                  <td className="py-3 px-4">
                    {getStatusBadge(r.subscription_status)}
                  </td>
                  <td className="py-3 px-4">
                    {r.subscription_plan ? (
                      <span className={`badge text-xs ${r.subscription_plan === "scale" ? "badge-primary" : r.subscription_plan === "growth" || r.subscription_plan === "minimum" ? "badge-secondary" : "badge-neutral"}`}>
                        {getPlanDisplayName(r.subscription_plan)}
                      </span>
                    ) : (
                      <span className="text-text-muted text-sm">-</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-sm text-text-muted">
                    {r.subscription_status === "trial" && r.trial_ends_at
                      ? new Date(r.trial_ends_at).toLocaleDateString()
                      : "-"}
                  </td>
                  <td className="py-3 px-4">
                    {r.stripe_customer_id ? (
                      <span className="badge badge-success text-xs">
                        Connected
                      </span>
                    ) : (
                      <span className="badge badge-neutral text-xs">
                        Not connected
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={`/admin/restaurants/${r.id}`}
                        className="text-xs text-primary hover:underline"
                      >
                        View
                      </Link>
                      {r.stripe_customer_id && (
                        <a
                          href={`https://dashboard.stripe.com/customers/${r.stripe_customer_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary hover:underline"
                        >
                          Stripe
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
