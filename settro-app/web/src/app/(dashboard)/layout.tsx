import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthGuard } from "@/components/AuthGuard";
import { PageTransition } from "@/components/PageTransition";
import { RestaurantTimeZoneProvider } from "@/components/RestaurantTimeZoneProvider";
import {
  getRestaurantRedirectTarget,
  shouldShowCloverDemo,
  shouldShowSocialOnboardingChecklist,
  unwrapRelatedRestaurant,
} from "@/lib/restaurant-access";
import { isAiEmployeeEnabled } from "@/lib/ai-employee/config";
import { DashboardShell } from "./DashboardShell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Get the user's restaurant with subscription, onboarding, and social connection status
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select(
      "restaurant_id, restaurants(id, name, timezone, subscription_status, subscription_plan, onboarding_completed, grace_period_started_at, facebook_page_id, facebook_page_access_token, instagram_account_id, instagram_access_token, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
    )
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/register");
  }

  const restaurant = unwrapRelatedRestaurant(userRestaurant?.restaurants as any);
  const restaurantName = restaurant?.name || "My Restaurant";
  const restaurantTimeZone = restaurant?.timezone || "UTC";
  const subscriptionPlan = restaurant?.subscription_plan || "minimum";
  const subscriptionStatus = restaurant?.subscription_status;
  const accessTarget = getRestaurantRedirectTarget(restaurant);

  if (accessTarget !== "/dashboard") {
    redirect(accessTarget);
  }

  // Calculate grace period days remaining
  const isInGracePeriod = subscriptionStatus === "grace_period";
  let gracePeriodDaysRemaining = 0;
  if (isInGracePeriod && restaurant?.grace_period_started_at) {
    const gracePeriodEnd = new Date(restaurant.grace_period_started_at);
    gracePeriodEnd.setDate(gracePeriodEnd.getDate() + 7);
    const msRemaining = gracePeriodEnd.getTime() - Date.now();
    gracePeriodDaysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));
  }

  const facebookConnected = Boolean(
    restaurant?.facebook_page_id && restaurant?.facebook_page_access_token
  );
  const instagramConnected = Boolean(
    restaurant?.instagram_account_id && restaurant?.instagram_access_token
  );
  const showDemoNav = shouldShowCloverDemo(restaurant);
  const showSocialChecklist = shouldShowSocialOnboardingChecklist(restaurant);
  const showAiEmployeeNav = isAiEmployeeEnabled();

  return (
    <AuthGuard>
      <DashboardShell
        restaurantName={restaurantName}
        subscriptionPlan={subscriptionPlan}
        showDemoNav={showDemoNav}
        showAiEmployeeNav={showAiEmployeeNav}
        showSocialChecklist={showSocialChecklist}
        isInGracePeriod={isInGracePeriod}
        gracePeriodDaysRemaining={gracePeriodDaysRemaining}
        facebookConnected={facebookConnected}
        instagramConnected={instagramConnected}
      >
        <RestaurantTimeZoneProvider timeZone={restaurantTimeZone}>
          <PageTransition>{children}</PageTransition>
        </RestaurantTimeZoneProvider>
      </DashboardShell>
    </AuthGuard>
  );
}
