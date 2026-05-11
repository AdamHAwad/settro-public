import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { buildMenuStatusSnapshot } from "@/lib/mobile-account-state.mjs";
import * as Sentry from "@sentry/nextjs";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const membership = await getAuthorizedRestaurantMembershipForUser(
      user.id,
      searchParams.get("restaurantId")
    );

    if (!membership?.restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const admin = createAdminClient();

    // Fetch restaurant to get website_slug and POS type
    const { data: restaurant } = await admin
      .from("restaurants")
      .select("website_slug, ordering_site_type")
      .eq("id", membership.restaurantId)
      .single();
    const posType =
      restaurant?.ordering_site_type === "square" ||
      restaurant?.ordering_site_type === "clover"
        ? restaurant.ordering_site_type
        : null;

    let menuCache = null;
    let error = null;
    if (posType) {
      const response = await admin
        .from("restaurant_menu_cache")
        .select("scrape_status, menu_data, scrape_error, scrape_started_at, last_synced_at, item_count, category_count")
        .eq("restaurant_id", membership.restaurantId)
        .eq("pos_type", posType)
        .maybeSingle();
      menuCache = response.data;
      error = response.error;
    }

    if (error && error.code !== "PGRST116") {
      // PGRST116 = no rows returned
      console.error("Error fetching menu status:", error);
      return NextResponse.json(
        { error: "Failed to fetch menu status" },
        { status: 500 }
      );
    }

    return NextResponse.json(
      buildMenuStatusSnapshot({
        restaurant,
        menuCache,
      })
    );
  } catch (error) {
    Sentry.captureException(error);
    console.error("Menu status error:", error);
    return NextResponse.json(
      { error: "Failed to fetch menu status" },
      { status: 500 }
    );
  }
}
