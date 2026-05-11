import { SupabaseClient } from "@supabase/supabase-js";
import {
  getCampaignChannelEntitlements,
  type CampaignChannelEntitlements,
} from "./utils";

/**
 * Result of a campaign access check.
 */
export interface CampaignAccessResult {
  allowed: boolean;
  restaurantId?: string;
  plan?: string | null;
  moduleAccess: boolean;
  allowedChannels: CampaignChannelEntitlements["allowedChannels"];
  lockedChannels: CampaignChannelEntitlements["lockedChannels"];
  smsAllowed: boolean;
}

export interface StudioAccessResult {
  allowed: boolean;
  restaurantId?: string;
  plan?: string | null;
  weeklyCap: number;
  used: number;
  remaining: number;
  resetAt: string;
}

const STUDIO_CHARGEABLE_STATES = [
  "submitted",
  "processing",
  "succeeded",
  "failed",
  "timed_out",
] as const;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function normalizeStudioPlan(plan: string | null | undefined): "minimal" | "growth" | "scale" {
  const normalized = String(plan || "").trim().toLowerCase();
  if (normalized === "minimum") return "growth";
  if (normalized === "growth" || normalized === "scale" || normalized === "minimal") {
    return normalized;
  }
  return "minimal";
}

function getStudioWeeklyCap(plan: "minimal" | "growth" | "scale"): number {
  const caps = {
    minimal: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_MINIMAL, 1),
    growth: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_GROWTH, 2),
    scale: parsePositiveInt(process.env.STUDIO_WEEKLY_CAP_SCALE, 3),
  };

  return caps[plan] ?? caps.minimal;
}

/**
 * Check if a user has access to Campaigns based on their subscription plan.
 * Used by campaign API routes to gate access.
 *
 * @param supabase - Authenticated Supabase client
 * @param userId - The user ID to check access for
 * @returns Object with `allowed` boolean, and optionally the `restaurantId` and `plan`
 */
export async function checkCampaignAccess(
  supabase: SupabaseClient,
  userId: string
): Promise<CampaignAccessResult> {
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, restaurants(subscription_plan)")
    .eq("user_id", userId)
    .single();

  if (!userRestaurant) {
    return {
      allowed: false,
      moduleAccess: false,
      allowedChannels: [],
      lockedChannels: ["sms", "facebook", "instagram"],
      smsAllowed: false,
    };
  }

  // Handle both array and single object return from Supabase join
  const restaurantData = userRestaurant.restaurants as
    | { subscription_plan: string | null }[]
    | { subscription_plan: string | null }
    | null;

  const restaurant = Array.isArray(restaurantData)
    ? restaurantData[0]
    : restaurantData;

  const plan = restaurant?.subscription_plan;
  const entitlements = getCampaignChannelEntitlements(plan);

  return {
    allowed: true,
    restaurantId: userRestaurant.restaurant_id,
    plan,
    moduleAccess: entitlements.moduleAccess,
    allowedChannels: entitlements.allowedChannels,
    lockedChannels: entitlements.lockedChannels,
    smsAllowed: entitlements.smsAllowed,
  };
}

/**
 * Check studio access and rolling 7-day usage quota for a user.
 * Studio is available for all active plans with weekly generation caps.
 */
export async function checkStudioAccess(
  supabase: SupabaseClient,
  userId: string
): Promise<StudioAccessResult> {
  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id, restaurants(subscription_plan)")
    .eq("user_id", userId)
    .single();

  const now = new Date();
  const sinceDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  if (!userRestaurant) {
    return {
      allowed: false,
      weeklyCap: 0,
      used: 0,
      remaining: 0,
      resetAt: now.toISOString(),
    };
  }

  const restaurantData = userRestaurant.restaurants as
    | { subscription_plan: string | null }[]
    | { subscription_plan: string | null }
    | null;

  const restaurant = Array.isArray(restaurantData)
    ? restaurantData[0]
    : restaurantData;

  const plan = normalizeStudioPlan(restaurant?.subscription_plan);
  const weeklyCap = getStudioWeeklyCap(plan);

  const { count: usageCount } = await supabase
    .from("social_video_generations")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", userRestaurant.restaurant_id)
    .in("status", [...STUDIO_CHARGEABLE_STATES])
    .gte("created_at", sinceDate.toISOString());

  const used = usageCount || 0;
  let resetAt = now.toISOString();

  const { data: oldestRow } = await supabase
    .from("social_video_generations")
    .select("created_at")
    .eq("restaurant_id", userRestaurant.restaurant_id)
    .in("status", [...STUDIO_CHARGEABLE_STATES])
    .gte("created_at", sinceDate.toISOString())
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (oldestRow?.created_at) {
    resetAt = new Date(
      new Date(oldestRow.created_at).getTime() + 7 * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  return {
    allowed: true,
    restaurantId: userRestaurant.restaurant_id,
    plan,
    weeklyCap,
    used,
    remaining: Math.max(0, weeklyCap - used),
    resetAt,
  };
}
