import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { stripe, PLAN_CONFIGS, isValidPlan, SubscriptionPlan } from "@/lib/stripe";
import * as Sentry from "@sentry/nextjs";

// Plan rank for upgrade validation (higher = more features)
const PLAN_RANK: Record<string, number> = {
  minimal: 1,
  growth: 2,
  scale: 3,
  // Legacy 'minimum' is equivalent to 'growth'
  minimum: 2,
};

/**
 * POST /api/billing/upgrade
 * Upgrade subscription to a higher tier plan.
 * Supports upgrade paths: minimal→growth, minimal→scale, growth→scale
 * Uses Stripe's subscription update API with proration.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // Get authenticated user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get user's restaurant with subscription info
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select(
        "restaurant_id, restaurants(id, subscription_plan, subscription_status, stripe_subscription_id)"
      )
      .eq("user_id", user.id)
      .single();

    if (!userRestaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    type RestaurantData = {
      id: string;
      subscription_plan: string | null;
      subscription_status: string | null;
      stripe_subscription_id: string | null;
    };
    const restaurantsData = userRestaurant.restaurants as
      | RestaurantData[]
      | RestaurantData
      | null;
    const restaurant = Array.isArray(restaurantsData)
      ? restaurantsData[0]
      : restaurantsData;

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    // Parse target plan from request body
    const body = await request.json().catch(() => ({}));
    const targetPlan = body.targetPlan as string | undefined;

    if (!targetPlan || !isValidPlan(targetPlan)) {
      return NextResponse.json(
        { error: "Invalid target plan. Must be 'minimal', 'growth', or 'scale'." },
        { status: 400 }
      );
    }

    // Get current plan rank (handle legacy 'minimum' as 'growth')
    const currentPlan = restaurant.subscription_plan || "minimal";
    const currentRank = PLAN_RANK[currentPlan] || 0;
    const targetRank = PLAN_RANK[targetPlan] || 0;

    // Validate this is an upgrade (not downgrade or same tier)
    if (targetRank <= currentRank) {
      if (currentPlan === targetPlan || (currentPlan === "minimum" && targetPlan === "growth")) {
        return NextResponse.json(
          { error: `You are already on the ${targetPlan === "growth" ? "Growth" : targetPlan.charAt(0).toUpperCase() + targetPlan.slice(1)} plan` },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: "Cannot downgrade via this endpoint. Use the Stripe billing portal to change your plan." },
        { status: 400 }
      );
    }

    // Validate subscription is active
    const activeStatuses = ["active", "trial", "grace_period"];
    if (!activeStatuses.includes(restaurant.subscription_status || "")) {
      return NextResponse.json(
        { error: "No active subscription found. Please subscribe first." },
        { status: 400 }
      );
    }

    // Validate stripe_subscription_id exists
    if (!restaurant.stripe_subscription_id) {
      return NextResponse.json(
        { error: "No Stripe subscription found. Please contact support." },
        { status: 400 }
      );
    }

    // Retrieve the current Stripe subscription
    const subscription = await stripe.subscriptions.retrieve(
      restaurant.stripe_subscription_id
    );

    if (!subscription.items.data[0]) {
      return NextResponse.json(
        { error: "Invalid subscription structure" },
        { status: 500 }
      );
    }

    // Get the target plan config
    const targetPlanConfig = PLAN_CONFIGS[targetPlan as SubscriptionPlan];

    // Update the subscription item to the new price with proration
    await stripe.subscriptions.update(restaurant.stripe_subscription_id, {
      items: [
        {
          id: subscription.items.data[0].id,
          price: targetPlanConfig.priceId,
        },
      ],
      proration_behavior: "create_prorations",
      metadata: {
        ...subscription.metadata,
        plan: targetPlan,
      },
    });

    // Update the database immediately (webhook will also confirm)
    await supabase
      .from("restaurants")
      .update({ subscription_plan: targetPlan })
      .eq("id", restaurant.id);

    const planDisplayName = targetPlan.charAt(0).toUpperCase() + targetPlan.slice(1);
    console.log(`Upgraded restaurant ${restaurant.id} from ${currentPlan} to ${targetPlan}`);

    return NextResponse.json({
      success: true,
      plan: targetPlan,
      message: `Successfully upgraded to Settro ${planDisplayName}!`,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error upgrading subscription:", error);
    return NextResponse.json(
      { error: "Failed to upgrade subscription" },
      { status: 500 }
    );
  }
}
