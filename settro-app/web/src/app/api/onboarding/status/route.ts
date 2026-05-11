import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { syncRestaurantActivationVideoStatus } from "@/lib/onboarding-activation-project.js";
import { getAuthorizedRestaurantMembershipForUser } from "@/lib/restaurant-membership";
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

    const { data: restaurant, error } = await admin
      .from("restaurants")
      .select(`
        id,
        name,
        onboarding_step,
        onboarding_completed,
        a2p_status,
        subscription_plan,
        legal_business_name,
        dba_name,
        ein,
        business_type,
        company_type,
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
        google_place_id,
        primary_forward_number,
        ordering_url,
        ordering_site_type,
        ordering_site_config,
        timezone,
        open_hours,
        fulfillment_modes,
        existing_website_url,
        scraped_brand_data,
        brand_logo_path,
        brand_logo_source_url,
        brand_logo_status,
        brand_logo_error,
        website_slug,
        website_generated_at,
        twilio_number_status,
        agency_setup_status
      `)
      .eq("id", membership.restaurantId)
      .single();

    if (error || !restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    const syncedRestaurant = (
      await syncRestaurantActivationVideoStatus({
        admin,
        restaurant: restaurant as Record<string, unknown>,
      })
    ).restaurant;

    return NextResponse.json({
      success: true,
      data: syncedRestaurant,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Status fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch status" },
      { status: 500 }
    );
  }
}
