import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  hasConnectedPos,
  isCloverMarketplaceRestaurant,
  isVerificationComplete,
  normalizeUsForwardNumber,
  requiresForwardNumber,
} from "@/lib/onboarding-flow";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized", code: "unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const explicitRestaurantId = String(body?.restaurantId || "").trim();
    const admin = createAdminClient();

    let restaurantId = explicitRestaurantId;
    if (!restaurantId) {
      const { data: userRestaurant } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      restaurantId = String(userRestaurant?.restaurant_id || "").trim();
    } else {
      const { data: membership } = await admin
        .from("user_restaurants")
        .select("restaurant_id")
        .eq("user_id", user.id)
        .eq("restaurant_id", restaurantId)
        .limit(1)
        .maybeSingle();
      if (!membership) {
        return NextResponse.json(
          { error: "Restaurant not found", code: "unauthorized" },
          { status: 404 }
        );
      }
    }

    if (!restaurantId) {
      return NextResponse.json(
        { error: "Restaurant not found", code: "unauthorized" },
        { status: 404 }
      );
    }

    const { data: restaurant } = await admin
      .from("restaurants")
      .select(
        `
          id,
          onboarding_completed,
          existing_website_url,
          subscription_plan,
          install_source,
          primary_forward_number,
          google_place_id,
          ordering_site_type,
          ordering_site_config,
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
          city,
          state,
          zip_code
        `
      )
      .eq("id", restaurantId)
      .maybeSingle();

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found", code: "project_not_found" },
        { status: 404 }
      );
    }

    const hasWebsiteUrl = Boolean(
      String(restaurant.existing_website_url || "").trim()
    );
    const normalizedForwardNumber = normalizeUsForwardNumber(
      restaurant.primary_forward_number
    );
    const isCloverMarketplace = isCloverMarketplaceRestaurant(restaurant);
    if (!restaurant.onboarding_completed && !isCloverMarketplace) {
      if (!hasWebsiteUrl) {
        return NextResponse.json(
          {
            error: "Website URL is required before completing onboarding.",
            code: "website_required",
          },
          { status: 400 }
        );
      }

      if (!String(restaurant.google_place_id || "").trim()) {
        return NextResponse.json(
          {
            error:
              "Google Place ID is required before completing onboarding.",
            code: "google_place_id_required",
          },
          { status: 400 }
        );
      }

      if (!hasConnectedPos(restaurant)) {
        return NextResponse.json(
          {
            error: "Connect Square or Clover before completing onboarding.",
            code: "pos_connection_required",
          },
          { status: 400 }
        );
      }

      if (
        requiresForwardNumber(restaurant.subscription_plan) &&
        !normalizedForwardNumber
      ) {
        return NextResponse.json(
          {
            error:
              "A valid forwarding number is required before completing onboarding.",
            code: "forward_number_required",
          },
          { status: 400 }
        );
      }

      if (!isVerificationComplete(restaurant)) {
        return NextResponse.json(
          {
            error:
              "Business verification must be complete before finishing setup.",
            code: "verification_required",
          },
          { status: 400 }
        );
      }
    }

    const { error: updateError } = await admin
      .from("restaurants")
      .update({
        ...(normalizedForwardNumber
          ? { primary_forward_number: normalizedForwardNumber }
          : {}),
        onboarding_completed: true,
        onboarding_step: 8,
        a2p_status: "website_generated",
      })
      .eq("id", restaurantId);

    if (updateError) {
      return NextResponse.json(
        { error: "Failed to complete onboarding", code: "update_failed" },
        { status: 500 }
      );
    }

    logMobileFlowEvent(
      "onboarding_complete_succeeded",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId,
        onboardingCompleted: true,
      })
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_complete_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      { error: "Internal server error", code: "internal_error" },
      { status: 500 }
    );
  }
}
