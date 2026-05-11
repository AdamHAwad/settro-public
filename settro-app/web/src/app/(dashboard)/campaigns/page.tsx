import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import CampaignsClient from "./CampaignsClient";

export default async function CampaignsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, restaurants(subscription_plan)")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  const restaurantData = userRestaurant.restaurants as
    | { subscription_plan: string | null }
    | { subscription_plan: string | null }[]
    | null;
  const restaurant = Array.isArray(restaurantData) ? restaurantData[0] : restaurantData;
  const subscriptionPlan = restaurant?.subscription_plan || "minimum";

  return <CampaignsClient initialSubscriptionPlan={subscriptionPlan} />;
}
