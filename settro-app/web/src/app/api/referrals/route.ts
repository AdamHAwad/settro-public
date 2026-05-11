import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import * as Sentry from "@sentry/nextjs";

// GET - Get restaurant's referral info and stats
export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user's restaurant
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id")
      .eq("user_id", user.id)
      .single();

    if (!userRestaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    // Get restaurant referral info
    const { data: restaurant, error: restaurantError } = await supabase
      .from("restaurants")
      .select(
        "id, name, referral_code, referred_by_restaurant_id"
      )
      .eq("id", userRestaurant.restaurant_id)
      .single();

    if (restaurantError || !restaurant) {
      return NextResponse.json(
        { error: "Failed to fetch restaurant" },
        { status: 500 }
      );
    }

    // Get referral statistics - how many restaurants have been referred by this one
    const { data: referrals, error: referralsError } = await supabase
      .from("referrals")
      .select(
        `
        id,
        status,
        created_at,
        qualified_at,
        rewarded_at,
        reward_plan,
        reward_amount_cents,
        reward_currency,
        referred_restaurant:referred_restaurant_id(id, name, created_at)
      `
      )
      .eq("referring_restaurant_id", restaurant.id)
      .order("created_at", { ascending: false });

    if (referralsError) {
      console.error("Error fetching referrals:", referralsError);
    }

    // Count stats
    const totalReferrals = referrals?.length || 0;
    const pendingReferrals =
      referrals?.filter((r) => r.status === "pending").length || 0;
    const qualifiedReferrals =
      referrals?.filter((r) => r.status === "qualified").length || 0;
    const rewardedReferrals =
      referrals?.filter((r) => r.status === "rewarded").length || 0;
    const creditsPendingApplicationCents =
      referrals?.reduce(
        (sum, referral) =>
          sum +
          (referral.status === "qualified"
            ? (referral.reward_amount_cents ?? 0)
            : 0),
        0
      ) || 0;
    const creditsAppliedCents =
      referrals?.reduce(
        (sum, referral) =>
          sum +
          (referral.status === "rewarded"
            ? (referral.reward_amount_cents ?? 0)
            : 0),
        0
      ) || 0;

    // Get who referred this restaurant (if anyone)
    let referredBy = null;
    if (restaurant.referred_by_restaurant_id) {
      const { data: referrer } = await supabase
        .from("restaurants")
        .select("id, name")
        .eq("id", restaurant.referred_by_restaurant_id)
        .single();
      referredBy = referrer;
    }

    return NextResponse.json({
      referralCode: restaurant.referral_code,
      creditsEarnedCents:
        creditsPendingApplicationCents + creditsAppliedCents,
      creditsAppliedCents,
      creditsPendingApplicationCents,
      currency: "usd",
      referredBy,
      stats: {
        totalReferrals,
        pendingReferrals,
        qualifiedReferrals,
        rewardedReferrals,
      },
      referrals: (referrals || []).map((referral) => ({
        ...referral,
        rewardPlan: referral.reward_plan,
        rewardAmountCents: referral.reward_amount_cents,
        currency: referral.reward_currency || "usd",
      })),
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error in referrals GET:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
