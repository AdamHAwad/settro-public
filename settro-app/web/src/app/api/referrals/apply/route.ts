import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";

// Use service role to apply referral (needs to update restaurants table)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/**
 * POST /api/referrals/apply
 *
 * After a user signs up (and the DB trigger creates their restaurant),
 * this endpoint applies a referral code to their restaurant.
 *
 * Body: { userId: string, referralCode: string }
 */
export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.auth);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const { userId, referralCode } = await request.json();

    if (!userId || !referralCode) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const normalizedCode = referralCode.toUpperCase().trim();

    // Validate referral code - find the referring restaurant
    const { data: referrer } = await supabaseAdmin
      .from("restaurants")
      .select("id")
      .eq("referral_code", normalizedCode)
      .single();

    if (!referrer) {
      return NextResponse.json(
        { error: "Invalid referral code" },
        { status: 404 }
      );
    }

    // Find the user's restaurant (created by the DB trigger)
    const { data: userRestaurant } = await supabaseAdmin
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", userId)
      .single();

    if (!userRestaurant) {
      return NextResponse.json(
        { error: "Restaurant not found for user" },
        { status: 404 }
      );
    }

    // Don't allow self-referral
    if (userRestaurant.restaurant_id === referrer.id) {
      return NextResponse.json(
        { error: "Cannot use your own referral code" },
        { status: 400 }
      );
    }

    // Check if referral already exists for this restaurant
    const { data: existingReferral } = await supabaseAdmin
      .from("referrals")
      .select("id")
      .eq("referred_restaurant_id", userRestaurant.restaurant_id)
      .single();

    if (existingReferral) {
      // Already has a referral, skip silently
      return NextResponse.json({ success: true, alreadyApplied: true });
    }

    // Update the restaurant with referral info
    await supabaseAdmin
      .from("restaurants")
      .update({
        referred_by_restaurant_id: referrer.id,
        referral_signup_at: new Date().toISOString(),
      })
      .eq("id", userRestaurant.restaurant_id);

    // Create a referral record
    await supabaseAdmin.from("referrals").insert({
      referring_restaurant_id: referrer.id,
      referred_restaurant_id: userRestaurant.restaurant_id,
      referral_code: normalizedCode,
      status: "pending",
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error applying referral:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
