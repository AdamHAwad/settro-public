import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  PosSwitchSchemaNotReadyError,
  assertPosSwitchSchemaReady,
  getOwnedRestaurantForUser,
} from "@/lib/pos-switch-server";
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

    const ownedRestaurant = await getOwnedRestaurantForUser(user.id);
    if (!ownedRestaurant?.restaurant_id) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const admin = createAdminClient();
    await assertPosSwitchSchemaReady();
    const { searchParams } = new URL(request.url);
    const switchId = String(searchParams.get("switchId") || searchParams.get("switch_id") || "").trim();

    const { data: restaurant } = await admin
      .from("restaurants")
      .select("id, ordering_site_type")
      .eq("id", ownedRestaurant.restaurant_id)
      .maybeSingle();

    let switchQuery = admin
      .from("restaurant_pos_switches")
      .select(
        "id, restaurant_id, from_provider, to_provider, status, error, started_at, authorization_completed_at, menu_sync_completed_at, completed_at"
      )
      .eq("restaurant_id", ownedRestaurant.restaurant_id)
      .order("started_at", { ascending: false })
      .limit(1);

    if (switchId) {
      switchQuery = admin
        .from("restaurant_pos_switches")
        .select(
          "id, restaurant_id, from_provider, to_provider, status, error, started_at, authorization_completed_at, menu_sync_completed_at, completed_at"
        )
        .eq("restaurant_id", ownedRestaurant.restaurant_id)
        .eq("id", switchId)
        .limit(1);
    }

    const { data: switches, error: switchError } = await switchQuery;
    if (switchError) {
      return NextResponse.json({ error: switchError.message }, { status: 500 });
    }

    const currentSwitch = Array.isArray(switches) ? switches[0] || null : null;
    let targetMenuSync: Record<string, unknown> | null = null;

    if (currentSwitch?.to_provider) {
      const { data: menuCache } = await admin
        .from("restaurant_menu_cache")
        .select("pos_type, scrape_status, scrape_error, last_synced_at, item_count, category_count")
        .eq("restaurant_id", ownedRestaurant.restaurant_id)
        .eq("pos_type", currentSwitch.to_provider)
        .maybeSingle();

      targetMenuSync = menuCache || null;
    }

    return NextResponse.json({
      restaurantId: ownedRestaurant.restaurant_id,
      currentProvider:
        typeof restaurant?.ordering_site_type === "string"
          ? restaurant.ordering_site_type
          : null,
      switch: currentSwitch,
      targetMenuSync,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("POS switch status failed", error);

    if (error instanceof PosSwitchSchemaNotReadyError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Failed to load POS switch status" },
      { status: 500 }
    );
  }
}
