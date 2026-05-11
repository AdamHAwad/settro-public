import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  type SupportedPosProvider,
  isSupportedPosProvider,
} from "@/lib/pos-types";
import { isNonTerminalPosSwitchStatus } from "@/lib/pos-switch";
import {
  PosSwitchSchemaNotReadyError,
  assertPosSwitchSchemaReady,
  getOwnedRestaurantForUser,
  getPosSwitchBlockers,
} from "@/lib/pos-switch-server";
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
    const targetProviderRaw = String(body?.targetProvider || body?.target_provider || "").trim().toLowerCase();
    if (!isSupportedPosProvider(targetProviderRaw)) {
      return NextResponse.json({ error: "Unsupported POS provider" }, { status: 400 });
    }
    const targetProvider = targetProviderRaw as SupportedPosProvider;

    const admin = createAdminClient();
    await assertPosSwitchSchemaReady();
    const { data: restaurant, error: restaurantError } = await admin
      .from("restaurants")
      .select("id, ordering_site_type")
      .eq("id", ownedRestaurant.restaurant_id)
      .maybeSingle();

    if (restaurantError || !restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    const currentProvider = String(restaurant.ordering_site_type || "").trim().toLowerCase();
    if (!isSupportedPosProvider(currentProvider)) {
      return NextResponse.json(
        { status: "blocked", reasons: ["This restaurant is not currently using a supported POS provider."] },
        { status: 200 }
      );
    }

    const { data: existingSwitches, error: existingSwitchError } = await admin
      .from("restaurant_pos_switches")
      .select("id, to_provider, status")
      .eq("restaurant_id", restaurant.id)
      .in("status", ["awaiting_auth", "syncing_target_menu"])
      .order("started_at", { ascending: false })
      .limit(1);

    if (existingSwitchError) {
      return NextResponse.json(
        { error: existingSwitchError.message || "Failed to load existing POS switch" },
        { status: 500 }
      );
    }

    const existingSwitch = Array.isArray(existingSwitches) ? existingSwitches[0] || null : null;
    const returnTo = "/settings?tab=ordering";

    if (
      existingSwitch &&
      isSupportedPosProvider(existingSwitch.to_provider) &&
      existingSwitch.to_provider === targetProvider &&
      isNonTerminalPosSwitchStatus(existingSwitch.status)
    ) {
      if (existingSwitch.status === "awaiting_auth") {
        const redirectUrl = `/api/${targetProvider}/connect?restaurant_id=${encodeURIComponent(
          restaurant.id
        )}&flow=switch&switch_id=${encodeURIComponent(existingSwitch.id)}&return_to=${encodeURIComponent(returnTo)}`;

        return NextResponse.json({
          status: "redirect",
          redirectUrl,
          switchId: existingSwitch.id,
        });
      }

      return NextResponse.json({
        status: "redirect",
        redirectUrl: `${returnTo}&ordering=switch_pending&switch_id=${encodeURIComponent(existingSwitch.id)}`,
        switchId: existingSwitch.id,
      });
    }

    const blockers = await getPosSwitchBlockers(restaurant.id, targetProvider, null);
    if (blockers.blocked) {
      return NextResponse.json(
        { status: "blocked", reasons: blockers.reasons, currentProvider: blockers.currentProvider },
        { status: 200 }
      );
    }

    const { data: inserted, error: insertError } = await admin
      .from("restaurant_pos_switches")
      .insert({
        restaurant_id: restaurant.id,
        initiated_by_user_id: user.id,
        from_provider: currentProvider,
        to_provider: targetProvider,
        status: "awaiting_auth",
      })
      .select("id")
      .single();

    if (insertError || !inserted?.id) {
      return NextResponse.json(
        { error: insertError?.message || "Failed to start POS switch" },
        { status: 500 }
      );
    }

    const redirectUrl = `/api/${targetProvider}/connect?restaurant_id=${encodeURIComponent(
      restaurant.id
    )}&flow=switch&switch_id=${encodeURIComponent(inserted.id)}&return_to=${encodeURIComponent(returnTo)}`;

    return NextResponse.json({
      status: "redirect",
      redirectUrl,
      switchId: inserted.id,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("POS switch start failed", error);

    if (error instanceof PosSwitchSchemaNotReadyError) {
      return NextResponse.json(
        { error: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: "Failed to start POS switch" },
      { status: 500 }
    );
  }
}
