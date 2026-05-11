import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  PosSwitchSchemaNotReadyError,
  assertPosSwitchSchemaReady,
  clearStagedProviderConfig,
  getOwnedRestaurantForUser,
} from "@/lib/pos-switch-server";
import { isSupportedPosProvider } from "@/lib/pos-types";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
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

    const body = await request.json().catch(() => ({}));
    const requestedSwitchId = String(body?.switchId || body?.switch_id || "").trim();

    const admin = createAdminClient();
    await assertPosSwitchSchemaReady();
    let switchQuery = admin
      .from("restaurant_pos_switches")
      .select("id, restaurant_id, to_provider, status")
      .eq("restaurant_id", ownedRestaurant.restaurant_id)
      .in("status", ["awaiting_auth", "syncing_target_menu"])
      .order("started_at", { ascending: false })
      .limit(1);

    if (requestedSwitchId) {
      switchQuery = admin
        .from("restaurant_pos_switches")
        .select("id, restaurant_id, to_provider, status")
        .eq("restaurant_id", ownedRestaurant.restaurant_id)
        .eq("id", requestedSwitchId)
        .limit(1);
    }

    const { data: rows, error: switchError } = await switchQuery;
    const currentSwitch = Array.isArray(rows) ? rows[0] || null : null;

    if (switchError || !currentSwitch) {
      return NextResponse.json({ error: "Switch not found" }, { status: 404 });
    }

    if (!isSupportedPosProvider(currentSwitch.to_provider)) {
      return NextResponse.json({ error: "Unsupported target provider" }, { status: 400 });
    }

    const { data: restaurant } = await admin
      .from("restaurants")
      .select("ordering_site_config")
      .eq("id", ownedRestaurant.restaurant_id)
      .maybeSingle();

    const nextConfig = clearStagedProviderConfig(
      restaurant?.ordering_site_config as Record<string, unknown> | null,
      currentSwitch.to_provider
    );

    const { error: restaurantError } = await admin
      .from("restaurants")
      .update({
        ordering_site_config: nextConfig,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ownedRestaurant.restaurant_id);

    if (restaurantError) {
      return NextResponse.json(
        { error: restaurantError.message || "Failed to clear staged credentials" },
        { status: 500 }
      );
    }

    const { error: updateSwitchError } = await admin
      .from("restaurant_pos_switches")
      .update({
        status: "cancelled",
        error: null,
        completed_at: new Date().toISOString(),
      })
      .eq("id", currentSwitch.id)
      .in("status", ["awaiting_auth", "syncing_target_menu"]);

    if (updateSwitchError) {
      return NextResponse.json(
        { error: updateSwitchError.message || "Failed to cancel switch" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, switchId: currentSwitch.id });
  } catch (error) {
    Sentry.captureException(error);
    console.error("POS switch cancel failed", error);

    if (error instanceof PosSwitchSchemaNotReadyError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Failed to cancel POS switch" },
      { status: 500 }
    );
  }
}
