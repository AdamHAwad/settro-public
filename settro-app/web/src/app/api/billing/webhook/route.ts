import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { getStripe, getPlanFromPriceId } from "@/lib/stripe";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { checkRateLimit, rateLimitConfigs } from "@/lib/rate-limit";
import * as Sentry from "@sentry/nextjs";
import { persistInvoiceMetricsEvent } from "@/lib/admin/metrics-ingest";
import { processReferralInvoicePaid } from "@/lib/referrals/rewards";

// Lazy initialization for build-time compatibility
let supabaseAdminInstance: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (!supabaseAdminInstance) {
    supabaseAdminInstance = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return supabaseAdminInstance;
}

async function handler(request: NextRequest) {
  const body = await request.text();
  const headersList = await headers();
  const signature = headersList.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    event = getStripe().webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err) {
    const error = err as Error;
    Sentry.captureException(error);
    console.error("Webhook signature verification failed:", error.message);
    return NextResponse.json(
      { error: "Invalid signature" },
      { status: 400 }
    );
  }

  try {
    try {
      await persistInvoiceMetricsEvent(getSupabaseAdmin(), event);
    } catch (ingestError) {
      Sentry.captureException(ingestError);
      console.error("Metrics invoice ingestion failed", ingestError);
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        await handleCheckoutCompleted(session);
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object as Stripe.Subscription;
        await handleSubscriptionChange(subscription);
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        await handleSubscriptionDeleted(subscription);
        break;
      }

      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice;
        await handlePaymentSucceeded(invoice);
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        await handleInvoicePaid(event, invoice);
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        await handlePaymentFailed(invoice);
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error processing webhook:", error);
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 }
    );
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  if (!session.subscription) {
    console.error("No subscription in checkout session");
    return;
  }

  const subscription = await getStripe().subscriptions.retrieve(
    session.subscription as string
  );
  const restaurantId = subscription.metadata.restaurant_id;

  if (!restaurantId) {
    console.error("No restaurant_id in subscription metadata");
    return;
  }

  // Determine plan from metadata or price ID
  let plan: string = subscription.metadata.plan || "";
  if (!plan) {
    const priceId = subscription.items.data[0]?.price?.id;
    plan = priceId ? (getPlanFromPriceId(priceId) || "minimal") : "minimal";
  }

  await getSupabaseAdmin()
    .from("restaurants")
    .update({
      subscription_status: "active",
      subscription_plan: plan,
      stripe_subscription_id: session.subscription as string,
    })
    .eq("id", restaurantId);

  console.log(`Checkout completed for restaurant ${restaurantId}, plan: ${plan}`);
}

async function handleSubscriptionChange(subscription: Stripe.Subscription) {
  const restaurantId = subscription.metadata.restaurant_id;

  if (!restaurantId) {
    // Try to find by customer ID
    const { data: restaurant } = await getSupabaseAdmin()
      .from("restaurants")
      .select("id")
      .eq("stripe_customer_id", subscription.customer as string)
      .single();

    if (!restaurant) {
      console.error("Could not find restaurant for subscription");
      return;
    }

    await updateSubscriptionStatus(restaurant.id, subscription);
    return;
  }

  await updateSubscriptionStatus(restaurantId, subscription);
}

async function updateSubscriptionStatus(
  restaurantId: string,
  subscription: Stripe.Subscription
) {
  let status: string;
  let clearGracePeriod = false;

  switch (subscription.status) {
    case "active":
    case "trialing":
      status = subscription.status === "trialing" ? "trial" : "active";
      // Clear grace period when subscription becomes active (payment succeeded)
      clearGracePeriod = true;
      break;
    case "past_due":
      // Note: We handle past_due via invoice.payment_failed for grace period
      // This case handles when Stripe marks subscription as past_due directly
      status = "grace_period";
      break;
    case "canceled":
    case "unpaid":
      status = "canceled";
      break;
    default:
      status = subscription.status;
  }

  // Detect plan from current subscription price (handles upgrades/downgrades)
  const priceId = subscription.items.data[0]?.price?.id;
  const detectedPlan = priceId ? getPlanFromPriceId(priceId) : null;

  const updateData: Record<string, unknown> = {
    subscription_status: status,
    stripe_subscription_id: subscription.id,
    trial_ends_at: subscription.trial_end
      ? new Date(subscription.trial_end * 1000).toISOString()
      : null,
  };

  // Update plan if detected (handles upgrades/downgrades via Stripe portal)
  if (detectedPlan) {
    updateData.subscription_plan = detectedPlan;
  }

  // Clear grace period fields when subscription becomes active again
  if (clearGracePeriod) {
    updateData.grace_period_started_at = null;
    updateData.service_suspended_at = null;
  }

  await getSupabaseAdmin()
    .from("restaurants")
    .update(updateData)
    .eq("id", restaurantId);

  console.log(`Updated subscription status to ${status}${detectedPlan ? `, plan: ${detectedPlan}` : ""} for ${restaurantId}`);
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  const { data: restaurant } = await getSupabaseAdmin()
    .from("restaurants")
    .select("id")
    .eq("stripe_subscription_id", subscription.id)
    .single();

  if (!restaurant) {
    console.error("Could not find restaurant for deleted subscription");
    return;
  }

  await getSupabaseAdmin()
    .from("restaurants")
    .update({
      subscription_status: "canceled",
      stripe_subscription_id: null,
    })
    .eq("id", restaurant.id);

  console.log(`Subscription canceled for restaurant ${restaurant.id}`);
}

async function handlePaymentSucceeded(invoice: Stripe.Invoice) {
  // In newer Stripe versions, subscription might be accessed via parent
  const subscriptionId = (invoice as unknown as { subscription?: string }).subscription ||
    invoice.parent?.subscription_details?.subscription;
  if (!subscriptionId) return;

  const { data: restaurant } = await getSupabaseAdmin()
    .from("restaurants")
    .select("id, subscription_status")
    .eq("stripe_subscription_id", subscriptionId)
    .single();

  if (!restaurant) return;

  // If restaurant was in grace period, restore to active and clear grace period
  if (restaurant.subscription_status === "grace_period") {
    await getSupabaseAdmin()
      .from("restaurants")
      .update({
        subscription_status: "active",
        grace_period_started_at: null,
        service_suspended_at: null,
      })
      .eq("id", restaurant.id);

    console.log(`Payment succeeded - grace period ended, restored to active for restaurant ${restaurant.id}`);
  } else {
    console.log(`Payment succeeded for restaurant ${restaurant.id}`);
  }
}

async function handleInvoicePaid(event: Stripe.Event, invoice: Stripe.Invoice) {
  const result = await processReferralInvoicePaid(
    getSupabaseAdmin(),
    event.id,
    invoice
  );

  if (result.referralId) {
    console.log(
      `Processed referral invoice.paid for referral ${result.referralId}: ${result.reason}`
    );
  }
}

async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const subscriptionId = (invoice as unknown as { subscription?: string }).subscription ||
    invoice.parent?.subscription_details?.subscription;
  if (!subscriptionId) return;

  const { data: restaurant } = await getSupabaseAdmin()
    .from("restaurants")
    .select("id, subscription_status, grace_period_started_at")
    .eq("stripe_subscription_id", subscriptionId)
    .single();

  if (!restaurant) return;

  // Only start grace period if not already in one
  // This prevents resetting the grace period on subsequent failed payment attempts
  if (restaurant.subscription_status !== "grace_period") {
    await getSupabaseAdmin()
      .from("restaurants")
      .update({
        subscription_status: "grace_period",
        grace_period_started_at: new Date().toISOString(),
      })
      .eq("id", restaurant.id);

    console.log(`Payment failed - grace period started for restaurant ${restaurant.id}`);
  } else {
    console.log(`Payment failed - restaurant ${restaurant.id} already in grace period`);
  }
}

// Export with rate limiting applied (webhook endpoints - 1000 req/min)
export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, rateLimitConfigs.webhook);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }
  return handler(request);
}
