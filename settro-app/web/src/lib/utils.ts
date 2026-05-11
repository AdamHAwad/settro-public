import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatTime,
} from "./date-time.mjs";
export {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatTime,
};

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Subscription plan types for client-side use.
 */
export type SubscriptionPlanType = "minimal" | "growth" | "scale";
export type CampaignChannelType = "sms" | "facebook" | "instagram";

export interface CampaignChannelEntitlements {
  moduleAccess: boolean;
  plan: SubscriptionPlanType;
  rawPlan: string | null | undefined;
  allowedChannels: CampaignChannelType[];
  lockedChannels: CampaignChannelType[];
  smsAllowed: boolean;
}

export interface CampaignFeatureConfig {
  allPlansEnabled: boolean;
  socialEnabled: boolean;
  smsScaleOnlyEnforced: boolean;
  offerModeEnabled: boolean;
}

const TRUE_ENV_VALUES = new Set(["1", "true", "yes", "on"]);

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  if (value == null) return fallback;
  return TRUE_ENV_VALUES.has(String(value).trim().toLowerCase());
}

export function isFastTabsEnabled(): boolean {
  return parseBooleanEnv(process.env.NEXT_PUBLIC_FAST_TABS_V1, false);
}

export function getCampaignFeatureConfig(): CampaignFeatureConfig {
  return {
    allPlansEnabled: parseBooleanEnv(
      process.env.NEXT_PUBLIC_CAMPAIGNS_ALL_PLANS_ENABLED ??
        process.env.CAMPAIGNS_ALL_PLANS_ENABLED,
      true
    ),
    socialEnabled: parseBooleanEnv(
      process.env.NEXT_PUBLIC_CAMPAIGNS_SOCIAL_ENABLED ??
        process.env.CAMPAIGNS_SOCIAL_ENABLED,
      true
    ),
    smsScaleOnlyEnforced: parseBooleanEnv(
      process.env.NEXT_PUBLIC_CAMPAIGNS_SMS_SCALE_ONLY_ENFORCED ??
        process.env.CAMPAIGNS_SMS_SCALE_ONLY_ENFORCED,
      true
    ),
    offerModeEnabled: parseBooleanEnv(
      process.env.NEXT_PUBLIC_CAMPAIGNS_OFFER_MODE_ENABLED ??
        process.env.CAMPAIGNS_OFFER_MODE_ENABLED,
      true
    ),
  };
}

/**
 * Default plan prices in dollars per month.
 * Can be overridden via NEXT_PUBLIC_PLAN_PRICE_* environment variables.
 */
const DEFAULT_PLAN_PRICES = {
  minimal: 29,
  growth: 59,
  scale: 89,
} as const;

/**
 * Get plan prices from environment variables with fallback to defaults.
 * Environment variables:
 * - NEXT_PUBLIC_PLAN_PRICE_MINIMAL (default: 29)
 * - NEXT_PUBLIC_PLAN_PRICE_GROWTH (default: 59)
 * - NEXT_PUBLIC_PLAN_PRICE_SCALE (default: 89)
 */
function getPlanPrices(): Record<SubscriptionPlanType, number> {
  return {
    minimal: parseInt(process.env.NEXT_PUBLIC_PLAN_PRICE_MINIMAL || "", 10) || DEFAULT_PLAN_PRICES.minimal,
    growth: parseInt(process.env.NEXT_PUBLIC_PLAN_PRICE_GROWTH || "", 10) || DEFAULT_PLAN_PRICES.growth,
    scale: parseInt(process.env.NEXT_PUBLIC_PLAN_PRICE_SCALE || "", 10) || DEFAULT_PLAN_PRICES.scale,
  };
}

/**
 * Plan prices in dollars per month.
 * Reads from NEXT_PUBLIC_PLAN_PRICE_* env vars, falls back to defaults.
 */
export const PLAN_PRICES: Record<SubscriptionPlanType, number> = getPlanPrices();

/**
 * Plan display names.
 */
export const PLAN_NAMES: Record<SubscriptionPlanType, string> = {
  minimal: "Settro Minimal",
  growth: "Settro Growth",
  scale: "Settro Scale",
} as const;

/**
 * Get the display name for a subscription plan.
 * Handles legacy 'minimum' plan by mapping to 'growth'.
 */
export function getPlanDisplayName(plan: string | null | undefined): string {
  if (plan === "minimal") return PLAN_NAMES.minimal;
  if (plan === "growth") return PLAN_NAMES.growth;
  if (plan === "scale") return PLAN_NAMES.scale;
  // Handle legacy 'minimum' as 'growth' for grandfathered users
  if (plan === "minimum") return PLAN_NAMES.growth;
  return "Settro Minimal"; // Default for unknown/null
}

/**
 * Get the price for a subscription plan.
 * Handles legacy 'minimum' plan by mapping to 'growth'.
 */
export function getPlanPrice(plan: string | null | undefined): number {
  if (plan === "minimal") return PLAN_PRICES.minimal;
  if (plan === "growth") return PLAN_PRICES.growth;
  if (plan === "scale") return PLAN_PRICES.scale;
  // Handle legacy 'minimum' as 'growth' for grandfathered users
  if (plan === "minimum") return PLAN_PRICES.growth;
  return PLAN_PRICES.minimal; // Default for unknown/null
}

/**
 * Check if a plan has access to Campaigns feature.
 * Campaign module is available on all plans.
 *
 * @deprecated Use getCampaignChannelEntitlements(plan).moduleAccess instead.
 */
export function hasCampaignAccess(plan: string | null | undefined): boolean {
  return getCampaignChannelEntitlements(plan).moduleAccess;
}

export function normalizeSubscriptionPlan(
  plan: string | null | undefined
): SubscriptionPlanType {
  const normalized = String(plan || "").trim().toLowerCase();
  if (normalized === "scale") return "scale";
  if (normalized === "growth" || normalized === "minimum") return "growth";
  return "minimal";
}

export function getCampaignChannelEntitlements(
  plan: string | null | undefined
): CampaignChannelEntitlements {
  const flags = getCampaignFeatureConfig();
  const normalizedPlan = normalizeSubscriptionPlan(plan);
  const moduleAccess = flags.allPlansEnabled || normalizedPlan === "scale";
  const smsAllowed = moduleAccess
    ? flags.smsScaleOnlyEnforced
      ? normalizedPlan === "scale"
      : true
    : false;

  let allowedChannels: CampaignChannelType[] = [];

  if (moduleAccess) {
    if (flags.socialEnabled) {
      allowedChannels.push("facebook", "instagram");
    }
    if (smsAllowed) {
      allowedChannels.push("sms");
    }
  }

  return {
    moduleAccess,
    plan: normalizedPlan,
    rawPlan: plan,
    allowedChannels: [...new Set(allowedChannels)],
    lockedChannels: (["sms", "facebook", "instagram"] as CampaignChannelType[]).filter(
      (channel) => !allowedChannels.includes(channel)
    ),
    smsAllowed,
  };
}

/**
 * Check if a plan has access to phone features (dedicated number, missed calls, SMS).
 * Growth and Scale plans have phone features.
 * Handles legacy 'minimum' plan (grandfathered to growth).
 */
export function hasPhoneFeatures(plan: string | null | undefined): boolean {
  return plan === "growth" || plan === "scale" || plan === "minimum";
}

export function formatPhoneNumber(phone: string): string {
  // Format E.164 to readable format
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 11 && cleaned.startsWith("1")) {
    const match = cleaned.match(/^1(\d{3})(\d{3})(\d{4})$/);
    if (match) {
      return `(${match[1]}) ${match[2]}-${match[3]}`;
    }
  }
  if (cleaned.length === 10) {
    const match = cleaned.match(/^(\d{3})(\d{3})(\d{4})$/);
    if (match) {
      return `(${match[1]}) ${match[2]}-${match[3]}`;
    }
  }
  return phone;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Default allowed ordering URL domains.
 * Can be overridden via NEXT_PUBLIC_ALLOWED_ORDERING_DOMAINS environment variable.
 * Format: comma-separated list of domains (e.g., "square.site,example.com")
 */
const DEFAULT_ALLOWED_DOMAINS: string[] = [];

/**
 * Get the list of allowed ordering URL domains from environment or defaults.
 */
export function getAllowedOrderingDomains(): string[] {
  const envDomains = process.env.NEXT_PUBLIC_ALLOWED_ORDERING_DOMAINS;
  if (envDomains) {
    return envDomains.split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
  }
  return DEFAULT_ALLOWED_DOMAINS;
}

/**
 * Validate that an ordering URL belongs to an allowed domain.
 * @param url - The ordering URL to validate
 * @returns Object with isValid boolean and optional error message
 */
export function validateOrderingUrl(url: string): { isValid: boolean; error?: string } {
  if (!url || !url.trim()) {
    return { isValid: false, error: "Online ordering URL is required" };
  }

  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    const allowedDomains = getAllowedOrderingDomains();

    // If allowlist is empty, accept any valid URL.
    if (allowedDomains.length === 0) {
      return { isValid: true };
    }

    const isAllowed = allowedDomains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );

    if (!isAllowed) {
      const domainList = allowedDomains.join(", ");
      return {
        isValid: false,
        error: `Ordering URL must be on: ${domainList}`,
      };
    }

    return { isValid: true };
  } catch {
    return { isValid: false, error: "Please enter a valid URL" };
  }
}
