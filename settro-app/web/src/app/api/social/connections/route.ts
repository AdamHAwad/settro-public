import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { buildRestaurantSocialConnections } from "@/lib/social-connections.mjs";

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
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!membership?.restaurant_id) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const { data: restaurantData } = await supabase
      .from("restaurants")
      .select(
        [
          "facebook_page_id",
          "facebook_page_name",
          "facebook_page_access_token",
          "instagram_account_id",
          "instagram_access_token",
          "instagram_business_account_id",
        ].join(", ")
      )
      .eq("id", membership.restaurant_id)
      .single();
    return NextResponse.json(
      buildRestaurantSocialConnections(restaurantData || null),
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Social connections route failed", error);
    return errorResponse(
      "Failed to load social connections",
      500,
      "social_connections_failed"
    );
  }
}
