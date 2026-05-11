import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl, getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const restaurantId = String(body?.restaurantId || "").trim();
    const requestedPosType = String(body?.posType || body?.pos_type || "").trim().toLowerCase();
    const requireActiveProvider = body?.requireActiveProvider !== false;
    const switchId = String(body?.switchId || body?.switch_id || "").trim() || null;

    if (!restaurantId) {
      return NextResponse.json(
        { error: "restaurantId required" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Get restaurant ordering URL
    const { data: restaurant, error: fetchError } = await supabase
      .from("restaurants")
      .select("id, ordering_url, ordering_site_type, name, website_slug")
      .eq("id", restaurantId)
      .single();

    if (fetchError || !restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const orderingSiteType = restaurant.ordering_site_type;
    const effectivePosType =
      requestedPosType === "square" || requestedPosType === "clover"
        ? requestedPosType
        : orderingSiteType;

    if (effectivePosType !== "square" && effectivePosType !== "clover") {
      return NextResponse.json(
        { error: "Unsupported POS for menu sync. Connect Square or Clover." },
        { status: 400 }
      );
    }

    const posType = effectivePosType;

    // Create/update cache record with in_progress status
    const { error: upsertError } = await supabase
      .from("restaurant_menu_cache")
      .upsert(
        {
          restaurant_id: restaurantId,
          pos_type: posType,
          scrape_status: "in_progress",
          scrape_started_at: new Date().toISOString(),
          menu_data: {},
          scrape_error: null,
        },
        { onConflict: "restaurant_id,pos_type" }
      );

    if (upsertError) {
      console.error("Error creating menu cache record:", upsertError);
      return NextResponse.json(
        { error: "Failed to initialize menu scraping" },
        { status: 500 }
      );
    }

    // Callback must go to the web app (Next.js), not the backend API service.
    const callbackUrl = new URL(`${getAppBaseUrl()}/api/menu/callback`);
    callbackUrl.searchParams.set("restaurant_id", restaurantId);
    callbackUrl.searchParams.set("pos_type", posType);
    if (switchId) {
      callbackUrl.searchParams.set("switch_id", switchId);
    }

    const backendPath =
      posType === "square" ? "/api/square/menu-sync" : "/api/clover/menu-sync";
    const backendUrl = `${getBackendApiBaseUrl()}${backendPath}`;

    console.log("[Menu Sync] ========================================");
    console.log(`[Menu Sync] Triggering ${posType} catalog sync`);
    console.log("[Menu Sync] URL:", backendUrl);
    console.log("[Menu Sync] Payload:", { restaurantId });

    fetch(backendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, requireActiveProvider }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          console.error("[Menu Sync] Backend sync failed:", response.status, data);
          await fetch(callbackUrl.toString(), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "failed",
              error:
                data?.details || data?.error || `${posType} menu sync failed`,
              pos_type: posType,
            }),
          });
          return;
        }

        await fetch(callbackUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "completed",
            menu_data: data?.menu_data,
            fulfillment_modes: data?.fulfillment_modes,
            open_hours: data?.open_hours,
            open_hours_meta: data?.open_hours_meta,
            pos_type: posType,
          }),
        });
      })
      .catch((err) => {
        Sentry.captureException(err);
        console.error(`[Menu Sync] Failed to trigger ${posType} menu sync:`, err);
        console.error("[Menu Sync] Error details:", err.message, err.stack);
      });

    return NextResponse.json({
      status: "scraping_started",
      message: `${posType === "square" ? "Square" : "Clover"} menu sync initiated`,
      restaurant_name: restaurant.name,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Menu scrape trigger error:", error);
    return NextResponse.json(
      { error: "Failed to start scraping" },
      { status: 500 }
    );
  }
}
