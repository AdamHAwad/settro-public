import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getRestaurantRedirectTarget,
  unwrapRelatedRestaurant,
} from "@/lib/restaurant-access";

export default async function Home() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Not logged in - go to login
  if (!user) {
    redirect("/login");
  }

  // Get user's restaurant and check status
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select(
      "restaurant_id, restaurants(id, subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
    )
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    // No restaurant linked - go to register
    redirect("/register");
  }

  const restaurant = unwrapRelatedRestaurant(userRestaurant.restaurants as any);
  redirect(getRestaurantRedirectTarget(restaurant));
}
