import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { stripe, PLAN_CONFIGS, isValidPlan, SubscriptionPlan } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyQualifiedReferralRewardsForRestaurant } from "@/lib/referrals/rewards";
import { getAppBaseUrl } from "@/lib/runtime-urls";
import { normalizeMobileAuthCallbackTarget } from "@/lib/auth/mobile-callback-target.mjs";
import * as Sentry from "@sentry/nextjs";
import {
  buildMobileFlowLogContext,
  logMobileFlowEvent,
  summarizeCallbackTarget,
  summarizeErrorForLogs,
} from "@/lib/mobile-flow-logging";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // Get authenticated user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Get user's restaurant
    const { data: userRestaurant } = await supabase
      .from("user_restaurants")
      .select("restaurant_id, restaurants(id, name, stripe_customer_id)")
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
      name: string;
      stripe_customer_id: string | null;
    };
    const restaurantsData = userRestaurant.restaurants as RestaurantData[] | RestaurantData | null;
    const restaurant = Array.isArray(restaurantsData) ? restaurantsData[0] : restaurantsData;

    if (!restaurant) {
      return NextResponse.json(
        { error: "Restaurant not found" },
        { status: 404 }
      );
    }

    // Parse and validate plan from request body
    const body = await request.json().catch(() => ({}));
    const plan = body.plan as string | undefined;
    const callbackTarget = normalizeMobileAuthCallbackTarget(body.callbackTarget);

    if (body.callbackTarget != null && !callbackTarget) {
      return NextResponse.json(
        { error: "A valid mobile callback target is required." },
        { status: 400 }
      );
    }

    if (!plan || !isValidPlan(plan)) {
      return NextResponse.json(
        { error: "Invalid plan. Must be 'minimal', 'growth', or 'scale'." },
        { status: 400 }
      );
    }

    const planConfig = PLAN_CONFIGS[plan as SubscriptionPlan];

    let customerId = restaurant.stripe_customer_id;

    // Create Stripe customer if doesn't exist
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: restaurant.name,
        metadata: {
          restaurant_id: restaurant.id,
          user_id: user.id,
        },
      });

      customerId = customer.id;

      // Save customer ID to database
      await supabase
        .from("restaurants")
        .update({ stripe_customer_id: customerId })
        .eq("id", restaurant.id);
    }

    await applyQualifiedReferralRewardsForRestaurant(
      createAdminClient(),
      restaurant.id
    );

    const origin = getAppBaseUrl();
    const mobileSuccessUrl = callbackTarget
      ? `${origin}/billing/mobile-return?callbackTarget=${encodeURIComponent(
          callbackTarget
        )}&billing=success`
      : null;
    const mobileCancelUrl = callbackTarget
      ? `${origin}/billing/mobile-return?callbackTarget=${encodeURIComponent(
          callbackTarget
        )}&billing=canceled`
      : null;

    // Create Stripe Checkout Session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price: planConfig.priceId,
          quantity: 1,
        },
      ],
      success_url: mobileSuccessUrl || `${origin}/onboarding?billing=success`,
      cancel_url: mobileCancelUrl || `${origin}/subscribe?billing=canceled`,
      subscription_data: {
        metadata: {
          restaurant_id: restaurant.id,
          plan: plan,
        },
      },
      allow_promotion_codes: true,
    });

    logMobileFlowEvent(
      "mobile_billing_checkout_created",
      buildMobileFlowLogContext(request, {
        userId: user.id,
        restaurantId: restaurant.id,
        plan,
        callbackTarget: summarizeCallbackTarget(callbackTarget),
        hasStripeCustomerId: Boolean(customerId),
      })
    );

    return NextResponse.json({ url: session.url });
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "mobile_billing_checkout_failed",
      {
        ...buildMobileFlowLogContext(request),
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      { error: "Failed to create checkout session" },
      { status: 500 }
    );
  }
}
