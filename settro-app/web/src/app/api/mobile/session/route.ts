import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { checkStudioAccess } from "@/lib/plan-gate";
import { buildRestaurantSocialConnections } from "@/lib/social-connections.mjs";
import { getRestaurantRedirectTarget, unwrapRelatedRestaurant } from "@/lib/restaurant-access";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const { data: membership } = await supabase
      .from("user_restaurants")
      .select(
        "role, restaurant_id, restaurants(id, name, subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id, facebook_page_id, facebook_page_name, facebook_page_access_token, instagram_account_id, instagram_access_token, instagram_business_account_id)"
      )
      .eq("user_id", user.id)
      .single();

    if (!membership?.restaurant_id) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const studioAccess = await checkStudioAccess(supabase, user.id);
    const restaurantData = unwrapRelatedRestaurant(membership.restaurants as any);
    if (getRestaurantRedirectTarget(restaurantData) !== "/dashboard") {
      return errorResponse(
        "Studio session is only available after subscription and onboarding are complete.",
        403,
        "studio_access_unavailable"
      );
    }
    const channelConnections = buildRestaurantSocialConnections(restaurantData);

    return NextResponse.json(
      {
        user,
        restaurant: {
          id: membership.restaurant_id,
          name: restaurantData?.name || null,
          role: membership.role || null,
          subscriptionStatus: restaurantData?.subscription_status || null,
          subscriptionPlan: restaurantData?.subscription_plan || null,
        },
        studio: {
          plan: studioAccess.plan,
          quota: {
            weeklyCap: studioAccess.weeklyCap,
            used: studioAccess.used,
            remaining: studioAccess.remaining,
            resetAt: studioAccess.resetAt,
          },
        },
        channelConnections,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Mobile session route failed", error);
    return errorResponse(
      "Failed to load mobile session",
      500,
      "mobile_session_failed"
    );
  }
}
