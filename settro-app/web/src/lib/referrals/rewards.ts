import { SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import {
  getPlanFromPriceId,
  getStripe,
  PLAN_CONFIGS,
  SubscriptionPlan,
} from "@/lib/stripe";

type AdminSupabaseClient = SupabaseClient<any, "public", any>;

const REFERRAL_REWARD_CURRENCY = "usd";

type ReferralRewardStatus = "pending" | "qualified" | "rewarded" | "expired";

interface ReferralRewardRow {
  id: string;
  status: ReferralRewardStatus;
  referring_restaurant_id: string;
  referred_restaurant_id: string;
  qualified_at: string | null;
  qualified_invoice_id: string | null;
  qualified_event_id: string | null;
  reward_plan: SubscriptionPlan | null;
  reward_amount_cents: number | null;
  reward_currency: string;
  reward_stripe_customer_id: string | null;
  reward_stripe_balance_transaction_id: string | null;
}

interface RestaurantBillingRow {
  id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id?: string | null;
}

export interface ReferralRewardProcessResult {
  referralId: string | null;
  qualified: boolean;
  rewarded: boolean;
  reason:
    | "qualified"
    | "rewarded"
    | "already_rewarded"
    | "already_qualified"
    | "no_referral"
    | "no_subscription"
    | "no_restaurant"
    | "no_plan"
    | "no_stripe_customer"
    | "unsupported_status";
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readStripeRefId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value) {
    return asString((value as { id?: unknown }).id);
  }
  return null;
}

function extractSubscriptionId(invoice: Stripe.Invoice): string | null {
  return (
    readStripeRefId((invoice as unknown as { subscription?: unknown }).subscription) ||
    asString(invoice.parent?.subscription_details?.subscription)
  );
}

function normalizeRewardPlan(
  plan: string | null | undefined
): SubscriptionPlan | null {
  if (plan === "minimal") return "minimal";
  if (plan === "growth" || plan === "minimum") return "growth";
  if (plan === "scale") return "scale";
  return null;
}

function getReferralRewardAmountCents(plan: SubscriptionPlan): number {
  return PLAN_CONFIGS[plan].priceMonthly * 100;
}

function extractSubscriptionPriceId(subscription: Stripe.Subscription): string | null {
  return asString(subscription.items.data[0]?.price?.id);
}

async function resolveSubscriptionFromInvoice(
  invoice: Stripe.Invoice
): Promise<Stripe.Subscription | null> {
  const subscriptionId = extractSubscriptionId(invoice);
  if (!subscriptionId) return null;

  try {
    return await getStripe().subscriptions.retrieve(subscriptionId);
  } catch {
    return null;
  }
}

async function resolveRestaurantByInvoice(
  supabase: AdminSupabaseClient,
  invoice: Stripe.Invoice,
  subscription: Stripe.Subscription | null
): Promise<RestaurantBillingRow | null> {
  const subscriptionRestaurantId = asString(subscription?.metadata?.restaurant_id);
  if (subscriptionRestaurantId) {
    const { data } = await supabase
      .from("restaurants")
      .select("id, stripe_customer_id, stripe_subscription_id")
      .eq("id", subscriptionRestaurantId)
      .maybeSingle<RestaurantBillingRow>();

    if (data) return data;
  }

  const subscriptionId = extractSubscriptionId(invoice);
  if (subscriptionId) {
    const { data } = await supabase
      .from("restaurants")
      .select("id, stripe_customer_id, stripe_subscription_id")
      .eq("stripe_subscription_id", subscriptionId)
      .maybeSingle<RestaurantBillingRow>();

    if (data) return data;
  }

  const customerId = readStripeRefId(invoice.customer);
  if (!customerId) return null;

  const { data } = await supabase
    .from("restaurants")
    .select("id, stripe_customer_id, stripe_subscription_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle<RestaurantBillingRow>();

  return data ?? null;
}

function resolveRewardPlan(
  subscription: Stripe.Subscription | null
): SubscriptionPlan | null {
  if (!subscription) {
    return null;
  }

  const pricePlan = getPlanFromPriceId(extractSubscriptionPriceId(subscription) || "");
  if (pricePlan) return pricePlan;
  return normalizeRewardPlan(subscription?.metadata?.plan);
}

async function readReferralById(
  supabase: AdminSupabaseClient,
  referralId: string
): Promise<ReferralRewardRow | null> {
  const { data } = await supabase
    .from("referrals")
    .select(
      "id, status, referring_restaurant_id, referred_restaurant_id, qualified_at, qualified_invoice_id, qualified_event_id, reward_plan, reward_amount_cents, reward_currency, reward_stripe_customer_id, reward_stripe_balance_transaction_id"
    )
    .eq("id", referralId)
    .maybeSingle<ReferralRewardRow>();

  return data ?? null;
}

async function applyQualifiedReferralReward(
  supabase: AdminSupabaseClient,
  referral: ReferralRewardRow
): Promise<ReferralRewardProcessResult> {
  if (referral.reward_stripe_balance_transaction_id) {
    return {
      referralId: referral.id,
      qualified: true,
      rewarded: true,
      reason: "already_rewarded",
    };
  }

  if (
    referral.status !== "qualified" ||
    !referral.reward_plan ||
    !referral.reward_amount_cents ||
    !referral.qualified_invoice_id
  ) {
    return {
      referralId: referral.id,
      qualified: referral.status === "qualified",
      rewarded: false,
      reason: "unsupported_status",
    };
  }

  const { data: referrer } = await supabase
    .from("restaurants")
    .select("id, stripe_customer_id")
    .eq("id", referral.referring_restaurant_id)
    .maybeSingle<RestaurantBillingRow>();

  if (!referrer?.stripe_customer_id) {
    return {
      referralId: referral.id,
      qualified: true,
      rewarded: false,
      reason: "no_stripe_customer",
    };
  }

  const balanceTransaction = await getStripe().customers.createBalanceTransaction(
    referrer.stripe_customer_id,
    {
      amount: -referral.reward_amount_cents,
      currency: referral.reward_currency || REFERRAL_REWARD_CURRENCY,
      description: `Referral credit for ${PLAN_CONFIGS[referral.reward_plan].name}`,
      metadata: {
        referral_id: referral.id,
        referring_restaurant_id: referral.referring_restaurant_id,
        referred_restaurant_id: referral.referred_restaurant_id,
        qualified_invoice_id: referral.qualified_invoice_id,
        reward_plan: referral.reward_plan,
        reward_amount_cents: String(referral.reward_amount_cents),
      },
    },
    {
      idempotencyKey: `referral_reward:${referral.id}:${referral.qualified_invoice_id}`,
    }
  );

  const rewardedAt = new Date().toISOString();
  const { data: updatedReferral } = await supabase
    .from("referrals")
    .update({
      status: "rewarded",
      rewarded_at: rewardedAt,
      reward_stripe_customer_id: referrer.stripe_customer_id,
      reward_stripe_balance_transaction_id: balanceTransaction.id,
      updated_at: rewardedAt,
    })
    .eq("id", referral.id)
    .eq("status", "qualified")
    .is("reward_stripe_balance_transaction_id", null)
    .select(
      "id, status, referring_restaurant_id, referred_restaurant_id, qualified_at, qualified_invoice_id, qualified_event_id, reward_plan, reward_amount_cents, reward_currency, reward_stripe_customer_id, reward_stripe_balance_transaction_id"
    )
    .maybeSingle<ReferralRewardRow>();

  if (!updatedReferral) {
    const existingReferral = await readReferralById(supabase, referral.id);
    if (existingReferral?.reward_stripe_balance_transaction_id) {
      return {
        referralId: referral.id,
        qualified: true,
        rewarded: true,
        reason: "already_rewarded",
      };
    }
  }

  return {
    referralId: referral.id,
    qualified: true,
    rewarded: true,
    reason: "rewarded",
  };
}

export async function processReferralInvoicePaid(
  supabase: AdminSupabaseClient,
  eventId: string,
  invoice: Stripe.Invoice
): Promise<ReferralRewardProcessResult> {
  const subscription = await resolveSubscriptionFromInvoice(invoice);
  if (!subscription) {
    return {
      referralId: null,
      qualified: false,
      rewarded: false,
      reason: "no_subscription",
    };
  }

  const referredRestaurant = await resolveRestaurantByInvoice(
    supabase,
    invoice,
    subscription
  );
  if (!referredRestaurant) {
    return {
      referralId: null,
      qualified: false,
      rewarded: false,
      reason: "no_restaurant",
    };
  }

  const { data: referral } = await supabase
    .from("referrals")
    .select(
      "id, status, referring_restaurant_id, referred_restaurant_id, qualified_at, qualified_invoice_id, qualified_event_id, reward_plan, reward_amount_cents, reward_currency, reward_stripe_customer_id, reward_stripe_balance_transaction_id"
    )
    .eq("referred_restaurant_id", referredRestaurant.id)
    .maybeSingle<ReferralRewardRow>();

  if (!referral) {
    return {
      referralId: null,
      qualified: false,
      rewarded: false,
      reason: "no_referral",
    };
  }

  if (referral.status === "rewarded") {
    return {
      referralId: referral.id,
      qualified: true,
      rewarded: true,
      reason: "already_rewarded",
    };
  }

  if (referral.status === "qualified") {
    return applyQualifiedReferralReward(supabase, referral);
  }

  if (referral.status !== "pending") {
    return {
      referralId: referral.id,
      qualified: false,
      rewarded: false,
      reason: "unsupported_status",
    };
  }

  const rewardPlan = resolveRewardPlan(subscription);
  if (!rewardPlan) {
    return {
      referralId: referral.id,
      qualified: false,
      rewarded: false,
      reason: "no_plan",
    };
  }

  const qualifiedAt = new Date().toISOString();
  const rewardAmountCents = getReferralRewardAmountCents(rewardPlan);
  const { data: qualifiedReferral } = await supabase
    .from("referrals")
    .update({
      status: "qualified",
      qualified_at: qualifiedAt,
      qualified_invoice_id: invoice.id,
      qualified_event_id: eventId,
      reward_plan: rewardPlan,
      reward_amount_cents: rewardAmountCents,
      reward_currency: REFERRAL_REWARD_CURRENCY,
      updated_at: qualifiedAt,
    })
    .eq("id", referral.id)
    .eq("status", "pending")
    .select(
      "id, status, referring_restaurant_id, referred_restaurant_id, qualified_at, qualified_invoice_id, qualified_event_id, reward_plan, reward_amount_cents, reward_currency, reward_stripe_customer_id, reward_stripe_balance_transaction_id"
    )
    .maybeSingle<ReferralRewardRow>();

  if (!qualifiedReferral) {
    const existingReferral = await readReferralById(supabase, referral.id);
    if (existingReferral?.status === "rewarded") {
      return {
        referralId: referral.id,
        qualified: true,
        rewarded: true,
        reason: "already_rewarded",
      };
    }
    if (existingReferral?.status === "qualified") {
      return applyQualifiedReferralReward(supabase, existingReferral);
    }
  }

  if (!qualifiedReferral) {
    return {
      referralId: referral.id,
      qualified: false,
      rewarded: false,
      reason: "unsupported_status",
    };
  }

  return applyQualifiedReferralReward(supabase, qualifiedReferral);
}

export async function applyQualifiedReferralRewardsForRestaurant(
  supabase: AdminSupabaseClient,
  restaurantId: string
): Promise<ReferralRewardProcessResult[]> {
  const { data: referrals } = await supabase
    .from("referrals")
    .select(
      "id, status, referring_restaurant_id, referred_restaurant_id, qualified_at, qualified_invoice_id, qualified_event_id, reward_plan, reward_amount_cents, reward_currency, reward_stripe_customer_id, reward_stripe_balance_transaction_id"
    )
    .eq("referring_restaurant_id", restaurantId)
    .eq("status", "qualified")
    .order("qualified_at", { ascending: true });

  const results: ReferralRewardProcessResult[] = [];

  for (const referral of (referrals || []) as ReferralRewardRow[]) {
    results.push(await applyQualifiedReferralReward(supabase, referral));
  }

  return results;
}
