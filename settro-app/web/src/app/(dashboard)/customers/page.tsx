import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CustomersList } from "@/components/CustomersList";

interface OrderData {
  id: string;
  status: string;
  total_cents: number | null;
  completed_at: string | null;
  created_at: string;
  order_items: Array<{
    id: string;
    item_name: string;
    quantity: number;
  }>;
}

interface ContactData {
  id: string;
  name: string | null;
  phone_e164: string;
  facebook_user_id: string | null;
  instagram_user_id: string | null;
  profile_picture_url: string | null;
  created_at: string;
  orders: OrderData[];
}

export interface CustomerWithStats {
  id: string;
  name: string | null;
  phone_e164: string;
  facebook_user_id: string | null;
  instagram_user_id: string | null;
  profile_picture_url: string | null;
  created_at: string;
  totalOrders: number;
  completedOrders: number;
  totalSpentCents: number;
  lastOrderDate: string | null;
  favoriteItems: Array<{ name: string; count: number }>;
}

function processCustomerData(contacts: ContactData[]): CustomerWithStats[] {
  return contacts
    .map((contact) => {
      const completedOrders = (contact.orders || []).filter(
        (o) => o.status === "completed"
      );

      const totalSpentCents = completedOrders.reduce(
        (sum, order) => sum + (order.total_cents || 0),
        0
      );

      const lastCompletedOrder = completedOrders.sort(
        (a, b) =>
          new Date(b.completed_at || b.created_at).getTime() -
          new Date(a.completed_at || a.created_at).getTime()
      )[0];

      // Calculate favorite items from completed orders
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
        .slice(0, 3);

      return {
        id: contact.id,
        name: contact.name,
        phone_e164: contact.phone_e164,
        facebook_user_id: contact.facebook_user_id,
        instagram_user_id: contact.instagram_user_id,
        profile_picture_url: contact.profile_picture_url,
        created_at: contact.created_at,
        totalOrders: contact.orders?.length || 0,
        completedOrders: completedOrders.length,
        totalSpentCents,
        lastOrderDate: lastCompletedOrder?.completed_at || lastCompletedOrder?.created_at || null,
        favoriteItems,
      };
    })
    .filter((customer) => customer.completedOrders > 0)
    .sort((a, b) => {
      // Sort by last order date, most recent first
      if (!a.lastOrderDate && !b.lastOrderDate) return 0;
      if (!a.lastOrderDate) return 1;
      if (!b.lastOrderDate) return -1;
      return new Date(b.lastOrderDate).getTime() - new Date(a.lastOrderDate).getTime();
    });
}

export default async function CustomersPage() {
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
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  // Get contacts with their orders and order items
  const { data: contacts } = await supabase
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
        order_items(id, item_name, quantity)
      )
    `
    )
    .eq("restaurant_id", userRestaurant.restaurant_id);

  const customers = processCustomerData((contacts as ContactData[]) || []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="heading-1">Customers</h1>
        <p className="text-text-secondary mt-1">
          View customer profiles and order history
        </p>
      </div>

      <CustomersList customers={customers} />
    </div>
  );
}
