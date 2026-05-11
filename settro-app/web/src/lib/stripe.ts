import Stripe from "stripe";

// Lazy initialization to avoid build-time errors
let stripeInstance: Stripe | null = null;

export function getStripe(): Stripe {
  if (!stripeInstance) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("STRIPE_SECRET_KEY is not set in environment variables");
    }
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: "2025-12-15.clover",
      typescript: true,
    });
  }
  return stripeInstance;
}

// For backwards compatibility - will throw if used without STRIPE_SECRET_KEY
export const stripe = new Proxy({} as Stripe, {
  get(_, prop) {
    return getStripe()[prop as keyof Stripe];
  },
});

// Subscription plan types
export type SubscriptionPlan = "minimal" | "growth" | "scale";

export interface PlanConfig {
  id: SubscriptionPlan;
  name: string;
  priceId: string;
  priceMonthly: number;
  features: string[];
  hasCampaigns: boolean;
  hasPhone: boolean;
}

// Plan configurations
export const PLAN_CONFIGS: Record<SubscriptionPlan, PlanConfig> = {
  minimal: {
    id: "minimal",
    name: "Settro Minimal",
    priceId: process.env.STRIPE_MINIMAL_PRICE_ID || "price_settro_minimal_29",
    priceMonthly: 29,
    features: [
      "AI takes orders via Instagram DMs",
      "AI takes orders via Facebook Messenger",
      "Understands natural language",
      "Real-time conversation dashboard",
    ],
    hasCampaigns: false,
    hasPhone: false,
  },
  growth: {
    id: "growth",
    name: "Settro Growth",
    priceId: process.env.STRIPE_GROWTH_PRICE_ID || "price_settro_growth_59",
    priceMonthly: 59,
    features: [
      "Everything in Minimal",
      "Your own dedicated phone number",
      "AI recovers missed calls",
      "AI takes orders via text message",
    ],
    hasCampaigns: false,
    hasPhone: true,
  },
  scale: {
    id: "scale",
    name: "Settro Scale",
    priceId: process.env.STRIPE_SCALE_PRICE_ID || "price_settro_scale_89",
    priceMonthly: 89,
    features: [
      "Everything in Growth",
      "SMS Campaigns",
      "Audience segmentation",
      "Campaign analytics",
      "Priority support",
    ],
    hasCampaigns: true,
    hasPhone: true,
  },
};

/**
 * Get plan name from a Stripe price ID.
 * Returns null if the price ID doesn't match any known plan.
 */
export function getPlanFromPriceId(priceId: string): SubscriptionPlan | null {
  for (const [planKey, config] of Object.entries(PLAN_CONFIGS)) {
    if (config.priceId === priceId) {
      return planKey as SubscriptionPlan;
    }
  }
  return null;
}

/**
 * Validate that a string is a valid subscription plan.
 */
export function isValidPlan(plan: string | null | undefined): plan is SubscriptionPlan {
  return plan === "minimal" || plan === "growth" || plan === "scale";
}
