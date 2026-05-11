import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildRestaurantSocialConnections } from "@/lib/social-connections.mjs";
import {
  backfillRestaurantActivationFromLatestWebsiteCrawl,
  buildMenuStatusSnapshot,
  buildMobileAccountState,
} from "@/lib/mobile-account-state.mjs";
import {
  serializeWebsiteCrawlJob,
  websiteCrawlResultCutoffIso,
} from "@/lib/website-crawl";
import { getActivationState } from "@/lib/onboarding-flow";
import { syncRestaurantActivationVideoStatus } from "@/lib/onboarding-activation-project.js";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
import { buildMobileFlowLogContext, logMobileFlowEvent } from "@/lib/mobile-flow-logging";

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errorResponse("Unauthorized", 401, "unauthorized");
    }

    const membership = await getAuthorizedRestaurantMembershipForUser(user.id);
    if (!membership?.restaurantId) {
      logMobileFlowEvent(
        "mobile_account_state_resolved",
        buildMobileFlowLogContext(request, {
          userId: user.id,
          restaurantId: null,
          redirectTarget: "/register",
        })
      );
      return NextResponse.json(
        buildMobileAccountState({
          user,
          membership: null,
          restaurant: null,
          channelConnections: buildRestaurantSocialConnections(null),
          menuStatus: buildMenuStatusSnapshot({ restaurant: null, menuCache: null }),
        }),
        {
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const admin = createAdminClient();
    const { data: restaurant, error: restaurantError } = await admin
      .from("restaurants")
      .select(`
        id,
        name,
        subscription_status,
        subscription_plan,
        onboarding_completed,
        install_source,
        existing_website_url,
        google_place_id,
        primary_forward_number,
        ordering_site_type,
        ordering_url,
        ordering_site_config,
        scraped_brand_data,
        website_slug,
        website_generated_at,
        brand_logo_path,
        brand_logo_source_url,
        brand_logo_status,
        brand_logo_error,
        legal_business_name,
        dba_name,
        ein,
        business_type,
        company_type,
        stock_exchange,
        stock_ticker,
        rep_first_name,
        rep_last_name,
        rep_email,
        rep_phone,
        rep_job_title,
        rep_job_position,
        street_address,
        street_address_2,
        city,
        state,
        zip_code,
        facebook_page_id,
        facebook_page_name,
        facebook_page_access_token,
        instagram_account_id,
        instagram_access_token,
        instagram_business_account_id
      `)
      .eq("id", membership.restaurantId)
      .single();

    if (restaurantError || !restaurant) {
      return errorResponse("Restaurant not found", 404, "restaurant_not_found");
    }

    const normalizedProvider =
      typeof restaurant.ordering_site_type === "string"
        ? restaurant.ordering_site_type
        : null;
    const posType =
      normalizedProvider === "square" || normalizedProvider === "clover"
        ? normalizedProvider
        : null;

    let menuCache: Record<string, unknown> | null = null;
    if (posType) {
      const { data } = await admin
        .from("restaurant_menu_cache")
        .select(
          "scrape_status, menu_data, scrape_error, scrape_started_at, last_synced_at, item_count, category_count"
        )
        .eq("restaurant_id", restaurant.id)
        .eq("pos_type", posType)
        .maybeSingle();
      menuCache = (data as Record<string, unknown> | null) ?? null;
    }

    const syncedRestaurant = (
      await syncRestaurantActivationVideoStatus({
        admin,
        restaurant: restaurant as Record<string, unknown>,
      })
    ).restaurant as typeof restaurant;

    const syncedActivation = getActivationState(syncedRestaurant.scraped_brand_data);
    const needsWebsiteCrawlBackfill =
      syncedActivation.food_image_candidates.length === 0 &&
      syncedActivation.fallback_image_candidates.length === 0;

    let mobileRestaurant = syncedRestaurant as Record<string, unknown>;
    if (needsWebsiteCrawlBackfill) {
      const { data: latestActivationCrawl } = await admin
        .from("website_crawl_jobs")
        .select("*")
        .eq("restaurant_id", syncedRestaurant.id)
        .eq("purpose", "activation_assets")
        .neq("status", "cancelled")
        .gte("created_at", websiteCrawlResultCutoffIso())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      mobileRestaurant = backfillRestaurantActivationFromLatestWebsiteCrawl({
        restaurant: syncedRestaurant,
        latestWebsiteCrawl: serializeWebsiteCrawlJob(
          (latestActivationCrawl as Record<string, unknown> | null) ?? null
        ),
      }) as typeof syncedRestaurant;
    }

    const accountState = buildMobileAccountState({
      user,
      membership,
      restaurant: mobileRestaurant,
      channelConnections: buildRestaurantSocialConnections(mobileRestaurant),
      menuStatus: buildMenuStatusSnapshot({
        restaurant: mobileRestaurant,
        menuCache,
      }),
    });

    logMobileFlowEvent(
      "mobile_account_state_resolved",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: syncedRestaurant.id,
        redirectTarget: accountState.redirectTarget,
        onboardingStep: accountState.onboarding?.currentStep ?? null,
        subscriptionStatus: syncedRestaurant.subscription_status ?? null,
      })
    );

    return NextResponse.json(
      accountState,
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_account_state_failed",
      buildMobileFlowLogContext(request),
      "error"
    );
    console.error("Mobile account-state route failed", error);
    return errorResponse(
      "Failed to load mobile account state",
      500,
      "mobile_account_state_failed"
    );
  }
}
