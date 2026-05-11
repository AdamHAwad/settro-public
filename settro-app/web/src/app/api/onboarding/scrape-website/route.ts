import { NextRequest, NextResponse } from "next/server";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

const SETTRO_API_URL = getBackendApiBaseUrl();

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const requestedRestaurantId = String(body?.restaurantId || "").trim();
    const websiteUrl = String(body?.websiteUrl || "").trim();

    if (!websiteUrl) {
      return NextResponse.json(
        { error: "Missing websiteUrl" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    let restaurantId = requestedRestaurantId;

    if (restaurantId) {
      const { data: membership } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .eq("restaurant_id", restaurantId)
        .limit(1)
        .maybeSingle();
      if (!membership) {
        return NextResponse.json(
          { error: "Restaurant not found" },
          { status: 404 }
        );
      }
    } else {
      const { data: membership } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      restaurantId = String(membership?.restaurant_id || "").trim();
      if (!restaurantId) {
        return NextResponse.json(
          { error: "Restaurant not found" },
          { status: 404 }
        );
      }
    }

    // Keep the deprecated web alias thin while routing through the unified crawl job API.
    const response = await fetch(`${SETTRO_API_URL}/onboarding/website-crawl/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        restaurantId,
        requestedByUserId: user.id,
        websiteUrl,
        purpose: body?.purpose,
        force: body?.force,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      logMobileFlowEvent(
        "onboarding_website_scrape_failed_upstream",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId,
          status: response.status,
          websiteUrl,
        }),
        "warn"
      );
      return NextResponse.json(
        { error: data.error || "Failed to analyze website" },
        { status: response.status }
      );
    }

    logMobileFlowEvent(
      "onboarding_website_scrape_started",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId,
        websiteUrl,
      })
    );

    return NextResponse.json(data);
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_website_scrape_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to analyze website",
      },
      { status: 500 }
    );
  }
}
