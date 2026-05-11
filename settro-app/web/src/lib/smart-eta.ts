import { SupabaseClient } from "@supabase/supabase-js";

/**
 * Configuration for smart ETA calculation
 */
interface ETAConfig {
  basePrepMinutes: number;
  busyHourMultiplier: number;
  busyHours: {
    lunch?: { start: string; end: string };
    dinner?: { start: string; end: string };
  };
  timezone: string;
}

/**
 * Order data needed for ETA calculation
 */
interface OrderData {
  itemCount: number;
  restaurantId: string;
}

/**
 * Result of ETA calculation
 */
interface ETAResult {
  estimatedMinutes: number;
  estimatedReadyAt: Date;
  factors: {
    baseMinutes: number;
    itemFactor: number;
    queueFactor: number;
    busyHourFactor: number;
    historicalAdjustment: number;
  };
}

/**
 * Default ETA configuration when restaurant settings are not available
 */
const DEFAULT_CONFIG: ETAConfig = {
  basePrepMinutes: 15,
  busyHourMultiplier: 1.5,
  busyHours: {
    lunch: { start: "11:00", end: "14:00" },
    dinner: { start: "17:00", end: "20:00" },
  },
  timezone: "America/New_York",
};

/**
 * Minutes added per additional item (diminishing returns)
 * First item = base time, additional items add less each
 */
const MINUTES_PER_ADDITIONAL_ITEM = 2;

/**
 * Maximum multiplier from queue depth
 */
const MAX_QUEUE_MULTIPLIER = 2.0;

/**
 * Minutes added per order in queue (capped at MAX_QUEUE_MULTIPLIER)
 */
const MINUTES_PER_QUEUED_ORDER = 3;

/**
 * Parse time string "HH:MM" to minutes since midnight
 */
function parseTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * Check if a given time falls within a busy hour period
 */
function isWithinBusyHours(
  currentMinutes: number,
  busyHours: { lunch?: { start: string; end: string }; dinner?: { start: string; end: string } }
): boolean {
  // Check lunch period
  if (busyHours.lunch) {
    const lunchStart = parseTimeToMinutes(busyHours.lunch.start);
    const lunchEnd = parseTimeToMinutes(busyHours.lunch.end);
    if (currentMinutes >= lunchStart && currentMinutes <= lunchEnd) {
      return true;
    }
  }

  // Check dinner period
  if (busyHours.dinner) {
    const dinnerStart = parseTimeToMinutes(busyHours.dinner.start);
    const dinnerEnd = parseTimeToMinutes(busyHours.dinner.end);
    if (currentMinutes >= dinnerStart && currentMinutes <= dinnerEnd) {
      return true;
    }
  }

  return false;
}

/**
 * Get current time in the restaurant's timezone
 */
function getCurrentTimeInTimezone(timezone: string): { hours: number; minutes: number } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const hours = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10);
  const minutes = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);

  return { hours, minutes };
}

/**
 * Fetch restaurant ETA configuration from database
 */
async function getRestaurantETAConfig(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<ETAConfig> {
  const { data: restaurant, error } = await supabase
    .from("restaurants")
    .select("base_prep_minutes, busy_hour_multiplier, busy_hours, timezone")
    .eq("id", restaurantId)
    .single();

  if (error || !restaurant) {
    console.warn(`[SmartETA] Could not fetch restaurant config for ${restaurantId}, using defaults`);
    return DEFAULT_CONFIG;
  }

  return {
    basePrepMinutes: restaurant.base_prep_minutes ?? DEFAULT_CONFIG.basePrepMinutes,
    busyHourMultiplier: restaurant.busy_hour_multiplier ?? DEFAULT_CONFIG.busyHourMultiplier,
    busyHours: restaurant.busy_hours ?? DEFAULT_CONFIG.busyHours,
    timezone: restaurant.timezone ?? DEFAULT_CONFIG.timezone,
  };
}

/**
 * Get current order queue depth for a restaurant
 * Counts orders that are pending, processing, cart_ready, payment_pending, or placing
 */
async function getOrderQueueDepth(
  supabase: SupabaseClient,
  restaurantId: string,
  excludeOrderId?: string
): Promise<number> {
  const activeStatuses = ["pending", "processing", "cart_ready", "payment_pending", "placing"];

  let query = supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .in("status", activeStatuses);

  if (excludeOrderId) {
    query = query.neq("id", excludeOrderId);
  }

  const { count, error } = await query;

  if (error) {
    console.warn(`[SmartETA] Could not fetch queue depth: ${error.message}`);
    return 0;
  }

  return count ?? 0;
}

/**
 * Get historical average prep time for a restaurant (in minutes)
 * Uses completed orders from the last 7 days
 */
async function getHistoricalPrepTime(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<number | null> {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const { data: orders, error } = await supabase
    .from("orders")
    .select("created_at, completed_at")
    .eq("restaurant_id", restaurantId)
    .eq("status", "completed")
    .not("completed_at", "is", null)
    .gte("completed_at", sevenDaysAgo.toISOString())
    .limit(50);

  if (error || !orders || orders.length < 5) {
    // Need at least 5 orders for a meaningful average
    return null;
  }

  const prepTimes = orders
    .map((order) => {
      const created = new Date(order.created_at);
      const completed = new Date(order.completed_at);
      return (completed.getTime() - created.getTime()) / (1000 * 60); // minutes
    })
    .filter((minutes) => minutes > 0 && minutes < 120); // Filter outliers

  if (prepTimes.length < 5) {
    return null;
  }

  // Calculate median for more robust average
  prepTimes.sort((a, b) => a - b);
  const mid = Math.floor(prepTimes.length / 2);
  const median =
    prepTimes.length % 2 !== 0
      ? prepTimes[mid]
      : (prepTimes[mid - 1] + prepTimes[mid]) / 2;

  return Math.round(median);
}

/**
 * Calculate smart ETA for an order based on multiple factors
 *
 * @param supabase - Supabase client for database queries
 * @param orderData - Order data containing item count and restaurant ID
 * @param orderId - Optional order ID to exclude from queue count
 * @returns ETA result with estimated time and contributing factors
 */
export async function calculateSmartETA(
  supabase: SupabaseClient,
  orderData: OrderData,
  orderId?: string
): Promise<ETAResult> {
  // Fetch all data in parallel for efficiency
  const [config, queueDepth, historicalPrepTime] = await Promise.all([
    getRestaurantETAConfig(supabase, orderData.restaurantId),
    getOrderQueueDepth(supabase, orderData.restaurantId, orderId),
    getHistoricalPrepTime(supabase, orderData.restaurantId),
  ]);

  // Calculate base time
  const baseMinutes = config.basePrepMinutes;

  // Item factor: additional items add diminishing time
  // First item = base time, each additional item adds less
  const additionalItems = Math.max(0, orderData.itemCount - 1);
  const itemFactor = 1 + (additionalItems * MINUTES_PER_ADDITIONAL_ITEM) / baseMinutes;

  // Queue factor: more orders in queue = longer wait
  // Capped at MAX_QUEUE_MULTIPLIER
  const queueMinutesAdded = queueDepth * MINUTES_PER_QUEUED_ORDER;
  const queueFactor = Math.min(MAX_QUEUE_MULTIPLIER, 1 + queueMinutesAdded / baseMinutes);

  // Busy hour factor: multiply during peak times
  const currentTime = getCurrentTimeInTimezone(config.timezone);
  const currentMinutes = currentTime.hours * 60 + currentTime.minutes;
  const isBusyHour = isWithinBusyHours(currentMinutes, config.busyHours);
  const busyHourFactor = isBusyHour ? config.busyHourMultiplier : 1.0;

  // Historical adjustment: blend calculated ETA with historical data
  // Weight historical data at 30% if available
  let historicalAdjustment = 1.0;
  if (historicalPrepTime !== null) {
    const calculatedMinutes = baseMinutes * itemFactor * queueFactor * busyHourFactor;
    if (historicalPrepTime > calculatedMinutes) {
      // Historical suggests longer times, adjust up slightly
      historicalAdjustment = 1 + (historicalPrepTime - calculatedMinutes) / calculatedMinutes * 0.3;
    } else if (historicalPrepTime < calculatedMinutes) {
      // Historical suggests shorter times, adjust down slightly
      historicalAdjustment = 1 - (calculatedMinutes - historicalPrepTime) / calculatedMinutes * 0.3;
    }
  }

  // Calculate final ETA
  const estimatedMinutes = Math.round(
    baseMinutes * itemFactor * queueFactor * busyHourFactor * historicalAdjustment
  );

  // Ensure minimum of 10 minutes and maximum of 90 minutes
  const clampedMinutes = Math.max(10, Math.min(90, estimatedMinutes));

  // Calculate the estimated ready time
  const estimatedReadyAt = new Date();
  estimatedReadyAt.setMinutes(estimatedReadyAt.getMinutes() + clampedMinutes);

  return {
    estimatedMinutes: clampedMinutes,
    estimatedReadyAt,
    factors: {
      baseMinutes,
      itemFactor: Math.round(itemFactor * 100) / 100,
      queueFactor: Math.round(queueFactor * 100) / 100,
      busyHourFactor,
      historicalAdjustment: Math.round(historicalAdjustment * 100) / 100,
    },
  };
}

/**
 * Format ETA as a human-readable pickup time string
 * e.g., "Ready by 12:45 PM" or "Ready in about 25 minutes"
 */
export function formatETAForCustomer(
  estimatedMinutes: number,
  estimatedReadyAt: Date,
  timezone: string = "America/New_York"
): string {
  // If more than 30 minutes, show the actual time
  if (estimatedMinutes > 30) {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return `Ready by ${formatter.format(estimatedReadyAt)}`;
  }

  // For shorter times, show "in about X minutes"
  const roundedMinutes = Math.round(estimatedMinutes / 5) * 5; // Round to nearest 5
  return `Ready in about ${roundedMinutes} minutes`;
}

/**
 * Count items in an order from various sources
 */
export function countOrderItems(
  orderItems?: Array<{ quantity?: number }>,
  cartSummary?: { items?: Array<{ quantity?: number }> }
): number {
  // Try order_items first
  if (orderItems && orderItems.length > 0) {
    return orderItems.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  }

  // Fall back to cart_summary
  if (cartSummary?.items && cartSummary.items.length > 0) {
    return cartSummary.items.reduce((sum, item) => sum + (item.quantity ?? 1), 0);
  }

  // Default to 1 if no items found
  return 1;
}
