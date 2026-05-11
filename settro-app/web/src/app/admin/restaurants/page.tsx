import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Search, Store, ExternalLink, Phone } from "lucide-react";

interface Restaurant {
  id: string;
  name: string;
  twilio_number: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  stripe_customer_id: string | null;
  created_at: string;
  onboarding_completed: boolean;
  _count?: {
    conversations: number;
    orders: number;
  };
}

async function getRestaurants(search?: string): Promise<Restaurant[]> {
  const supabase = createAdminClient();

  let query = supabase
    .from("restaurants")
    .select("*")
    .order("created_at", { ascending: false });

  if (search) {
    query = query.or(`name.ilike.%${search}%,twilio_number.ilike.%${search}%`);
  }

  const { data: restaurants } = await query;

  if (!restaurants) return [];

  // Get conversation and order counts for each restaurant
  const enrichedRestaurants = await Promise.all(
    restaurants.map(async (restaurant) => {
      const { count: conversationsCount } = await supabase
        .from("conversations")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurant.id);

      const { count: ordersCount } = await supabase
        .from("orders")
        .select("*", { count: "exact", head: true })
        .eq("restaurant_id", restaurant.id);

      return {
        ...restaurant,
        _count: {
          conversations: conversationsCount || 0,
          orders: ordersCount || 0,
        },
      };
    })
  );

  return enrichedRestaurants;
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

export default async function AdminRestaurantsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  const { search } = await searchParams;
  const restaurants = await getRestaurants(search);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Restaurants</h1>
          <p className="text-text-secondary mt-1">
            Manage all restaurants on the platform
          </p>
        </div>
        <div className="text-sm text-text-muted">
          {restaurants.length} restaurant(s)
        </div>
      </div>

      {/* Search */}
      <form className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
        <input
          type="text"
          name="search"
          defaultValue={search}
          placeholder="Search by name or phone number..."
          className="input pl-10"
        />
      </form>

      {/* Restaurants Table */}
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-surface-light">
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Restaurant
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Phone
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Status
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Conversations
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Orders
                </th>
                <th className="text-left py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Created
                </th>
                <th className="text-right py-3 px-4 text-xs font-medium text-text-muted uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {restaurants.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 text-center text-text-muted"
                  >
                    <Store className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>No restaurants found</p>
                  </td>
                </tr>
              ) : (
                restaurants.map((restaurant) => (
                  <tr
                    key={restaurant.id}
                    className="hover:bg-surface-light/50 transition-colors"
                  >
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center">
                          <Store className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-text-primary">
                            {restaurant.name}
                          </p>
                          <p className="text-xs text-text-muted">
                            {restaurant.onboarding_completed
                              ? "Onboarding complete"
                              : "Onboarding pending"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      {restaurant.twilio_number ? (
                        <div className="flex items-center gap-1 text-sm text-text-secondary">
                          <Phone className="w-3 h-3" />
                          {restaurant.twilio_number}
                        </div>
                      ) : (
                        <span className="text-text-muted text-sm">
                          Not assigned
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      {getStatusBadge(
                        restaurant.subscription_status,
                        restaurant.trial_ends_at
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-sm text-text-secondary">
                        {restaurant._count?.conversations || 0}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-sm text-text-secondary">
                        {restaurant._count?.orders || 0}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-sm text-text-muted">
                        {new Date(restaurant.created_at).toLocaleDateString()}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/admin/restaurants/${restaurant.id}`}
                          className="btn btn-ghost text-xs py-1.5 px-3"
                        >
                          View
                        </Link>
                        {restaurant.stripe_customer_id && (
                          <a
                            href={`https://dashboard.stripe.com/customers/${restaurant.stripe_customer_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost text-xs py-1.5 px-3"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
