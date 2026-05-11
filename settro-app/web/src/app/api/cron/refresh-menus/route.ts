import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";
const CRON_SECRET = process.env.CRON_SECRET;

export async function POST(request: NextRequest) {
  try {
    // Verify cron secret to prevent unauthorized calls
    const authHeader = request.headers.get("authorization");
    if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }


    const supabase = createAdminClient();

    // Find all restaurants with menus older than 24 hours (or never scraped)
    const twentyFourHoursAgo = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();

    // Get restaurants that need refresh
    const { data: restaurants, error } = await supabase
      .from("restaurants")
      .select(
        `
        id,
        name,
        ordering_url,
        ordering_site_type,
        restaurant_menu_cache!left (
          last_synced_at,
          scrape_status,
          pos_type
        )
      `
      )
      .in("ordering_site_type", ["square", "clover"])
      .eq("onboarding_completed", true)
      ;

    if (error) {
      console.error("Error fetching restaurants:", error);
      return NextResponse.json(
        { error: "Failed to fetch restaurants" },
        { status: 500 }
      );
    }

    // Filter to restaurants needing refresh
    const needsRefresh = restaurants?.filter((r) => {
      const siteType = r.ordering_site_type;
      if (siteType !== "square" && siteType !== "clover") return false;

      const cache = Array.isArray(r.restaurant_menu_cache)
        ? r.restaurant_menu_cache.find((c: any) => c?.pos_type === siteType)
        : null;
      if (!cache) return true; // Never scraped
      if (cache.scrape_status === "in_progress") return false; // Already running
      if (!cache.last_synced_at) return true; // No sync time
      return new Date(cache.last_synced_at) < new Date(twentyFourHoursAgo);
    });

    if (!needsRefresh || needsRefresh.length === 0) {
      return NextResponse.json({
        message: "No menus need refresh",
        checked: restaurants?.length || 0,
      });
    }

    const baseUrl = getAppBaseUrl();
    let triggered = 0;
    const errors: string[] = [];

    // Trigger scrape for each restaurant (with small delay to avoid overwhelming)
    for (const restaurant of needsRefresh) {
      try {
        const posType = restaurant.ordering_site_type;
        if (posType !== "square" && posType !== "clover") continue;

        // Update status to in_progress
        await supabase.from("restaurant_menu_cache").upsert(
          {
            restaurant_id: restaurant.id,
            pos_type: posType,
            scrape_status: "in_progress",
            scrape_started_at: new Date().toISOString(),
          },
          { onConflict: "restaurant_id,pos_type" }
        );

        // Fire off scrape request
        // Trigger Settro's menu sync entrypoint (Square/Clover use backend API sync).
        fetch(`${baseUrl}/api/menu/scrape`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restaurantId: restaurant.id }),
        }).catch((err) => {
          Sentry.captureException(err);
          console.error(`Failed to trigger menu sync for ${restaurant.id}:`, err);
        });

        triggered++;

        // Small delay between requests
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (err) {
        console.error(`Error processing ${restaurant.id}:`, err);
        errors.push(restaurant.id);
      }
    }

    console.log(
      `Menu refresh cron: triggered ${triggered}/${needsRefresh.length} scrapes`
    );

    return NextResponse.json({
      message: "Menu refresh initiated",
      total_checked: restaurants?.length || 0,
      needs_refresh: needsRefresh.length,
      triggered,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Menu refresh cron error:", error);
    return NextResponse.json(
      { error: "Cron job failed" },
      { status: 500 }
    );
  }
}

// Also support GET for easy testing
export async function GET(request: NextRequest) {
  return POST(request);
}
