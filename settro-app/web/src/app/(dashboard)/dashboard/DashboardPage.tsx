import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { WelcomeConfetti } from "@/components/WelcomeConfetti";
import { hasPhoneFeatures } from "@/lib/utils";
import { Header } from "./_components/Header";
import { StatsSection } from "./_components/StatsSection";
import { MissedCallSection } from "./_components/MissedCallSection";
import { ChartsSection } from "./_components/ChartsSection";
import {
  getBusyHourPredictionsData,
  getCustomerFeedbackData,
  getDashboardData,
  getMissedCallRecoveryMetrics,
  getOrderSourcesData,
  getPopularItemsData,
  getSocialConnectionData,
  type BusyHourPredictionsData,
  type CustomerFeedbackData,
  type DashboardData,
  type MissedCallRecoveryMetrics,
  type PopularItemsData,
  type SocialConnectionData,
} from "@/lib/dashboard/query-loaders";
import { parseTimeFrame, type TimeFrame } from "@/lib/dashboard/timeframe";
import type { OrderSourceData } from "@/components/charts/OrderSourcesChart";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ timeframe?: string }>;
}) {
  const supabase = await createClient();
  const params = await searchParams;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, restaurants(subscription_plan, timezone)")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  const restaurantData = userRestaurant.restaurants as
    | { subscription_plan: string | null; timezone: string | null }
    | { subscription_plan: string | null; timezone: string | null }[]
    | null;
  const restaurant = Array.isArray(restaurantData)
    ? restaurantData[0]
    : restaurantData;
  const hasPhone = hasPhoneFeatures(restaurant?.subscription_plan);
  const restaurantTimeZone = restaurant?.timezone || "UTC";

  const timeFrame: TimeFrame = parseTimeFrame(params.timeframe);
  const restaurantId = userRestaurant.restaurant_id;

  const [
    dashboardData,
    socialData,
    popularItemsData,
    feedbackData,
    busyHourData,
    missedCallRecoveryData,
    orderSourcesData,
  ] = await Promise.all([
    getDashboardData(restaurantId, timeFrame, restaurantTimeZone),
    getSocialConnectionData(restaurantId),
    getPopularItemsData(restaurantId, timeFrame),
    getCustomerFeedbackData(restaurantId, timeFrame),
    getBusyHourPredictionsData(restaurantId, timeFrame, restaurantTimeZone),
    getMissedCallRecoveryMetrics(restaurantId, timeFrame),
    getOrderSourcesData(restaurantId, timeFrame),
  ]);

  return (
    <div className="space-y-8">
      <WelcomeConfetti />

      <Header timeFrame={timeFrame} />

      <StatsSection
        hasPhone={hasPhone}
        timeFrame={timeFrame}
        data={dashboardData}
        feedbackStats={feedbackData.stats}
      />

      <MissedCallSection
        hasPhone={hasPhone}
        timeFrame={timeFrame}
        data={missedCallRecoveryData}
      />

      <ChartsSection
        hasPhone={hasPhone}
        dashboardData={dashboardData}
        socialData={socialData}
        popularItemsData={popularItemsData}
        feedbackData={feedbackData}
        busyHourData={busyHourData}
        orderSourcesData={orderSourcesData}
      />
    </div>
  );
}
