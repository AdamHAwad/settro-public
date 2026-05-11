import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  formatPhoneNumber,
  formatDate,
  formatDateTime,
  formatCurrency,
  cn,
} from "@/lib/utils";
import {
  ArrowLeft,
  User,
  Phone,
  Calendar,
  ShoppingBag,
  DollarSign,
  Star,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
} from "lucide-react";
import { ContactAvatar } from "@/components/ContactAvatar";

interface OrderItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price_cents: number | null;
  total_price_cents: number | null;
  modifiers: unknown;
}

interface Order {
  id: string;
  status: string;
  total_cents: number | null;
  completed_at: string | null;
  created_at: string;
  estimated_pickup_time: string | null;
  pos_confirmation: string | null;
  fulfillment_type: string | null;
  order_items: OrderItem[];
}

interface Contact {
  id: string;
  name: string | null;
  phone_e164: string;
  facebook_user_id: string | null;
  instagram_user_id: string | null;
  profile_picture_url: string | null;
  created_at: string;
  orders: Order[];
}

type MessageChannel = "sms" | "instagram" | "facebook";

function getContactChannel(contact: Contact): MessageChannel {
  if (contact.phone_e164.startsWith("facebook:") || contact.facebook_user_id) {
    return "facebook";
  }
  if (contact.phone_e164.startsWith("instagram:") || contact.instagram_user_id) {
    return "instagram";
  }
  return "sms";
}

function getContactDisplayName(contact: Contact): string {
  const channel = getContactChannel(contact);

  if (contact.name) return contact.name;
  if (channel === "facebook" && contact.facebook_user_id) {
    return `FB User (...${contact.facebook_user_id.slice(-4)})`;
  }
  if (channel === "instagram" && contact.instagram_user_id) {
    return `IG User (...${contact.instagram_user_id.slice(-4)})`;
  }
  return formatPhoneNumber(contact.phone_e164);
}

function getContactSubtitle(contact: Contact): string | null {
  const channel = getContactChannel(contact);

  if (channel === "sms") {
    return contact.name ? formatPhoneNumber(contact.phone_e164) : null;
  }
  if (channel === "facebook" && contact.facebook_user_id) {
    return `ID: ${contact.facebook_user_id}`;
  }
  if (channel === "instagram" && contact.instagram_user_id) {
    return `ID: ${contact.instagram_user_id}`;
  }
  return contact.name ? formatPhoneNumber(contact.phone_e164) : null;
}

const statusConfig: Record<string, { label: string; color: string; icon: typeof CheckCircle }> = {
  completed: { label: "Completed", color: "badge-success", icon: CheckCircle },
  pending: { label: "Pending", color: "badge-warning", icon: Clock },
  processing: { label: "Processing", color: "badge-primary", icon: Clock },
  cart_ready: { label: "Cart Ready", color: "badge-primary", icon: ShoppingBag },
  payment_pending: { label: "Payment Pending", color: "badge-warning", icon: DollarSign },
  placing: { label: "Placing Order", color: "badge-primary", icon: Clock },
  failed: { label: "Failed", color: "badge-error", icon: XCircle },
  cancelled: { label: "Cancelled", color: "badge-neutral", icon: XCircle },
  canceled: { label: "Cancelled", color: "badge-neutral", icon: XCircle },
};

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Get user's restaurant
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, restaurants(timezone)")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  const restaurantData = userRestaurant.restaurants as
    | { timezone: string | null }
    | { timezone: string | null }[]
    | null;
  const restaurant = Array.isArray(restaurantData)
    ? restaurantData[0]
    : restaurantData;
  const restaurantTimeZone = restaurant?.timezone || "UTC";

  // Get customer with orders
  const { data: contact } = await supabase
    .from("contacts")
    .select(
      `
      id,
      name,
      phone_e164,
      facebook_user_id,
      instagram_user_id,
      profile_picture_url,
      created_at,
      orders!orders_contact_id_fkey(
        id,
        status,
        total_cents,
        completed_at,
        created_at,
        estimated_pickup_time,
        pos_confirmation,
        fulfillment_type,
        order_items(id, item_name, quantity, unit_price_cents, total_price_cents, modifiers)
      )
    `
    )
    .eq("id", id)
    .eq("restaurant_id", userRestaurant.restaurant_id)
    .single();

  if (!contact) {
    notFound();
  }

  const customer = contact as Contact;
  const orders = customer.orders || [];
  const completedOrders = orders.filter((o) => o.status === "completed");
  const totalSpentCents = completedOrders.reduce(
    (sum, order) => sum + (order.total_cents || 0),
    0
  );

  // Calculate favorite items
  const itemCounts: Record<string, number> = {};
  completedOrders.forEach((order) => {
    (order.order_items || []).forEach((item) => {
      const name = item.item_name;
      itemCounts[name] = (itemCounts[name] || 0) + item.quantity;
    });
  });

  const favoriteItems = Object.entries(itemCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Sort orders by date (most recent first)
  const sortedOrders = [...orders].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const customerDisplayName = getContactDisplayName(customer);
  const customerSubtitle = getContactSubtitle(customer);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          href="/customers"
          className="p-2 rounded-lg hover:bg-surface-light transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-text-secondary" />
        </Link>
        <div className="flex items-center gap-3">
          <ContactAvatar
            name={customer.name}
            profilePictureUrl={customer.profile_picture_url}
            size="md"
          />
          <div>
            <h1 className="text-2xl font-bold text-text-primary">
              {customerDisplayName}
            </h1>
            {customerSubtitle && (
              <p className="text-text-secondary">
                {customerSubtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Customer Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Total Orders</p>
              <p className="text-3xl font-bold text-text-primary mt-1">
                {completedOrders.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-primary">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Total Spent</p>
              <p className="text-3xl font-bold text-text-primary mt-1">
                {formatCurrency(totalSpentCents / 100)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-success">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Avg Order Value</p>
              <p className="text-3xl font-bold text-text-primary mt-1">
                {completedOrders.length > 0
                  ? formatCurrency(totalSpentCents / completedOrders.length / 100)
                  : "$0"}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-warning">
              <Star className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-text-secondary">Customer Since</p>
              <p className="text-xl font-bold text-text-primary mt-1">
                {formatDate(customer.created_at, restaurantTimeZone)}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-surface-light flex items-center justify-center text-info">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Two-column layout for profile and favorites */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Customer Info */}
        <div className="card">
          <h2 className="text-lg font-semibold text-text-primary mb-4">
            Customer Info
          </h2>
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <User className="w-5 h-5 text-text-muted" />
              <div>
                <p className="text-sm text-text-secondary">Name</p>
                <p className="text-text-primary">
                  {customer.name || "Not provided"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="w-5 h-5 text-text-muted" />
              <div>
                <p className="text-sm text-text-secondary">Phone</p>
                <p className="text-text-primary">
                  {formatPhoneNumber(customer.phone_e164)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Calendar className="w-5 h-5 text-text-muted" />
              <div>
                <p className="text-sm text-text-secondary">First Order</p>
                <p className="text-text-primary">
                  {sortedOrders.length > 0
                    ? formatDate(
                        sortedOrders[sortedOrders.length - 1].created_at,
                        restaurantTimeZone
                      )
                    : "—"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Favorite Items */}
        <div className="card lg:col-span-2">
          <h2 className="text-lg font-semibold text-text-primary mb-4">
            Favorite Items
          </h2>
          {favoriteItems.length > 0 ? (
            <div className="space-y-3">
              {favoriteItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 bg-surface-light/50 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium">
                      {idx + 1}
                    </div>
                    <span className="text-text-primary">{item.name}</span>
                  </div>
                  <span className="text-sm text-text-secondary">
                    Ordered {item.count} time{item.count !== 1 ? "s" : ""}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-text-muted text-center py-8">
              No order history yet
            </p>
          )}
        </div>
      </div>

      {/* Order History */}
      <div className="card">
        <h2 className="text-lg font-semibold text-text-primary mb-4">
          Order History
        </h2>
        {sortedOrders.length === 0 ? (
          <div className="text-center py-12">
            <ShoppingBag className="w-12 h-12 text-text-muted mx-auto mb-4" />
            <p className="text-text-muted">No orders yet</p>
          </div>
        ) : (
          <div className="space-y-4">
            {sortedOrders.map((order) => {
              const config = statusConfig[order.status] || {
                label: order.status,
                color: "badge-neutral",
                icon: AlertCircle,
              };
              const StatusIcon = config.icon;

              return (
                <div
                  key={order.id}
                  className="border border-border rounded-xl p-4"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={cn("badge", config.color)}>
                          <StatusIcon className="w-3 h-3 mr-1" />
                          {config.label}
                        </span>
                        {order.fulfillment_type && (
                          <span className="badge badge-neutral capitalize">
                            {order.fulfillment_type}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-text-secondary mt-1">
                        {formatDateTime(order.created_at, restaurantTimeZone)}
                      </p>
                    </div>
                    <div className="text-right">
                      {order.total_cents !== null && (
                        <p className="font-semibold text-text-primary">
                          {formatCurrency(order.total_cents / 100)}
                        </p>
                      )}
                      {order.pos_confirmation && (
                        <p className="text-xs text-text-muted">
                          #{order.pos_confirmation}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Order Items */}
                  {order.order_items && order.order_items.length > 0 && (
                    <div className="border-t border-border/50 pt-3 mt-3">
                      <div className="space-y-2">
                        {order.order_items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between text-sm"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-text-muted">
                                {item.quantity}x
                              </span>
                              <span className="text-text-primary">
                                {item.item_name}
                              </span>
                            </div>
                            {item.total_price_cents !== null && (
                              <span className="text-text-secondary">
                                {formatCurrency(item.total_price_cents / 100)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {order.estimated_pickup_time && (
                    <div className="border-t border-border/50 pt-3 mt-3">
                      <div className="flex items-center gap-2 text-sm text-text-secondary">
                        <Clock className="w-4 h-4" />
                        <span>Pickup: {order.estimated_pickup_time}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
